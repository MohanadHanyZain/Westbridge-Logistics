-- Align location capture with the five-second live tracking interval.
ALTER TABLE public.tenant_settings
  ALTER COLUMN gps_ping_interval_seconds SET DEFAULT 5;

ALTER TABLE public.tenant_settings
  DROP CONSTRAINT IF EXISTS tenant_settings_gps_ping_interval_seconds_check;

UPDATE public.tenant_settings
SET gps_ping_interval_seconds = 5
WHERE gps_ping_interval_seconds <> 5;

ALTER TABLE public.tenant_settings
  ADD CONSTRAINT tenant_settings_gps_ping_interval_seconds_check
  CHECK (gps_ping_interval_seconds = 5);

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
  v_interval := COALESCE((p_payload->>'gps_ping_interval_seconds')::integer, COALESCE(v_row.gps_ping_interval_seconds, 5));
  v_require_gps := COALESCE((p_payload->>'require_gps_on_delivery')::boolean, COALESCE(v_row.require_gps_on_delivery, false));

  IF v_retention < 7 OR v_retention > 365 THEN
    RAISE EXCEPTION 'مدة الاحتفاظ بمواقع GPS يجب أن تكون بين 7 و 365 يومًا.';
  END IF;

  IF v_interval <> 5 THEN
    RAISE EXCEPTION 'يتم تحديث الموقع كل 5 ثوانٍ.';
  END IF;

  UPDATE public.tenant_settings
  SET
    location_retention_days = v_retention,
    gps_ping_interval_seconds = v_interval,
    require_gps_on_delivery = v_require_gps,
    updated_at = now()
  WHERE tenant_id = p_tenant_id
  RETURNING * INTO v_row;

  INSERT INTO audit.audit_logs (
    tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source
  )
  VALUES (
    p_tenant_id,
    auth.uid(),
    'tenant_maps_settings_updated',
    'tenant_settings',
    p_tenant_id,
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

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'courier_location_events'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.courier_location_events;
  END IF;
END;
$$;
