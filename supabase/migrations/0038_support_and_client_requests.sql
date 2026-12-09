-- 0038_support_and_client_requests.sql
-- Support desk (departments, teams, tickets, comments) and client requests
-- (financial settlement, returns, packaging materials).

-- ----------------------------------------------------------------------------
-- Support desk
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.support_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);
CREATE UNIQUE INDEX IF NOT EXISTS support_departments_tenant_code_uq
  ON public.support_departments (tenant_id, code);

CREATE TABLE IF NOT EXISTS public.support_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);
CREATE UNIQUE INDEX IF NOT EXISTS support_teams_tenant_code_uq
  ON public.support_teams (tenant_id, code);

CREATE TABLE IF NOT EXISTS public.support_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.support_teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (team_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.support_team_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.support_teams(id) ON DELETE CASCADE,
  department_id uuid NOT NULL REFERENCES public.support_departments(id) ON DELETE CASCADE,
  UNIQUE (team_id, department_id)
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  department_id uuid REFERENCES public.support_departments(id) ON DELETE SET NULL,
  subject text NOT NULL,
  description text NOT NULL,
  attachment_path text,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'in_progress', 'closed')),
  assigned_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  closed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS support_tickets_tenant_code_uq
  ON public.support_tickets (tenant_id, code);
CREATE INDEX IF NOT EXISTS support_tickets_tenant_status_idx
  ON public.support_tickets (tenant_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.support_ticket_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name text NOT NULL DEFAULT '—',
  body text NOT NULL,
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DROP TRIGGER IF EXISTS support_tickets_set_updated_at ON public.support_tickets;
CREATE TRIGGER support_tickets_set_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- Client requests
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  request_type text NOT NULL
    CHECK (request_type IN ('settlement', 'return', 'packaging')),
  beneficiary text NOT NULL,
  delivery_method text NOT NULL
    CHECK (delivery_method IN ('office', 'courier', 'instapay', 'wallet', 'bank')),
  notes text,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'scheduled', 'delivered', 'completed', 'cancelled')),
  delivery_date timestamptz,
  courier_id uuid REFERENCES public.couriers(id) ON DELETE SET NULL,
  return_manifest_id uuid REFERENCES public.return_manifests(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  completed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS client_requests_tenant_code_uq
  ON public.client_requests (tenant_id, code);
CREATE INDEX IF NOT EXISTS client_requests_tenant_type_idx
  ON public.client_requests (tenant_id, request_type, status, created_at DESC);

DROP TRIGGER IF EXISTS client_requests_set_updated_at ON public.client_requests;
CREATE TRIGGER client_requests_set_updated_at
  BEFORE UPDATE ON public.client_requests
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

-- ----------------------------------------------------------------------------
-- Access helpers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.user_bound_client_id(p_tenant_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  SELECT asub.client_id
  FROM public.tenant_memberships tm
  JOIN public.account_subjects asub
    ON asub.tenant_id = tm.tenant_id AND asub.membership_id = tm.id AND asub.is_active = true
  WHERE tm.tenant_id = p_tenant_id
    AND tm.user_id = auth.uid()
    AND tm.is_active = true
    AND tm.account_subject_type = 'client'
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION app_private.user_bound_client_id(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.user_bound_client_id(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------
ALTER TABLE public.support_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_departments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.support_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_teams FORCE ROW LEVEL SECURITY;
ALTER TABLE public.support_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_team_members FORCE ROW LEVEL SECURITY;
ALTER TABLE public.support_team_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_team_departments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_comments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.client_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_requests FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION app_private.user_is_tenant_staff(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tenant_memberships tm
    WHERE tm.tenant_id = p_tenant_id
      AND tm.user_id = auth.uid()
      AND tm.is_active = true
      AND tm.account_subject_type = 'staff'
  );
$$;
REVOKE ALL ON FUNCTION app_private.user_is_tenant_staff(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app_private.user_is_tenant_staff(uuid) TO authenticated;

DROP POLICY IF EXISTS support_departments_select ON public.support_departments;
CREATE POLICY support_departments_select ON public.support_departments
  FOR SELECT TO authenticated
  USING (
    app_private.current_user_is_platform_admin()
    OR app_private.user_is_tenant_staff(tenant_id)
    OR app_private.user_bound_client_id(tenant_id) IS NOT NULL
  );

DROP POLICY IF EXISTS support_departments_write ON public.support_departments;
CREATE POLICY support_departments_write ON public.support_departments
  FOR ALL TO authenticated
  USING (app_private.user_is_tenant_admin(tenant_id))
  WITH CHECK (app_private.user_is_tenant_admin(tenant_id));

DROP POLICY IF EXISTS support_teams_select ON public.support_teams;
CREATE POLICY support_teams_select ON public.support_teams
  FOR SELECT TO authenticated
  USING (app_private.current_user_is_platform_admin() OR app_private.user_is_tenant_staff(tenant_id));

DROP POLICY IF EXISTS support_teams_write ON public.support_teams;
CREATE POLICY support_teams_write ON public.support_teams
  FOR ALL TO authenticated
  USING (app_private.user_is_tenant_admin(tenant_id))
  WITH CHECK (app_private.user_is_tenant_admin(tenant_id));

DROP POLICY IF EXISTS support_team_members_select ON public.support_team_members;
CREATE POLICY support_team_members_select ON public.support_team_members
  FOR SELECT TO authenticated
  USING (app_private.current_user_is_platform_admin() OR app_private.user_is_tenant_staff(tenant_id));
DROP POLICY IF EXISTS support_team_members_write ON public.support_team_members;
CREATE POLICY support_team_members_write ON public.support_team_members
  FOR ALL TO authenticated
  USING (app_private.user_is_tenant_admin(tenant_id))
  WITH CHECK (app_private.user_is_tenant_admin(tenant_id));

DROP POLICY IF EXISTS support_team_departments_select ON public.support_team_departments;
CREATE POLICY support_team_departments_select ON public.support_team_departments
  FOR SELECT TO authenticated
  USING (app_private.current_user_is_platform_admin() OR app_private.user_is_tenant_staff(tenant_id));
DROP POLICY IF EXISTS support_team_departments_write ON public.support_team_departments;
CREATE POLICY support_team_departments_write ON public.support_team_departments
  FOR ALL TO authenticated
  USING (app_private.user_is_tenant_admin(tenant_id))
  WITH CHECK (app_private.user_is_tenant_admin(tenant_id));

DROP POLICY IF EXISTS support_tickets_select ON public.support_tickets;
CREATE POLICY support_tickets_select ON public.support_tickets
  FOR SELECT TO authenticated
  USING (
    app_private.current_user_is_platform_admin()
    OR app_private.user_is_tenant_staff(tenant_id)
    OR app_private.user_bound_client_id(tenant_id) = client_id
  );

DROP POLICY IF EXISTS support_tickets_insert ON public.support_tickets;
CREATE POLICY support_tickets_insert ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (app_private.user_is_tenant_staff(tenant_id));

DROP POLICY IF EXISTS support_tickets_update ON public.support_tickets;
CREATE POLICY support_tickets_update ON public.support_tickets
  FOR UPDATE TO authenticated
  USING (
    app_private.user_is_tenant_staff(tenant_id)
    OR app_private.user_bound_client_id(tenant_id) = client_id
  )
  WITH CHECK (
    app_private.user_is_tenant_staff(tenant_id)
    OR app_private.user_bound_client_id(tenant_id) = client_id
  );

DROP POLICY IF EXISTS support_ticket_comments_select ON public.support_ticket_comments;
CREATE POLICY support_ticket_comments_select ON public.support_ticket_comments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = support_ticket_comments.ticket_id
        AND t.tenant_id = support_ticket_comments.tenant_id
        AND (
          app_private.user_is_tenant_staff(t.tenant_id)
          OR app_private.user_bound_client_id(t.tenant_id) = t.client_id
        )
    )
  );

DROP POLICY IF EXISTS support_ticket_comments_insert ON public.support_ticket_comments;
CREATE POLICY support_ticket_comments_insert ON public.support_ticket_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = support_ticket_comments.ticket_id
        AND t.tenant_id = support_ticket_comments.tenant_id
        AND (
          app_private.user_is_tenant_staff(t.tenant_id)
          OR app_private.user_bound_client_id(t.tenant_id) = t.client_id
        )
    )
  );

DROP POLICY IF EXISTS client_requests_select ON public.client_requests;
CREATE POLICY client_requests_select ON public.client_requests
  FOR SELECT TO authenticated
  USING (
    app_private.current_user_is_platform_admin()
    OR app_private.user_is_tenant_staff(tenant_id)
    OR app_private.user_bound_client_id(tenant_id) = client_id
  );

DROP POLICY IF EXISTS client_requests_update ON public.client_requests;
CREATE POLICY client_requests_update ON public.client_requests
  FOR UPDATE TO authenticated
  USING (
    app_private.user_is_tenant_staff(tenant_id)
    OR app_private.user_bound_client_id(tenant_id) = client_id
  )
  WITH CHECK (
    app_private.user_is_tenant_staff(tenant_id)
    OR app_private.user_bound_client_id(tenant_id) = client_id
  );

-- ----------------------------------------------------------------------------
-- RPCs: support
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_support_ticket(
  p_tenant_id uuid,
  p_department_id uuid,
  p_subject text,
  p_description text,
  p_attachment_path text DEFAULT NULL
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_client_id uuid;
  v_row public.support_tickets%ROWTYPE;
BEGIN
  v_client_id := app_private.user_bound_client_id(p_tenant_id);
  IF v_client_id IS NULL THEN
    RAISE EXCEPTION 'هذا الحساب غير مرتبط بعميل.';
  END IF;
  IF coalesce(trim(p_subject), '') = '' OR coalesce(trim(p_description), '') = '' THEN
    RAISE EXCEPTION 'عنوان الشكوى والتفاصيل إجبارية.';
  END IF;
  IF p_department_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.support_departments d
    WHERE d.id = p_department_id AND d.tenant_id = p_tenant_id AND d.is_active = true
  ) THEN
    RAISE EXCEPTION 'اختر قسم دعم صحيح.';
  END IF;

  INSERT INTO public.support_tickets (
    tenant_id, code, client_id, department_id, subject, description, attachment_path, created_by
  ) VALUES (
    p_tenant_id,
    app_private.next_document_number(p_tenant_id, 'STK'),
    v_client_id, p_department_id, trim(p_subject), trim(p_description),
    nullif(trim(p_attachment_path), ''), auth.uid()
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.create_support_ticket(uuid, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_support_ticket(uuid, uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.assign_support_ticket(
  p_tenant_id uuid,
  p_ticket_id uuid,
  p_user_id uuid
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.support_tickets%ROWTYPE;
BEGIN
  IF NOT app_private.user_is_tenant_staff(p_tenant_id) THEN
    RAISE EXCEPTION 'غير مسموح.';
  END IF;
  UPDATE public.support_tickets
  SET assigned_user_id = p_user_id,
      status = CASE WHEN status = 'new' THEN 'in_progress' ELSE status END
  WHERE id = p_ticket_id AND tenant_id = p_tenant_id
  RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'الشكوى غير موجودة.';
  END IF;
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.assign_support_ticket(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_support_ticket(uuid, uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_support_ticket_status(
  p_tenant_id uuid,
  p_ticket_id uuid,
  p_status text
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.support_tickets%ROWTYPE;
BEGIN
  IF p_status NOT IN ('new', 'in_progress', 'closed') THEN
    RAISE EXCEPTION 'حالة غير مدعومة.';
  END IF;
  IF NOT (
    app_private.user_is_tenant_staff(p_tenant_id)
    OR EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = p_ticket_id AND t.tenant_id = p_tenant_id
        AND app_private.user_bound_client_id(p_tenant_id) = t.client_id
    )
  ) THEN
    RAISE EXCEPTION 'غير مسموح.';
  END IF;

  UPDATE public.support_tickets
  SET status = p_status,
      closed_at = CASE WHEN p_status = 'closed' THEN timezone('utc', now()) ELSE NULL END
  WHERE id = p_ticket_id AND tenant_id = p_tenant_id
  RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'الشكوى غير موجودة.';
  END IF;
  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.set_support_ticket_status(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_support_ticket_status(uuid, uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- RPCs: client requests
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_client_request(
  p_tenant_id uuid,
  p_request_type text,
  p_beneficiary text,
  p_delivery_method text,
  p_notes text DEFAULT NULL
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
    RAISE EXCEPTION 'هذا الحساب غير مرتبط بعميل.';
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

  v_prefix := CASE p_request_type
    WHEN 'settlement' THEN 'CRS'
    WHEN 'return' THEN 'CRR'
    ELSE 'CRP'
  END;

  INSERT INTO public.client_requests (
    tenant_id, code, client_id, request_type, beneficiary, delivery_method, notes, created_by
  ) VALUES (
    p_tenant_id,
    app_private.next_document_number(p_tenant_id, v_prefix),
    v_client_id, p_request_type, trim(p_beneficiary), p_delivery_method,
    nullif(trim(p_notes), ''), auth.uid()
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.create_client_request(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_client_request(uuid, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_client_request_status(
  p_tenant_id uuid,
  p_request_id uuid,
  p_status text,
  p_courier_id uuid DEFAULT NULL,
  p_return_manifest_id uuid DEFAULT NULL
)
RETURNS public.client_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.client_requests%ROWTYPE;
  v_is_staff boolean;
  v_is_owner boolean;
BEGIN
  IF p_status NOT IN ('scheduled', 'delivered', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'حالة غير مدعومة.';
  END IF;

  SELECT * INTO v_row FROM public.client_requests
  WHERE id = p_request_id AND tenant_id = p_tenant_id FOR UPDATE;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'الطلب غير موجود.';
  END IF;

  v_is_staff := app_private.user_is_tenant_staff(p_tenant_id);
  v_is_owner := app_private.user_bound_client_id(p_tenant_id) = v_row.client_id;

  IF p_status IN ('scheduled', 'delivered') AND NOT v_is_staff THEN
    RAISE EXCEPTION 'غير مسموح.';
  END IF;
  IF p_status IN ('completed', 'cancelled') AND NOT (v_is_staff OR v_is_owner) THEN
    RAISE EXCEPTION 'غير مسموح.';
  END IF;

  UPDATE public.client_requests
  SET status = p_status,
      courier_id = coalesce(p_courier_id, courier_id),
      return_manifest_id = coalesce(p_return_manifest_id, return_manifest_id),
      completed_at = CASE WHEN p_status = 'completed' THEN timezone('utc', now()) ELSE completed_at END
  WHERE id = p_request_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.update_client_request_status(uuid, uuid, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_client_request_status(uuid, uuid, text, uuid, uuid) TO authenticated;
