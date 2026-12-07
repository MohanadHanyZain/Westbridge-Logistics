-- ============================================================================
-- Migration 0032: Automatic journals, PREPAID funding guard and ledger fixes
-- ============================================================================
-- 1. Posts balanced journal entries when COL / CMP / CST documents are approved.
-- 2. Blocks PREPAID shipments whose paid balance does not cover the shipping fee.
-- 3. Makes the courier ledger count every collected return fee as debit custody.
-- 4. Repairs delivery lists left open with no pending items.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Account resolution + balanced journal poster
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.resolve_ledger_account(
  p_tenant_id uuid,
  p_preferred_account_id uuid,
  p_fallback_code text
)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_account_id uuid;
BEGIN
  IF p_preferred_account_id IS NOT NULL THEN
    SELECT id INTO v_account_id
    FROM public.chart_of_accounts
    WHERE tenant_id = p_tenant_id
      AND id = p_preferred_account_id
      AND archived_at IS NULL
      AND is_group = false;
    IF v_account_id IS NOT NULL THEN
      RETURN v_account_id;
    END IF;
  END IF;

  SELECT id INTO v_account_id
  FROM public.chart_of_accounts
  WHERE tenant_id = p_tenant_id
    AND code = p_fallback_code
    AND archived_at IS NULL
    AND is_group = false
  LIMIT 1;

  RETURN v_account_id;
END;
$$;

REVOKE ALL ON FUNCTION app_private.resolve_ledger_account(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.post_balanced_journal_entry(
  p_tenant_id uuid,
  p_entry_date date,
  p_branch_id uuid,
  p_reference_type text,
  p_reference_id uuid,
  p_reference_code text,
  p_description text,
  p_lines jsonb,
  p_journal_code text DEFAULT 'JRN-GEN'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_existing uuid;
  v_entry_id uuid;
  v_entry_code text;
  v_journal_id uuid;
  v_line jsonb;
  v_account_id uuid;
  v_debit numeric(14,2);
  v_credit numeric(14,2);
  v_total_debit numeric(14,2) := 0;
  v_total_credit numeric(14,2) := 0;
  v_valid_lines integer := 0;
BEGIN
  IF p_reference_id IS NOT NULL THEN
    SELECT id INTO v_existing
    FROM public.journal_entries
    WHERE tenant_id = p_tenant_id
      AND reference_type = p_reference_type
      AND reference_id = p_reference_id
      AND status <> 'cancelled'
    LIMIT 1;
    IF v_existing IS NOT NULL THEN
      RETURN v_existing;
    END IF;
  END IF;

  FOR v_line IN SELECT * FROM jsonb_array_elements(COALESCE(p_lines, '[]'::jsonb)) LOOP
    v_debit := ROUND(COALESCE((v_line->>'debit')::numeric, 0), 2);
    v_credit := ROUND(COALESCE((v_line->>'credit')::numeric, 0), 2);
    IF v_debit < 0 OR v_credit < 0 OR (v_debit > 0 AND v_credit > 0) THEN
      RAISE EXCEPTION 'سطر قيد غير صالح في مستند %.', p_reference_code;
    END IF;
    v_account_id := (v_line->>'account_id')::uuid;
    IF v_account_id IS NOT NULL AND (v_debit > 0 OR v_credit > 0) THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.chart_of_accounts
        WHERE tenant_id = p_tenant_id AND id = v_account_id AND archived_at IS NULL
      ) THEN
        RAISE EXCEPTION 'حساب غير صالح في قيد المستند %.', p_reference_code;
      END IF;
      v_total_debit := v_total_debit + v_debit;
      v_total_credit := v_total_credit + v_credit;
      v_valid_lines := v_valid_lines + 1;
    END IF;
  END LOOP;

  IF v_valid_lines < 2 OR v_total_debit = 0 THEN
    RETURN NULL;
  END IF;

  IF v_total_debit <> v_total_credit THEN
    RAISE EXCEPTION 'القيد الآلي للمستند % غير متوازن: مدين % دائن %.',
      p_reference_code, v_total_debit, v_total_credit;
  END IF;

  SELECT id INTO v_journal_id
  FROM public.auxiliary_journals
  WHERE tenant_id = p_tenant_id AND code = p_journal_code
  LIMIT 1;

  v_entry_code := app_private.next_document_number(p_tenant_id, 'journal_entry');

  INSERT INTO public.journal_entries (
    tenant_id, entry_code, entry_date, journal_id, branch_id,
    reference_type, reference_id, reference_code, description,
    total_debit, total_credit, status, created_by
  )
  VALUES (
    p_tenant_id, v_entry_code, COALESCE(p_entry_date, CURRENT_DATE), v_journal_id, p_branch_id,
    p_reference_type, p_reference_id, p_reference_code,
    COALESCE(NULLIF(trim(p_description), ''), 'قيد آلي للمستند ' || p_reference_code),
    v_total_debit, v_total_credit, 'draft', auth.uid()
  )
  RETURNING id INTO v_entry_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(COALESCE(p_lines, '[]'::jsonb)) LOOP
    v_debit := ROUND(COALESCE((v_line->>'debit')::numeric, 0), 2);
    v_credit := ROUND(COALESCE((v_line->>'credit')::numeric, 0), 2);
    v_account_id := (v_line->>'account_id')::uuid;
    IF v_account_id IS NOT NULL AND (v_debit > 0 OR v_credit > 0) THEN
      INSERT INTO public.journal_entry_lines (
        tenant_id, entry_id, account_id, branch_id, debit, credit, description
      )
      VALUES (
        p_tenant_id, v_entry_id, v_account_id, p_branch_id,
        v_debit, v_credit, NULLIF(trim(COALESCE(v_line->>'description', '')), '')
      );
    END IF;
  END LOOP;

  -- Approve after the balanced lines exist so app_private.enforce_journal_balance passes.
  UPDATE public.journal_entries
  SET status = 'approved', approved_at = now(), approved_by = auth.uid()
  WHERE id = v_entry_id AND tenant_id = p_tenant_id;

  RETURN v_entry_id;
END;
$$;

REVOKE ALL ON FUNCTION app_private.post_balanced_journal_entry(uuid, date, uuid, text, uuid, text, text, jsonb, text) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. COL: approve courier cash collection -> Dr cash / Cr client COD payable
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'approve_courier_collection_voucher_internal'
  ) THEN
    ALTER FUNCTION public.approve_courier_collection_voucher(uuid, uuid)
      RENAME TO approve_courier_collection_voucher_internal;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_courier_collection_voucher_internal(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.approve_courier_collection_voucher(
  p_tenant_id uuid,
  p_voucher_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_res jsonb;
  v_voucher public.courier_collection_vouchers%ROWTYPE;
  v_cash_account uuid;
  v_client_account uuid;
  v_client_row record;
  v_allocated numeric(14,2) := 0;
  v_remaining numeric(14,2);
  v_lines jsonb := '[]'::jsonb;
  v_entry_id uuid;
BEGIN
  v_res := public.approve_courier_collection_voucher_internal(p_tenant_id, p_voucher_id);

  SELECT * INTO v_voucher
  FROM public.courier_collection_vouchers
  WHERE tenant_id = p_tenant_id AND id = p_voucher_id;

  IF v_voucher.total_collected_amount > 0 THEN
    SELECT ledger_account_id INTO v_cash_account
    FROM public.cashboxes
    WHERE tenant_id = p_tenant_id AND id = v_voucher.cashbox_id;
    v_cash_account := app_private.resolve_ledger_account(p_tenant_id, v_cash_account, '1101');

    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_cash_account, 'debit', v_voucher.total_collected_amount, 'credit', 0, 'description', 'نقدية بالخزينة - ' || v_voucher.voucher_code)
    );

    -- Credit each merchant's COD payable separately; one voucher may cover several merchants.
    FOR v_client_row IN
      SELECT s.client_id, ROUND(SUM(i.collected_amount), 2) AS amount
      FROM public.courier_collection_items i
      JOIN public.shipments s ON s.tenant_id = i.tenant_id AND s.id = i.shipment_id
      WHERE i.tenant_id = p_tenant_id AND i.voucher_id = v_voucher.id
      GROUP BY s.client_id
      HAVING ROUND(SUM(i.collected_amount), 2) > 0
    LOOP
      v_client_account := NULL;
      SELECT ledger_account_id INTO v_client_account
      FROM public.clients
      WHERE tenant_id = p_tenant_id AND id = v_client_row.client_id;
      v_client_account := app_private.resolve_ledger_account(p_tenant_id, v_client_account, '2102');

      IF v_client_account IS NULL THEN
        RAISE EXCEPTION 'لا يوجد حساب مستحقات للتاجر في سند التحصيل %.', v_voucher.voucher_code;
      END IF;

      v_lines := v_lines || jsonb_build_array(
        jsonb_build_object('account_id', v_client_account, 'debit', 0, 'credit', v_client_row.amount, 'description', 'مستحقات التاجر - ' || v_voucher.voucher_code)
      );
      v_allocated := v_allocated + v_client_row.amount;
    END LOOP;

    -- Any amount not tied to a shipment stays in the general COD payable account.
    v_remaining := ROUND(v_voucher.total_collected_amount - v_allocated, 2);
    IF v_remaining > 0 THEN
      v_client_account := app_private.resolve_ledger_account(p_tenant_id, NULL, '2102');
      IF v_client_account IS NULL THEN
        RAISE EXCEPTION 'لا يوجد حساب مستحقات COD لتسجيل سند التحصيل %.', v_voucher.voucher_code;
      END IF;
      v_lines := v_lines || jsonb_build_array(
        jsonb_build_object('account_id', v_client_account, 'debit', 0, 'credit', v_remaining, 'description', 'مستحقات COD عامة - ' || v_voucher.voucher_code)
      );
    END IF;

    v_entry_id := app_private.post_balanced_journal_entry(
      p_tenant_id,
      v_voucher.voucher_date,
      v_voucher.branch_id,
      'courier_collection',
      v_voucher.id,
      v_voucher.voucher_code,
      'توريد نقدية COD من المندوب بسند ' || v_voucher.voucher_code,
      v_lines,
      'JRN-CASH'
    );
  END IF;

  RETURN COALESCE(v_res, '{}'::jsonb) || jsonb_build_object('journal_entry_id', v_entry_id);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_courier_collection_voucher(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_courier_collection_voucher(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. CMP: approve commission payout -> Dr commission expense / Cr cash
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'approve_courier_commission_payout_internal'
  ) THEN
    ALTER FUNCTION public.approve_courier_commission_payout(uuid, uuid)
      RENAME TO approve_courier_commission_payout_internal;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_courier_commission_payout_internal(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.approve_courier_commission_payout(
  p_tenant_id uuid,
  p_payout_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_res jsonb;
  v_payout public.courier_commission_payouts%ROWTYPE;
  v_cash_account uuid;
  v_expense_account uuid;
  v_entry_id uuid;
BEGIN
  v_res := public.approve_courier_commission_payout_internal(p_tenant_id, p_payout_id);

  SELECT * INTO v_payout
  FROM public.courier_commission_payouts
  WHERE tenant_id = p_tenant_id AND id = p_payout_id;

  IF v_payout.net_payout_amount > 0 THEN
    SELECT ledger_account_id INTO v_cash_account
    FROM public.cashboxes
    WHERE tenant_id = p_tenant_id AND id = v_payout.cashbox_id;

    v_cash_account := app_private.resolve_ledger_account(p_tenant_id, v_cash_account, '1101');
    v_expense_account := app_private.resolve_ledger_account(p_tenant_id, NULL, '5101');

    IF v_cash_account IS NOT NULL AND v_expense_account IS NOT NULL THEN
      v_entry_id := app_private.post_balanced_journal_entry(
        p_tenant_id,
        v_payout.payout_date,
        v_payout.branch_id,
        'commission_payout',
        v_payout.id,
        v_payout.payout_code,
        'صرف عمولات مناديب بسند ' || v_payout.payout_code,
        jsonb_build_array(
          jsonb_build_object('account_id', v_expense_account, 'debit', v_payout.net_payout_amount, 'credit', 0, 'description', 'مصروف عمولات المناديب - ' || v_payout.payout_code),
          jsonb_build_object('account_id', v_cash_account, 'debit', 0, 'credit', v_payout.net_payout_amount, 'description', 'صرف نقدي من الخزينة - ' || v_payout.payout_code)
        ),
        'JRN-STL'
      );
    END IF;
  END IF;

  RETURN COALESCE(v_res, '{}'::jsonb) || jsonb_build_object('journal_entry_id', v_entry_id);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_courier_commission_payout(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_courier_commission_payout(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. CST: approve client settlement -> client payable / revenue / cash
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'approve_client_settlement_internal'
  ) THEN
    ALTER FUNCTION public.approve_client_settlement(uuid, uuid)
      RENAME TO approve_client_settlement_internal;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_client_settlement_internal(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.approve_client_settlement(
  p_tenant_id uuid,
  p_settlement_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_res jsonb;
  v_stl public.client_settlements%ROWTYPE;
  v_cash_account uuid;
  v_client_account uuid;
  v_revenue_account uuid;
  v_gross numeric(14,2);
  v_ship numeric(14,2);
  v_ret numeric(14,2);
  v_net numeric(14,2);
  v_adj numeric(14,2);
  v_cash_in numeric(14,2);
  v_cash_out numeric(14,2);
  v_lines jsonb := '[]'::jsonb;
  v_entry_id uuid;
BEGIN
  v_res := public.approve_client_settlement_internal(p_tenant_id, p_settlement_id);

  SELECT * INTO v_stl
  FROM public.client_settlements
  WHERE tenant_id = p_tenant_id AND id = p_settlement_id;

  v_gross := ROUND(COALESCE(v_stl.gross_cod_collected, 0), 2);
  v_ship := ROUND(COALESCE(v_stl.shipping_fees_deducted, 0), 2);
  v_ret := ROUND(COALESCE(v_stl.return_fees_deducted, 0), 2);
  v_net := ROUND(COALESCE(v_stl.net_payable_amount, 0), 2);
  v_adj := ROUND(COALESCE(v_stl.adjustment_amount, 0), 2);
  v_cash_out := GREATEST(v_net, 0);
  v_cash_in := GREATEST(-v_net, 0);

  SELECT ledger_account_id INTO v_client_account
  FROM public.clients
  WHERE tenant_id = p_tenant_id AND id = v_stl.client_id;
  v_client_account := app_private.resolve_ledger_account(p_tenant_id, v_client_account, '2102');

  IF v_stl.cashbox_id IS NOT NULL THEN
    SELECT ledger_account_id INTO v_cash_account
    FROM public.cashboxes
    WHERE tenant_id = p_tenant_id AND id = v_stl.cashbox_id;
  END IF;
  v_cash_account := app_private.resolve_ledger_account(p_tenant_id, v_cash_account, '1101');

  v_revenue_account := app_private.resolve_ledger_account(p_tenant_id, NULL, '4101');

  IF v_gross > 0 AND v_client_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_client_account, 'debit', v_gross, 'credit', 0, 'description', 'تسوية مستحقات التاجر - ' || v_stl.settlement_code)
    );
  END IF;

  IF (v_ship + v_ret + GREATEST(-v_adj, 0)) > 0 AND v_revenue_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_revenue_account, 'debit', 0, 'credit', v_ship + v_ret + GREATEST(-v_adj, 0), 'description', 'إيرادات شحن ورسوم مرتجعات - ' || v_stl.settlement_code)
    );
  END IF;

  IF v_adj > 0 AND v_revenue_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_revenue_account, 'debit', v_adj, 'credit', 0, 'description', 'تسوية إضافية لصالح التاجر - ' || v_stl.settlement_code)
    );
  END IF;

  IF v_cash_out > 0 AND v_cash_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_cash_account, 'debit', 0, 'credit', v_cash_out, 'description', 'صرف مستحقات التاجر - ' || v_stl.settlement_code)
    );
  END IF;

  IF v_cash_in > 0 AND v_cash_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_cash_account, 'debit', v_cash_in, 'credit', 0, 'description', 'تحصيل مستحق من التاجر - ' || v_stl.settlement_code)
    );
  END IF;

  IF jsonb_array_length(v_lines) >= 2 THEN
    v_entry_id := app_private.post_balanced_journal_entry(
      p_tenant_id,
      v_stl.settlement_date,
      v_stl.branch_id,
      'client_settlement',
      v_stl.id,
      v_stl.settlement_code,
      'تسوية حساب التاجر بكشف ' || v_stl.settlement_code,
      v_lines,
      'JRN-STL'
    );
  END IF;

  RETURN COALESCE(v_res, '{}'::jsonb) || jsonb_build_object('journal_entry_id', v_entry_id);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_client_settlement(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_client_settlement(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. PREPAID funding guard: paid balance must cover the shipping fee
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app_private.enforce_prepaid_funding()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
BEGIN
  IF NEW.payment_term_code = 'PREPAID'
     AND COALESCE(NEW.prepaid_balance_amount, 0) + 0.009 < COALESCE(NEW.total_shipping_fee, 0) THEN
    RAISE EXCEPTION
      'شحنة PREPAID تتطلب رصيداً مدفوعاً مقدماً يغطي رسوم الشحن (%). الرصيد المسجل (%).',
      ROUND(COALESCE(NEW.total_shipping_fee, 0), 2),
      ROUND(COALESCE(NEW.prepaid_balance_amount, 0), 2);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS shipment_prepaid_funding_guard ON public.shipments;
CREATE TRIGGER shipment_prepaid_funding_guard
BEFORE INSERT OR UPDATE OF payment_term_code, total_shipping_fee, prepaid_balance_amount
ON public.shipments
FOR EACH ROW
EXECUTE FUNCTION app_private.enforce_prepaid_funding();

-- ----------------------------------------------------------------------------
-- 5. Courier ledger: every collected return fee is debit custody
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
-- 6. Close delivery lists that have no pending items left
-- ----------------------------------------------------------------------------
UPDATE public.delivery_lists dl
SET status = 'closed',
    closed_at = COALESCE(dl.closed_at, now())
WHERE dl.status = 'approved'
  AND EXISTS (
    SELECT 1 FROM public.delivery_list_items dli
    WHERE dli.delivery_list_id = dl.id AND dli.tenant_id = dl.tenant_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.delivery_list_items dli
    WHERE dli.delivery_list_id = dl.id
      AND dli.tenant_id = dl.tenant_id
      AND dli.execution_outcome = 'pending'
  );

-- ----------------------------------------------------------------------------
-- 7. Merchant summary: returns include every in-flight return state
-- ----------------------------------------------------------------------------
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
  v_returns integer := 0;
BEGIN
  v_summary := public.get_client_portal_summary_internal(p_tenant_id, p_client_id, p_period);
  v_client := (v_summary->'client'->>'id')::uuid;

  IF v_client IS NULL THEN
    RETURN v_summary;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE s.operational_status IN ('created', 'pickup_scheduled', 'picked_up', 'in_warehouse', 'in_transit_branch', 'rescheduled', 'delivery_failed'))::integer,
    COUNT(*) FILTER (WHERE s.operational_status = 'out_for_delivery')::integer,
    COUNT(*) FILTER (WHERE s.operational_status IN ('return_to_sender', 'return_in_warehouse', 'out_for_return', 'returned'))::integer
  INTO v_waiting, v_out, v_returns
  FROM public.shipments s
  WHERE s.tenant_id = p_tenant_id
    AND s.client_id = v_client;

  RETURN v_summary || jsonb_build_object(
    'in_progress_count', v_waiting,
    'out_for_delivery_count', v_out,
    'returned_count', v_returns
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_client_portal_summary(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_client_portal_summary(uuid, uuid, text) TO authenticated;
