-- 0045_storage_branch_inventory_stocktake_packaging.sql
-- Storage module upgrade:
--   1. Product extras (barcode, SKU, min stock alert, description, handling fee).
--   2. Per-branch stock balances (storage_branch_stock). Total stock_quantity stays
--      the sum of all branches.
--   3. Destination branch on transfer documents and pending-transfer receiving.
--   4. Shipment stock lines: branch-aware deduction, auto-fill shipment data and
--      automatic restore when a shipment is cancelled.
--   5. Discharge closure (shipment is marked discharged once).
--   6. Inventory stocktaking documents.
--   7. Packaging request fields (materials or stored-product packing).

-- ---------------------------------------------------------------------------
-- 1. Product extras
-- ---------------------------------------------------------------------------
ALTER TABLE public.storage_products
  ADD COLUMN IF NOT EXISTS barcode text,
  ADD COLUMN IF NOT EXISTS sku text,
  ADD COLUMN IF NOT EXISTS short_description text,
  ADD COLUMN IF NOT EXISTS min_stock_alert numeric(14, 3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS handling_fee numeric(14, 2) NOT NULL DEFAULT 0;

UPDATE public.storage_products
SET barcode = code
WHERE barcode IS NULL OR trim(barcode) = '';

UPDATE public.storage_products
SET sku = code
WHERE sku IS NULL OR trim(sku) = '';

CREATE UNIQUE INDEX IF NOT EXISTS storage_products_tenant_barcode_uq
  ON public.storage_products (tenant_id, barcode)
  WHERE barcode IS NOT NULL AND archived_at IS NULL;

-- ---------------------------------------------------------------------------
-- 2. Per-branch stock
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_branch_stock (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.storage_products(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  quantity numeric(14, 3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reserved_quantity numeric(14, 3) NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (product_id, branch_id)
);

CREATE INDEX IF NOT EXISTS storage_branch_stock_tenant_branch_idx
  ON public.storage_branch_stock (tenant_id, branch_id);

DROP TRIGGER IF EXISTS storage_branch_stock_set_updated_at ON public.storage_branch_stock;
CREATE TRIGGER storage_branch_stock_set_updated_at
  BEFORE UPDATE ON public.storage_branch_stock
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

-- Move existing total stock into the tenant's first branch so no balance is lost.
INSERT INTO public.storage_branch_stock (tenant_id, product_id, branch_id, quantity)
SELECT p.tenant_id, p.id, b.id, p.stock_quantity
FROM public.storage_products p
JOIN LATERAL (
  SELECT br.id FROM public.branches br
  WHERE br.tenant_id = p.tenant_id
  ORDER BY br.created_at, br.id
  LIMIT 1
) b ON true
WHERE p.stock_quantity > 0
  AND NOT EXISTS (
    SELECT 1 FROM public.storage_branch_stock s WHERE s.product_id = p.id
  );

-- ---------------------------------------------------------------------------
-- 3. Documents: destination branch, source transfer link, received quantity
-- ---------------------------------------------------------------------------
ALTER TABLE public.storage_documents
  ADD COLUMN IF NOT EXISTS destination_branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_document_id uuid REFERENCES public.storage_documents(id) ON DELETE SET NULL;

ALTER TABLE public.storage_document_items
  ADD COLUMN IF NOT EXISTS received_quantity numeric(14, 3);

DO $$
DECLARE
  v_name text;
BEGIN
  SELECT con.conname INTO v_name
  FROM pg_constraint con
  WHERE con.conrelid = 'public.storage_documents'::regclass
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) LIKE '%document_type%';
  IF v_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.storage_documents DROP CONSTRAINT %I', v_name);
  END IF;
END $$;

ALTER TABLE public.storage_documents
  ADD CONSTRAINT storage_documents_type_check CHECK (document_type IN (
    'receipt', 'client_return', 'transfer_out', 'transfer_in',
    'discharge', 'shipment_out', 'stocktake'
  ));

ALTER TABLE public.shipments
  ADD COLUMN IF NOT EXISTS storage_discharged_at timestamptz,
  ADD COLUMN IF NOT EXISTS storage_discharge_branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;

ALTER TABLE public.shipment_storage_lines
  ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS restored_at timestamptz;

-- ---------------------------------------------------------------------------
-- 4. Stocktaking
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_stocktakes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  client_id uuid REFERENCES public.clients(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'cancelled')),
  document_date date NOT NULL DEFAULT current_date,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS storage_stocktakes_tenant_code_uq
  ON public.storage_stocktakes (tenant_id, code);

CREATE TABLE IF NOT EXISTS public.storage_stocktake_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  stocktake_id uuid NOT NULL REFERENCES public.storage_stocktakes(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.storage_products(id) ON DELETE RESTRICT,
  book_quantity numeric(14, 3) NOT NULL DEFAULT 0,
  actual_quantity numeric(14, 3) NOT NULL DEFAULT 0,
  difference numeric(14, 3) NOT NULL DEFAULT 0,
  counted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (stocktake_id, product_id)
);

DROP TRIGGER IF EXISTS storage_stocktakes_set_updated_at ON public.storage_stocktakes;
CREATE TRIGGER storage_stocktakes_set_updated_at
  BEFORE UPDATE ON public.storage_stocktakes
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Packaging requests
-- ---------------------------------------------------------------------------
ALTER TABLE public.client_requests
  ADD COLUMN IF NOT EXISTS packaging_mode text,
  ADD COLUMN IF NOT EXISTS packaging_material_type text,
  ADD COLUMN IF NOT EXISTS packaging_quantity numeric(14, 3),
  ADD COLUMN IF NOT EXISTS packaging_fee numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS packaging_details jsonb;

ALTER TABLE public.client_requests
  DROP CONSTRAINT IF EXISTS client_requests_packaging_mode_check;
ALTER TABLE public.client_requests
  ADD CONSTRAINT client_requests_packaging_mode_check
  CHECK (packaging_mode IS NULL OR packaging_mode IN ('materials', 'products'));

-- ---------------------------------------------------------------------------
-- 6. RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.storage_branch_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_branch_stock FORCE ROW LEVEL SECURITY;
ALTER TABLE public.storage_stocktakes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_stocktakes FORCE ROW LEVEL SECURITY;
ALTER TABLE public.storage_stocktake_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_stocktake_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS storage_branch_stock_select ON public.storage_branch_stock;
CREATE POLICY storage_branch_stock_select ON public.storage_branch_stock
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.storage_products p
      WHERE p.id = storage_branch_stock.product_id
        AND p.tenant_id = storage_branch_stock.tenant_id
        AND app_private.user_can_access_storage(p.tenant_id, p.client_id)
    )
  );

DROP POLICY IF EXISTS storage_branch_stock_write ON public.storage_branch_stock;
CREATE POLICY storage_branch_stock_write ON public.storage_branch_stock
  FOR ALL TO authenticated
  USING (app_private.user_can_write_storage(tenant_id))
  WITH CHECK (app_private.user_can_write_storage(tenant_id));

DROP POLICY IF EXISTS storage_stocktakes_select ON public.storage_stocktakes;
CREATE POLICY storage_stocktakes_select ON public.storage_stocktakes
  FOR SELECT TO authenticated
  USING (app_private.user_can_access_storage(tenant_id, client_id));

DROP POLICY IF EXISTS storage_stocktakes_write ON public.storage_stocktakes;
CREATE POLICY storage_stocktakes_write ON public.storage_stocktakes
  FOR ALL TO authenticated
  USING (app_private.user_can_write_storage(tenant_id))
  WITH CHECK (app_private.user_can_write_storage(tenant_id));

DROP POLICY IF EXISTS storage_stocktake_items_select ON public.storage_stocktake_items;
CREATE POLICY storage_stocktake_items_select ON public.storage_stocktake_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.storage_stocktakes s
      WHERE s.id = storage_stocktake_items.stocktake_id
        AND s.tenant_id = storage_stocktake_items.tenant_id
        AND app_private.user_can_access_storage(s.tenant_id, s.client_id)
    )
  );

DROP POLICY IF EXISTS storage_stocktake_items_write ON public.storage_stocktake_items;
CREATE POLICY storage_stocktake_items_write ON public.storage_stocktake_items
  FOR ALL TO authenticated
  USING (app_private.user_can_write_storage(tenant_id))
  WITH CHECK (app_private.user_can_write_storage(tenant_id));

-- ---------------------------------------------------------------------------
-- 7. Internal helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.storage_apply_branch_delta(
  p_tenant_id uuid,
  p_product_id uuid,
  p_branch_id uuid,
  p_delta numeric
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_branch uuid := p_branch_id;
  v_qty numeric;
  v_new numeric;
BEGIN
  IF v_branch IS NULL THEN
    SELECT b.id INTO v_branch
    FROM public.branches b
    WHERE b.tenant_id = p_tenant_id
    ORDER BY b.created_at, b.id
    LIMIT 1;
  END IF;
  IF v_branch IS NULL THEN
    RAISE EXCEPTION 'لا يوجد فرع مسجل بالشركة.';
  END IF;

  INSERT INTO public.storage_branch_stock (tenant_id, product_id, branch_id, quantity)
  VALUES (p_tenant_id, p_product_id, v_branch, 0)
  ON CONFLICT (product_id, branch_id) DO NOTHING;

  SELECT quantity INTO v_qty
  FROM public.storage_branch_stock
  WHERE product_id = p_product_id AND branch_id = v_branch
  FOR UPDATE;

  v_new := v_qty + p_delta;
  IF v_new < -0.0005 THEN
    RAISE EXCEPTION 'الكمية المتاحة في هذا الفرع لا تكفي (نقص %.3f).', abs(v_new);
  END IF;
  IF v_new < 0 THEN
    v_new := 0;
  END IF;

  UPDATE public.storage_branch_stock
  SET quantity = v_new
  WHERE product_id = p_product_id AND branch_id = v_branch;

  UPDATE public.storage_products p
  SET stock_quantity = coalesce((
    SELECT sum(s.quantity) FROM public.storage_branch_stock s WHERE s.product_id = p.id
  ), 0)
  WHERE p.id = p_product_id AND p.tenant_id = p_tenant_id;

  RETURN v_new;
END;
$$;

REVOKE ALL ON FUNCTION app_private.storage_apply_branch_delta(uuid, uuid, uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.storage_apply_branch_delta(uuid, uuid, uuid, numeric) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. Products
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.save_storage_product(uuid, uuid, uuid, text, numeric, numeric, boolean);

CREATE OR REPLACE FUNCTION public.save_storage_product(
  p_tenant_id uuid,
  p_product_id uuid,
  p_client_id uuid,
  p_name text,
  p_weight_kg numeric,
  p_price numeric,
  p_is_active boolean DEFAULT true,
  p_barcode text DEFAULT NULL,
  p_sku text DEFAULT NULL,
  p_min_stock_alert numeric DEFAULT 0,
  p_short_description text DEFAULT NULL,
  p_handling_fee numeric DEFAULT 0
)
RETURNS public.storage_products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.storage_products%ROWTYPE;
  v_code text;
  v_barcode text := nullif(trim(coalesce(p_barcode, '')), '');
  v_sku text := nullif(trim(coalesce(p_sku, '')), '');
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
        is_active = coalesce(p_is_active, true),
        barcode = coalesce(v_barcode, barcode, code),
        sku = coalesce(v_sku, sku, code),
        min_stock_alert = coalesce(p_min_stock_alert, 0),
        short_description = nullif(trim(coalesce(p_short_description, '')), ''),
        handling_fee = coalesce(p_handling_fee, 0)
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
    tenant_id, client_id, code, name, weight_kg, price, is_active, created_by,
    barcode, sku, short_description, min_stock_alert, handling_fee
  ) VALUES (
    p_tenant_id, p_client_id, v_code, trim(p_name), coalesce(p_weight_kg, 0), coalesce(p_price, 0),
    coalesce(p_is_active, true), auth.uid(),
    coalesce(v_barcode, v_code), coalesce(v_sku, v_code),
    nullif(trim(coalesce(p_short_description, '')), ''),
    coalesce(p_min_stock_alert, 0), coalesce(p_handling_fee, 0)
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.save_storage_product(uuid, uuid, uuid, text, numeric, numeric, boolean, text, text, numeric, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_storage_product(uuid, uuid, uuid, text, numeric, numeric, boolean, text, text, numeric, text, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_storage_products(
  p_tenant_id uuid,
  p_client_id uuid DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  tenant_id uuid,
  client_id uuid,
  client_name text,
  code text,
  name text,
  weight_kg numeric,
  price numeric,
  stock_quantity numeric,
  is_active boolean,
  archived_at timestamptz,
  created_at timestamptz,
  barcode text,
  sku text,
  short_description text,
  min_stock_alert numeric,
  handling_fee numeric,
  branch_quantity numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  SELECT
    p.id, p.tenant_id, p.client_id, c.name AS client_name, p.code, p.name,
    p.weight_kg, p.price, p.stock_quantity, p.is_active, p.archived_at, p.created_at,
    p.barcode, p.sku, p.short_description, p.min_stock_alert, p.handling_fee,
    coalesce((
      SELECT s.quantity FROM public.storage_branch_stock s
      WHERE s.product_id = p.id AND s.branch_id = p_branch_id
    ), 0) AS branch_quantity
  FROM public.storage_products p
  JOIN public.clients c ON c.id = p.client_id
  WHERE p.tenant_id = p_tenant_id
    AND p.archived_at IS NULL
    AND app_private.user_can_access_storage(p.tenant_id, p.client_id)
    AND (p_client_id IS NULL OR p.client_id = p_client_id)
  ORDER BY p.code;
$$;

REVOKE ALL ON FUNCTION public.list_storage_products(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_storage_products(uuid, uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. Documents
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_storage_document(uuid, text, uuid, uuid, uuid, date, text);

CREATE OR REPLACE FUNCTION public.create_storage_document(
  p_tenant_id uuid,
  p_document_type text,
  p_client_id uuid,
  p_branch_id uuid,
  p_shipment_id uuid,
  p_document_date date,
  p_notes text,
  p_destination_branch_id uuid DEFAULT NULL,
  p_source_document_id uuid DEFAULT NULL
)
RETURNS public.storage_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.storage_documents%ROWTYPE;
  v_prefix text;
  v_dest uuid := p_destination_branch_id;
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
  IF p_document_type = 'transfer_out' THEN
    IF v_dest IS NULL THEN
      RAISE EXCEPTION 'الفرع الوجهة مطلوب للتحويل.';
    END IF;
    IF v_dest = p_branch_id THEN
      RAISE EXCEPTION 'لا يمكن التحويل إلى نفس الفرع.';
    END IF;
  END IF;
  IF p_document_type = 'transfer_in' AND v_dest IS NULL THEN
    v_dest := NULL;
  END IF;

  v_prefix := CASE p_document_type
    WHEN 'receipt' THEN 'SRV'
    WHEN 'client_return' THEN 'SRT'
    WHEN 'transfer_out' THEN 'STO'
    WHEN 'transfer_in' THEN 'STI'
    ELSE 'SDC'
  END;

  INSERT INTO public.storage_documents (
    tenant_id, code, document_type, client_id, branch_id, destination_branch_id,
    source_document_id, shipment_id, document_date, notes, created_by
  ) VALUES (
    p_tenant_id,
    app_private.next_document_number(p_tenant_id, v_prefix),
    p_document_type, p_client_id, p_branch_id,
    CASE WHEN p_document_type = 'transfer_out' THEN v_dest ELSE NULL END,
    p_source_document_id, p_shipment_id,
    coalesce(p_document_date, current_date), nullif(trim(p_notes), ''), auth.uid()
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_storage_document(uuid, text, uuid, uuid, uuid, date, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_storage_document(uuid, text, uuid, uuid, uuid, date, text, uuid, uuid) TO authenticated;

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
  v_branch uuid;
  v_sign numeric;
  v_new_stock numeric;
  v_items integer;
  v_child_id uuid;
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

  IF v_doc.document_type = 'discharge' THEN
    IF v_doc.shipment_id IS NULL THEN
      RAISE EXCEPTION 'مستند التفريغ يجب أن يكون مرتبطًا بشحنة.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.shipment_storage_lines l WHERE l.shipment_id = v_doc.shipment_id) THEN
      RAISE EXCEPTION 'هذه الشحنة لا تحتوي على منتجات مخزن.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.shipments s
      WHERE s.id = v_doc.shipment_id AND s.storage_discharged_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'تم تفريغ هذه الشحنة للمخزن من قبل.';
    END IF;
    IF v_doc.branch_id IS NULL THEN
      RAISE EXCEPTION 'حدد الفرع المستلم للمرتجع.';
    END IF;
  END IF;

  v_sign := CASE v_doc.document_type
    WHEN 'receipt' THEN 1
    WHEN 'transfer_in' THEN 1
    WHEN 'discharge' THEN 1
    ELSE -1
  END;

  v_branch := CASE
    WHEN v_doc.document_type = 'transfer_in' THEN coalesce(v_doc.destination_branch_id, v_doc.branch_id)
    ELSE v_doc.branch_id
  END;

  FOR v_item IN SELECT * FROM public.storage_document_items WHERE document_id = p_document_id LOOP
    v_new_stock := app_private.storage_apply_branch_delta(
      p_tenant_id, v_item.product_id, v_branch, v_sign * v_item.quantity
    );

    INSERT INTO public.storage_movements (
      tenant_id, product_id, document_id, shipment_id, branch_id,
      movement_type, quantity, balance_after, reference_code, notes, created_by
    ) VALUES (
      p_tenant_id, v_item.product_id, p_document_id, v_doc.shipment_id, v_branch,
      CASE WHEN v_doc.document_type = 'discharge' THEN 'discharge_return' ELSE v_doc.document_type END,
      v_sign * v_item.quantity, v_new_stock, v_doc.code, v_doc.notes, auth.uid()
    );
  END LOOP;

  IF v_doc.document_type = 'transfer_out' THEN
    -- Create the matching pending transfer-in document at the destination branch
    -- and copy the sent items so the receiver imports them.
    INSERT INTO public.storage_documents (
      tenant_id, code, document_type, client_id, branch_id, destination_branch_id,
      source_document_id, status, document_date, notes, created_by
    ) VALUES (
      p_tenant_id, app_private.next_document_number(p_tenant_id, 'STI'),
      'transfer_in', v_doc.client_id, v_doc.destination_branch_id, v_doc.branch_id,
      p_document_id, 'draft', v_doc.document_date,
      'بانتظار الاستلام — تحويل من ' || v_doc.code, auth.uid()
    )
    RETURNING id INTO v_child_id;

    INSERT INTO public.storage_document_items (
      tenant_id, document_id, product_id, quantity, unit_price, unit_weight
    )
    SELECT p_tenant_id, v_child_id, product_id, quantity, unit_price, unit_weight
    FROM public.storage_document_items
    WHERE document_id = p_document_id;
  END IF;

  IF v_doc.document_type = 'discharge' THEN
    UPDATE public.shipments
    SET storage_discharged_at = timezone('utc', now()),
        storage_discharge_branch_id = v_branch
    WHERE id = v_doc.shipment_id AND tenant_id = p_tenant_id;
  END IF;

  UPDATE public.storage_documents
  SET status = 'approved', approved_by = auth.uid(), approved_at = timezone('utc', now())
  WHERE id = p_document_id
  RETURNING * INTO v_doc;

  RETURN v_doc;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_storage_document(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_storage_document(uuid, uuid) TO authenticated;

-- Receive a pending transfer with actual received quantities and record shortage.
CREATE OR REPLACE FUNCTION public.receive_storage_transfer(
  p_tenant_id uuid,
  p_transfer_in_id uuid,
  p_items jsonb,
  p_notes text DEFAULT NULL
)
RETURNS public.storage_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_doc public.storage_documents%ROWTYPE;
  v_source public.storage_documents%ROWTYPE;
  v_item jsonb;
  v_src_item public.storage_document_items%ROWTYPE;
  v_qty numeric;
  v_new_stock numeric;
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;

  SELECT * INTO v_doc FROM public.storage_documents
  WHERE id = p_transfer_in_id AND tenant_id = p_tenant_id AND document_type = 'transfer_in'
  FOR UPDATE;
  IF v_doc.id IS NULL THEN
    RAISE EXCEPTION 'مستند الاستلام غير موجود.';
  END IF;
  IF v_doc.status <> 'draft' THEN
    RAISE EXCEPTION 'تم استلام هذا التحويل من قبل.';
  END IF;
  IF v_doc.branch_id IS NULL THEN
    RAISE EXCEPTION 'فرع الاستلام غير محدد.';
  END IF;

  SELECT * INTO v_source FROM public.storage_documents
  WHERE id = v_doc.source_document_id AND tenant_id = p_tenant_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    SELECT * INTO v_src_item FROM public.storage_document_items
    WHERE document_id = v_doc.source_document_id
      AND product_id = (v_item->>'product_id')::uuid
    LIMIT 1;
    IF v_src_item.id IS NULL THEN
      RAISE EXCEPTION 'المنتج غير موجود في التحويل المرسل.';
    END IF;
    v_qty := coalesce((v_item->>'quantity')::numeric, 0);
    IF v_qty < 0 THEN
      RAISE EXCEPTION 'الكمية لا يمكن أن تكون سالبة.';
    END IF;
    IF v_qty > v_src_item.quantity THEN
      RAISE EXCEPTION 'الكمية المستلمة أكبر من المرسلة.';
    END IF;
    IF v_qty = 0 THEN
      CONTINUE;
    END IF;

    v_new_stock := app_private.storage_apply_branch_delta(
      p_tenant_id, v_src_item.product_id, v_doc.branch_id, v_qty
    );

    INSERT INTO public.storage_movements (
      tenant_id, product_id, document_id, branch_id, movement_type, quantity,
      balance_after, reference_code, notes, created_by
    ) VALUES (
      p_tenant_id, v_src_item.product_id, p_transfer_in_id, v_doc.branch_id,
      'transfer_in', v_qty, v_new_stock, v_doc.code,
      coalesce(nullif(trim(p_notes), ''), 'استلام تحويل من ' || coalesce(v_source.code, '')), auth.uid()
    );
  END LOOP;

  UPDATE public.storage_documents
  SET status = 'approved', approved_by = auth.uid(), approved_at = timezone('utc', now()),
      notes = coalesce(nullif(trim(p_notes), ''), notes)
  WHERE id = p_transfer_in_id
  RETURNING * INTO v_doc;

  RETURN v_doc;
END;
$$;

REVOKE ALL ON FUNCTION public.receive_storage_transfer(uuid, uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.receive_storage_transfer(uuid, uuid, jsonb, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 10. Shipments
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.attach_shipment_storage_lines(uuid, uuid, jsonb);

CREATE OR REPLACE FUNCTION public.attach_shipment_storage_lines(
  p_tenant_id uuid,
  p_shipment_id uuid,
  p_items jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_ship public.shipments%ROWTYPE;
  v_item jsonb;
  v_product public.storage_products%ROWTYPE;
  v_stock numeric;
  v_count integer := 0;
  v_total_qty numeric := 0;
  v_total_weight numeric := 0;
  v_description text;
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;

  SELECT * INTO v_ship FROM public.shipments
  WHERE id = p_shipment_id AND tenant_id = p_tenant_id FOR UPDATE;
  IF v_ship.id IS NULL THEN
    RAISE EXCEPTION 'الشحنة غير موجودة.';
  END IF;
  IF v_ship.operational_status = 'cancelled' THEN
    RAISE EXCEPTION 'لا يمكن سحب منتجات لشحنة ملغاة.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.clients c
    WHERE c.id = v_ship.client_id AND c.tenant_id = p_tenant_id AND c.storage_enabled = true
  ) THEN
    RAISE EXCEPTION 'هذا العميل غير مفعّل للتخزين.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    SELECT * INTO v_product FROM public.storage_products
    WHERE id = (v_item->>'product_id')::uuid
      AND tenant_id = p_tenant_id
      AND client_id = v_ship.client_id
      AND archived_at IS NULL
    FOR UPDATE;
    IF v_product.id IS NULL THEN
      RAISE EXCEPTION 'المنتج غير موجود ضمن منتجات العميل.';
    END IF;
    IF coalesce((v_item->>'quantity')::numeric, 0) <= 0 THEN
      RAISE EXCEPTION 'الكمية يجب أن تكون أكبر من صفر.';
    END IF;

    v_stock := app_private.storage_apply_branch_delta(
      p_tenant_id, v_product.id, v_ship.origin_branch_id, -(v_item->>'quantity')::numeric
    );

    INSERT INTO public.shipment_storage_lines (
      tenant_id, shipment_id, product_id, quantity, unit_price, unit_weight, branch_id, created_by
    ) VALUES (
      p_tenant_id, p_shipment_id, v_product.id,
      (v_item->>'quantity')::numeric, v_product.price, v_product.weight_kg,
      v_ship.origin_branch_id, auth.uid()
    )
    ON CONFLICT (shipment_id, product_id) DO UPDATE
      SET quantity = public.shipment_storage_lines.quantity + EXCLUDED.quantity;

    INSERT INTO public.storage_movements (
      tenant_id, product_id, shipment_id, branch_id, movement_type, quantity,
      balance_after, reference_code, notes, created_by
    ) VALUES (
      p_tenant_id, v_product.id, p_shipment_id, v_ship.origin_branch_id,
      'shipment_out', -(v_item->>'quantity')::numeric, v_stock,
      v_ship.shipment_number, 'صرف منتجات مع شحنة', auth.uid()
    );

    v_total_qty := v_total_qty + (v_item->>'quantity')::numeric;
    v_total_weight := v_total_weight + v_product.weight_kg * (v_item->>'quantity')::numeric;
    v_description := concat_ws('، ', v_description, v_product.name || ' × ' || (v_item->>'quantity')::text);
    v_count := v_count + 1;
  END LOOP;

  -- Auto-fill parcel description, pieces and weight from stored products.
  UPDATE public.shipments
  SET package_description = coalesce(nullif(v_description, ''), package_description),
      pieces_count = greatest(1, ceil(coalesce((
        SELECT sum(l.quantity) FROM public.shipment_storage_lines l WHERE l.shipment_id = p_shipment_id
      ), v_total_qty))::int),
      actual_weight_kg = CASE WHEN v_total_weight > 0 THEN greatest(actual_weight_kg, v_total_weight) ELSE actual_weight_kg END
  WHERE id = p_shipment_id AND tenant_id = p_tenant_id;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.attach_shipment_storage_lines(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_shipment_storage_lines(uuid, uuid, jsonb) TO authenticated;

-- Restore stored quantities automatically when a shipment is cancelled.
CREATE OR REPLACE FUNCTION app_private.restore_shipment_storage_on_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_line public.shipment_storage_lines%ROWTYPE;
  v_new_stock numeric;
  v_branch uuid;
BEGIN
  IF NEW.operational_status <> 'cancelled' OR OLD.operational_status = 'cancelled' THEN
    RETURN NEW;
  END IF;

  FOR v_line IN
    SELECT * FROM public.shipment_storage_lines
    WHERE shipment_id = NEW.id AND tenant_id = NEW.tenant_id AND restored_at IS NULL
    FOR UPDATE
  LOOP
    v_branch := coalesce(v_line.branch_id, NEW.origin_branch_id);
    v_new_stock := app_private.storage_apply_branch_delta(
      NEW.tenant_id, v_line.product_id, v_branch, v_line.quantity
    );

    INSERT INTO public.storage_movements (
      tenant_id, product_id, shipment_id, branch_id, movement_type, quantity,
      balance_after, reference_code, notes, created_by
    ) VALUES (
      NEW.tenant_id, v_line.product_id, NEW.id, v_branch,
      'shipment_cancel_restore', v_line.quantity, v_new_stock,
      NEW.shipment_number, 'استرداد من شحنة ملغاة', auth.uid()
    );

    UPDATE public.shipment_storage_lines
    SET restored_at = timezone('utc', now())
    WHERE id = v_line.id;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS shipments_restore_storage_on_cancel ON public.shipments;
CREATE TRIGGER shipments_restore_storage_on_cancel
  AFTER UPDATE OF operational_status ON public.shipments
  FOR EACH ROW EXECUTE FUNCTION app_private.restore_shipment_storage_on_cancel();

-- Discharge candidates: only storage-backed shipments whose returns are back in
-- the warehouse and not discharged yet.
CREATE OR REPLACE FUNCTION public.list_storage_discharge_candidates(p_tenant_id uuid)
RETURNS TABLE (
  id uuid,
  shipment_number text,
  client_id uuid,
  client_name text,
  operational_status text,
  delivered_pieces_count integer,
  pieces_count integer,
  branch_id uuid
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  SELECT
    s.id, s.shipment_number, s.client_id, c.name, s.operational_status,
    s.delivered_pieces_count, s.pieces_count, s.origin_branch_id
  FROM public.shipments s
  JOIN public.clients c ON c.id = s.client_id
  WHERE s.tenant_id = p_tenant_id
    AND app_private.user_can_access_storage(s.tenant_id, s.client_id)
    AND s.storage_discharged_at IS NULL
    AND EXISTS (SELECT 1 FROM public.shipment_storage_lines l WHERE l.shipment_id = s.id)
    AND (
      s.operational_status = 'return_in_warehouse'
      OR (s.operational_status = 'partially_delivered' AND s.partial_return_custody = 'in_warehouse')
    )
  ORDER BY s.updated_at DESC
  LIMIT 100;
$$;

REVOKE ALL ON FUNCTION public.list_storage_discharge_candidates(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_storage_discharge_candidates(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 11. Stocktaking RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_storage_stocktake(
  p_tenant_id uuid,
  p_branch_id uuid,
  p_client_id uuid DEFAULT NULL,
  p_document_date date DEFAULT current_date,
  p_notes text DEFAULT NULL
)
RETURNS public.storage_stocktakes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.storage_stocktakes%ROWTYPE;
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;
  IF p_branch_id IS NULL THEN
    RAISE EXCEPTION 'اختر الفرع.';
  END IF;

  INSERT INTO public.storage_stocktakes (tenant_id, code, branch_id, client_id, document_date, notes, created_by)
  VALUES (
    p_tenant_id, app_private.next_document_number(p_tenant_id, 'SSK'),
    p_branch_id, p_client_id, coalesce(p_document_date, current_date),
    nullif(trim(p_notes), ''), auth.uid()
  )
  RETURNING * INTO v_row;

  INSERT INTO public.storage_stocktake_items (
    tenant_id, stocktake_id, product_id, book_quantity, actual_quantity, difference, counted
  )
  SELECT
    p_tenant_id, v_row.id, p.id, coalesce(bs.quantity, 0), coalesce(bs.quantity, 0), 0, false
  FROM public.storage_products p
  LEFT JOIN public.storage_branch_stock bs
    ON bs.product_id = p.id AND bs.branch_id = p_branch_id
  WHERE p.tenant_id = p_tenant_id
    AND p.archived_at IS NULL
    AND p.is_active = true
    AND (p_client_id IS NULL OR p.client_id = p_client_id);

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_storage_stocktake(uuid, uuid, uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_storage_stocktake(uuid, uuid, uuid, date, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_storage_stocktake_item(
  p_tenant_id uuid,
  p_stocktake_id uuid,
  p_product_id uuid,
  p_actual_quantity numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_status text;
  v_book numeric;
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;
  SELECT status INTO v_status FROM public.storage_stocktakes
  WHERE id = p_stocktake_id AND tenant_id = p_tenant_id FOR UPDATE;
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'مستند الجرد غير موجود.';
  END IF;
  IF v_status <> 'draft' THEN
    RAISE EXCEPTION 'لا يمكن تعديل جرد معتمد.';
  END IF;
  IF p_actual_quantity < 0 THEN
    RAISE EXCEPTION 'الكمية الفعلية لا يمكن أن تكون سالبة.';
  END IF;

  SELECT book_quantity INTO v_book FROM public.storage_stocktake_items
  WHERE stocktake_id = p_stocktake_id AND product_id = p_product_id
  FOR UPDATE;
  IF v_book IS NULL THEN
    RAISE EXCEPTION 'المنتج غير موجود في الجرد.';
  END IF;

  UPDATE public.storage_stocktake_items
  SET actual_quantity = p_actual_quantity,
      difference = p_actual_quantity - v_book,
      counted = true
  WHERE stocktake_id = p_stocktake_id AND product_id = p_product_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_storage_stocktake_item(uuid, uuid, uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_storage_stocktake_item(uuid, uuid, uuid, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_storage_stocktake(
  p_tenant_id uuid,
  p_stocktake_id uuid
)
RETURNS public.storage_stocktakes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.storage_stocktakes%ROWTYPE;
  v_item public.storage_stocktake_items%ROWTYPE;
  v_new_stock numeric;
  v_diff numeric;
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;

  SELECT * INTO v_row FROM public.storage_stocktakes
  WHERE id = p_stocktake_id AND tenant_id = p_tenant_id FOR UPDATE;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'مستند الجرد غير موجود.';
  END IF;
  IF v_row.status <> 'draft' THEN
    RAISE EXCEPTION 'مستند الجرد ليس مسودة.';
  END IF;

  -- Four-eyes approval: a different user must approve, unless platform admin.
  IF v_row.created_by = auth.uid() AND NOT app_private.current_user_is_platform_admin() THEN
    RAISE EXCEPTION 'اعتماد الجرد يتطلب مراجعة مستخدم آخر (فصل المهام).';
  END IF;

  FOR v_item IN SELECT * FROM public.storage_stocktake_items WHERE stocktake_id = p_stocktake_id LOOP
    IF NOT v_item.counted THEN
      CONTINUE;
    END IF;
    v_diff := v_item.actual_quantity - v_item.book_quantity;
    IF abs(v_diff) < 0.0005 THEN
      CONTINUE;
    END IF;
    v_new_stock := app_private.storage_apply_branch_delta(
      p_tenant_id, v_item.product_id, v_row.branch_id, v_diff
    );
    INSERT INTO public.storage_movements (
      tenant_id, product_id, branch_id, movement_type, quantity, balance_after,
      reference_code, notes, created_by
    ) VALUES (
      p_tenant_id, v_item.product_id, v_row.branch_id, 'stocktake', v_diff, v_new_stock,
      v_row.code, CASE WHEN v_diff > 0 THEN 'تسوية جرد — زيادة' ELSE 'تسوية جرد — عجز' END, auth.uid()
    );
  END LOOP;

  UPDATE public.storage_stocktakes
  SET status = 'approved', approved_by = auth.uid(), approved_at = timezone('utc', now())
  WHERE id = p_stocktake_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_storage_stocktake(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_storage_stocktake(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 12. Pickup receipt into branch stock
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.update_storage_pickup_request_status(uuid, uuid, text, uuid);

CREATE OR REPLACE FUNCTION public.update_storage_pickup_request_status(
  p_tenant_id uuid,
  p_request_id uuid,
  p_status text,
  p_courier_id uuid DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL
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
  v_branch uuid := p_branch_id;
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
    IF v_branch IS NULL THEN
      SELECT b.id INTO v_branch FROM public.branches b
      WHERE b.tenant_id = p_tenant_id ORDER BY b.created_at, b.id LIMIT 1;
    END IF;
    FOR v_item IN SELECT * FROM public.storage_pickup_request_items WHERE request_id = p_request_id LOOP
      v_new_stock := app_private.storage_apply_branch_delta(
        p_tenant_id, v_item.product_id, v_branch, v_item.quantity
      );
      INSERT INTO public.storage_movements (
        tenant_id, product_id, branch_id, movement_type, quantity, balance_after,
        reference_code, notes, created_by
      ) VALUES (
        p_tenant_id, v_item.product_id, v_branch, 'pickup_received', v_item.quantity, v_new_stock,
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

REVOKE ALL ON FUNCTION public.update_storage_pickup_request_status(uuid, uuid, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_storage_pickup_request_status(uuid, uuid, text, uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 13. Client requests: packaging support + staff creation
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_client_request(uuid, text, text, text, text);

CREATE OR REPLACE FUNCTION public.create_client_request(
  p_tenant_id uuid,
  p_request_type text,
  p_beneficiary text,
  p_delivery_method text,
  p_notes text DEFAULT NULL,
  p_client_id uuid DEFAULT NULL,
  p_packaging_mode text DEFAULT NULL,
  p_packaging_material_type text DEFAULT NULL,
  p_packaging_quantity numeric DEFAULT NULL,
  p_packaging_fee numeric DEFAULT 0,
  p_packaging_details jsonb DEFAULT NULL
)
RETURNS public.client_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_client_id uuid;
  v_row public.client_requests%ROWTYPE;
  v_prefix text;
BEGIN
  v_client_id := app_private.user_bound_client_id(p_tenant_id);
  IF v_client_id IS NULL THEN
    IF p_client_id IS NOT NULL AND app_private.user_is_tenant_staff(p_tenant_id) THEN
      v_client_id := p_client_id;
    ELSE
      RAISE EXCEPTION 'هذا الحساب غير مرتبط بعميل.';
    END IF;
  END IF;
  IF p_request_type NOT IN ('settlement', 'return', 'packaging') THEN
    RAISE EXCEPTION 'نوع طلب غير مدعوم.';
  END IF;
  IF p_delivery_method NOT IN ('office', 'courier', 'instapay', 'wallet', 'bank') THEN
    RAISE EXCEPTION 'نوع تسليم غير مدعوم.';
  END IF;
  IF coalesce(trim(p_beneficiary), '') = '' THEN
    RAISE EXCEPTION 'اسم المستفيد إجباري.';
  END IF;
  IF p_request_type = 'packaging' THEN
    IF p_packaging_mode IS NOT NULL AND p_packaging_mode NOT IN ('materials', 'products') THEN
      RAISE EXCEPTION 'نوع طلب التغليف غير مدعوم.';
    END IF;
    IF p_packaging_mode = 'products' AND NOT EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = v_client_id AND c.tenant_id = p_tenant_id AND c.storage_enabled = true
    ) THEN
      RAISE EXCEPTION 'خدمة التخزين غير مفعلة لهذا العميل.';
    END IF;
  END IF;

  v_prefix := CASE p_request_type
    WHEN 'settlement' THEN 'CRS'
    WHEN 'return' THEN 'CRR'
    ELSE 'CRP'
  END;

  INSERT INTO public.client_requests (
    tenant_id, code, client_id, request_type, beneficiary, delivery_method, notes, created_by,
    packaging_mode, packaging_material_type, packaging_quantity, packaging_fee, packaging_details
  ) VALUES (
    p_tenant_id,
    app_private.next_document_number(p_tenant_id, v_prefix),
    v_client_id, p_request_type, trim(p_beneficiary), p_delivery_method,
    nullif(trim(p_notes), ''), auth.uid(),
    p_packaging_mode, nullif(trim(coalesce(p_packaging_material_type, '')), ''),
    p_packaging_quantity, coalesce(p_packaging_fee, 0), p_packaging_details
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.create_client_request(uuid, text, text, text, text, uuid, text, text, numeric, numeric, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_client_request(uuid, text, text, text, text, uuid, text, text, numeric, numeric, jsonb) TO authenticated;

-- Allow staff to set the packaging fee when completing a packaging request.
CREATE OR REPLACE FUNCTION public.set_client_request_packaging_fee(
  p_tenant_id uuid,
  p_request_id uuid,
  p_fee numeric
)
RETURNS public.client_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.client_requests%ROWTYPE;
BEGIN
  IF NOT app_private.user_is_tenant_staff(p_tenant_id) THEN
    RAISE EXCEPTION 'غير مسموح.';
  END IF;
  IF coalesce(p_fee, 0) < 0 THEN
    RAISE EXCEPTION 'رسوم التغليف لا يمكن أن تكون سالبة.';
  END IF;
  UPDATE public.client_requests
  SET packaging_fee = coalesce(p_fee, 0)
  WHERE id = p_request_id AND tenant_id = p_tenant_id AND request_type = 'packaging'
  RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'طلب التغليف غير موجود.';
  END IF;
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.set_client_request_packaging_fee(uuid, uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_client_request_packaging_fee(uuid, uuid, numeric) TO authenticated;

-- ---------------------------------------------------------------------------
-- 14. Receive a pickup request as an approved "receipt" document (single flow)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.receive_storage_pickup_as_receipt(
  p_tenant_id uuid,
  p_request_id uuid,
  p_branch_id uuid
)
RETURNS public.storage_documents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_pickup public.storage_pickup_requests%ROWTYPE;
  v_doc public.storage_documents%ROWTYPE;
  v_item public.storage_pickup_request_items%ROWTYPE;
  v_new_stock numeric;
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;
  SELECT * INTO v_pickup FROM public.storage_pickup_requests
  WHERE id = p_request_id AND tenant_id = p_tenant_id FOR UPDATE;
  IF v_pickup.id IS NULL THEN
    RAISE EXCEPTION 'الطلب غير موجود.';
  END IF;
  IF v_pickup.status = 'received' THEN
    RAISE EXCEPTION 'تم استلام هذا الطلب من قبل.';
  END IF;
  IF v_pickup.status = 'cancelled' THEN
    RAISE EXCEPTION 'الطلب ملغي.';
  END IF;

  INSERT INTO public.storage_documents (
    tenant_id, code, document_type, client_id, branch_id, status, document_date,
    notes, created_by, approved_by, approved_at
  ) VALUES (
    p_tenant_id, app_private.next_document_number(p_tenant_id, 'SRV'),
    'receipt', v_pickup.client_id, p_branch_id, 'approved', current_date,
    'إذن استلام من طلب التقاط ' || v_pickup.code, auth.uid(), auth.uid(), timezone('utc', now())
  ) RETURNING * INTO v_doc;

  FOR v_item IN SELECT * FROM public.storage_pickup_request_items WHERE request_id = p_request_id LOOP
    INSERT INTO public.storage_document_items (
      tenant_id, document_id, product_id, quantity, unit_price, unit_weight
    )
    SELECT p_tenant_id, v_doc.id, v_item.product_id, v_item.quantity, p.price, p.weight_kg
    FROM public.storage_products p WHERE p.id = v_item.product_id;

    v_new_stock := app_private.storage_apply_branch_delta(
      p_tenant_id, v_item.product_id, p_branch_id, v_item.quantity
    );
    INSERT INTO public.storage_movements (
      tenant_id, product_id, document_id, branch_id, movement_type, quantity,
      balance_after, reference_code, notes, created_by
    ) VALUES (
      p_tenant_id, v_item.product_id, v_doc.id, p_branch_id, 'receipt',
      v_item.quantity, v_new_stock, v_doc.code, 'استلام منتجات من طلب التقاط', auth.uid()
    );
  END LOOP;

  UPDATE public.storage_pickup_requests
  SET status = 'received', received_by = auth.uid(), received_at = timezone('utc', now())
  WHERE id = p_request_id;

  RETURN v_doc;
END;
$$;
REVOKE ALL ON FUNCTION public.receive_storage_pickup_as_receipt(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.receive_storage_pickup_as_receipt(uuid, uuid, uuid) TO authenticated;
