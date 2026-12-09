-- 0041_remove_plans_and_limits.sql
-- Plans and limits are no longer sold. Every tenant runs without quotas.

-- 1. All plans become unlimited and open every feature.
UPDATE public.subscription_plans
SET
  max_branches = NULL,
  max_users = NULL,
  max_couriers = NULL,
  max_monthly_shipments = NULL,
  allow_api_access = true,
  allow_custom_domain = true;

-- 2. Remove per-tenant overrides.
UPDATE public.tenant_subscriptions
SET
  override_max_branches = NULL,
  override_max_users = NULL,
  override_max_couriers = NULL,
  override_max_monthly_shipments = NULL;

-- 3. Drop every quota trigger on any table.
DO $$
DECLARE
  v_row record;
BEGIN
  FOR v_row IN
    SELECT c.relname AS table_name, t.tgname AS trigger_name
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND NOT t.tgisinternal
      AND t.tgname LIKE '%enforce_quota%'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', v_row.trigger_name, v_row.table_name);
  END LOOP;
END;
$$;

-- 4. Keep the quota function harmless if any caller still uses it.
CREATE OR REPLACE FUNCTION app_private.assert_tenant_quota(p_tenant_id uuid, p_resource text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
BEGIN
  RETURN;
END;
$$;

-- 5. API access is open for every tenant account.
CREATE OR REPLACE FUNCTION app_private.assert_tenant_api_access(p_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id) THEN
    RAISE EXCEPTION 'Tenant not found.';
  END IF;
  RETURN;
END;
$$;
