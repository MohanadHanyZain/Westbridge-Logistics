-- 0043_onboarding_numbering_reports_broadcast.sql
-- 1. Seed account 2103 (prepaid client balances) for every tenant, now and for
--    every new tenant created through the default chart of accounts.
-- 2. Fix the numbering_sequences entity_key check: accept the uppercase keys the
--    RPCs pass (STK, CRR, CRS, CRP, SPK) and normalize every key to lowercase.
-- 3. Make the executive report revenue read the realized accounting revenue from
--    the general ledger, so it matches the trial balance.
-- 4. Save the courier name and the delivery date on client requests (CRR).
-- 5. Platform broadcast notifications (Super Admin -> all users of one company
--    or of all companies), with logo support handled by the push dispatcher.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Account 2103: prepaid client balances
-- ----------------------------------------------------------------------------
INSERT INTO public.chart_of_accounts (
  tenant_id, code, name, account_type, parent_id, is_group, is_system, is_active
)
SELECT
  t.id,
  '2103',
  'أرصدة العملاء المدفوعة مقدماً',
  'liability',
  (SELECT p.id FROM public.chart_of_accounts p
    WHERE p.tenant_id = t.id AND p.code = '2000' LIMIT 1),
  false,
  true,
  true
FROM public.tenants t
WHERE NOT EXISTS (
  SELECT 1 FROM public.chart_of_accounts c
  WHERE c.tenant_id = t.id AND c.code = '2103'
);

-- New tenants: when the liabilities group (2000) is seeded, add 2103 with it.
CREATE OR REPLACE FUNCTION app_private.seed_prepaid_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.code = '2000' THEN
    INSERT INTO public.chart_of_accounts (
      tenant_id, code, name, account_type, parent_id, is_group, is_system, is_active
    )
    VALUES (
      NEW.tenant_id, '2103', 'أرصدة العملاء المدفوعة مقدماً', 'liability',
      NEW.id, false, true, true
    )
    ON CONFLICT (tenant_id, code) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chart_of_accounts_seed_prepaid ON public.chart_of_accounts;
CREATE TRIGGER trg_chart_of_accounts_seed_prepaid
  AFTER INSERT ON public.chart_of_accounts
  FOR EACH ROW EXECUTE FUNCTION app_private.seed_prepaid_account();

-- ----------------------------------------------------------------------------
-- 2. Numbering sequences: accept and normalize the entity key
-- ----------------------------------------------------------------------------
ALTER TABLE public.numbering_sequences
  DROP CONSTRAINT IF EXISTS numbering_sequences_entity_key_check;

ALTER TABLE public.numbering_sequences
  ADD CONSTRAINT numbering_sequences_entity_key_check
  CHECK (entity_key ~ '^[A-Za-z0-9_]{2,40}$');

CREATE OR REPLACE FUNCTION app_private.next_document_number(
  p_tenant_id uuid,
  p_entity_key text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_seq public.numbering_sequences%ROWTYPE;
  v_formatted text;
  v_default_prefix text;
  v_default_padding integer;
  v_key text := lower(trim(COALESCE(p_entity_key, '')));
BEGIN
  IF v_key = '' THEN
    RAISE EXCEPTION 'مفتاح الترقيم مطلوب.';
  END IF;

  SELECT * INTO v_seq
  FROM public.numbering_sequences
  WHERE tenant_id = p_tenant_id
    AND entity_key = v_key
  FOR UPDATE;

  IF v_seq.id IS NULL THEN
    -- Keep an existing row that was stored with another case.
    SELECT * INTO v_seq
    FROM public.numbering_sequences
    WHERE tenant_id = p_tenant_id
      AND lower(entity_key) = v_key
    FOR UPDATE;
  END IF;

  IF v_seq.id IS NULL THEN
    v_default_prefix := CASE v_key
      WHEN 'shipments' THEN 'SHP'
      WHEN 'shipment' THEN 'SHP'
      WHEN 'pickup_lists' THEN 'PKP'
      WHEN 'warehouse_manifests' THEN 'WRH'
      WHEN 'transfer_lists' THEN 'TRF'
      WHEN 'delivery_lists' THEN 'DLV'
      WHEN 'redelivery_lists' THEN 'RDL'
      WHEN 'courier_return_handovers' THEN 'RTH'
      WHEN 'return_dispatch_lists' THEN 'RTD'
      WHEN 'return_lists' THEN 'RTN'
      WHEN 'courier_collections' THEN 'COL'
      WHEN 'client_settlements' THEN 'CST'
      WHEN 'courier_commission_payouts' THEN 'CMP'
      WHEN 'cashbox_transfers' THEN 'CTR'
      WHEN 'cashbox_transactions' THEN 'CTX'
      WHEN 'receipt_vouchers' THEN 'RCV'
      WHEN 'payment_vouchers' THEN 'PAY'
      WHEN 'journal_entry' THEN 'JENT'
      WHEN 'journal_entries' THEN 'JENT'
      WHEN 'client_pickup_requests' THEN 'REQ'
      WHEN 'clients' THEN 'CL'
      WHEN 'stk' THEN 'STK'
      WHEN 'support_tickets' THEN 'STK'
      WHEN 'crs' THEN 'CRS'
      WHEN 'crr' THEN 'CRR'
      WHEN 'crp' THEN 'CRP'
      WHEN 'spk' THEN 'SPK'
      ELSE upper(left(v_key, 6))
    END;

    v_default_padding := CASE
      WHEN v_key IN ('shipments', 'shipment') THEN 7
      WHEN v_key = 'clients' THEN 4
      ELSE 6
    END;

    INSERT INTO public.numbering_sequences (tenant_id, entity_key, label, prefix, next_number, padding_length)
    VALUES (p_tenant_id, v_key, v_key, v_default_prefix, 1, v_default_padding)
    RETURNING * INTO v_seq;
  END IF;

  v_formatted := v_seq.prefix || '-' || lpad(v_seq.next_number::text, v_seq.padding_length, '0');

  UPDATE public.numbering_sequences
  SET next_number = v_seq.next_number + 1
  WHERE id = v_seq.id;

  RETURN v_formatted;
END;
$$;

REVOKE ALL ON FUNCTION app_private.next_document_number(uuid, text) FROM PUBLIC, anon, authenticated;

-- Backfill the sequences used by support tickets, client requests and storage.
INSERT INTO public.numbering_sequences (tenant_id, entity_key, label, prefix, next_number, padding_length)
SELECT t.id, s.entity_key, s.label, s.prefix, 1, 6
FROM public.tenants t
CROSS JOIN (
  VALUES
    ('stk', 'الشكاوى والدعم', 'STK'),
    ('crs', 'طلبات التسوية المالية', 'CRS'),
    ('crr', 'طلبات المرتجعات', 'CRR'),
    ('crp', 'طلبات مواد التغليف', 'CRP'),
    ('spk', 'طلبات استلام المخزن', 'SPK')
) AS s(entity_key, label, prefix)
ON CONFLICT (tenant_id, entity_key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. Executive report: realized revenue from the general ledger
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.get_executive_operations_report_v1(uuid,date,date,uuid,uuid)') IS NULL THEN
    ALTER FUNCTION public.get_executive_operations_report(uuid, date, date, uuid, uuid)
      RENAME TO get_executive_operations_report_v1;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_executive_operations_report(
  p_tenant_id uuid,
  p_date_from date DEFAULT NULL,
  p_date_to date DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_client_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_report jsonb;
  v_realized_revenue numeric(14,2) := 0;
  v_operational_fees numeric(14,2) := 0;
BEGIN
  v_report := public.get_executive_operations_report_v1(
    p_tenant_id, p_date_from, p_date_to, p_branch_id, p_client_id
  );

  SELECT COALESCE(SUM(l.credit - l.debit), 0)
  INTO v_realized_revenue
  FROM public.journal_entry_lines l
  JOIN public.journal_entries e
    ON e.id = l.entry_id AND e.tenant_id = l.tenant_id
  JOIN public.chart_of_accounts a
    ON a.id = l.account_id AND a.tenant_id = l.tenant_id
  WHERE l.tenant_id = p_tenant_id
    AND a.code IN ('4101', '4102')
    AND e.status <> 'cancelled'
    AND (p_date_from IS NULL OR e.entry_date >= p_date_from)
    AND (p_date_to IS NULL OR e.entry_date <= p_date_to)
    AND (p_branch_id IS NULL OR l.branch_id = p_branch_id);

  v_operational_fees := COALESCE((v_report #>> '{kpis,total_shipping_revenue}')::numeric, 0);

  RETURN jsonb_set(
    jsonb_set(
      jsonb_set(v_report, '{kpis,total_shipping_revenue}', to_jsonb(v_realized_revenue), true),
      '{kpis,total_operational_fees}', to_jsonb(v_operational_fees), true
    ),
    '{kpis,revenue_source}', to_jsonb('general_ledger'::text), true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_executive_operations_report(uuid, date, date, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_executive_operations_report(uuid, date, date, uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Client requests: courier name and delivery date snapshot (CRR)
-- ----------------------------------------------------------------------------
ALTER TABLE public.client_requests
  ADD COLUMN IF NOT EXISTS courier_name_snapshot text,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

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
  v_courier_name text;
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

  IF p_courier_id IS NOT NULL THEN
    SELECT c.name INTO v_courier_name
    FROM public.couriers c
    WHERE c.id = p_courier_id AND c.tenant_id = p_tenant_id;
  END IF;

  UPDATE public.client_requests
  SET status = p_status,
      courier_id = coalesce(p_courier_id, courier_id),
      courier_name_snapshot = coalesce(v_courier_name, courier_name_snapshot),
      return_manifest_id = coalesce(p_return_manifest_id, return_manifest_id),
      delivered_at = CASE
        WHEN p_status = 'delivered' AND delivered_at IS NULL THEN timezone('utc', now())
        ELSE delivered_at
      END,
      completed_at = CASE WHEN p_status = 'completed' THEN timezone('utc', now()) ELSE completed_at END
  WHERE id = p_request_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.update_client_request_status(uuid, uuid, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_client_request_status(uuid, uuid, text, uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Platform broadcast notifications
-- ----------------------------------------------------------------------------
ALTER TABLE public.tenant_settings
  ADD COLUMN IF NOT EXISTS hide_platform_footer boolean NOT NULL DEFAULT false;

ALTER TABLE public.tenant_company_profiles
  ADD COLUMN IF NOT EXISTS hide_platform_footer boolean NOT NULL DEFAULT false;

-- White-label: the company can hide the "تطوير شركة ركيز" footer.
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
      'report_footer', NULL,
      'hide_platform_footer', false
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
    'hide_platform_footer', v_row.hide_platform_footer,
    'updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_tenant_company_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_tenant_company_profile(uuid) TO authenticated;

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
  v_hide_footer boolean := COALESCE((p_payload ->> 'hide_platform_footer')::boolean, false);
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
    hide_platform_footer, updated_by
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
    v_hide_footer,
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
    hide_platform_footer = EXCLUDED.hide_platform_footer,
    updated_by = auth.uid();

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

CREATE TABLE IF NOT EXISTS public.platform_broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'tenant_admins')),
  title text NOT NULL,
  body text NOT NULL,
  action_path text NOT NULL DEFAULT '/',
  recipients_count integer NOT NULL DEFAULT 0,
  push_queued_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_broadcasts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_broadcasts_select_policy ON public.platform_broadcasts;
CREATE POLICY platform_broadcasts_select_policy ON public.platform_broadcasts
  FOR SELECT TO authenticated
  USING (app_private.current_user_is_platform_super_admin());

DROP POLICY IF EXISTS platform_broadcasts_insert_policy ON public.platform_broadcasts;
CREATE POLICY platform_broadcasts_insert_policy ON public.platform_broadcasts
  FOR INSERT TO authenticated
  WITH CHECK (app_private.current_user_is_platform_super_admin());

CREATE OR REPLACE FUNCTION public.platform_broadcast_notification(
  p_title text,
  p_body text,
  p_action_path text DEFAULT '/',
  p_tenant_id uuid DEFAULT NULL,
  p_audience text DEFAULT 'all'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_title text := trim(COALESCE(p_title, ''));
  v_body text := trim(COALESCE(p_body, ''));
  v_path text := COALESCE(NULLIF(trim(p_action_path), ''), '/');
  v_broadcast_id uuid;
  v_recipients integer := 0;
  v_push integer := 0;
BEGIN
  IF NOT app_private.current_user_is_platform_super_admin() THEN
    RAISE EXCEPTION 'هذه العملية متاحة فقط لمدير المنصة الرئيسي.';
  END IF;

  IF char_length(v_title) < 2 OR char_length(v_body) < 2 THEN
    RAISE EXCEPTION 'عنوان الإشعار ونصه مطلوبان.';
  END IF;

  IF left(v_path, 1) <> '/' THEN
    v_path := '/' || v_path;
  END IF;

  IF p_audience NOT IN ('all', 'tenant_admins') THEN
    RAISE EXCEPTION 'نطاق الإرسال غير مدعوم.';
  END IF;

  IF p_tenant_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.tenants t WHERE t.id = p_tenant_id
  ) THEN
    RAISE EXCEPTION 'الشركة غير موجودة.';
  END IF;

  INSERT INTO public.notifications (
    tenant_id, recipient_user_id, category, title, body, action_path
  )
  SELECT m.tenant_id, m.user_id, 'system', v_title, v_body, v_path
  FROM public.tenant_memberships m
  JOIN public.profiles p ON p.id = m.user_id AND p.is_active = true
  WHERE m.is_active = true
    AND (p_tenant_id IS NULL OR m.tenant_id = p_tenant_id)
    AND (p_audience = 'all' OR m.role_key IN ('company_owner', 'company_admin'));

  GET DIAGNOSTICS v_recipients = ROW_COUNT;

  SELECT COUNT(*) INTO v_push
  FROM public.notification_deliveries d
  JOIN public.notifications n ON n.id = d.notification_id AND n.tenant_id = d.tenant_id
  WHERE d.channel = 'webpush'
    AND d.status = 'pending'
    AND n.title = v_title
    AND n.body = v_body
    AND n.created_at > now() - interval '5 minutes';

  INSERT INTO public.platform_broadcasts (
    created_by, tenant_id, audience, title, body, action_path,
    recipients_count, push_queued_count
  )
  VALUES (
    auth.uid(), p_tenant_id, p_audience, v_title, v_body, v_path,
    v_recipients, v_push
  )
  RETURNING id INTO v_broadcast_id;

  RETURN jsonb_build_object(
    'broadcast_id', v_broadcast_id,
    'recipients', v_recipients,
    'push_queued', v_push
  );
END;
$$;

REVOKE ALL ON FUNCTION public.platform_broadcast_notification(text, text, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_broadcast_notification(text, text, text, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_platform_broadcasts(p_limit integer DEFAULT 20)
RETURNS SETOF public.platform_broadcasts
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  SELECT *
  FROM public.platform_broadcasts
  WHERE app_private.current_user_is_platform_super_admin()
  ORDER BY created_at DESC
  LIMIT greatest(1, least(COALESCE(p_limit, 20), 100));
$$;

REVOKE ALL ON FUNCTION public.list_platform_broadcasts(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_platform_broadcasts(integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Clean stored cashbox names: remove a trailing dot or bullet.
--    Example: "خزينة الجيزة." becomes "خزينة الجيزة".
-- ----------------------------------------------------------------------------
UPDATE public.cashboxes
SET name = regexp_replace(regexp_replace(trim(name), '[.]+$', ''), '[•]+$', '')
WHERE trim(name) ~ '[.•]+$';
