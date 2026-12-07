-- ============================================================================
-- Migration 0031: Critical workflow, finance, GPS and data-integrity fixes
-- ============================================================================
-- Addresses the operational showstoppers reported after live usage:
--   1. Return lifecycle now passes through return_in_warehouse / out_for_return.
--   2. Courier custody is released when RTH is approved; pickups can be executed.
--   3. Delivery lists are synchronised with manual shipment status changes.
--   4. Courier ledger returns real debit/credit custody entries.
--   5. GPS ping interval is configurable (15..600s), deduplicated and purgeable.
--   6. Cashbox vouchers carry a contra account and post a balanced journal entry.
--   7. Movement types are validated against the list direction.
--   8. Missing unique/composite indexes and OTP storage columns are added.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Helper: Arabic shipment status labels for user-facing exceptions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.shipment_status_label(p_status text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_status
    WHEN 'created' THEN 'تم الإنشاء'
    WHEN 'pickup_scheduled' THEN 'قيد الالتقاط'
    WHEN 'picked_up' THEN 'تم الالتقاط من التاجر'
    WHEN 'in_warehouse' THEN 'بالمخزن'
    WHEN 'in_transit_branch' THEN 'تحويل بين الفروع'
    WHEN 'out_for_delivery' THEN 'جاري التوصيل'
    WHEN 'rescheduled' THEN 'انتظار إعادة التوصيل'
    WHEN 'partially_delivered' THEN 'تسليم جزئي'
    WHEN 'delivered' THEN 'تم التسليم'
    WHEN 'delivery_failed' THEN 'تعذر التسليم'
    WHEN 'return_to_sender' THEN 'قيد الإرجاع للراسل'
    WHEN 'return_in_warehouse' THEN 'مرتجع بالمخزن'
    WHEN 'out_for_return' THEN 'خارج لتسليم المرتجع للتاجر'
    WHEN 'returned' THEN 'تم تسليم المرتجع للتاجر'
    WHEN 'cancelled' THEN 'ملغاة'
    ELSE COALESCE(p_status, 'غير محددة')
  END;
$$;

GRANT EXECUTE ON FUNCTION app_private.shipment_status_label(text) TO authenticated, anon;

-- ----------------------------------------------------------------------------
-- 1. Shipment operational statuses: add return_in_warehouse and out_for_return
-- ----------------------------------------------------------------------------
ALTER TABLE public.shipments
  DROP CONSTRAINT IF EXISTS shipments_operational_status_check;

ALTER TABLE public.shipments
  ADD CONSTRAINT shipments_operational_status_check CHECK (
    operational_status IN (
      'created', 'pickup_scheduled', 'picked_up', 'in_warehouse',
      'in_transit_branch', 'out_for_delivery', 'rescheduled',
      'partially_delivered', 'delivered', 'delivery_failed',
      'return_to_sender', 'return_in_warehouse', 'out_for_return',
      'returned', 'cancelled'
    )
  );

-- ----------------------------------------------------------------------------
-- 2. GPS: configurable cadence, deduplication and retention
-- ----------------------------------------------------------------------------
ALTER TABLE public.tenant_settings
  ALTER COLUMN gps_ping_interval_seconds SET DEFAULT 30;

ALTER TABLE public.tenant_settings
  DROP CONSTRAINT IF EXISTS tenant_settings_gps_ping_interval_seconds_check;

UPDATE public.tenant_settings
SET gps_ping_interval_seconds = 30
WHERE gps_ping_interval_seconds IS NULL
   OR gps_ping_interval_seconds < 15
   OR gps_ping_interval_seconds > 600;

ALTER TABLE public.tenant_settings
  ADD CONSTRAINT tenant_settings_gps_ping_interval_seconds_check
  CHECK (gps_ping_interval_seconds BETWEEN 15 AND 600);

CREATE OR REPLACE FUNCTION public.update_tenant_maps_settings(
  p_tenant_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_retention integer;
  v_interval integer;
  v_require_gps boolean;
  v_row public.tenant_settings%ROWTYPE;
BEGIN
  IF NOT app_private.user_is_tenant_admin(p_tenant_id) THEN
    RAISE EXCEPTION 'تعديل سياسة الخرائط وتتبع المواقع مقتصر على إدارة الشركة.';
  END IF;

  SELECT * INTO v_row FROM public.tenant_settings WHERE tenant_id = p_tenant_id;
  v_retention := COALESCE((p_payload->>'location_retention_days')::integer, COALESCE(v_row.location_retention_days, 90));
  v_interval := COALESCE((p_payload->>'gps_ping_interval_seconds')::integer, COALESCE(v_row.gps_ping_interval_seconds, 30));
  v_require_gps := COALESCE((p_payload->>'require_gps_on_delivery')::boolean, COALESCE(v_row.require_gps_on_delivery, false));

  IF v_retention < 7 OR v_retention > 365 THEN
    RAISE EXCEPTION 'مدة الاحتفاظ بمواقع GPS يجب أن تكون بين 7 و 365 يومًا.';
  END IF;

  IF v_interval < 15 OR v_interval > 600 THEN
    RAISE EXCEPTION 'فاصل تحديث الموقع يجب أن يكون بين 15 و 600 ثانية.';
  END IF;

  UPDATE public.tenant_settings
  SET location_retention_days = v_retention,
      gps_ping_interval_seconds = v_interval,
      require_gps_on_delivery = v_require_gps,
      updated_at = now()
  WHERE tenant_id = p_tenant_id
  RETURNING * INTO v_row;

  INSERT INTO audit.audit_logs (
    tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source
  )
  VALUES (
    p_tenant_id, auth.uid(), 'tenant_maps_settings_updated', 'tenant_settings', p_tenant_id,
    jsonb_build_object(
      'location_retention_days', v_row.location_retention_days,
      'gps_ping_interval_seconds', v_row.gps_ping_interval_seconds,
      'require_gps_on_delivery', v_row.require_gps_on_delivery
    ),
    'server'
  );

  RETURN jsonb_build_object(
    'tenant_id', p_tenant_id,
    'location_retention_days', v_row.location_retention_days,
    'gps_ping_interval_seconds', v_row.gps_ping_interval_seconds,
    'require_gps_on_delivery', v_row.require_gps_on_delivery
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_tenant_maps_settings(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_tenant_maps_settings(uuid, jsonb) TO authenticated;

-- Wrapper that drops repeated stationary pings (less than 20 metre movement).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'record_courier_location_event'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'record_courier_location_event_internal'
  ) THEN
    ALTER FUNCTION public.record_courier_location_event(uuid, jsonb)
      RENAME TO record_courier_location_event_internal;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.record_courier_location_event_internal(uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_courier_location_event(
  p_tenant_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_event_type text := COALESCE(NULLIF(trim(p_payload->>'event_type'), ''), 'ping');
  v_courier_id uuid;
  v_lat numeric(9, 6) := NULLIF(trim(COALESCE(p_payload->>'lat', '')), '')::numeric(9, 6);
  v_lng numeric(9, 6) := NULLIF(trim(COALESCE(p_payload->>'lng', '')), '')::numeric(9, 6);
  v_last public.courier_location_events%ROWTYPE;
  v_distance_km numeric;
BEGIN
  IF NOT app_private.user_belongs_to_tenant(p_tenant_id) THEN
    RAISE EXCEPTION 'غير مصرح بالوصول إلى هذه الشركة.';
  END IF;

  IF v_event_type = 'ping' THEN
    v_courier_id := COALESCE(
      app_private.user_get_bound_courier_id(p_tenant_id),
      NULLIF(trim(COALESCE(p_payload->>'courier_id', '')), '')::uuid
    );

    IF v_courier_id IS NOT NULL AND v_lat IS NOT NULL AND v_lng IS NOT NULL THEN
      SELECT * INTO v_last
      FROM public.courier_location_events e
      WHERE e.tenant_id = p_tenant_id
        AND e.courier_id = v_courier_id
        AND e.event_type IN ('ping', 'shift_start')
      ORDER BY e.recorded_at DESC
      LIMIT 1;

      IF v_last.id IS NOT NULL AND v_last.recorded_at > now() - interval '30 minutes' THEN
        v_distance_km := 111.32 * sqrt(
          power(v_lat - v_last.lat, 2) +
          power((v_lng - v_last.lng) * cos(radians(v_lat)), 2)
        );

        IF v_distance_km < 0.02 THEN
          RETURN jsonb_build_object(
            'id', v_last.id,
            'tenant_id', v_last.tenant_id,
            'courier_id', v_last.courier_id,
            'device_id', v_last.device_id,
            'shipment_id', v_last.shipment_id,
            'delivery_list_id', v_last.delivery_list_id,
            'event_type', v_last.event_type,
            'lat', v_last.lat,
            'lng', v_last.lng,
            'accuracy_meters', v_last.accuracy_meters,
            'source', v_last.source,
            'recorded_at', v_last.recorded_at,
            'deduplicated', true
          );
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN public.record_courier_location_event_internal(p_tenant_id, p_payload);
END;
$$;

REVOKE ALL ON FUNCTION public.record_courier_location_event(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_courier_location_event(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.purge_expired_courier_location_events(
  p_tenant_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF p_tenant_id IS NULL THEN
    IF NOT app_private.current_user_is_platform_admin() THEN
      RAISE EXCEPTION 'تنظيف مواقع GPS لكل الشركات مقتصر على إدارة المنصة.';
    END IF;
  ELSIF NOT (
    app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.current_user_is_platform_admin()
  ) THEN
    RAISE EXCEPTION 'تنظيف مواقع GPS مقتصر على إدارة الشركة.';
  END IF;

  DELETE FROM public.courier_location_events e
  USING public.tenant_settings ts
  WHERE e.tenant_id = ts.tenant_id
    AND (p_tenant_id IS NULL OR e.tenant_id = p_tenant_id)
    AND (
      (e.expires_at IS NOT NULL AND e.expires_at < now())
      OR e.recorded_at < now() - make_interval(days => COALESCE(ts.location_retention_days, 90))
    );

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_courier_location_events(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purge_expired_courier_location_events(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Return manifests: real custody lifecycle (RTH -> return_in_warehouse,
--    RTD -> out_for_return, RTN -> returned) and courier custody release
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_return_manifest(
  p_tenant_id uuid,
  p_manifest_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_manifest public.return_manifests%ROWTYPE;
  v_item_count integer;
  v_actor_name text;
  v_rec record;
  v_next_status text;
  v_next_partial text;
  v_next_exchange text;
  v_event_code text;
BEGIN
  SELECT * INTO v_manifest
  FROM public.return_manifests
  WHERE tenant_id = p_tenant_id AND id = p_manifest_id
  FOR UPDATE;

  IF v_manifest.id IS NULL THEN
    RAISE EXCEPTION 'قائمة المرتجع غير موجودة.';
  END IF;

  IF v_manifest.status <> 'draft' THEN
    RAISE EXCEPTION 'قائمة المرتجع معتمدة أو ملغاة بالفعل.';
  END IF;

  IF NOT (
    app_private.current_user_is_platform_super_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'operations.pickup.approve', v_manifest.branch_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'operations.delivery.execute', v_manifest.branch_id)
  ) THEN
    RAISE EXCEPTION 'Forbidden: branch return manifest permission required';
  END IF;

  SELECT count(*) INTO v_item_count
  FROM public.return_manifest_items
  WHERE tenant_id = p_tenant_id AND return_manifest_id = v_manifest.id;

  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'لا يمكن اعتماد قائمة مرتجع فارغة. أضف شحنة واحدة على الأقل.';
  END IF;

  SELECT COALESCE(display_name, 'مستخدم النظام') INTO v_actor_name
  FROM public.profiles WHERE id = auth.uid();

  PERFORM set_config('app_private.allow_shipment_mutation', 'on', true);

  FOR v_rec IN
    SELECT s.*, rmi.id AS item_id
    FROM public.return_manifest_items rmi
    JOIN public.shipments s ON s.tenant_id = rmi.tenant_id AND s.id = rmi.shipment_id
    WHERE rmi.tenant_id = p_tenant_id AND rmi.return_manifest_id = v_manifest.id
    FOR UPDATE OF s
  LOOP
    v_next_status := v_rec.operational_status;
    v_next_partial := v_rec.partial_return_custody;
    v_next_exchange := v_rec.exchange_status;

    IF v_manifest.manifest_type = 'courier_return_inbound' THEN
      v_event_code := 'return.courier_inbound_received';

      -- A PTP exchange return keeps the delivered status of the original parcel.
      IF v_rec.operational_status = 'delivered' THEN
        v_next_status := 'delivered';
      ELSE
        v_next_status := 'return_in_warehouse';
      END IF;

      IF v_rec.partial_return_custody = 'with_courier' THEN
        v_next_partial := 'in_warehouse';
      END IF;
      IF v_rec.exchange_status = 'with_courier' THEN
        v_next_exchange := 'in_warehouse';
        UPDATE public.shipment_relations
        SET custody_status = 'in_warehouse'
        WHERE tenant_id = p_tenant_id AND shipment_id = v_rec.id AND relation_type = 'ptp_exchange_return';
      END IF;

      UPDATE public.shipments
      SET operational_status = v_next_status,
          current_branch_id = v_manifest.branch_id,
          assigned_courier_id = NULL,
          partial_return_custody = v_next_partial,
          exchange_status = v_next_exchange,
          returned_pieces_count = GREATEST(
            returned_pieces_count,
            CASE WHEN pieces_count > delivered_pieces_count THEN pieces_count - delivered_pieces_count ELSE 0 END
          ),
          movement_type_id = COALESCE(v_manifest.movement_type_id, movement_type_id),
          updated_by = auth.uid()
      WHERE id = v_rec.id AND tenant_id = p_tenant_id;

    ELSIF v_manifest.manifest_type = 'client_return_dispatch' THEN
      v_event_code := 'return.client_dispatch_assigned';

      IF v_rec.operational_status IN ('in_warehouse', 'delivery_failed', 'return_to_sender', 'return_in_warehouse') THEN
        v_next_status := 'out_for_return';
      END IF;

      UPDATE public.shipments
      SET operational_status = v_next_status,
          current_branch_id = v_manifest.branch_id,
          assigned_courier_id = v_manifest.courier_id,
          movement_type_id = COALESCE(v_manifest.movement_type_id, movement_type_id),
          updated_by = auth.uid()
      WHERE id = v_rec.id AND tenant_id = p_tenant_id;

    ELSE
      -- client_return_handover (RTN-*) -> final handover to the merchant/client
      v_event_code := 'return.handed_over_to_client';

      IF v_rec.operational_status IN ('return_to_sender', 'return_in_warehouse', 'out_for_return', 'delivery_failed', 'in_warehouse') THEN
        v_next_status := 'returned';
      END IF;
      IF v_rec.partial_return_custody IN ('with_courier', 'in_warehouse') THEN
        v_next_partial := 'returned_to_client';
      END IF;
      IF v_rec.exchange_status IN ('with_courier', 'in_warehouse') THEN
        v_next_exchange := 'returned_to_client';
        UPDATE public.shipment_relations
        SET custody_status = 'returned_to_client'
        WHERE tenant_id = p_tenant_id AND shipment_id = v_rec.id AND relation_type = 'ptp_exchange_return';
      END IF;

      UPDATE public.shipments
      SET operational_status = v_next_status,
          partial_return_custody = v_next_partial,
          exchange_status = v_next_exchange,
          returned_at = COALESCE(returned_at, now()),
          movement_type_id = COALESCE(v_manifest.movement_type_id, movement_type_id),
          updated_by = auth.uid()
      WHERE id = v_rec.id AND tenant_id = p_tenant_id;
    END IF;

    UPDATE public.return_manifest_items
    SET handover_status = 'completed',
        completed_at = now(),
        completed_by = auth.uid()
    WHERE id = v_rec.item_id AND tenant_id = p_tenant_id;

    INSERT INTO public.shipment_status_events (
      tenant_id, shipment_id, event_code, from_status, to_status,
      branch_id, courier_id, movement_type_id, list_type, list_code,
      return_type, fees_snapshot, notes, actor_user_id, actor_display_name
    )
    VALUES (
      p_tenant_id, v_rec.id, v_event_code, v_rec.operational_status, v_next_status,
      v_manifest.branch_id, COALESCE(v_manifest.courier_id, v_rec.assigned_courier_id),
      v_manifest.movement_type_id, v_manifest.manifest_type, v_manifest.manifest_code,
      NULLIF(v_rec.return_liability, 'none'),
      v_rec.total_shipping_fee,
      COALESCE(v_manifest.notes, 'حركة مرتجع عبر القائمة ' || v_manifest.manifest_code),
      auth.uid(), v_actor_name
    );
  END LOOP;

  PERFORM set_config('app_private.allow_shipment_mutation', 'off', true);

  UPDATE public.return_manifests
  SET status = 'approved',
      approved_at = now(),
      approved_by = auth.uid(),
      updated_by = auth.uid()
  WHERE id = v_manifest.id AND tenant_id = p_tenant_id;

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source)
  VALUES (
    p_tenant_id, auth.uid(), 'return_manifest.approved', 'return_manifests', v_manifest.id,
    jsonb_build_object('manifest_code', v_manifest.manifest_code, 'manifest_type', v_manifest.manifest_type, 'shipments_count', v_item_count),
    'rpc'
  );

  RETURN jsonb_build_object(
    'id', v_manifest.id,
    'manifest_code', v_manifest.manifest_code,
    'manifest_type', v_manifest.manifest_type,
    'status', 'approved',
    'shipments_count', v_item_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_return_manifest(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_return_manifest(uuid, uuid) TO authenticated;

-- Existing manifests approved before this migration: release courier custody and
-- move the shipments to the new warehouse state.
DO $$
BEGIN
  PERFORM set_config('app_private.allow_shipment_mutation', 'on', true);
END;
$$;

UPDATE public.shipments s
SET operational_status = 'return_in_warehouse',
    assigned_courier_id = NULL,
    updated_by = COALESCE(s.updated_by, auth.uid())
FROM public.return_manifest_items rmi
JOIN public.return_manifests rm
  ON rm.tenant_id = rmi.tenant_id AND rm.id = rmi.return_manifest_id
WHERE s.tenant_id = rmi.tenant_id
  AND s.id = rmi.shipment_id
  AND rm.manifest_type = 'courier_return_inbound'
  AND rm.status = 'approved'
  AND s.operational_status = 'return_to_sender';

DO $$
BEGIN
  PERFORM set_config('app_private.allow_shipment_mutation', 'off', true);
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Courier task feed: exclude warehouse returns, include out_for_return and
--    sender/recipient geo labels.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_courier_my_tasks_internal(
  p_tenant_id uuid,
  p_courier_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_courier public.couriers%ROWTYPE;
  v_pickups jsonb;
  v_deliveries jsonb;
  v_shipments jsonb;
BEGIN
  IF p_courier_id IS NULL THEN
    RETURN jsonb_build_object(
      'courier', NULL,
      'pickup_lists', '[]'::jsonb,
      'delivery_lists', '[]'::jsonb,
      'shipments', '[]'::jsonb
    );
  END IF;

  SELECT * INTO v_courier
  FROM public.couriers
  WHERE tenant_id = p_tenant_id AND id = p_courier_id AND archived_at IS NULL;

  SELECT COALESCE(jsonb_agg(row_to_json(pl_q)), '[]'::jsonb)
  INTO v_pickups
  FROM (
    SELECT pl.id, pl.list_code, pl.list_date, pl.branch_id, pl.status, pl.notes,
      (SELECT count(*) FROM public.pickup_list_items pli WHERE pli.pickup_list_id = pl.id) AS shipments_count
    FROM public.pickup_lists pl
    WHERE pl.tenant_id = p_tenant_id
      AND pl.courier_id = p_courier_id
      AND pl.status IN ('approved', 'completed')
    ORDER BY pl.created_at DESC
    LIMIT 25
  ) pl_q;

  SELECT COALESCE(jsonb_agg(row_to_json(dl_q)), '[]'::jsonb)
  INTO v_deliveries
  FROM (
    SELECT dl.id, dl.list_code, dl.list_type, dl.list_date, dl.branch_id, dl.status, dl.notes,
      (SELECT count(*) FROM public.delivery_list_items dli WHERE dli.delivery_list_id = dl.id) AS shipments_count,
      (SELECT count(*) FROM public.delivery_list_items dli WHERE dli.delivery_list_id = dl.id AND dli.execution_outcome = 'pending') AS pending_count
    FROM public.delivery_lists dl
    WHERE dl.tenant_id = p_tenant_id
      AND dl.courier_id = p_courier_id
      AND dl.status IN ('approved', 'closed')
    ORDER BY dl.created_at DESC
    LIMIT 25
  ) dl_q;

  SELECT COALESCE(jsonb_agg(row_to_json(s_q)), '[]'::jsonb)
  INTO v_shipments
  FROM (
    SELECT
      s.*,
      c.name AS client_name,
      sp_snd.name AS sender_name,
      sp_snd.mobile AS sender_mobile,
      sp_snd.address_line AS sender_address,
      g_snd.name AS sender_governorate_name,
      r_snd.name AS sender_region_name,
      sp_rec.name AS recipient_name,
      sp_rec.mobile AS recipient_mobile,
      sp_rec.address_line AS recipient_address,
      g_rec.name AS recipient_governorate_name,
      r_rec.name AS recipient_region_name
    FROM public.shipments s
    LEFT JOIN public.clients c ON c.id = s.client_id AND c.tenant_id = s.tenant_id
    LEFT JOIN public.shipment_parties sp_snd
      ON sp_snd.shipment_id = s.id AND sp_snd.tenant_id = s.tenant_id AND sp_snd.party_type = 'sender'
    LEFT JOIN public.shipment_parties sp_rec
      ON sp_rec.shipment_id = s.id AND sp_rec.tenant_id = s.tenant_id AND sp_rec.party_type = 'recipient'
    LEFT JOIN public.governorates g_snd ON g_snd.id = sp_snd.governorate_id
    LEFT JOIN public.regions r_snd ON r_snd.id = sp_snd.region_id
    LEFT JOIN public.governorates g_rec ON g_rec.id = sp_rec.governorate_id
    LEFT JOIN public.regions r_rec ON r_rec.id = sp_rec.region_id
    WHERE s.tenant_id = p_tenant_id
      AND s.assigned_courier_id = p_courier_id
      AND s.operational_status IN (
        'pickup_scheduled', 'picked_up', 'out_for_delivery', 'rescheduled',
        'delivery_failed', 'partially_delivered', 'return_to_sender',
        'out_for_return', 'delivered'
      )
    ORDER BY
      CASE s.operational_status
        WHEN 'out_for_delivery' THEN 1
        WHEN 'pickup_scheduled' THEN 2
        WHEN 'rescheduled' THEN 3
        WHEN 'return_to_sender' THEN 4
        WHEN 'out_for_return' THEN 5
        ELSE 6
      END,
      s.updated_at DESC
    LIMIT 150
  ) s_q;

  RETURN jsonb_build_object(
    'courier', CASE WHEN v_courier.id IS NOT NULL THEN jsonb_build_object(
      'id', v_courier.id,
      'code', v_courier.code,
      'name', v_courier.name,
      'branch_id', v_courier.branch_id,
      'mobile', v_courier.mobile
    ) ELSE NULL END,
    'pickup_lists', v_pickups,
    'delivery_lists', v_deliveries,
    'shipments', v_shipments
  );
END;
$$;

REVOKE ALL ON FUNCTION public.list_courier_my_tasks_internal(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Courier pickup execution (confirm collected from merchant / failed)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_courier_pickup_result(
  p_tenant_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_shipment_id uuid := NULLIF(trim(COALESCE(p_payload->>'shipment_id', '')), '')::uuid;
  v_outcome text := COALESCE(NULLIF(trim(p_payload->>'outcome'), ''), 'picked_up');
  v_exception_reason_id uuid := NULLIF(trim(COALESCE(p_payload->>'exception_reason_id', '')), '')::uuid;
  v_notes text := NULLIF(trim(COALESCE(p_payload->>'notes', '')), '');
  v_bound_courier uuid;
  v_shp public.shipments%ROWTYPE;
  v_reason_name text;
  v_actor_name text;
BEGIN
  IF v_shipment_id IS NULL THEN
    RAISE EXCEPTION 'يجب تحديد الشحنة لتسجيل نتيجة الالتقاط.';
  END IF;

  IF v_outcome NOT IN ('picked_up', 'pickup_failed') THEN
    RAISE EXCEPTION 'نتيجة الالتقاط غير صالحة.';
  END IF;

  SELECT * INTO v_shp
  FROM public.shipments
  WHERE id = v_shipment_id AND tenant_id = p_tenant_id
  FOR UPDATE;

  IF v_shp.id IS NULL THEN
    RAISE EXCEPTION 'الشحنة غير موجودة.';
  END IF;

  v_bound_courier := app_private.user_get_bound_courier_id(p_tenant_id);

  IF NOT (
    app_private.current_user_is_platform_super_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'operations.pickup.approve', v_shp.current_branch_id)
    OR (v_bound_courier IS NOT NULL AND v_shp.assigned_courier_id = v_bound_courier)
  ) THEN
    RAISE EXCEPTION 'Forbidden: لا تملك صلاحية تسجيل التقاط هذه الشحنة أو أنها غير مسندة لك.';
  END IF;

  IF v_shp.operational_status NOT IN ('created', 'pickup_scheduled') THEN
    RAISE EXCEPTION 'لا يمكن تسجيل التقاط الشحنة (%) في حالتها الحالية (%).',
      v_shp.shipment_number, app_private.shipment_status_label(v_shp.operational_status);
  END IF;

  IF v_outcome = 'pickup_failed' AND v_exception_reason_id IS NULL AND char_length(COALESCE(v_notes, '')) < 3 THEN
    RAISE EXCEPTION 'يجب تحديد سبب تعذر الالتقاط أو كتابة ملاحظة توضيحية.';
  END IF;

  IF v_exception_reason_id IS NOT NULL THEN
    SELECT name INTO v_reason_name
    FROM public.delivery_exception_reasons
    WHERE tenant_id = p_tenant_id AND id = v_exception_reason_id;
  END IF;

  SELECT COALESCE(display_name, 'مستخدم النظام') INTO v_actor_name
  FROM public.profiles WHERE id = auth.uid();

  PERFORM set_config('app_private.allow_shipment_mutation', 'on', true);

  IF v_outcome = 'picked_up' THEN
    UPDATE public.shipments
    SET operational_status = 'picked_up',
        is_created_confirmed = true,
        updated_by = auth.uid()
    WHERE id = v_shp.id AND tenant_id = p_tenant_id;
  ELSE
    UPDATE public.shipments
    SET operational_status = 'pickup_scheduled',
        last_exception_reason_id = v_exception_reason_id,
        updated_by = auth.uid()
    WHERE id = v_shp.id AND tenant_id = p_tenant_id;
  END IF;

  PERFORM set_config('app_private.allow_shipment_mutation', 'off', true);

  INSERT INTO public.shipment_status_events (
    tenant_id, shipment_id, event_code, from_status, to_status,
    branch_id, courier_id, exception_reason_id, list_type, notes,
    actor_user_id, actor_display_name
  )
  VALUES (
    p_tenant_id, v_shp.id,
    CASE WHEN v_outcome = 'picked_up' THEN 'pickup.courier_collected' ELSE 'pickup.courier_failed' END,
    v_shp.operational_status,
    CASE WHEN v_outcome = 'picked_up' THEN 'picked_up' ELSE 'pickup_scheduled' END,
    v_shp.current_branch_id, v_shp.assigned_courier_id, v_exception_reason_id,
    'courier_portal',
    COALESCE(v_notes, v_reason_name, 'تسجيل نتيجة الالتقاط من بوابة المندوب'),
    auth.uid(), v_actor_name
  );

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source)
  VALUES (
    p_tenant_id, auth.uid(), 'pickup.result_recorded', 'shipments', v_shp.id,
    jsonb_build_object('outcome', v_outcome, 'exception_reason_id', v_exception_reason_id, 'notes', v_notes),
    'rpc'
  );

  RETURN jsonb_build_object(
    'shipment_id', v_shp.id,
    'from_status', v_shp.operational_status,
    'to_status', CASE WHEN v_outcome = 'picked_up' THEN 'picked_up' ELSE 'pickup_scheduled' END,
    'outcome', v_outcome
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_courier_pickup_result(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_courier_pickup_result(uuid, jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Delivery execution guards (PDP type, courier return authority, return fee)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'record_delivery_execution'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'record_delivery_execution_internal'
  ) THEN
    ALTER FUNCTION public.record_delivery_execution(uuid, jsonb)
      RENAME TO record_delivery_execution_internal;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.record_delivery_execution_internal(uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_delivery_execution(
  p_tenant_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_shipment_id uuid := NULLIF(trim(COALESCE(p_payload->>'shipment_id', '')), '')::uuid;
  v_outcome text := NULLIF(trim(COALESCE(p_payload->>'outcome', '')), '');
  v_return_collected numeric(12,2) := COALESCE(NULLIF(p_payload->>'return_collected_amount', '')::numeric, 0);
  v_safe_payload jsonb := p_payload;
  v_shp public.shipments%ROWTYPE;
  v_bound_courier uuid;
  v_max_attempts integer := 3;
  v_next_attempt integer;
BEGIN
  IF v_shipment_id IS NULL THEN
    RAISE EXCEPTION 'يجب تحديد الشحنة لتسجيل نتيجة التوصيل.';
  END IF;

  SELECT * INTO v_shp
  FROM public.shipments
  WHERE id = v_shipment_id AND tenant_id = p_tenant_id;

  IF v_shp.id IS NULL THEN
    RAISE EXCEPTION 'الشحنة غير موجودة.';
  END IF;

  IF v_shp.operational_status NOT IN ('out_for_delivery', 'rescheduled', 'delivery_failed', 'in_warehouse', 'picked_up') THEN
    RAISE EXCEPTION 'لا يمكن تسجيل نتيجة التوصيل للشحنة (%) في حالتها الحالية (%).',
      v_shp.shipment_number, app_private.shipment_status_label(v_shp.operational_status);
  END IF;

  IF v_outcome = 'partially_delivered' AND v_shp.shipment_type_code <> 'PDP' THEN
    RAISE EXCEPTION 'التسليم الجزئي مسموح فقط لشحنات نوع تسليم جزء من الطرد (PDP)، وهذه الشحنة نوعها %.',
      v_shp.shipment_type_code;
  END IF;

  v_next_attempt := COALESCE(v_shp.delivery_attempts_count, 0) + 1;
  SELECT COALESCE(max_delivery_attempts, 3) INTO v_max_attempts
  FROM public.tenant_settings WHERE tenant_id = p_tenant_id;
  v_max_attempts := COALESCE(v_max_attempts, 3);

  v_bound_courier := app_private.user_get_bound_courier_id(p_tenant_id);

  -- Couriers cannot force a return before exhausting the configured attempts.
  IF v_outcome = 'return_to_sender'
     AND v_bound_courier IS NOT NULL
     AND v_next_attempt < v_max_attempts THEN
    RAISE EXCEPTION 'تحويل الشحنة للمرتجع من المندوب متاح فقط بعد استنفاد محاولات التوصيل (%/%). سجّل تعذر التسليم أولًا أو اطلب اعتماد المشرف.',
      v_next_attempt - 1, v_max_attempts;
  END IF;

  -- The recipient can only be asked for the configured return fee, never the
  -- full original shipping fee.
  IF v_outcome = 'return_to_sender' AND v_return_collected > 0 THEN
    IF v_return_collected > COALESCE(v_shp.return_fee, 0) + 0.009 THEN
      RAISE EXCEPTION 'المبلغ المحصل من المستلم عند رفض الشحنة (%) يتجاوز رسوم الإرجاع المحددة (%) ج.م.',
        round(v_return_collected, 2), round(COALESCE(v_shp.return_fee, 0), 2);
    END IF;
  END IF;

  IF v_outcome = 'return_to_sender'
     AND COALESCE(p_payload->>'return_type_code', '') = 'recipient_paid_fee'
     AND v_return_collected <= 0
     AND COALESCE(v_shp.return_fee, 0) > 0 THEN
    v_safe_payload := jsonb_set(v_safe_payload, '{return_collected_amount}', to_jsonb(COALESCE(v_shp.return_fee, 0)));
  END IF;

  RETURN public.record_delivery_execution_internal(p_tenant_id, v_safe_payload);
END;
$$;

REVOKE ALL ON FUNCTION public.record_delivery_execution(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_delivery_execution(uuid, jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Keep delivery lists in sync with any shipment status change (manual or RPC)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.sync_delivery_list_items_from_shipment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_outcome text;
BEGIN
  IF NEW.operational_status IS NOT DISTINCT FROM OLD.operational_status THEN
    RETURN NEW;
  END IF;

  v_outcome := CASE NEW.operational_status
    WHEN 'delivered' THEN 'delivered'
    WHEN 'partially_delivered' THEN 'partially_delivered'
    WHEN 'rescheduled' THEN 'rescheduled'
    WHEN 'delivery_failed' THEN 'delivery_failed'
    WHEN 'return_to_sender' THEN 'return_to_sender'
    ELSE NULL
  END;

  IF v_outcome IS NULL THEN
    RETURN NEW;
  END IF;

  UPDATE public.delivery_list_items dli
  SET execution_outcome = v_outcome,
      executed_at = COALESCE(dli.executed_at, now()),
      executed_by = COALESCE(dli.executed_by, auth.uid())
  FROM public.delivery_lists dl
  WHERE dli.tenant_id = NEW.tenant_id
    AND dli.shipment_id = NEW.id
    AND dl.tenant_id = dli.tenant_id
    AND dl.id = dli.delivery_list_id
    AND dl.status IN ('approved', 'closed')
    AND dli.execution_outcome = 'pending';

  UPDATE public.delivery_lists dl
  SET status = 'closed',
      closed_at = COALESCE(dl.closed_at, now()),
      updated_by = COALESCE(dl.updated_by, auth.uid())
  WHERE dl.tenant_id = NEW.tenant_id
    AND dl.status = 'approved'
    AND EXISTS (
      SELECT 1 FROM public.delivery_list_items dli
      WHERE dli.tenant_id = dl.tenant_id AND dli.delivery_list_id = dl.id AND dli.shipment_id = NEW.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_list_items dli
      WHERE dli.tenant_id = dl.tenant_id AND dli.delivery_list_id = dl.id AND dli.execution_outcome = 'pending'
    );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS shipment_delivery_list_sync ON public.shipments;
CREATE TRIGGER shipment_delivery_list_sync
AFTER UPDATE OF operational_status ON public.shipments
FOR EACH ROW
WHEN (OLD.operational_status IS DISTINCT FROM NEW.operational_status)
EXECUTE FUNCTION app_private.sync_delivery_list_items_from_shipment();

-- Repair lists left open by the historical divergence (DLV-000002 case).
UPDATE public.delivery_lists dl
SET status = 'closed',
    closed_at = COALESCE(dl.closed_at, now())
WHERE dl.status = 'approved'
  AND EXISTS (SELECT 1 FROM public.delivery_list_items dli WHERE dli.delivery_list_id = dl.id AND dli.tenant_id = dl.tenant_id)
  AND NOT EXISTS (
    SELECT 1 FROM public.delivery_list_items dli
    WHERE dli.delivery_list_id = dl.id AND dli.tenant_id = dl.tenant_id AND dli.execution_outcome = 'pending'
  );

UPDATE public.delivery_list_items dli
SET execution_outcome = CASE s.operational_status
      WHEN 'delivered' THEN 'delivered'
      WHEN 'partially_delivered' THEN 'partially_delivered'
      WHEN 'delivery_failed' THEN 'delivery_failed'
      WHEN 'rescheduled' THEN 'rescheduled'
      WHEN 'return_to_sender' THEN 'return_to_sender'
    END,
    executed_at = COALESCE(dli.executed_at, s.updated_at, now())
FROM public.shipments s
WHERE dli.tenant_id = s.tenant_id
  AND dli.shipment_id = s.id
  AND dli.execution_outcome = 'pending'
  AND s.operational_status IN ('delivered', 'partially_delivered', 'delivery_failed', 'rescheduled', 'return_to_sender');

-- ----------------------------------------------------------------------------
-- 8. Accrue courier commission automatically on delivery when missing
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.accrue_courier_commission_on_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_snap public.shipment_price_snapshots%ROWTYPE;
  v_comm jsonb;
  v_amount numeric(12,2);
BEGIN
  IF NEW.operational_status NOT IN ('delivered', 'partially_delivered') THEN
    RETURN NEW;
  END IF;
  IF COALESCE(NEW.accrued_courier_commission, 0) <> 0 THEN
    RETURN NEW;
  END IF;
  IF NEW.assigned_courier_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_snap
  FROM public.shipment_price_snapshots
  WHERE id = NEW.current_snapshot_id AND tenant_id = NEW.tenant_id;

  v_comm := public.calculate_courier_commission(
    NEW.tenant_id,
    NEW.assigned_courier_id,
    NEW.recipient_governorate_id,
    NEW.recipient_region_id,
    COALESCE(v_snap.base_delivery_fee, NEW.total_shipping_fee),
    COALESCE(v_snap.collection_fee, 0),
    current_date
  );

  v_amount := COALESCE((v_comm->>'commission_amount')::numeric, 0);
  IF v_amount > 0 THEN
    NEW.accrued_courier_commission := v_amount;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS shipment_accrue_commission ON public.shipments;
CREATE TRIGGER shipment_accrue_commission
BEFORE UPDATE OF operational_status ON public.shipments
FOR EACH ROW
WHEN (NEW.operational_status IN ('delivered', 'partially_delivered'))
EXECUTE FUNCTION app_private.accrue_courier_commission_on_delivery();

-- ----------------------------------------------------------------------------
-- 9. Courier custody ledger (debit = cash collected, credit = handed to treasury)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_courier_ledger(
  p_tenant_id uuid,
  p_courier_id uuid,
  p_date_from date DEFAULT NULL,
  p_date_to date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_bound_courier uuid := app_private.user_get_bound_courier_id(p_tenant_id);
  v_entries jsonb;
  v_opening numeric(14,2) := 0;
  v_debit numeric(14,2) := 0;
  v_credit numeric(14,2) := 0;
  v_payouts numeric(14,2) := 0;
BEGIN
  IF v_bound_courier IS NOT NULL THEN
    IF p_courier_id IS NOT NULL AND p_courier_id <> v_bound_courier THEN
      RAISE EXCEPTION 'يمكن للمندوب عرض كشف حسابه فقط.';
    END IF;
    p_courier_id := v_bound_courier;
  ELSIF NOT (
    app_private.current_user_is_platform_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'couriers.read', NULL)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.collections.approve', NULL)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.payouts.approve', NULL)
  ) THEN
    RAISE EXCEPTION 'Forbidden: صلاحية متابعة كشف المندوب غير متوفرة.';
  END IF;

  IF p_courier_id IS NULL THEN
    RAISE EXCEPTION 'يجب تحديد المندوب.';
  END IF;

  WITH raw AS (
    SELECT
      COALESCE(s.delivered_at, s.updated_at)::date AS entry_date,
      s.shipment_number AS reference_code,
      'تحصيل نقدي من المستلم'::text AS description,
      COALESCE(NULLIF(s.delivered_amount, 0), s.recipient_collect_amount, 0)::numeric(14,2) AS debit,
      0::numeric(14,2) AS credit,
      'shipment'::text AS kind
    FROM public.shipments s
    WHERE s.tenant_id = p_tenant_id
      AND s.assigned_courier_id = p_courier_id
      AND s.operational_status IN ('delivered', 'partially_delivered')
      AND s.payment_term_code = 'COD'
      AND COALESCE(NULLIF(s.delivered_amount, 0), s.recipient_collect_amount, 0) > 0

    UNION ALL

    SELECT
      COALESCE(s.returned_at, s.delivered_at, s.updated_at)::date,
      s.shipment_number,
      'تحصيل رسوم إرجاع من المستلم'::text,
      COALESCE(s.return_collected_from_recipient, 0)::numeric(14,2),
      0::numeric(14,2),
      'shipment'::text
    FROM public.shipments s
    WHERE s.tenant_id = p_tenant_id
      AND s.assigned_courier_id = p_courier_id
      AND COALESCE(s.return_liability, 'none') = 'recipient_paid_fee'
      AND COALESCE(s.return_collected_from_recipient, 0) > 0

    UNION ALL

    SELECT
      v.voucher_date,
      v.voucher_code,
      'توريد نقدية للشركة'::text,
      0::numeric(14,2),
      v.total_collected_amount::numeric(14,2),
      'voucher'::text
    FROM public.courier_collection_vouchers v
    WHERE v.tenant_id = p_tenant_id
      AND v.courier_id = p_courier_id
      AND v.status = 'approved'

    UNION ALL

    SELECT
      p.payout_date,
      p.payout_code,
      'عمولة مصروفة للمندوب'::text,
      0::numeric(14,2),
      p.net_payout_amount::numeric(14,2),
      'commission_payout'::text
    FROM public.courier_commission_payouts p
    WHERE p.tenant_id = p_tenant_id
      AND p.courier_id = p_courier_id
      AND p.status = 'approved'
  )
  SELECT
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'entry_date', entry_date,
        'reference_code', reference_code,
        'description', description,
        'debit', debit,
        'credit', credit,
        'kind', kind
      ) ORDER BY entry_date, reference_code
    ), '[]'::jsonb),
    COALESCE(SUM(debit) FILTER (WHERE p_date_from IS NULL OR entry_date < p_date_from), 0)
      - COALESCE(SUM(credit) FILTER (WHERE kind = 'voucher' AND (p_date_from IS NULL OR entry_date < p_date_from)), 0),
    COALESCE(SUM(debit) FILTER (WHERE (p_date_from IS NULL OR entry_date >= p_date_from) AND (p_date_to IS NULL OR entry_date <= p_date_to)), 0),
    COALESCE(SUM(credit) FILTER (WHERE kind = 'voucher' AND (p_date_from IS NULL OR entry_date >= p_date_from) AND (p_date_to IS NULL OR entry_date <= p_date_to)), 0),
    COALESCE(SUM(credit) FILTER (WHERE kind = 'commission_payout' AND (p_date_from IS NULL OR entry_date >= p_date_from) AND (p_date_to IS NULL OR entry_date <= p_date_to)), 0)
  INTO v_entries, v_opening, v_debit, v_credit, v_payouts
  FROM raw;

  RETURN jsonb_build_object(
    'courier_id', p_courier_id,
    'opening_balance', round(v_opening, 2),
    'total_debit', round(v_debit, 2),
    'total_credit', round(v_credit, 2),
    'commissions_paid', round(v_payouts, 2),
    'closing_balance', round(v_opening + v_debit - v_credit, 2),
    'entries', v_entries
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_courier_ledger(uuid, uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_courier_ledger(uuid, uuid, date, date) TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. Client settlement: a return cannot be settled before it is received and
--     handed back (returned). Only a final "returned" return is settleable.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'create_client_settlement'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'create_client_settlement_internal'
  ) THEN
    ALTER FUNCTION public.create_client_settlement(uuid, jsonb)
      RENAME TO create_client_settlement_internal;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.create_client_settlement_internal(uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_client_settlement(
  p_tenant_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_ids uuid[];
  v_bad record;
BEGIN
  SELECT ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_payload->'shipment_ids', '[]'::jsonb))::uuid)
  INTO v_ids;

  IF COALESCE(array_length(v_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'يجب اختيار شحنة واحدة على الأقل للتسوية.';
  END IF;

  SELECT s.shipment_number, s.operational_status INTO v_bad
  FROM public.shipments s
  WHERE s.tenant_id = p_tenant_id
    AND s.id = ANY(v_ids)
    AND s.operational_status IN ('return_to_sender', 'return_in_warehouse', 'out_for_return')
  LIMIT 1;

  IF v_bad.shipment_number IS NOT NULL THEN
    RAISE EXCEPTION 'لا يمكن تسوية الشحنة المرتجعة (%) قبل استلامها بالمخزن وتسليمها للتاجر. حالتها الحالية: %.',
      v_bad.shipment_number, app_private.shipment_status_label(v_bad.operational_status);
  END IF;

  RETURN public.create_client_settlement_internal(p_tenant_id, p_payload);
END;
$$;

REVOKE ALL ON FUNCTION public.create_client_settlement(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_client_settlement(uuid, jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- 11. Movement type direction validation per list family
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.validate_list_movement_direction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_expected text;
  v_direction text;
BEGIN
  IF NEW.movement_type_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_expected := CASE TG_TABLE_NAME
    WHEN 'pickup_lists' THEN 'inbound'
    WHEN 'delivery_lists' THEN 'outbound'
    WHEN 'return_manifests' THEN 'return'
    ELSE NULL
  END;

  IF v_expected IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT direction INTO v_direction
  FROM public.movement_types
  WHERE tenant_id = NEW.tenant_id AND id = NEW.movement_type_id;

  IF v_direction IS NOT NULL AND v_direction <> v_expected THEN
    RAISE EXCEPTION 'نوع الحركة المختار (%) لا يناسب هذا النوع من القوائم (المطلوب: %).',
      v_direction, v_expected;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pickup_list_movement_direction ON public.pickup_lists;
CREATE TRIGGER pickup_list_movement_direction
BEFORE INSERT OR UPDATE OF movement_type_id ON public.pickup_lists
FOR EACH ROW EXECUTE FUNCTION app_private.validate_list_movement_direction();

DROP TRIGGER IF EXISTS delivery_list_movement_direction ON public.delivery_lists;
CREATE TRIGGER delivery_list_movement_direction
BEFORE INSERT OR UPDATE OF movement_type_id ON public.delivery_lists
FOR EACH ROW EXECUTE FUNCTION app_private.validate_list_movement_direction();

DROP TRIGGER IF EXISTS return_manifest_movement_direction ON public.return_manifests;
CREATE TRIGGER return_manifest_movement_direction
BEFORE INSERT OR UPDATE OF movement_type_id ON public.return_manifests
FOR EACH ROW EXECUTE FUNCTION app_private.validate_list_movement_direction();

-- Repair historical lists whose movement type does not match their direction.
UPDATE public.pickup_lists pl
SET movement_type_id = (
  SELECT mt.id FROM public.movement_types mt
  WHERE mt.tenant_id = pl.tenant_id AND mt.direction = 'inbound'
  ORDER BY mt.code LIMIT 1
)
WHERE pl.movement_type_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.movement_types mt
    WHERE mt.tenant_id = pl.tenant_id AND mt.id = pl.movement_type_id AND mt.direction <> 'inbound'
  );

UPDATE public.delivery_lists dl
SET movement_type_id = (
  SELECT mt.id FROM public.movement_types mt
  WHERE mt.tenant_id = dl.tenant_id AND mt.direction = 'outbound'
  ORDER BY mt.code LIMIT 1
)
WHERE dl.movement_type_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.movement_types mt
    WHERE mt.tenant_id = dl.tenant_id AND mt.id = dl.movement_type_id AND mt.direction <> 'outbound'
  );

-- ----------------------------------------------------------------------------
-- 12. Cashbox vouchers: contra account + balanced journal entry on approval
-- ----------------------------------------------------------------------------
ALTER TABLE public.cashbox_vouchers
  ADD COLUMN IF NOT EXISTS contra_account_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_cashbox_vouchers_contra_account'
  ) THEN
    ALTER TABLE public.cashbox_vouchers
      ADD CONSTRAINT fk_cashbox_vouchers_contra_account
      FOREIGN KEY (contra_account_id) REFERENCES public.chart_of_accounts(id) ON DELETE RESTRICT;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_cashbox_voucher(
  p_tenant_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_type text := COALESCE(NULLIF(trim(p_payload->>'voucher_type'), ''), 'receipt');
  v_cashbox_id uuid := (p_payload->>'cashbox_id')::uuid;
  v_client_id uuid := NULLIF(p_payload->>'client_id', '')::uuid;
  v_contra_account_id uuid := NULLIF(p_payload->>'contra_account_id', '')::uuid;
  v_amount numeric(14,2) := COALESCE(NULLIF(p_payload->>'amount', '')::numeric, 0);
  v_date date := COALESCE(NULLIF(p_payload->>'voucher_date', '')::date, current_date);
  v_party text := NULLIF(trim(COALESCE(p_payload->>'party_name', '')), '');
  v_notes text := NULLIF(trim(COALESCE(p_payload->>'notes', '')), '');
  v_cashbox public.cashboxes%ROWTYPE;
  v_code text;
  v_id uuid;
BEGIN
  IF v_type NOT IN ('receipt', 'payment', 'prepaid_deposit') THEN
    RAISE EXCEPTION 'نوع السند غير صالح.';
  END IF;

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'مبلغ السند يجب أن يكون أكبر من صفر.';
  END IF;

  SELECT * INTO v_cashbox FROM public.cashboxes
  WHERE tenant_id = p_tenant_id AND id = v_cashbox_id AND archived_at IS NULL AND is_active = true;
  IF v_cashbox.id IS NULL THEN
    RAISE EXCEPTION 'الخزينة المحددة غير موجودة أو غير نشطة.';
  END IF;

  IF v_type IN ('receipt', 'prepaid_deposit') AND NOT v_cashbox.allow_deposit THEN
    RAISE EXCEPTION 'الخزينة لا تسمح بالإيداع.';
  END IF;

  IF v_type = 'payment' AND NOT v_cashbox.allow_withdraw THEN
    RAISE EXCEPTION 'الخزينة لا تسمح بالصرف.';
  END IF;

  IF v_contra_account_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.chart_of_accounts
    WHERE tenant_id = p_tenant_id AND id = v_contra_account_id AND archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'الحساب المقابل المحدد غير موجود في شجرة الحسابات.';
  END IF;

  IF NOT (
    app_private.current_user_is_platform_super_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.collections.create', v_cashbox.branch_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.collections.approve', v_cashbox.branch_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.payouts.approve', NULL)
  ) THEN
    RAISE EXCEPTION 'Forbidden: صلاحية إنشاء السند النقدي غير متوفرة.';
  END IF;

  v_code := app_private.next_document_number(
    p_tenant_id,
    CASE WHEN v_type = 'payment' THEN 'payment_vouchers' ELSE 'receipt_vouchers' END
  );

  INSERT INTO public.cashbox_vouchers (
    tenant_id, voucher_code, voucher_type, voucher_date, branch_id, cashbox_id,
    client_id, contra_account_id, amount, party_name, status, notes, created_by, updated_by
  )
  VALUES (
    p_tenant_id, v_code, v_type, v_date, v_cashbox.branch_id, v_cashbox.id,
    v_client_id, v_contra_account_id, v_amount, v_party, 'draft', v_notes, auth.uid(), auth.uid()
  )
  RETURNING id INTO v_id;

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source)
  VALUES (
    p_tenant_id, auth.uid(), 'cashbox_voucher.created', 'cashbox_vouchers', v_id,
    jsonb_build_object('voucher_code', v_code, 'voucher_type', v_type, 'amount', v_amount, 'contra_account_id', v_contra_account_id),
    'rpc'
  );

  RETURN jsonb_build_object('id', v_id, 'voucher_code', v_code, 'voucher_type', v_type, 'status', 'draft');
END;
$$;

REVOKE ALL ON FUNCTION public.create_cashbox_voucher(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_cashbox_voucher(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_cashbox_voucher(
  p_tenant_id uuid,
  p_voucher_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_cv public.cashbox_vouchers%ROWTYPE;
  v_cashbox public.cashboxes%ROWTYPE;
  v_bal numeric(14,2);
  v_tx_code text;
  v_entry_id uuid;
  v_entry_code text;
BEGIN
  SELECT * INTO v_cv
  FROM public.cashbox_vouchers
  WHERE tenant_id = p_tenant_id AND id = p_voucher_id
  FOR UPDATE;

  IF v_cv.id IS NULL OR v_cv.status <> 'draft' THEN
    RAISE EXCEPTION 'السند غير موجود أو غير متاح للاعتماد.';
  END IF;

  PERFORM app_private.assert_finance_approval_policy(
    p_tenant_id,
    v_cv.created_by,
    v_cv.amount,
    CASE WHEN v_cv.voucher_type = 'payment' THEN 'finance.payouts.approve' ELSE 'finance.collections.approve' END,
    CASE WHEN v_cv.voucher_type = 'payment' THEN NULL ELSE v_cv.branch_id END
  );

  IF v_cv.voucher_type = 'payment' THEN
    v_bal := app_private.get_cashbox_balance(p_tenant_id, v_cv.cashbox_id);
    IF v_bal < v_cv.amount THEN
      RAISE EXCEPTION 'رصيد الخزينة (% ج.م) غير كافٍ لصرف السند (% ج.م).', round(v_bal, 2), round(v_cv.amount, 2);
    END IF;
  END IF;

  v_tx_code := app_private.next_document_number(p_tenant_id, 'cashbox_transactions');

  INSERT INTO public.cashbox_transactions (
    tenant_id, transaction_code, cashbox_id, branch_id, transaction_date,
    transaction_type, direction, amount, reference_type, reference_id, reference_code,
    notes, actor_user_id
  )
  VALUES (
    p_tenant_id, v_tx_code, v_cv.cashbox_id, v_cv.branch_id, v_cv.voucher_date,
    CASE v_cv.voucher_type
      WHEN 'payment' THEN 'manual_payment_out'
      WHEN 'prepaid_deposit' THEN 'prepaid_deposit_in'
      ELSE 'manual_receipt_in'
    END,
    CASE WHEN v_cv.voucher_type = 'payment' THEN 'out' ELSE 'in' END,
    v_cv.amount, 'cashbox_vouchers', v_cv.id, v_cv.voucher_code,
    COALESCE(v_cv.notes, v_cv.party_name, 'اعتماد سند ' || v_cv.voucher_code),
    auth.uid()
  );

  UPDATE public.cashbox_vouchers
  SET status = 'approved',
      approved_at = now(),
      approved_by = auth.uid(),
      updated_by = auth.uid()
  WHERE id = v_cv.id AND tenant_id = p_tenant_id;

  -- Balanced double-entry posting when a contra account was provided.
  IF v_cv.contra_account_id IS NOT NULL THEN
    SELECT * INTO v_cashbox FROM public.cashboxes
    WHERE tenant_id = p_tenant_id AND id = v_cv.cashbox_id;

    IF v_cashbox.ledger_account_id IS NOT NULL THEN
      v_entry_code := app_private.next_document_number(p_tenant_id, 'journal_entry');

      INSERT INTO public.journal_entries (
        tenant_id, entry_code, entry_date, branch_id,
        reference_type, reference_id, reference_code, description,
        total_debit, total_credit, status, created_by
      )
      VALUES (
        p_tenant_id, v_entry_code, v_cv.voucher_date, v_cv.branch_id,
        'cashbox_voucher', v_cv.id, v_cv.voucher_code,
        COALESCE(v_cv.notes, v_cv.party_name, 'سند نقدي ' || v_cv.voucher_code),
        v_cv.amount, v_cv.amount, 'draft', auth.uid()
      )
      RETURNING id INTO v_entry_id;

      IF v_cv.voucher_type = 'payment' THEN
        INSERT INTO public.journal_entry_lines (tenant_id, entry_id, account_id, branch_id, debit, credit, description)
        VALUES
          (p_tenant_id, v_entry_id, v_cv.contra_account_id, v_cv.branch_id, v_cv.amount, 0, 'مصروف/حساب مقابل - ' || v_cv.voucher_code),
          (p_tenant_id, v_entry_id, v_cashbox.ledger_account_id, v_cv.branch_id, 0, v_cv.amount, 'صرف من الخزينة - ' || v_cv.voucher_code);
      ELSE
        INSERT INTO public.journal_entry_lines (tenant_id, entry_id, account_id, branch_id, debit, credit, description)
        VALUES
          (p_tenant_id, v_entry_id, v_cashbox.ledger_account_id, v_cv.branch_id, v_cv.amount, 0, 'قبض بالخزينة - ' || v_cv.voucher_code),
          (p_tenant_id, v_entry_id, v_cv.contra_account_id, v_cv.branch_id, 0, v_cv.amount, 'إيراد/حساب مقابل - ' || v_cv.voucher_code);
      END IF;

      -- Approve only after the balanced lines exist so the integrity trigger passes.
      UPDATE public.journal_entries
      SET status = 'approved', approved_at = now(), approved_by = auth.uid()
      WHERE id = v_entry_id AND tenant_id = p_tenant_id;
    END IF;
  END IF;

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source)
  VALUES (
    p_tenant_id, auth.uid(), 'cashbox_voucher.approved', 'cashbox_vouchers', v_cv.id,
    jsonb_build_object(
      'voucher_code', v_cv.voucher_code,
      'voucher_type', v_cv.voucher_type,
      'amount', v_cv.amount,
      'journal_entry_id', v_entry_id
    ),
    'rpc'
  );

  RETURN jsonb_build_object(
    'id', v_cv.id,
    'voucher_code', v_cv.voucher_code,
    'status', 'approved',
    'journal_entry_id', v_entry_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_cashbox_voucher(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_cashbox_voucher(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 13. Journal integrity: header must balance and approved entries must match lines
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.enforce_journal_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_debit numeric(14,2);
  v_credit numeric(14,2);
BEGIN
  IF COALESCE(NEW.total_debit, 0) <> COALESCE(NEW.total_credit, 0) THEN
    RAISE EXCEPTION 'القيد غير متوازن: المدين (%) لا يساوي الدائن (%).',
      COALESCE(NEW.total_debit, 0), COALESCE(NEW.total_credit, 0);
  END IF;

  IF NEW.status = 'approved' THEN
    SELECT COALESCE(SUM(l.debit), 0), COALESCE(SUM(l.credit), 0)
    INTO v_debit, v_credit
    FROM public.journal_entry_lines l
    WHERE l.entry_id = NEW.id AND l.tenant_id = NEW.tenant_id;

    IF v_debit <> v_credit THEN
      RAISE EXCEPTION 'سطور القيد غير متوازنة: المدين (%) لا يساوي الدائن (%).', v_debit, v_credit;
    END IF;

    IF v_debit <> COALESCE(NEW.total_debit, 0) THEN
      RAISE EXCEPTION 'إجمالي القيد (%) لا يساوي مجموع سطوره (%).', NEW.total_debit, v_debit;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS journal_entry_balance_guard ON public.journal_entries;
CREATE TRIGGER journal_entry_balance_guard
BEFORE INSERT OR UPDATE ON public.journal_entries
FOR EACH ROW EXECUTE FUNCTION app_private.enforce_journal_balance();

-- ----------------------------------------------------------------------------
-- 14. OTP storage columns
-- ----------------------------------------------------------------------------
ALTER TABLE public.shipments
  ADD COLUMN IF NOT EXISTS delivery_otp_hash text,
  ADD COLUMN IF NOT EXISTS delivery_otp_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivery_otp_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivery_otp_attempts integer NOT NULL DEFAULT 0;

-- ----------------------------------------------------------------------------
-- 15. Unique constraints and performance indexes
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uq_shipments_tenant_number
  ON public.shipments (tenant_id, shipment_number);
CREATE UNIQUE INDEX IF NOT EXISTS uq_shipments_tenant_barcode
  ON public.shipments (tenant_id, barcode_token);
CREATE UNIQUE INDEX IF NOT EXISTS uq_shipments_tenant_idempotency
  ON public.shipments (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_shipments_tenant_status_created
  ON public.shipments (tenant_id, operational_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_tenant_client_created
  ON public.shipments (tenant_id, client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_tenant_courier_status
  ON public.shipments (tenant_id, assigned_courier_id, operational_status);
CREATE INDEX IF NOT EXISTS idx_courier_location_tenant_courier_recorded
  ON public.courier_location_events (tenant_id, courier_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_courier_location_expires
  ON public.courier_location_events (expires_at);
CREATE INDEX IF NOT EXISTS idx_client_settlements_tenant_client_status
  ON public.client_settlements (tenant_id, client_id, status);

-- ----------------------------------------------------------------------------
-- 16. Merchant portal summary: split waiting / out-for-delivery / returns so the
--     merchant cards no longer count returns or in-flight shipments as waiting.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_client_portal_summary'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_client_portal_summary_internal'
  ) THEN
    ALTER FUNCTION public.get_client_portal_summary(uuid, uuid, text)
      RENAME TO get_client_portal_summary_internal;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_client_portal_summary_internal(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_client_portal_summary(
  p_tenant_id uuid,
  p_client_id uuid DEFAULT NULL,
  p_period text DEFAULT 'all'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_summary jsonb;
  v_client uuid;
  v_waiting integer := 0;
  v_out integer := 0;
BEGIN
  v_summary := public.get_client_portal_summary_internal(p_tenant_id, p_client_id, p_period);
  v_client := (v_summary->'client'->>'id')::uuid;

  IF v_client IS NULL THEN
    RETURN v_summary;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE s.operational_status IN ('created', 'pickup_scheduled', 'picked_up', 'in_warehouse', 'in_transit_branch', 'rescheduled', 'delivery_failed'))::integer,
    COUNT(*) FILTER (WHERE s.operational_status = 'out_for_delivery')::integer
  INTO v_waiting, v_out
  FROM public.shipments s
  WHERE s.tenant_id = p_tenant_id
    AND s.client_id = v_client;

  RETURN v_summary || jsonb_build_object(
    'in_progress_count', v_waiting,
    'out_for_delivery_count', v_out
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_client_portal_summary(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_client_portal_summary(uuid, uuid, text) TO authenticated;

-- Keep the demo/support role able to call the lookup helper.
GRANT EXECUTE ON FUNCTION app_private.shipment_status_label(text) TO authenticated, anon;

-- Schedule the daily GPS retention purge when pg_cron is available (safe no-op otherwise).
DO $$
DECLARE
  v_should_schedule boolean := false;
BEGIN
  -- to_regclass avoids a parse-time failure when the cron schema is absent.
  IF to_regclass('cron.job') IS NOT NULL THEN
    SELECT NOT EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'purge-expired-courier-locations'
    ) INTO v_should_schedule;

    IF v_should_schedule THEN
      EXECUTE 'SELECT cron.schedule($1, $2, $3)'
        USING 'purge-expired-courier-locations',
              '15 3 * * *',
              'SELECT public.purge_expired_courier_location_events();';
    END IF;
  END IF;
END;
$$;
