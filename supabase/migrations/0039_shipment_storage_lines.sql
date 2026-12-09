-- 0039_shipment_storage_lines.sql
-- Shipment lines taken from the client's stored stock.
-- Attaching lines deducts the quantity once and writes a stock movement.

CREATE TABLE IF NOT EXISTS public.shipment_storage_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  shipment_id uuid NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.storage_products(id) ON DELETE RESTRICT,
  quantity numeric(14, 3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(14, 2) NOT NULL DEFAULT 0,
  unit_weight numeric(12, 3) NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS shipment_storage_lines_shipment_idx
  ON public.shipment_storage_lines (shipment_id);
CREATE UNIQUE INDEX IF NOT EXISTS shipment_storage_lines_uq
  ON public.shipment_storage_lines (shipment_id, product_id);

ALTER TABLE public.shipment_storage_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_storage_lines FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shipment_storage_lines_select ON public.shipment_storage_lines;
CREATE POLICY shipment_storage_lines_select ON public.shipment_storage_lines
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.shipments s
      WHERE s.id = shipment_storage_lines.shipment_id
        AND s.tenant_id = shipment_storage_lines.tenant_id
        AND app_private.user_can_access_storage(s.tenant_id, s.client_id)
    )
  );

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
BEGIN
  IF NOT app_private.user_can_write_storage(p_tenant_id) THEN
    RAISE EXCEPTION 'لا تملك صلاحية إدارة التخزين.';
  END IF;

  SELECT * INTO v_ship FROM public.shipments
  WHERE id = p_shipment_id AND tenant_id = p_tenant_id;
  IF v_ship.id IS NULL THEN
    RAISE EXCEPTION 'الشحنة غير موجودة.';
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
    IF v_product.stock_quantity + 0.0001 < (v_item->>'quantity')::numeric THEN
      RAISE EXCEPTION 'الكمية المتاحة من المنتج % غير كافية.', v_product.code;
    END IF;

    v_stock := v_product.stock_quantity - (v_item->>'quantity')::numeric;
    UPDATE public.storage_products
    SET stock_quantity = v_stock
    WHERE id = v_product.id;

    INSERT INTO public.shipment_storage_lines (
      tenant_id, shipment_id, product_id, quantity, unit_price, unit_weight, created_by
    ) VALUES (
      p_tenant_id, p_shipment_id, v_product.id,
      (v_item->>'quantity')::numeric, v_product.price, v_product.weight_kg, auth.uid()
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

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.attach_shipment_storage_lines(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_shipment_storage_lines(uuid, uuid, jsonb) TO authenticated;
