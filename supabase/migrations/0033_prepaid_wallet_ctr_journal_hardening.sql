-- ============================================================================
-- Migration 0033: Prepaid wallet, cashbox transfer journals, CST visibility,
-- client cancellation and write hardening.
-- ============================================================================
-- Depends on 0031 and 0032 (journal poster, portal summary, delivery repairs).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. PREPAID wallet: funding source of truth
-- ----------------------------------------------------------------------------
ALTER TABLE public.shipments
  ADD COLUMN IF NOT EXISTS prepaid_wallet_deducted_amount numeric(14,2) NOT NULL DEFAULT 0;

ALTER TABLE public.client_settlement_items
  ADD COLUMN IF NOT EXISTS prepaid_wallet_covered_amount numeric(14,2) NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.get_client_prepaid_wallet_balance(
  p_tenant_id uuid,
  p_client_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_deposits numeric(14,2) := 0;
  v_used numeric(14,2) := 0;
  v_currency text;
BEGIN
  IF NOT (
    app_private.current_user_is_platform_super_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.collections.create', NULL)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.collections.approve', NULL)
    OR app_private.user_get_bound_client_id(p_tenant_id) = p_client_id
  ) THEN
    RAISE EXCEPTION 'Forbidden: لا تملك صلاحية عرض محفظة هذا العميل.';
  END IF;

  SELECT COALESCE(SUM(cv.amount) FILTER (
           WHERE cv.voucher_type = 'prepaid_deposit' AND cv.status = 'approved'
         ), 0)
  INTO v_deposits
  FROM public.cashbox_vouchers cv
  WHERE cv.tenant_id = p_tenant_id
    AND cv.client_id = p_client_id;

  SELECT COALESCE(SUM(s.prepaid_wallet_deducted_amount) FILTER (
           WHERE s.payment_term_code = 'PREPAID'
             AND s.operational_status <> 'cancelled'
         ), 0)
  INTO v_used
  FROM public.shipments s
  WHERE s.tenant_id = p_tenant_id
    AND s.client_id = p_client_id;

  SELECT COALESCE(t.default_currency, 'EGP') INTO v_currency
  FROM public.tenants t
  WHERE t.id = p_tenant_id;

  RETURN jsonb_build_object(
    'client_id', p_client_id,
    'currency', COALESCE(v_currency, 'EGP'),
    'deposits_total', ROUND(v_deposits, 2),
    'used_total', ROUND(v_used, 2),
    'available_balance', ROUND(v_deposits - v_used, 2)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_client_prepaid_wallet_balance(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_client_prepaid_wallet_balance(uuid, uuid) TO authenticated;

-- Enforce funding strictly at the database boundary and reserve the fee from
-- the wallet. Cancelling a shipment releases the reservation automatically.
CREATE OR REPLACE FUNCTION app_private.enforce_prepaid_funding()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_deposits numeric(14,2) := 0;
  v_used numeric(14,2) := 0;
  v_available numeric(14,2) := 0;
BEGIN
  IF NEW.payment_term_code <> 'PREPAID' THEN
    NEW.prepaid_wallet_deducted_amount := 0;
    RETURN NEW;
  END IF;

  IF NEW.operational_status = 'cancelled' THEN
    NEW.prepaid_wallet_deducted_amount := 0;
    RETURN NEW;
  END IF;

  IF COALESCE(NEW.total_shipping_fee, 0) <= 0 THEN
    RAISE EXCEPTION 'شحنة PREPAID تتطلب رسوم شحن أكبر من صفر. راجع قائمة الأسعار والخدمة قبل إنشاء الشحنة.';
  END IF;

  -- An update that keeps the same reservation (weight unchanged) must not be
  -- rejected because its own reservation is already counted in v_used.
  IF TG_OP = 'UPDATE'
     AND OLD.payment_term_code = 'PREPAID'
     AND OLD.operational_status <> 'cancelled'
     AND COALESCE(OLD.prepaid_wallet_deducted_amount, 0) + 0.009 >= COALESCE(NEW.total_shipping_fee, 0) THEN
    NEW.prepaid_wallet_deducted_amount := NEW.total_shipping_fee;
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(cv.amount) FILTER (
           WHERE cv.voucher_type = 'prepaid_deposit' AND cv.status = 'approved'
         ), 0)
  INTO v_deposits
  FROM public.cashbox_vouchers cv
  WHERE cv.tenant_id = NEW.tenant_id
    AND cv.client_id = NEW.client_id;

  SELECT COALESCE(SUM(s.prepaid_wallet_deducted_amount) FILTER (
           WHERE s.payment_term_code = 'PREPAID'
             AND s.operational_status <> 'cancelled'
             AND (TG_OP = 'INSERT' OR s.id <> NEW.id)
         ), 0)
  INTO v_used
  FROM public.shipments s
  WHERE s.tenant_id = NEW.tenant_id
    AND s.client_id = NEW.client_id;

  v_available := ROUND(v_deposits - v_used, 2);

  IF v_available + 0.009 < COALESCE(NEW.total_shipping_fee, 0) THEN
    RAISE EXCEPTION 'الرصيد المتاح بالمحفظة المدفوعة مقدماً (% ج.م) لا يكفي لرسوم الشحن (% ج.م). يجب إيداع رصيد أولاً.',
      v_available, ROUND(COALESCE(NEW.total_shipping_fee, 0), 2);
  END IF;

  NEW.prepaid_wallet_deducted_amount := NEW.total_shipping_fee;
  RETURN NEW;
END;
$$;

-- Repair legacy PREPAID rows whose header fee stayed at zero while the
-- immutable pricing snapshot contains the real fee.
UPDATE public.shipments s
SET total_shipping_fee = (
  SELECT ps.total_shipping_fee
  FROM public.shipment_price_snapshots ps
  WHERE ps.tenant_id = s.tenant_id
    AND ps.shipment_id = s.id
  ORDER BY ps.version_number DESC
  LIMIT 1
)
WHERE s.payment_term_code = 'PREPAID'
  AND s.total_shipping_fee = 0
  AND COALESCE((
    SELECT ps.total_shipping_fee
    FROM public.shipment_price_snapshots ps
    WHERE ps.tenant_id = s.tenant_id
      AND ps.shipment_id = s.id
    ORDER BY ps.version_number DESC
    LIMIT 1
  ), 0) > 0;

DROP TRIGGER IF EXISTS shipment_prepaid_funding_guard ON public.shipments;
DROP TRIGGER IF EXISTS shipment_prepaid_funding_guard_insert ON public.shipments;
DROP TRIGGER IF EXISTS shipment_prepaid_funding_guard_update ON public.shipments;
CREATE TRIGGER shipment_prepaid_funding_guard_insert
BEFORE INSERT ON public.shipments
FOR EACH ROW
EXECUTE FUNCTION app_private.enforce_prepaid_funding();
CREATE TRIGGER shipment_prepaid_funding_guard_update
BEFORE UPDATE OF payment_term_code, total_shipping_fee, operational_status ON public.shipments
FOR EACH ROW
EXECUTE FUNCTION app_private.enforce_prepaid_funding();

-- Existing unfunded PREPAID rows must not silently claim a wallet reservation.
UPDATE public.shipments
SET prepaid_wallet_deducted_amount = 0
WHERE payment_term_code = 'PREPAID'
  AND prepaid_wallet_deducted_amount <> 0
  AND operational_status = 'cancelled';

-- ----------------------------------------------------------------------------
-- 1. CTR: internal transfer posts Dr receiving cashbox / Cr sending cashbox
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_cashbox_transfer(
  p_tenant_id uuid,
  p_transfer_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_tr public.cashbox_transfers%ROWTYPE;
  v_from public.cashboxes%ROWTYPE;
  v_to public.cashboxes%ROWTYPE;
  v_bal numeric(14,2);
  v_tx_out text;
  v_tx_in text;
  v_entry_id uuid;
BEGIN
  SELECT * INTO v_tr
  FROM public.cashbox_transfers
  WHERE tenant_id = p_tenant_id AND id = p_transfer_id
  FOR UPDATE;

  IF v_tr.id IS NULL OR v_tr.status <> 'draft' THEN
    RAISE EXCEPTION 'سند التحويل غير موجود أو غير متاح للاعتماد.';
  END IF;

  SELECT * INTO v_from FROM public.cashboxes WHERE tenant_id = p_tenant_id AND id = v_tr.from_cashbox_id;
  SELECT * INTO v_to FROM public.cashboxes WHERE tenant_id = p_tenant_id AND id = v_tr.to_cashbox_id;

  PERFORM app_private.assert_finance_approval_policy(
    p_tenant_id,
    v_tr.created_by,
    v_tr.amount,
    'finance.collections.approve',
    v_from.branch_id
  );

  v_bal := app_private.get_cashbox_balance(p_tenant_id, v_from.id);
  IF v_bal < v_tr.amount THEN
    RAISE EXCEPTION 'رصيد الخزينة المصدر (% ج.م) غير كافٍ لإتمام التحويل (% ج.م).', round(v_bal, 2), round(v_tr.amount, 2);
  END IF;

  v_tx_out := app_private.next_document_number(p_tenant_id, 'cashbox_transactions');
  INSERT INTO public.cashbox_transactions (
    tenant_id, transaction_code, cashbox_id, branch_id, transaction_date,
    transaction_type, direction, amount, reference_type, reference_id, reference_code,
    notes, actor_user_id
  )
  VALUES (
    p_tenant_id, v_tx_out, v_from.id, v_from.branch_id, v_tr.transfer_date,
    'transfer_out', 'out', v_tr.amount, 'cashbox_transfers', v_tr.id, v_tr.transfer_code,
    COALESCE(v_tr.notes, 'تحويل صادر إلى ' || v_to.name), auth.uid()
  );

  v_tx_in := app_private.next_document_number(p_tenant_id, 'cashbox_transactions');
  INSERT INTO public.cashbox_transactions (
    tenant_id, transaction_code, cashbox_id, branch_id, transaction_date,
    transaction_type, direction, amount, reference_type, reference_id, reference_code,
    notes, actor_user_id
  )
  VALUES (
    p_tenant_id, v_tx_in, v_to.id, v_to.branch_id, v_tr.transfer_date,
    'transfer_in', 'in', v_tr.amount, 'cashbox_transfers', v_tr.id, v_tr.transfer_code,
    COALESCE(v_tr.notes, 'تحويل وارد من ' || v_from.name), auth.uid()
  );

  UPDATE public.cashbox_transfers
  SET status = 'approved',
      approved_at = now(),
      approved_by = auth.uid(),
      updated_by = auth.uid()
  WHERE id = v_tr.id AND tenant_id = p_tenant_id;

  v_entry_id := app_private.post_balanced_journal_entry(
    p_tenant_id,
    v_tr.transfer_date,
    v_from.branch_id,
    'cashbox_transfer',
    v_tr.id,
    v_tr.transfer_code,
    COALESCE(v_tr.notes, 'تحويل بين الخزائن ' || v_tr.transfer_code),
    jsonb_build_array(
      jsonb_build_object(
        'account_id', v_to.ledger_account_id,
        'debit', v_tr.amount, 'credit', 0,
        'description', 'تحويل وارد إلى ' || v_to.name
      ),
      jsonb_build_object(
        'account_id', v_from.ledger_account_id,
        'debit', 0, 'credit', v_tr.amount,
        'description', 'تحويل صادر من ' || v_from.name
      )
    ),
    'JRN-GEN'
  );

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source)
  VALUES (
    p_tenant_id, auth.uid(), 'cashbox_transfer.approved', 'cashbox_transfers', v_tr.id,
    jsonb_build_object('transfer_code', v_tr.transfer_code, 'amount', v_tr.amount, 'journal_entry_id', v_entry_id),
    'rpc'
  );

  RETURN jsonb_build_object(
    'id', v_tr.id,
    'transfer_code', v_tr.transfer_code,
    'status', 'approved',
    'journal_entry_id', v_entry_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_cashbox_transfer(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_cashbox_transfer(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 1b. CMP: separate commission, bonus and penalty lines
-- ----------------------------------------------------------------------------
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
  v_bonus_account uuid;
  v_penalty_account uuid;
  v_lines jsonb := '[]'::jsonb;
  v_entry_id uuid;
BEGIN
  v_res := public.approve_courier_commission_payout_internal(p_tenant_id, p_payout_id);

  SELECT * INTO v_payout
  FROM public.courier_commission_payouts
  WHERE tenant_id = p_tenant_id AND id = p_payout_id;

  SELECT ledger_account_id INTO v_cash_account
  FROM public.cashboxes
  WHERE tenant_id = p_tenant_id AND id = v_payout.cashbox_id;

  v_cash_account := app_private.resolve_ledger_account(p_tenant_id, v_cash_account, '1101');
  v_expense_account := app_private.resolve_ledger_account(p_tenant_id, NULL, '5101');
  v_bonus_account := app_private.resolve_ledger_account(p_tenant_id, NULL, '5102');
  v_penalty_account := app_private.resolve_ledger_account(p_tenant_id, NULL, '4203');

  IF v_bonus_account IS NULL THEN
    v_bonus_account := v_expense_account;
  END IF;
  IF v_penalty_account IS NULL THEN
    v_penalty_account := v_expense_account;
  END IF;

  IF COALESCE(v_payout.total_commission_amount, 0) > 0 AND v_expense_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_expense_account, 'debit', v_payout.total_commission_amount, 'credit', 0, 'description', 'عمولات مناديب - ' || v_payout.payout_code)
    );
  END IF;

  IF COALESCE(v_payout.bonus_amount, 0) > 0 AND v_bonus_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_bonus_account, 'debit', v_payout.bonus_amount, 'credit', 0, 'description', 'حوافز مناديب - ' || v_payout.payout_code)
    );
  END IF;

  IF COALESCE(v_payout.deduction_amount, 0) > 0 AND v_penalty_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_penalty_account, 'debit', 0, 'credit', v_payout.deduction_amount, 'description', 'خصومات وجزاءات مناديب - ' || v_payout.payout_code)
    );
  END IF;

  IF COALESCE(v_payout.net_payout_amount, 0) > 0 AND v_cash_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_cash_account, 'debit', 0, 'credit', v_payout.net_payout_amount, 'description', 'صرف نقدي من الخزينة - ' || v_payout.payout_code)
    );
  END IF;

  IF jsonb_array_length(v_lines) >= 2 THEN
    v_entry_id := app_private.post_balanced_journal_entry(
      p_tenant_id,
      v_payout.payout_date,
      v_payout.branch_id,
      'commission_payout',
      v_payout.id,
      v_payout.payout_code,
      'صرف عمولات مناديب بسند ' || v_payout.payout_code,
      v_lines,
      'JRN-STL'
    );
  END IF;

  RETURN COALESCE(v_res, '{}'::jsonb) || jsonb_build_object('journal_entry_id', v_entry_id);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_courier_commission_payout(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_courier_commission_payout(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 1c. CST approval: recognize wallet-covered freight as revenue too
-- ----------------------------------------------------------------------------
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
  v_prepaid_covered numeric(14,2) := 0;
  v_cash_in numeric(14,2);
  v_cash_out numeric(14,2);
  v_lines jsonb := '[]'::jsonb;
  v_entry_id uuid;
BEGIN
  v_res := public.approve_client_settlement_internal(p_tenant_id, p_settlement_id);

  SELECT * INTO v_stl
  FROM public.client_settlements
  WHERE tenant_id = p_tenant_id AND id = p_settlement_id;

  SELECT COALESCE(SUM(csi.prepaid_wallet_covered_amount), 0)
  INTO v_prepaid_covered
  FROM public.client_settlement_items csi
  WHERE csi.tenant_id = p_tenant_id AND csi.settlement_id = p_settlement_id;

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

  IF v_prepaid_covered > 0 AND v_client_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_client_account, 'debit', v_prepaid_covered, 'credit', 0, 'description', 'خصم رسوم شحن من الرصيد المسبق - ' || v_stl.settlement_code)
    );
  END IF;

  IF (v_ship + v_ret + v_prepaid_covered + GREATEST(-v_adj, 0)) > 0 AND v_revenue_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_revenue_account, 'debit', 0, 'credit', v_ship + v_ret + v_prepaid_covered + GREATEST(-v_adj, 0), 'description', 'إيرادات شحن ورسوم مرتجعات - ' || v_stl.settlement_code)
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
-- 2. CST: expose wallet-covered freight and keep the remaining fee deductible
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_client_unsettled_shipments(
  p_tenant_id uuid,
  p_client_id uuid
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
  SELECT CASE
    WHEN NOT (
      app_private.current_user_is_platform_admin()
      OR app_private.user_is_tenant_admin(p_tenant_id)
      OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.payouts.approve', NULL)
      OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.collections.approve', NULL)
      OR app_private.user_get_bound_client_id(p_tenant_id) = p_client_id
    ) THEN '[]'::jsonb
    ELSE COALESCE((
      SELECT jsonb_agg(row_to_json(q) ORDER BY q.created_at DESC)
      FROM (
        SELECT
          s.id AS shipment_id,
          s.shipment_number,
          s.operational_status,
          s.payment_term_code,
          s.price_mode,
          s.is_collected_from_courier,
          s.return_liability,
          s.delivered_at,
          s.returned_at,
          s.created_at,
          CASE
            WHEN s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code = 'COD'
              THEN COALESCE(s.delivered_amount, s.recipient_collect_amount, 0)
            ELSE 0
          END AS cod_collected_amount,
          CASE
            WHEN s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code IN ('COD', 'POSTPAID')
              THEN s.total_shipping_fee
            WHEN s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code = 'PREPAID'
              THEN GREATEST(0, s.total_shipping_fee - COALESCE(s.prepaid_wallet_deducted_amount, 0))
            ELSE 0
          END AS shipping_fee_deducted,
          CASE
            WHEN s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code = 'PREPAID'
              THEN LEAST(COALESCE(s.prepaid_wallet_deducted_amount, 0), s.total_shipping_fee)
            ELSE 0
          END AS prepaid_wallet_covered_amount,
          CASE
            WHEN s.operational_status IN ('returned', 'return_to_sender') AND s.return_liability = 'recipient_paid_fee' THEN 0
            WHEN s.operational_status IN ('returned', 'return_to_sender') AND s.return_liability = 'sender_partial_fee' THEN s.applied_return_fee
            WHEN s.operational_status IN ('returned', 'return_to_sender') THEN COALESCE(NULLIF(s.applied_return_fee, 0), s.return_fee, 0)
            ELSE 0
          END AS return_fee_deducted,
          (
            CASE
              WHEN s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code = 'COD'
                THEN COALESCE(s.delivered_amount, s.recipient_collect_amount, 0) - s.total_shipping_fee
              WHEN s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code = 'POSTPAID'
                THEN 0 - s.total_shipping_fee
              WHEN s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code = 'PREPAID'
                THEN 0 - GREATEST(0, s.total_shipping_fee - COALESCE(s.prepaid_wallet_deducted_amount, 0))
              WHEN s.operational_status IN ('returned', 'return_to_sender') AND s.return_liability = 'recipient_paid_fee'
                THEN 0
              WHEN s.operational_status IN ('returned', 'return_to_sender') AND s.return_liability = 'sender_partial_fee'
                THEN 0 - s.applied_return_fee
              WHEN s.operational_status IN ('returned', 'return_to_sender')
                THEN 0 - COALESCE(NULLIF(s.applied_return_fee, 0), s.return_fee, 0)
              ELSE 0
            END
          ) AS net_client_amount,
          (
            s.operational_status IN ('delivered', 'partially_delivered')
            AND s.payment_term_code = 'COD'
            AND COALESCE(s.delivered_amount, s.recipient_collect_amount, 0) > 0
            AND s.is_collected_from_courier = false
          ) AS awaiting_courier_cash
        FROM public.shipments s
        WHERE s.tenant_id = p_tenant_id
          AND s.client_id = p_client_id
          AND s.is_settled_to_client = false
          AND s.operational_status IN ('delivered', 'partially_delivered', 'returned', 'return_to_sender')
          AND NOT EXISTS (
            SELECT 1
            FROM public.client_settlement_items csi
            JOIN public.client_settlements cs ON cs.id = csi.settlement_id AND cs.tenant_id = csi.tenant_id
            WHERE csi.tenant_id = p_tenant_id
              AND csi.shipment_id = s.id
              AND cs.status IN ('draft', 'approved')
          )
      ) q
    ), '[]'::jsonb)
  END;
$$;

REVOKE ALL ON FUNCTION public.list_client_unsettled_shipments(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_client_unsettled_shipments(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_client_settlement_internal(
  p_tenant_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_client_id uuid := (p_payload->>'client_id')::uuid;
  v_branch_id uuid := (p_payload->>'branch_id')::uuid;
  v_cashbox_id uuid := NULLIF(p_payload->>'cashbox_id', '')::uuid;
  v_payment_method_id uuid := NULLIF(p_payload->>'payment_method_id', '')::uuid;
  v_payout_method text := NULLIF(trim(COALESCE(p_payload->>'payout_method', '')), '');
  v_payout_ref text := NULLIF(trim(COALESCE(p_payload->>'payout_reference', '')), '');
  v_adjustment numeric(14,2) := COALESCE(NULLIF(p_payload->>'adjustment_amount', '')::numeric, 0);
  v_include_uncollected boolean := COALESCE((p_payload->>'include_uncollected_cod')::boolean, false);
  v_settlement_date date := COALESCE(NULLIF(p_payload->>'settlement_date', '')::date, current_date);
  v_notes text := NULLIF(trim(COALESCE(p_payload->>'notes', '')), '');

  v_client public.clients%ROWTYPE;
  v_shipment_ids uuid[];
  v_sid uuid;
  v_shp public.shipments%ROWTYPE;
  v_cod numeric(14,2);
  v_ship_ded numeric(14,2);
  v_ret_ded numeric(14,2);
  v_prepaid_covered numeric(14,2);
  v_item_net numeric(14,2);

  v_sum_cod numeric(14,2) := 0;
  v_sum_ship numeric(14,2) := 0;
  v_sum_ret numeric(14,2) := 0;
  v_net_payable numeric(14,2) := 0;
  v_direction text;
  v_stl_id uuid;
  v_stl_code text;
BEGIN
  IF v_client_id IS NULL OR v_branch_id IS NULL THEN
    RAISE EXCEPTION 'يجب تحديد العميل والفرع لإنشاء تسوية العميل.';
  END IF;

  IF NOT (
    app_private.current_user_is_platform_super_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.payouts.approve', NULL)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.collections.create', v_branch_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.collections.approve', v_branch_id)
  ) THEN
    RAISE EXCEPTION 'Forbidden: صلاحية إنشاء تسوية عميل غير متوفرة.';
  END IF;

  SELECT * INTO v_client
  FROM public.clients
  WHERE tenant_id = p_tenant_id AND id = v_client_id AND archived_at IS NULL;

  IF v_client.id IS NULL THEN
    RAISE EXCEPTION 'العميل المحدد غير موجود.';
  END IF;

  v_payout_method := COALESCE(v_payout_method, v_client.payout_method, 'cash');
  IF v_payout_method NOT IN ('cash', 'bank_transfer', 'vodafone_cash') THEN
    RAISE EXCEPTION 'وسيلة السداد غير صالحة.';
  END IF;

  SELECT ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_payload->'shipment_ids', '[]'::jsonb))::uuid)
  INTO v_shipment_ids;

  IF COALESCE(array_length(v_shipment_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'يجب اختيار شحنة واحدة على الأقل للتسوية.';
  END IF;

  v_stl_code := app_private.next_document_number(p_tenant_id, 'client_settlements');

  INSERT INTO public.client_settlements (
    tenant_id, settlement_code, settlement_date, branch_id, client_id,
    cashbox_id, payment_method_id, payout_method, payout_reference,
    adjustment_amount, net_payable_amount, cash_direction, status, notes,
    created_by, updated_by
  )
  VALUES (
    p_tenant_id, v_stl_code, v_settlement_date, v_branch_id, v_client_id,
    v_cashbox_id, v_payment_method_id, v_payout_method, v_payout_ref,
    v_adjustment, 0, 'zero_balance', 'draft', v_notes, auth.uid(), auth.uid()
  )
  RETURNING id INTO v_stl_id;

  FOREACH v_sid IN ARRAY v_shipment_ids LOOP
    SELECT * INTO v_shp
    FROM public.shipments
    WHERE tenant_id = p_tenant_id AND id = v_sid
    FOR UPDATE;

    IF v_shp.id IS NULL OR v_shp.client_id <> v_client_id THEN
      RAISE EXCEPTION 'إحدى الشحنات المحددة غير تابعة لهذا العميل.';
    END IF;

    IF v_shp.is_settled_to_client THEN
      RAISE EXCEPTION 'الشحنة (%) تمت تسويتها مسبقًا.', v_shp.shipment_number;
    END IF;

    IF v_shp.operational_status NOT IN ('delivered', 'partially_delivered', 'returned', 'return_to_sender') THEN
      RAISE EXCEPTION 'الشحنة (%) حالتها (%) وليست جاهزة للتسوية النهائية.', v_shp.shipment_number, v_shp.operational_status;
    END IF;

    IF NOT v_include_uncollected
       AND v_shp.operational_status IN ('delivered', 'partially_delivered')
       AND v_shp.payment_term_code = 'COD'
       AND COALESCE(v_shp.delivered_amount, v_shp.recipient_collect_amount, 0) > 0
       AND NOT v_shp.is_collected_from_courier THEN
      RAISE EXCEPTION 'الشحنة (%) لم يتم توريد نقديتها من المندوب للخزينة بعد (يجب التحصيل من المندوب أولاً).', v_shp.shipment_number;
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.client_settlement_items csi
      JOIN public.client_settlements cs ON cs.id = csi.settlement_id AND cs.tenant_id = csi.tenant_id
      WHERE csi.tenant_id = p_tenant_id AND csi.shipment_id = v_sid AND cs.status IN ('draft', 'approved')
    ) THEN
      RAISE EXCEPTION 'الشحنة (%) مدرجة بالفعل في كشف تسوية نشط.', v_shp.shipment_number;
    END IF;

    v_cod := 0;
    v_ship_ded := 0;
    v_ret_ded := 0;
    v_prepaid_covered := 0;

    IF v_shp.operational_status IN ('delivered', 'partially_delivered') THEN
      IF v_shp.payment_term_code = 'COD' THEN
        v_cod := COALESCE(v_shp.delivered_amount, v_shp.recipient_collect_amount, 0);
        v_ship_ded := v_shp.total_shipping_fee;
      ELSIF v_shp.payment_term_code = 'POSTPAID' THEN
        v_ship_ded := v_shp.total_shipping_fee;
      ELSIF v_shp.payment_term_code = 'PREPAID' THEN
        v_prepaid_covered := LEAST(
          COALESCE(v_shp.prepaid_wallet_deducted_amount, 0),
          COALESCE(v_shp.total_shipping_fee, 0)
        );
        v_ship_ded := GREATEST(0, COALESCE(v_shp.total_shipping_fee, 0) - v_prepaid_covered);
      END IF;
    ELSE
      IF v_shp.return_liability = 'recipient_paid_fee' THEN
        v_ret_ded := 0;
      ELSIF v_shp.return_liability = 'sender_partial_fee' THEN
        v_ret_ded := COALESCE(v_shp.applied_return_fee, 0);
      ELSE
        v_ret_ded := COALESCE(NULLIF(v_shp.applied_return_fee, 0), v_shp.return_fee, 0);
      END IF;
    END IF;

    v_item_net := round(v_cod - v_ship_ded - v_ret_ded, 2);

    INSERT INTO public.client_settlement_items (
      tenant_id, settlement_id, shipment_id, payment_term_code, shipment_status,
      cod_collected_amount, shipping_fee_deducted, return_fee_deducted,
      prepaid_wallet_covered_amount, net_client_amount
    )
    VALUES (
      p_tenant_id, v_stl_id, v_sid, v_shp.payment_term_code, v_shp.operational_status,
      v_cod, v_ship_ded, v_ret_ded, v_prepaid_covered, v_item_net
    );

    v_sum_cod := v_sum_cod + v_cod;
    v_sum_ship := v_sum_ship + v_ship_ded;
    v_sum_ret := v_sum_ret + v_ret_ded;
  END LOOP;

  v_net_payable := round(v_sum_cod - v_sum_ship - v_sum_ret + v_adjustment, 2);
  v_direction := CASE
    WHEN v_net_payable > 0 THEN 'payout_to_client'
    WHEN v_net_payable < 0 THEN 'receipt_from_client'
    ELSE 'zero_balance'
  END;

  UPDATE public.client_settlements
  SET gross_cod_collected = v_sum_cod,
      shipping_fees_deducted = v_sum_ship,
      return_fees_deducted = v_sum_ret,
      net_payable_amount = v_net_payable,
      cash_direction = v_direction,
      updated_by = auth.uid()
  WHERE id = v_stl_id AND tenant_id = p_tenant_id;

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source)
  VALUES (
    p_tenant_id, auth.uid(), 'client_settlement.created', 'client_settlements', v_stl_id,
    jsonb_build_object(
      'settlement_code', v_stl_code,
      'client_id', v_client_id,
      'gross_cod', v_sum_cod,
      'shipping_deducted', v_sum_ship,
      'return_deducted', v_sum_ret,
      'net_payable_amount', v_net_payable
    ),
    'rpc'
  );

  RETURN jsonb_build_object(
    'id', v_stl_id,
    'settlement_code', v_stl_code,
    'net_payable_amount', v_net_payable,
    'cash_direction', v_direction,
    'status', 'draft'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_client_settlement_internal(uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Merchant summary: exact dashboard buckets + wallet balance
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
  v_wallet jsonb := '{}'::jsonb;
BEGIN
  v_summary := public.get_client_portal_summary_internal(p_tenant_id, p_client_id, p_period);
  v_client := (v_summary->'client'->>'id')::uuid;

  IF v_client IS NULL THEN
    RETURN v_summary;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE s.operational_status IN ('created', 'pickup_scheduled', 'picked_up', 'in_warehouse', 'in_transit_branch'))::integer,
    COUNT(*) FILTER (WHERE s.operational_status = 'out_for_delivery')::integer,
    COUNT(*) FILTER (WHERE s.operational_status IN ('return_to_sender', 'return_in_warehouse', 'out_for_return', 'returned'))::integer
  INTO v_waiting, v_out, v_returns
  FROM public.shipments s
  WHERE s.tenant_id = p_tenant_id
    AND s.client_id = v_client;

  v_wallet := public.get_client_prepaid_wallet_balance(p_tenant_id, v_client);

  RETURN v_summary || jsonb_build_object(
    'in_progress_count', v_waiting,
    'out_for_delivery_count', v_out,
    'returned_count', v_returns,
    'prepaid_wallet_balance', COALESCE((v_wallet->>'available_balance')::numeric, 0),
    'prepaid_wallet_deposits', COALESCE((v_wallet->>'deposits_total')::numeric, 0),
    'prepaid_wallet_used', COALESCE((v_wallet->>'used_total')::numeric, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_client_portal_summary(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_client_portal_summary(uuid, uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Merchant self-service cancellation (created only, never inside a list)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_client_shipment(
  p_tenant_id uuid,
  p_shipment_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_shp public.shipments%ROWTYPE;
  v_client_id uuid;
  v_actor_name text;
BEGIN
  v_client_id := app_private.user_get_bound_client_id(p_tenant_id);
  IF v_client_id IS NULL THEN
    RAISE EXCEPTION 'هذا الإجراء متاح لحساب التاجر فقط.';
  END IF;

  SELECT * INTO v_shp
  FROM public.shipments
  WHERE tenant_id = p_tenant_id AND id = p_shipment_id
  FOR UPDATE;

  IF v_shp.id IS NULL OR v_shp.client_id <> v_client_id THEN
    RAISE EXCEPTION 'الشحنة غير موجودة داخل حسابك.';
  END IF;

  IF v_shp.operational_status <> 'created' THEN
    RAISE EXCEPTION 'لا يمكن إلغاء الشحنة إلا وهي في حالة «طلب شحن» قبل الالتقاط. الحالة الحالية: %.',
      app_private.shipment_status_label(v_shp.operational_status);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.delivery_list_items dli
    JOIN public.delivery_lists dl ON dl.id = dli.delivery_list_id AND dl.tenant_id = dli.tenant_id
    WHERE dli.tenant_id = p_tenant_id
      AND dli.shipment_id = p_shipment_id
      AND dl.status IN ('draft', 'approved')
  ) THEN
    RAISE EXCEPTION 'الشحنة مدرجة في قائمة تشغيل نشطة ولا يمكن إلغاؤها من بوابة التاجر. تواصل مع الشركة.';
  END IF;

  SELECT COALESCE(p.display_name, 'التاجر') INTO v_actor_name
  FROM public.profiles p WHERE p.id = auth.uid();

  PERFORM set_config('app_private.allow_shipment_mutation', 'on', true);

  UPDATE public.shipments
  SET operational_status = 'cancelled',
      cancelled_at = now(),
      updated_by = auth.uid()
  WHERE id = p_shipment_id AND tenant_id = p_tenant_id;

  PERFORM set_config('app_private.allow_shipment_mutation', 'off', true);

  INSERT INTO public.shipment_status_events (
    tenant_id, shipment_id, event_code, from_status, to_status,
    fees_snapshot, notes, actor_user_id, actor_display_name
  )
  VALUES (
    p_tenant_id, p_shipment_id, 'status.cancelled', 'created', 'cancelled',
    v_shp.total_shipping_fee,
    COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), 'إلغاء من بوابة التاجر'),
    auth.uid(), v_actor_name
  );

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, before_data, after_data, source)
  VALUES (
    p_tenant_id, auth.uid(), 'shipment.client_cancelled', 'shipments', p_shipment_id,
    jsonb_build_object('status', 'created'),
    jsonb_build_object('status', 'cancelled', 'reason', p_reason),
    'rpc'
  );

  RETURN jsonb_build_object('shipment_id', p_shipment_id, 'status', 'cancelled');
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_client_shipment(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_client_shipment(uuid, uuid, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Write hardening: operational and financial tables are RPC-only
-- ----------------------------------------------------------------------------
REVOKE INSERT, UPDATE, DELETE ON public.shipments FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.shipment_status_events FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.journal_entries FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.journal_entry_lines FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.cashbox_transactions FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.cashbox_transfers FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.cashbox_vouchers FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.client_settlements FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.client_settlement_items FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.courier_collection_vouchers FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.courier_commission_payouts FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Optional account wiring for prepaid deposits (if a legacy chart exists)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'cashbox_vouchers'
      AND column_name = 'contra_account_id'
  ) THEN
    RAISE NOTICE 'cashbox_vouchers.contra_account_id is available for prepaid deposit journals.';
  END IF;
END;
$$;
