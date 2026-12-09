-- 0040_support_requests_notifications.sql
-- In-app notifications for the support desk and client requests.

CREATE OR REPLACE FUNCTION app_private.tenant_app_path(p_tenant_id uuid, p_suffix text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  SELECT '/c/' || coalesce((SELECT slug FROM public.tenants WHERE id = p_tenant_id), 'app') || '/app' || p_suffix;
$$;
REVOKE ALL ON FUNCTION app_private.tenant_app_path(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.tenant_app_path(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION app_private.notify_tenant_staff(
  p_tenant_id uuid,
  p_title text,
  p_body text,
  p_entity_type text,
  p_entity_id uuid,
  p_suffix text
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  INSERT INTO public.notifications (
    tenant_id, recipient_user_id, category, title, body, entity_type, entity_id, action_path
  )
  SELECT
    p_tenant_id,
    tm.user_id,
    'system',
    left(p_title, 180),
    left(p_body, 900),
    p_entity_type,
    p_entity_id,
    app_private.tenant_app_path(p_tenant_id, p_suffix)
  FROM public.tenant_memberships tm
  WHERE tm.tenant_id = p_tenant_id
    AND tm.is_active = true
    AND tm.account_subject_type = 'staff';
$$;
REVOKE ALL ON FUNCTION app_private.notify_tenant_staff(uuid, text, text, text, uuid, text) FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION app_private.notify_client_users(
  p_tenant_id uuid,
  p_client_id uuid,
  p_title text,
  p_body text,
  p_entity_type text,
  p_entity_id uuid,
  p_suffix text
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  INSERT INTO public.notifications (
    tenant_id, recipient_user_id, category, title, body, entity_type, entity_id, action_path
  )
  SELECT
    p_tenant_id,
    tm.user_id,
    'settlement',
    left(p_title, 180),
    left(p_body, 900),
    p_entity_type,
    p_entity_id,
    app_private.tenant_app_path(p_tenant_id, p_suffix)
  FROM public.tenant_memberships tm
  JOIN public.account_subjects asub
    ON asub.tenant_id = tm.tenant_id AND asub.membership_id = tm.id AND asub.is_active = true
  WHERE tm.tenant_id = p_tenant_id
    AND tm.is_active = true
    AND tm.account_subject_type = 'client'
    AND asub.client_id = p_client_id;
$$;
REVOKE ALL ON FUNCTION app_private.notify_client_users(uuid, uuid, text, text, text, uuid, text) FROM PUBLIC, anon;

-- ----------------------------------------------------------------------------
-- Support ticket triggers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.on_support_ticket_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
BEGIN
  PERFORM app_private.notify_tenant_staff(
    NEW.tenant_id,
    'شكوى جديدة: ' || NEW.code,
    NEW.subject,
    'support_ticket',
    NEW.id,
    '/support/tickets'
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS support_tickets_notify_insert ON public.support_tickets;
CREATE TRIGGER support_tickets_notify_insert
  AFTER INSERT ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION app_private.on_support_ticket_created();

CREATE OR REPLACE FUNCTION app_private.on_support_ticket_updated()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
BEGIN
  IF NEW.assigned_user_id IS NOT NULL AND NEW.assigned_user_id IS DISTINCT FROM OLD.assigned_user_id THEN
    INSERT INTO public.notifications (
      tenant_id, recipient_user_id, category, title, body, entity_type, entity_id, action_path
    ) VALUES (
      NEW.tenant_id,
      NEW.assigned_user_id,
      'system',
      'تم تعيين شكوى لك: ' || NEW.code,
      NEW.subject,
      'support_ticket',
      NEW.id,
      app_private.tenant_app_path(NEW.tenant_id, '/support/tickets')
    );
  END IF;

  IF NEW.status = 'closed' AND OLD.status <> 'closed' THEN
    PERFORM app_private.notify_client_users(
      NEW.tenant_id,
      NEW.client_id,
      'تم إغلاق الشكوى: ' || NEW.code,
      NEW.subject,
      'support_ticket',
      NEW.id,
      '/portal/support'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS support_tickets_notify_update ON public.support_tickets;
CREATE TRIGGER support_tickets_notify_update
  AFTER UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION app_private.on_support_ticket_updated();

-- ----------------------------------------------------------------------------
-- Client request triggers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.on_client_request_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_suffix text;
BEGIN
  v_suffix := CASE NEW.request_type
    WHEN 'settlement' THEN '/requests/settlements'
    WHEN 'return' THEN '/requests/returns'
    ELSE '/requests/packaging'
  END;

  PERFORM app_private.notify_tenant_staff(
    NEW.tenant_id,
    'طلب جديد: ' || NEW.code,
    NEW.beneficiary,
    'client_request',
    NEW.id,
    v_suffix
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS client_requests_notify_insert ON public.client_requests;
CREATE TRIGGER client_requests_notify_insert
  AFTER INSERT ON public.client_requests
  FOR EACH ROW EXECUTE FUNCTION app_private.on_client_request_created();

CREATE OR REPLACE FUNCTION app_private.on_client_request_updated()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_suffix text;
BEGIN
  v_suffix := CASE NEW.request_type
    WHEN 'settlement' THEN '/portal/requests'
    WHEN 'return' THEN '/portal/requests'
    ELSE '/portal/requests'
  END;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status IN ('scheduled', 'delivered', 'completed') THEN
    PERFORM app_private.notify_client_users(
      NEW.tenant_id,
      NEW.client_id,
      'تحديث طلبك: ' || NEW.code,
      'الحالة الجديدة: ' || NEW.status,
      'client_request',
      NEW.id,
      v_suffix
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS client_requests_notify_update ON public.client_requests;
CREATE TRIGGER client_requests_notify_update
  AFTER UPDATE ON public.client_requests
  FOR EACH ROW EXECUTE FUNCTION app_private.on_client_request_updated();
