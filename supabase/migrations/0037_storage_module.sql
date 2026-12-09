-- 0037_storage_module.sql
-- Storage module: client goods kept in the company warehouse.
-- Adds: products, documents, document items, stock movements, pickup requests.
-- Stock changes only through approve/receive functions, so it is always auditable.

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS storage_enabled boolean NOT NULL DEFAULT false;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  weight_kg numeric(12, 3) NOT NULL DEFAULT 0 CHECK (weight_kg >= 0),
  price numeric(14, 2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  stock_quantity numeric(14, 3) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  archived_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS storage_products_tenant_code_uq
  ON public.storage_products (tenant_id, code);
CREATE INDEX IF NOT EXISTS storage_products_tenant_client_idx
  ON public.storage_products (tenant_id, client_id) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS public.storage_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  document_type text NOT NULL CHECK (document_type IN (
    'receipt', 'client_return', 'transfer_out', 'transfer_in', 'discharge', 'shipment_out'
  )),
  client_id uuid REFERENCES public.clients(id) ON DELETE RESTRICT,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  shipment_id uuid REFERENCES public.shipments(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'cancelled')),
  document_date date NOT NULL DEFAULT current_date,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS storage_documents_tenant_code_uq
  ON public.storage_documents (tenant_id, code);
CREATE INDEX IF NOT EXISTS storage_documents_tenant_type_idx
  ON public.storage_documents (tenant_id, document_type, status, document_date DESC);

CREATE TABLE IF NOT EXISTS public.storage_document_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.storage_documents(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.storage_products(id) ON DELETE RESTRICT,
  quantity numeric(14, 3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(14, 2) NOT NULL DEFAULT 0,
  unit_weight numeric(12, 3) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS storage_document_items_doc_idx
  ON public.storage_document_items (document_id);

CREATE TABLE IF NOT EXISTS public.storage_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.storage_products(id) ON DELETE CASCADE,
  document_id uuid REFERENCES public.storage_documents(id) ON DELETE SET NULL,
  shipment_id uuid REFERENCES public.shipments(id) ON DELETE SET NULL,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  movement_type text NOT NULL,
  quantity numeric(14, 3) NOT NULL,
  balance_after numeric(14, 3) NOT NULL DEFAULT 0,
  reference_code text,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS storage_movements_tenant_idx
  ON public.storage_movements (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.storage_pickup_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  assigned_courier_id uuid REFERENCES public.couriers(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'assigned', 'picked_up', 'received', 'cancelled')),
  requested_date date NOT NULL DEFAULT current_date,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  received_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  received_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS storage_pickup_requests_tenant_code_uq
  ON public.storage_pickup_requests (tenant_id, code);

CREATE TABLE IF NOT EXISTS public.storage_pickup_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.storage_pickup_requests(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.storage_products(id) ON DELETE RESTRICT,
  quantity numeric(14, 3) NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS storage_products_set_updated_at ON public.storage_products;
CREATE TRIGGER storage_products_set_updated_at
  BEFORE UPDATE ON public.storage_products
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

DROP TRIGGER IF EXISTS storage_documents_set_updated_at ON public.storage_documents;
CREATE TRIGGER storage_documents_set_updated_at
  BEFORE UPDATE ON public.storage_documents
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

DROP TRIGGER IF EXISTS storage_pickup_requests_set_updated_at ON public.storage_pickup_requests;
CREATE TRIGGER storage_pickup_requests_set_updated_at
  BEFORE UPDATE ON public.storage_pickup_requests
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Access helper
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.user_can_access_storage(
  p_tenant_id uuid,
  p_client_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  SELECT
    app_private.current_user_is_platform_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'shipments.read', NULL)
    OR (
      p_client_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.tenant_memberships tm
        JOIN public.account_subjects asub
          ON asub.tenant_id = tm.tenant_id AND asub.membership_id = tm.id AND asub.is_active = true
        WHERE tm.tenant_id = p_tenant_id
          AND tm.user_id = auth.uid()
          AND tm.is_active = true
          AND tm.account_subject_type = 'client'
          AND asub.client_id = p_client_id
      )
    )
    OR (
      p_client_id IS NOT NULL
      AND app_private.user_get_bound_courier_id(p_tenant_id) IS NOT NULL
    );
$$;

REVOKE ALL ON FUNCTION app_private.user_can_access_storage(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.user_can_access_storage(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION app_private.user_can_write_storage(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  SELECT
    app_private.current_user_is_platform_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'shipments.create', NULL)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'operations.pickup.approve', NULL);
$$;

REVOKE ALL ON FUNCTION app_private.user_can_write_storage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.user_can_write_storage(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. RLS
-- ----------------------------------------------------------------------------
ALTER TABLE public.storage_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.storage_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_documents FORCE ROW LEVEL SECURITY;
ALTER TABLE public.storage_document_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_document_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.storage_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE public.storage_pickup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_pickup_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.storage_pickup_request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_pickup_request_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS storage_products_select ON public.storage_products;
CREATE POLICY storage_products_select ON public.storage_products
  FOR SELECT TO authenticated
  USING (app_private.user_can_access_storage(tenant_id, client_id));

DROP POLICY IF EXISTS storage_products_write ON public.storage_products;
CREATE POLICY storage_products_write ON public.storage_products
  FOR ALL TO authenticated
  USING (app_private.user_can_write_storage(tenant_id))
  WITH CHECK (app_private.user_can_write_storage(tenant_id));

DROP POLICY IF EXISTS storage_documents_select ON public.storage_documents;
CREATE POLICY storage_documents_select ON public.storage_documents
  FOR SELECT TO authenticated
  USING (app_private.user_can_access_storage(tenant_id, client_id));

DROP POLICY IF EXISTS storage_documents_write ON public.storage_documents;
CREATE POLICY storage_documents_write ON public.storage_documents
  FOR ALL TO authenticated
  USING (app_private.user_can_write_storage(tenant_id))
  WITH CHECK (app_private.user_can_write_storage(tenant_id));

DROP POLICY IF EXISTS storage_document_items_select ON public.storage_document_items;
CREATE POLICY storage_document_items_select ON public.storage_document_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.storage_documents d
      WHERE d.id = storage_document_items.document_id
        AND d.tenant_id = storage_document_items.tenant_id
        AND app_private.user_can_access_storage(d.tenant_id, d.client_id)
    )
  );

DROP POLICY IF EXISTS storage_document_items_write ON public.storage_document_items;
CREATE POLICY storage_document_items_write ON public.storage_document_items
  FOR ALL TO authenticated
  USING (app_private.user_can_write_storage(tenant_id))
  WITH CHECK (app_private.user_can_write_storage(tenant_id));

DROP POLICY IF EXISTS storage_movements_select ON public.storage_movements;
CREATE POLICY storage_movements_select ON public.storage_movements
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.storage_products p
      WHERE p.id = storage_movements.product_id
        AND p.tenant_id = storage_movements.tenant_id
        AND app_private.user_can_access_storage(p.tenant_id, p.client_id)
    )
  );

DROP POLICY IF EXISTS storage_pickup_requests_select ON public.storage_pickup_requests;
CREATE POLICY storage_pickup_requests_select ON public.storage_pickup_requests
  FOR SELECT TO authenticated
  USING (app_private.user_can_access_storage(tenant_id, client_id));

DROP POLICY IF EXISTS storage_pickup_requests_write ON public.storage_pickup_requests;
CREATE POLICY storage_pickup_requests_write ON public.storage_pickup_requests
  FOR ALL TO authenticated
  USING (app_private.user_can_write_storage(tenant_id))
  WITH CHECK (app_private.user_can_write_storage(tenant_id));

DROP POLICY IF EXISTS storage_pickup_request_items_select ON public.storage_pickup_request_items;
CREATE POLICY storage_pickup_request_items_select ON public.storage_pickup_request_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.storage_pickup_requests r
      WHERE r.id = storage_pickup_request_items.request_id
        AND r.tenant_id = storage_pickup_request_items.tenant_id
        AND app_private.user_can_access_storage(r.tenant_id, r.client_id)
    )
  );

DROP POLICY IF EXISTS storage_pickup_request_items_write ON public.storage_pickup_request_items;
CREATE POLICY storage_pickup_request_items_write ON public.storage_pickup_request_items
  FOR ALL TO authenticated
  USING (app_private.user_can_write_storage(tenant_id))
  WITH CHECK (app_private.user_can_write_storage(tenant_id));

-- ----------------------------------------------------------------------------
-- 4. Product save (generates the code)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_storage_product(
  p_tenant_id uuid,
  p_product_id uuid,
  p_client_id uuid,
  p_name text,
  p_weight_kg numeric,
  p_price numeric,
  p_is_active boolean DEFAULT true
)
RETURNS public.storage_products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.storage_products%ROWTYPE;
  v_code text;
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;
  IF coalesce(trim(p_name), '') = '' THEN
    RAISE EXCEPTION 'اسم المنتج مطلوب.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.clients c
    WHERE c.id = p_client_id AND c.tenant_id = p_tenant_id AND c.storage_enabled = true
  ) THEN
    RAISE EXCEPTION 'هذا العميل غير مفعّل للتخزين.';
  END IF;

  IF p_product_id IS NOT NULL THEN
    UPDATE public.storage_products
    SET name = trim(p_name),
        weight_kg = coalesce(p_weight_kg, 0),
        price = coalesce(p_price, 0),
        is_active = coalesce(p_is_active, true)
    WHERE id = p_product_id AND tenant_id = p_tenant_id
    RETURNING * INTO v_row;
    IF v_row.id IS NULL THEN
      RAISE EXCEPTION 'المنتج غير موجود.';
    END IF;
    RETURN v_row;
  END IF;

  v_code := 'PRD-' || lpad((
    SELECT coalesce(max(nullif(regexp_replace(code, '\D', '', 'g'), '')::bigint), 0) + 1
    FROM public.storage_products WHERE tenant_id = p_tenant_id
  )::text, 5, '0');

  INSERT INTO public.storage_products (
    tenant_id, client_id, code, name, weight_kg, price, is_active, created_by
  ) VALUES (
    p_tenant_id, p_client_id, v_code, trim(p_name), coalesce(p_weight_kg, 0), coalesce(p_price, 0),
    coalesce(p_is_active, true), auth.uid()
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.save_storage_product(uuid, uuid, uuid, text, numeric, numeric, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_storage_product(uuid, uuid, uuid, text, numeric, numeric, boolean) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Documents (receipt / return / transfer / discharge)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_storage_document(
  p_tenant_id uuid,
  p_document_type text,
  p_client_id uuid,
  p_branch_id uuid,
  p_shipment_id uuid,
  p_document_date date,
  p_notes text
)
RETURNS public.storage_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.storage_documents%ROWTYPE;
  v_prefix text;
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;
  IF p_document_type NOT IN ('receipt', 'client_return', 'transfer_out', 'transfer_in', 'discharge') THEN
    RAISE EXCEPTION 'نوع الحركة غير مدعوم.';
  END IF;
  IF p_client_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clients c
    WHERE c.id = p_client_id AND c.tenant_id = p_tenant_id AND c.storage_enabled = true
  ) THEN
    RAISE EXCEPTION 'هذا العميل غير مفعّل للتخزين.';
  END IF;

  v_prefix := CASE p_document_type
    WHEN 'receipt' THEN 'SRV'
    WHEN 'client_return' THEN 'SRT'
    WHEN 'transfer_out' THEN 'STO'
    WHEN 'transfer_in' THEN 'STI'
    ELSE 'SDC'
  END;

  INSERT INTO public.storage_documents (
    tenant_id, code, document_type, client_id, branch_id, shipment_id,
    document_date, notes, created_by
  ) VALUES (
    p_tenant_id,
    app_private.next_document_number(p_tenant_id, v_prefix),
    p_document_type, p_client_id, p_branch_id, p_shipment_id,
    coalesce(p_document_date, current_date), nullif(trim(p_notes), ''), auth.uid()
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_storage_document(uuid, text, uuid, uuid, uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_storage_document(uuid, text, uuid, uuid, uuid, date, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.add_storage_document_items(
  p_tenant_id uuid,
  p_document_id uuid,
  p_items jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_doc public.storage_documents%ROWTYPE;
  v_item jsonb;
  v_product public.storage_products%ROWTYPE;
  v_count integer := 0;
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;
  SELECT * INTO v_doc FROM public.storage_documents
  WHERE id = p_document_id AND tenant_id = p_tenant_id FOR UPDATE;
  IF v_doc.id IS NULL THEN
    RAISE EXCEPTION 'المستند غير موجود.';
  END IF;
  IF v_doc.status <> 'draft' THEN
    RAISE EXCEPTION 'لا يمكن تعديل مستند معتمد أو ملغي.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    SELECT * INTO v_product FROM public.storage_products
    WHERE id = (v_item->>'product_id')::uuid AND tenant_id = p_tenant_id;
    IF v_product.id IS NULL THEN
      RAISE EXCEPTION 'منتج غير موجود في المستند.';
    END IF;
    IF v_doc.client_id IS NOT NULL AND v_product.client_id <> v_doc.client_id THEN
      RAISE EXCEPTION 'المنتج لا يتبع عميل المستند.';
    END IF;
    IF coalesce((v_item->>'quantity')::numeric, 0) <= 0 THEN
      RAISE EXCEPTION 'الكمية يجب أن تكون أكبر من صفر.';
    END IF;

    INSERT INTO public.storage_document_items (
      tenant_id, document_id, product_id, quantity, unit_price, unit_weight
    ) VALUES (
      p_tenant_id, p_document_id, v_product.id,
      (v_item->>'quantity')::numeric,
      coalesce((v_item->>'unit_price')::numeric, v_product.price),
      coalesce((v_item->>'unit_weight')::numeric, v_product.weight_kg)
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.add_storage_document_items(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_storage_document_items(uuid, uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_storage_document(
  p_tenant_id uuid,
  p_document_id uuid
)
RETURNS public.storage_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_doc public.storage_documents%ROWTYPE;
  v_item public.storage_document_items%ROWTYPE;
  v_sign numeric;
  v_new_stock numeric;
  v_items integer;
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;

  SELECT * INTO v_doc FROM public.storage_documents
  WHERE id = p_document_id AND tenant_id = p_tenant_id FOR UPDATE;
  IF v_doc.id IS NULL THEN
    RAISE EXCEPTION 'المستند غير موجود.';
  END IF;
  IF v_doc.status <> 'draft' THEN
    RAISE EXCEPTION 'المستند ليس مسودة.';
  END IF;

  SELECT count(*) INTO v_items FROM public.storage_document_items WHERE document_id = p_document_id;
  IF v_items = 0 THEN
    RAISE EXCEPTION 'أضف منتجًا واحدًا على الأقل قبل الاعتماد.';
  END IF;

  v_sign := CASE v_doc.document_type
    WHEN 'receipt' THEN 1
    WHEN 'transfer_in' THEN 1
    WHEN 'discharge' THEN 1
    ELSE -1
  END;

  FOR v_item IN SELECT * FROM public.storage_document_items WHERE document_id = p_document_id LOOP
    SELECT stock_quantity INTO v_new_stock FROM public.storage_products
      WHERE id = v_item.product_id AND tenant_id = p_tenant_id FOR UPDATE;
    v_new_stock := v_new_stock + (v_sign * v_item.quantity);
    IF v_new_stock < 0 THEN
      RAISE EXCEPTION 'الكمية المتاحة لا تكفي للمنتج (نقص %.3f).', abs(v_new_stock);
    END IF;

    UPDATE public.storage_products
    SET stock_quantity = v_new_stock
    WHERE id = v_item.product_id AND tenant_id = p_tenant_id;

    INSERT INTO public.storage_movements (
      tenant_id, product_id, document_id, shipment_id, branch_id,
      movement_type, quantity, balance_after, reference_code, notes, created_by
    ) VALUES (
      p_tenant_id, v_item.product_id, p_document_id, v_doc.shipment_id, v_doc.branch_id,
      v_doc.document_type, v_sign * v_item.quantity, v_new_stock, v_doc.code, v_doc.notes, auth.uid()
    );
  END LOOP;

  UPDATE public.storage_documents
  SET status = 'approved', approved_by = auth.uid(), approved_at = timezone('utc', now())
  WHERE id = p_document_id
  RETURNING * INTO v_doc;

  RETURN v_doc;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_storage_document(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_storage_document(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_storage_document(
  p_tenant_id uuid,
  p_document_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;
  UPDATE public.storage_documents
  SET status = 'cancelled'
  WHERE id = p_document_id AND tenant_id = p_tenant_id AND status = 'draft';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'يمكن إلغاء المسودات فقط.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_storage_document(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_storage_document(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Pickup requests (client portal)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_storage_pickup_request(
  p_tenant_id uuid,
  p_items jsonb,
  p_notes text
)
RETURNS public.storage_pickup_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_client_id uuid;
  v_row public.storage_pickup_requests%ROWTYPE;
  v_item jsonb;
  v_product public.storage_products%ROWTYPE;
BEGIN
  SELECT asub.client_id INTO v_client_id
  FROM public.tenant_memberships tm
  JOIN public.account_subjects asub
    ON asub.tenant_id = tm.tenant_id AND asub.membership_id = tm.id AND asub.is_active = true
  WHERE tm.tenant_id = p_tenant_id
    AND tm.user_id = auth.uid()
    AND tm.is_active = true
    AND tm.account_subject_type = 'client'
  LIMIT 1;

  IF v_client_id IS NULL THEN
    RAISE EXCEPTION 'هذا الحساب غير مرتبط بعميل.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.clients WHERE id = v_client_id AND storage_enabled = true
  ) THEN
    RAISE EXCEPTION 'التخزين غير مفعّل لحسابك.';
  END IF;

  INSERT INTO public.storage_pickup_requests (tenant_id, code, client_id, notes, created_by)
  VALUES (
    p_tenant_id,
    app_private.next_document_number(p_tenant_id, 'SPK'),
    v_client_id,
    nullif(trim(p_notes), ''),
    auth.uid()
  )
  RETURNING * INTO v_row;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    SELECT * INTO v_product FROM public.storage_products
    WHERE id = (v_item->>'product_id')::uuid AND tenant_id = p_tenant_id AND client_id = v_client_id;
    IF v_product.id IS NULL THEN
      RAISE EXCEPTION 'منتج غير موجود ضمن منتجاتك.';
    END IF;
    INSERT INTO public.storage_pickup_request_items (tenant_id, request_id, product_id, quantity)
    VALUES (p_tenant_id, v_row.id, v_product.id, (v_item->>'quantity')::numeric);
  END LOOP;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_storage_pickup_request(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_storage_pickup_request(uuid, jsonb, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_storage_pickup_request_status(
  p_tenant_id uuid,
  p_request_id uuid,
  p_status text,
  p_courier_id uuid DEFAULT NULL
)
RETURNS public.storage_pickup_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.storage_pickup_requests%ROWTYPE;
  v_item public.storage_pickup_request_items%ROWTYPE;
  v_new_stock numeric;
BEGIN
  IF p_status = 'cancelled' THEN
    SELECT * INTO v_row FROM public.storage_pickup_requests
    WHERE id = p_request_id AND tenant_id = p_tenant_id FOR UPDATE;
    IF v_row.id IS NULL THEN
      RAISE EXCEPTION 'الطلب غير موجود.';
    END IF;
    IF v_row.status IN ('received', 'cancelled') THEN
      RAISE EXCEPTION 'لا يمكن إلغاء طلب منتهي.';
    END IF;
    UPDATE public.storage_pickup_requests SET status = 'cancelled'
    WHERE id = p_request_id RETURNING * INTO v_row;
    RETURN v_row;
  END IF;

  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة طلبات الالتقاط.';
  END IF;
  IF p_status NOT IN ('assigned', 'picked_up', 'received') THEN
    RAISE EXCEPTION 'حالة غير مدعومة.';
  END IF;

  SELECT * INTO v_row FROM public.storage_pickup_requests
  WHERE id = p_request_id AND tenant_id = p_tenant_id FOR UPDATE;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'الطلب غير موجود.';
  END IF;

  IF p_status = 'received' THEN
    IF v_row.status = 'received' THEN
      RETURN v_row;
    END IF;
    FOR v_item IN SELECT * FROM public.storage_pickup_request_items WHERE request_id = p_request_id LOOP
      SELECT stock_quantity INTO v_new_stock FROM public.storage_products
      WHERE id = v_item.product_id FOR UPDATE;
      v_new_stock := v_new_stock + v_item.quantity;
      UPDATE public.storage_products SET stock_quantity = v_new_stock WHERE id = v_item.product_id;
      INSERT INTO public.storage_movements (
        tenant_id, product_id, branch_id, movement_type, quantity, balance_after,
        reference_code, notes, created_by
      ) VALUES (
        p_tenant_id, v_item.product_id, NULL, 'pickup_received', v_item.quantity, v_new_stock,
        v_row.code, 'استلام منتجات من طلب التقاط', auth.uid()
      );
    END LOOP;
    UPDATE public.storage_pickup_requests
    SET status = 'received', received_by = auth.uid(), received_at = timezone('utc', now())
    WHERE id = p_request_id RETURNING * INTO v_row;
  ELSE
    UPDATE public.storage_pickup_requests
    SET status = p_status,
        assigned_courier_id = coalesce(p_courier_id, assigned_courier_id)
    WHERE id = p_request_id RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.update_storage_pickup_request_status(uuid, uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_storage_pickup_request_status(uuid, uuid, text, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Product listing view (join client + stock)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_storage_products
WITH (security_invoker = true) AS
SELECT
  p.id,
  p.tenant_id,
  p.client_id,
  c.name AS client_name,
  p.code,
  p.name,
  p.weight_kg,
  p.price,
  p.stock_quantity,
  p.is_active,
  p.archived_at,
  p.created_at
FROM public.storage_products p
JOIN public.clients c ON c.id = p.client_id;

GRANT SELECT ON public.v_storage_products TO authenticated;
