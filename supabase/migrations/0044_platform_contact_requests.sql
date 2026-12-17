-- Platform contact requests submitted from the public Inforix landing page.
-- Anyone may submit a request; only platform admins can read or update them.

CREATE TABLE IF NOT EXISTS public.platform_contact_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 2 AND 120),
  company_name text NOT NULL CHECK (length(btrim(company_name)) BETWEEN 2 AND 160),
  whatsapp text NOT NULL CHECK (length(btrim(whatsapp)) BETWEEN 6 AND 30),
  message text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS platform_contact_requests_created_at_idx
  ON public.platform_contact_requests (created_at DESC);

ALTER TABLE public.platform_contact_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_contact_requests_public_insert ON public.platform_contact_requests;
CREATE POLICY platform_contact_requests_public_insert
  ON public.platform_contact_requests
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS platform_contact_requests_admin_select ON public.platform_contact_requests;
CREATE POLICY platform_contact_requests_admin_select
  ON public.platform_contact_requests
  FOR SELECT
  TO authenticated
  USING (app_private.current_user_is_platform_admin());

DROP POLICY IF EXISTS platform_contact_requests_admin_update ON public.platform_contact_requests;
CREATE POLICY platform_contact_requests_admin_update
  ON public.platform_contact_requests
  FOR UPDATE
  TO authenticated
  USING (app_private.current_user_is_platform_admin())
  WITH CHECK (app_private.current_user_is_platform_admin());

REVOKE ALL ON public.platform_contact_requests FROM PUBLIC;
GRANT INSERT ON public.platform_contact_requests TO anon, authenticated;
GRANT SELECT, UPDATE ON public.platform_contact_requests TO authenticated;
