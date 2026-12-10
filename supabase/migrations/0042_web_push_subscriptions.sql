-- 0042_web_push_subscriptions.sql
-- Web Push: device subscriptions per user, a dispatch queue, and RPCs that the
-- client calls to register or remove its own device.
--
-- Flow:
--   1. The app asks the browser for permission and creates a PushSubscription.
--   2. The app calls register_push_subscription(...) to store the keys.
--   3. Every new row in public.notifications queues one 'webpush' delivery.
--   4. /api/push-dispatch drains the queue and sends the message with VAPID.

-- ----------------------------------------------------------------------------
-- 1. Subscriptions table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL CHECK (char_length(endpoint) BETWEEN 10 AND 2000),
  p256dh text NOT NULL CHECK (char_length(p256dh) >= 16),
  auth text NOT NULL CHECK (char_length(auth) >= 8),
  user_agent text,
  is_active boolean NOT NULL DEFAULT true,
  failure_count integer NOT NULL DEFAULT 0,
  last_success_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_push_subscriptions_endpoint UNIQUE (endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON public.push_subscriptions (tenant_id, user_id)
  WHERE is_active;

DROP TRIGGER IF EXISTS trg_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS push_subscriptions_owner_policy ON public.push_subscriptions;
CREATE POLICY push_subscriptions_owner_policy ON public.push_subscriptions
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2. Client RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_push_subscription(
  p_tenant_id uuid,
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_id uuid;
  v_endpoint text := trim(COALESCE(p_endpoint, ''));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول لتشغيل الإشعارات.';
  END IF;

  IF NOT app_private.user_belongs_to_tenant(p_tenant_id) THEN
    RAISE EXCEPTION 'غير مصرح بتشغيل إشعارات هذه الشركة.';
  END IF;

  IF v_endpoint = '' OR char_length(v_endpoint) > 2000 THEN
    RAISE EXCEPTION 'عنوان الجهاز غير صالح.';
  END IF;

  INSERT INTO public.push_subscriptions (
    tenant_id, user_id, endpoint, p256dh, auth, user_agent, is_active
  )
  VALUES (
    p_tenant_id, auth.uid(), v_endpoint, p_p256dh, p_auth, p_user_agent, true
  )
  ON CONFLICT (endpoint) DO UPDATE
    SET tenant_id = EXCLUDED.tenant_id,
        user_id = EXCLUDED.user_id,
        p256dh = EXCLUDED.p256dh,
        auth = EXCLUDED.auth,
        user_agent = EXCLUDED.user_agent,
        is_active = true,
        failure_count = 0,
        updated_at = now()
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_push_subscription(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_subscription(uuid, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_push_subscription(p_endpoint text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_deleted integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 0;
  END IF;

  DELETE FROM public.push_subscriptions
  WHERE endpoint = trim(COALESCE(p_endpoint, ''))
    AND user_id = auth.uid();

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_push_subscription(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_push_subscription(text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Queue one web-push delivery for every new notification
-- ----------------------------------------------------------------------------
ALTER TABLE public.notification_deliveries
  DROP CONSTRAINT IF EXISTS notification_deliveries_channel_check;

ALTER TABLE public.notification_deliveries
  ADD CONSTRAINT notification_deliveries_channel_check
    CHECK (channel IN ('in_app', 'email', 'sms', 'whatsapp', 'webpush'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_notification_deliveries_webpush
  ON public.notification_deliveries (notification_id)
  WHERE channel = 'webpush';

CREATE OR REPLACE FUNCTION app_private.enqueue_web_push_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.push_subscriptions s
    WHERE s.tenant_id = NEW.tenant_id
      AND s.user_id = NEW.recipient_user_id
      AND s.is_active = true
  ) THEN
    INSERT INTO public.notification_deliveries (
      tenant_id, notification_id, channel, status
    )
    VALUES (NEW.tenant_id, NEW.id, 'webpush', 'pending')
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notifications_enqueue_web_push ON public.notifications;
CREATE TRIGGER trg_notifications_enqueue_web_push
  AFTER INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION app_private.enqueue_web_push_delivery();

-- ----------------------------------------------------------------------------
-- 4. Housekeeping: drop devices that keep failing
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.prune_push_subscriptions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_deleted integer;
BEGIN
  DELETE FROM public.push_subscriptions
  WHERE failure_count >= 5
    AND updated_at < now() - interval '30 days';

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;
