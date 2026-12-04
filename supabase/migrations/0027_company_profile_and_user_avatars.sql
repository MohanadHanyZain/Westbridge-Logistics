-- ============================================================================
-- 0027 — Company profile for printing/invoices + user profile avatars
-- ============================================================================
-- The company profile is the official letterhead used by every printed
-- document (waybills, statements, invoices, reports). It is tenant-scoped and
-- editable only by the company owner/admin.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tenant_company_profiles (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_name text NOT NULL CHECK (char_length(trim(company_name)) BETWEEN 2 AND 160),
  mobile text,
  owner_name text,
  email text,
  activity text,
  website text,
  commercial_register text,
  tax_region text,
  tax_card_number text,
  report_header text,
  report_footer text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

DROP TRIGGER IF EXISTS trg_tenant_company_profiles_updated_at ON public.tenant_company_profiles;
CREATE TRIGGER trg_tenant_company_profiles_updated_at
  BEFORE UPDATE ON public.tenant_company_profiles
  FOR EACH ROW EXECUTE FUNCTION app_private.set_updated_at();

ALTER TABLE public.tenant_company_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_company_profiles FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_company_profiles_select_policy ON public.tenant_company_profiles;
CREATE POLICY tenant_company_profiles_select_policy ON public.tenant_company_profiles
  FOR SELECT USING (
    app_private.user_belongs_to_tenant(tenant_id)
    OR app_private.current_user_is_platform_admin()
  );

-- ----------------------------------------------------------------------------
-- Read the company profile (any active member of the tenant)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_tenant_company_profile(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_row public.tenant_company_profiles%ROWTYPE;
  v_tenant public.tenants%ROWTYPE;
BEGIN
  IF NOT (
    app_private.user_belongs_to_tenant(p_tenant_id)
    OR app_private.current_user_is_platform_admin()
  ) THEN
    RAISE EXCEPTION 'غير مصرح بالوصول إلى بيانات الشركة.';
  END IF;

  SELECT * INTO v_tenant FROM public.tenants WHERE id = p_tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الشركة غير موجودة.';
  END IF;

  SELECT * INTO v_row FROM public.tenant_company_profiles WHERE tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'tenant_id', p_tenant_id,
      'company_name', v_tenant.name,
      'mobile', NULL,
      'owner_name', NULL,
      'email', NULL,
      'activity', NULL,
      'website', NULL,
      'commercial_register', NULL,
      'tax_region', NULL,
      'tax_card_number', NULL,
      'report_header', NULL,
      'report_footer', NULL
    );
  END IF;

  RETURN jsonb_build_object(
    'tenant_id', v_row.tenant_id,
    'company_name', v_row.company_name,
    'mobile', v_row.mobile,
    'owner_name', v_row.owner_name,
    'email', v_row.email,
    'activity', v_row.activity,
    'website', v_row.website,
    'commercial_register', v_row.commercial_register,
    'tax_region', v_row.tax_region,
    'tax_card_number', v_row.tax_card_number,
    'report_header', v_row.report_header,
    'report_footer', v_row.report_footer,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_tenant_company_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_tenant_company_profile(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- Save the company profile (company owner/admin only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_tenant_company_profile(
  p_tenant_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_name text := trim(COALESCE(p_payload ->> 'company_name', ''));
  v_row public.tenant_company_profiles%ROWTYPE;
BEGIN
  IF NOT (
    app_private.current_user_is_platform_super_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
  ) THEN
    RAISE EXCEPTION 'تعديل بيانات الشركة مقتصر على إدارة الشركة.';
  END IF;

  IF char_length(v_name) < 2 THEN
    RAISE EXCEPTION 'اسم الشركة مطلوب (حرفان على الأقل).';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id) THEN
    RAISE EXCEPTION 'الشركة غير موجودة.';
  END IF;

  INSERT INTO public.tenant_company_profiles (
    tenant_id, company_name, mobile, owner_name, email, activity, website,
    commercial_register, tax_region, tax_card_number, report_header, report_footer,
    updated_by
  ) VALUES (
    p_tenant_id,
    v_name,
    NULLIF(trim(COALESCE(p_payload ->> 'mobile', '')), ''),
    NULLIF(trim(COALESCE(p_payload ->> 'owner_name', '')), ''),
    NULLIF(trim(COALESCE(p_payload ->> 'email', '')), ''),
    NULLIF(trim(COALESCE(p_payload ->> 'activity', '')), ''),
    NULLIF(trim(COALESCE(p_payload ->> 'website', '')), ''),
    NULLIF(trim(COALESCE(p_payload ->> 'commercial_register', '')), ''),
    NULLIF(trim(COALESCE(p_payload ->> 'tax_region', '')), ''),
    NULLIF(trim(COALESCE(p_payload ->> 'tax_card_number', '')), ''),
    NULLIF(trim(COALESCE(p_payload ->> 'report_header', '')), ''),
    NULLIF(trim(COALESCE(p_payload ->> 'report_footer', '')), ''),
    auth.uid()
  )
  ON CONFLICT (tenant_id) DO UPDATE SET
    company_name = EXCLUDED.company_name,
    mobile = EXCLUDED.mobile,
    owner_name = EXCLUDED.owner_name,
    email = EXCLUDED.email,
    activity = EXCLUDED.activity,
    website = EXCLUDED.website,
    commercial_register = EXCLUDED.commercial_register,
    tax_region = EXCLUDED.tax_region,
    tax_card_number = EXCLUDED.tax_card_number,
    report_header = EXCLUDED.report_header,
    report_footer = EXCLUDED.report_footer,
    updated_by = auth.uid();

  -- The company display name is used across the shell, documents and portal.
  UPDATE public.tenants SET name = v_name WHERE id = p_tenant_id;

  SELECT * INTO v_row FROM public.tenant_company_profiles WHERE tenant_id = p_tenant_id;

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source)
  VALUES (p_tenant_id, auth.uid(), 'company_profile_saved', 'tenant_company_profile', p_tenant_id,
    to_jsonb(v_row), 'server');

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.save_tenant_company_profile(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_tenant_company_profile(uuid, jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- User avatars: the signed-in user can change their own photo, company admins
-- can change the photo of their team members.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_my_profile_avatar(p_avatar_path text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_path text := NULLIF(trim(COALESCE(p_avatar_path, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول أولاً.';
  END IF;
  IF v_path IS NOT NULL AND char_length(v_path) > 1024 THEN
    RAISE EXCEPTION 'رابط الصورة طويل جداً.';
  END IF;

  UPDATE public.profiles
  SET avatar_path = v_path
  WHERE id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_profile_avatar(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile_avatar(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_member_profile_avatar(
  p_tenant_id uuid,
  p_membership_id uuid,
  p_avatar_path text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_user_id uuid;
  v_path text := NULLIF(trim(COALESCE(p_avatar_path, '')), '');
BEGIN
  IF NOT (
    app_private.current_user_is_platform_super_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
  ) THEN
    RAISE EXCEPTION 'تعديل صورة المستخدم مقتصر على إدارة الشركة.';
  END IF;

  SELECT user_id INTO v_user_id
  FROM public.tenant_memberships
  WHERE id = p_membership_id AND tenant_id = p_tenant_id;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'المستخدم غير موجود داخل الشركة.';
  END IF;

  UPDATE public.profiles SET avatar_path = v_path WHERE id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_member_profile_avatar(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_member_profile_avatar(uuid, uuid, text) TO authenticated;

-- Storage policy for self-uploaded avatars (bucket created in phase 13).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'user-avatars') THEN
    EXECUTE 'DROP POLICY IF EXISTS user_avatars_authenticated_read ON storage.objects';
    EXECUTE 'CREATE POLICY user_avatars_authenticated_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id = ''user-avatars'')';
    EXECUTE 'DROP POLICY IF EXISTS user_avatars_owner_write ON storage.objects';
    EXECUTE 'CREATE POLICY user_avatars_owner_write ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = ''user-avatars'')';
  END IF;
END;
$$;
