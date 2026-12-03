-- Close pickup lists as their final shipment is received and seed the auxiliary
-- journals required for routine cash and payroll movements.

CREATE OR REPLACE FUNCTION app_private.sync_pickup_list_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_pickup_list_id uuid;
BEGIN
  IF NEW.pickup_completed_at IS NULL
     OR (TG_OP = 'UPDATE' AND OLD.pickup_completed_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;

  SELECT pli.pickup_list_id
  INTO v_pickup_list_id
  FROM public.pickup_list_items pli
  WHERE pli.tenant_id = NEW.tenant_id
    AND pli.id = NEW.id;

  IF v_pickup_list_id IS NULL THEN
    RETURN NEW;
  END IF;

  PERFORM 1
  FROM public.pickup_lists pl
  WHERE pl.tenant_id = NEW.tenant_id
    AND pl.id = v_pickup_list_id
  FOR UPDATE;

  UPDATE public.pickup_lists pl
  SET status = 'completed'
  WHERE pl.tenant_id = NEW.tenant_id
    AND pl.id = v_pickup_list_id
    AND pl.status = 'approved'
    AND EXISTS (
      SELECT 1
      FROM public.pickup_list_items pli
      WHERE pli.tenant_id = pl.tenant_id
        AND pli.pickup_list_id = pl.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.pickup_list_items pli
      WHERE pli.tenant_id = pl.tenant_id
        AND pli.pickup_list_id = pl.id
        AND pli.pickup_completed_at IS NULL
    );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pickup_list_item_completion_sync ON public.pickup_list_items;
CREATE TRIGGER pickup_list_item_completion_sync
AFTER UPDATE OF pickup_completed_at ON public.pickup_list_items
FOR EACH ROW
EXECUTE FUNCTION app_private.sync_pickup_list_completion();

CREATE OR REPLACE FUNCTION app_private.sync_pickup_completion_from_shipment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
BEGIN
  IF NEW.operational_status NOT IN (
    'picked_up', 'in_warehouse', 'in_transit_branch', 'out_for_delivery',
    'rescheduled', 'partially_delivered', 'delivered', 'delivery_failed',
    'return_to_sender', 'returned'
  ) THEN
    RETURN NEW;
  END IF;

  UPDATE public.pickup_list_items pli
  SET pickup_completed_at = COALESCE(pli.pickup_completed_at, now())
  FROM public.pickup_lists pl
  WHERE pli.tenant_id = NEW.tenant_id
    AND pli.shipment_id = NEW.id
    AND pl.tenant_id = pli.tenant_id
    AND pl.id = pli.pickup_list_id
    AND pl.status = 'approved'
    AND pli.pickup_completed_at IS NULL;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS shipment_pickup_completion_sync ON public.shipments;
CREATE TRIGGER shipment_pickup_completion_sync
AFTER UPDATE OF operational_status ON public.shipments
FOR EACH ROW
WHEN (OLD.operational_status IS DISTINCT FROM NEW.operational_status)
EXECUTE FUNCTION app_private.sync_pickup_completion_from_shipment();

UPDATE public.pickup_list_items pli
SET pickup_completed_at = now()
FROM public.shipments s
JOIN public.pickup_lists pl
  ON pl.tenant_id = s.tenant_id
WHERE s.tenant_id = pli.tenant_id
  AND s.id = pli.shipment_id
  AND pl.tenant_id = pli.tenant_id
  AND pl.id = pli.pickup_list_id
  AND pl.status = 'approved'
  AND s.operational_status IN (
    'picked_up', 'in_warehouse', 'in_transit_branch', 'out_for_delivery',
    'rescheduled', 'partially_delivered', 'delivered', 'delivery_failed',
    'return_to_sender', 'returned'
  )
  AND pli.pickup_completed_at IS NULL;

UPDATE public.pickup_lists pl
SET status = 'completed'
WHERE pl.status = 'approved'
  AND EXISTS (
    SELECT 1
    FROM public.pickup_list_items pli
    WHERE pli.tenant_id = pl.tenant_id
      AND pli.pickup_list_id = pl.id
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.pickup_list_items pli
    WHERE pli.tenant_id = pl.tenant_id
      AND pli.pickup_list_id = pl.id
      AND pli.pickup_completed_at IS NULL
  );

INSERT INTO public.auxiliary_journals
  (tenant_id, code, name, journal_category, is_system)
SELECT tenants.id, journal.code, journal.name, journal.journal_category, true
FROM public.tenants
CROSS JOIN (
  VALUES
    ('JRN-REC', 'يومية القبض', 'cash'),
    ('JRN-PAY', 'يومية المدفوعات', 'cash'),
    ('JRN-SAL', 'يومية المرتبات والأجور', 'general'),
    ('JRN-ADV', 'يومية السلف', 'general'),
    ('JRN-CUS', 'يومية العهد', 'general')
) AS journal(code, name, journal_category)
ON CONFLICT (tenant_id, code) DO NOTHING;
