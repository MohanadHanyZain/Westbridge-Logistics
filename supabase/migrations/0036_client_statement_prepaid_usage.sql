-- ============================================================================
-- Migration 0036: Merchant statement reflects the PREPAID wallet consumption
-- ============================================================================
-- get_client_account_statement credited every prepaid deposit voucher but never
-- debited the part consumed by PREPAID shipments, so the closing balance was
-- overstated by the used balance. The wallet usage is now a debit movement.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_client_account_statement(
  p_tenant_id uuid,
  p_client_id uuid DEFAULT NULL,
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
  v_bound_client uuid := app_private.user_get_bound_client_id(p_tenant_id);
  v_target_client uuid;
  v_client record;
  v_currency text;
  v_opening_balance numeric(14,2) := 0;
  v_total_credits numeric(14,2) := 0;
  v_total_debits numeric(14,2) := 0;
  v_closing_balance numeric(14,2) := 0;
  v_ready_net numeric(14,2) := 0;
  v_in_flight_cod numeric(14,2) := 0;
  v_prepaid_available numeric(14,2) := 0;
  v_entries jsonb := '[]'::jsonb;
  v_rec record;
  v_running numeric(14,2) := 0;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_bound_client IS NOT NULL THEN
    v_target_client := v_bound_client;
  ELSIF app_private.user_is_staff_with_permission(p_tenant_id, 'clients.read') THEN
    v_target_client := p_client_id;
  ELSE
    RAISE EXCEPTION 'غير مصرح بعرض كشف حساب العميل.';
  END IF;

  IF v_target_client IS NULL THEN
    RAISE EXCEPTION 'يجب تحديد العميل لعرض كشف الحساب.';
  END IF;

  SELECT default_currency INTO v_currency
  FROM public.tenants WHERE id = p_tenant_id;

  SELECT id, code, name, payout_method
  INTO v_client
  FROM public.clients
  WHERE id = v_target_client AND tenant_id = p_tenant_id;

  IF v_client.id IS NULL THEN
    RAISE EXCEPTION 'العميل غير موجود.';
  END IF;

  -- Unsettled & in-flight metrics
  SELECT
    COALESCE(SUM(
      CASE
        WHEN s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code = 'COD'
          THEN COALESCE(NULLIF(s.delivered_amount, 0), s.recipient_collect_amount) - s.total_shipping_fee
        WHEN s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code = 'POSTPAID'
          THEN -s.total_shipping_fee
        WHEN s.operational_status = 'returned' AND COALESCE(s.return_liability, 'none') = 'sender_partial_fee'
          THEN -COALESCE(NULLIF(s.applied_return_fee, 0), s.return_fee, 0)
        ELSE 0
      END
    ), 0)::numeric(14,2)
  INTO v_ready_net
  FROM public.shipments s
  WHERE s.tenant_id = p_tenant_id
    AND s.client_id = v_target_client
    AND s.is_settled_to_client = false
    AND (
      (s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code = 'COD' AND s.is_collected_from_courier = true)
      OR (s.operational_status IN ('delivered', 'partially_delivered') AND s.payment_term_code = 'POSTPAID')
      OR (s.operational_status = 'returned' AND COALESCE(s.return_liability, 'none') = 'sender_partial_fee' AND COALESCE(NULLIF(s.applied_return_fee, 0), s.return_fee, 0) > 0)
    );

  SELECT COALESCE(SUM(COALESCE(NULLIF(s.delivered_amount, 0), s.recipient_collect_amount)), 0)::numeric(14,2)
  INTO v_in_flight_cod
  FROM public.shipments s
  WHERE s.tenant_id = p_tenant_id
    AND s.client_id = v_target_client
    AND s.payment_term_code = 'COD'
    AND s.operational_status IN ('delivered', 'partially_delivered')
    AND s.is_collected_from_courier = false
    AND s.is_settled_to_client = false;

  -- Real prepaid wallet balance: approved deposits minus consumed reservations.
  SELECT
    COALESCE((
      SELECT SUM(cv.amount) FROM public.cashbox_vouchers cv
      WHERE cv.tenant_id = p_tenant_id AND cv.client_id = v_target_client
        AND cv.voucher_type = 'prepaid_deposit' AND cv.status = 'approved'
    ), 0)
    - COALESCE((
      SELECT SUM(s.prepaid_wallet_deducted_amount) FROM public.shipments s
      WHERE s.tenant_id = p_tenant_id AND s.client_id = v_target_client
        AND s.payment_term_code = 'PREPAID' AND s.operational_status <> 'cancelled'
    ), 0)
  INTO v_prepaid_available;

  -- Build chronological ledger from approved client settlements & cashbox vouchers
  FOR v_rec IN
    WITH raw_movements AS (
      -- 1) Settlement shipment net credit/debit entitlement
      SELECT
        cs.id::text || ':entitlement' AS row_id,
        cs.settlement_date AS entry_date,
        COALESCE(cs.approved_at, cs.created_at) AS sort_ts,
        1 AS sort_order,
        cs.settlement_code AS reference_code,
        'settlement_entitlement' AS entry_type,
        'استحقاق تسوية شحنات (' || cs.settlement_code || ') — تحصيل: ' || cs.gross_cod_collected::text || ' / خصومات: ' || (cs.shipping_fees_deducted + cs.return_fees_deducted)::text AS description,
        GREATEST(cs.net_payable_amount, 0)::numeric(14,2) AS credit_amount,
        GREATEST(-cs.net_payable_amount, 0)::numeric(14,2) AS debit_amount,
        cs.payout_method,
        cs.payout_reference
      FROM public.client_settlements cs
      WHERE cs.tenant_id = p_tenant_id
        AND cs.client_id = v_target_client
        AND cs.status = 'approved'

      UNION ALL

      -- 2) Settlement cash execution (payout to client or receipt from client)
      SELECT
        cs.id::text || ':cash' AS row_id,
        cs.settlement_date AS entry_date,
        COALESCE(cs.approved_at, cs.created_at) AS sort_ts,
        2 AS sort_order,
        cs.settlement_code AS reference_code,
        CASE WHEN cs.cash_direction = 'payout_to_client' THEN 'settlement_payout' ELSE 'settlement_receipt' END AS entry_type,
        CASE
          WHEN cs.cash_direction = 'payout_to_client' THEN 'صرف مستحق تسوية للعميل (' || cs.settlement_code || ')'
          ELSE 'تحصيل فرق تسوية من العميل (' || cs.settlement_code || ')'
        END AS description,
        CASE WHEN cs.cash_direction = 'receipt_from_client' THEN ABS(cs.net_payable_amount)::numeric(14,2) ELSE 0::numeric(14,2) END AS credit_amount,
        CASE WHEN cs.cash_direction = 'payout_to_client' THEN ABS(cs.net_payable_amount)::numeric(14,2) ELSE 0::numeric(14,2) END AS debit_amount,
        cs.payout_method,
        cs.payout_reference
      FROM public.client_settlements cs
      WHERE cs.tenant_id = p_tenant_id
        AND cs.client_id = v_target_client
        AND cs.status = 'approved'
        AND cs.cash_direction IN ('payout_to_client', 'receipt_from_client')
        AND cs.net_payable_amount <> 0

      UNION ALL

      -- 3) Cashbox vouchers bound directly to this client (prepaid deposits, receipts, payments)
      SELECT
        cv.id::text AS row_id,
        cv.voucher_date AS entry_date,
        COALESCE(cv.approved_at, cv.created_at) AS sort_ts,
        3 AS sort_order,
        cv.voucher_code AS reference_code,
        cv.voucher_type AS entry_type,
        CASE cv.voucher_type
          WHEN 'prepaid_deposit' THEN 'إيداع رصيد مقدم (' || cv.voucher_code || ')' || COALESCE(' · ' || cv.notes, '')
          WHEN 'receipt' THEN 'سند قبض من العميل (' || cv.voucher_code || ')' || COALESCE(' · ' || cv.notes, '')
          ELSE 'سند صرف للعميل (' || cv.voucher_code || ')' || COALESCE(' · ' || cv.notes, '')
        END AS description,
        CASE WHEN cv.voucher_type IN ('prepaid_deposit', 'receipt') THEN cv.amount::numeric(14,2) ELSE 0::numeric(14,2) END AS credit_amount,
        CASE WHEN cv.voucher_type = 'payment' THEN cv.amount::numeric(14,2) ELSE 0::numeric(14,2) END AS debit_amount,
        NULL::text AS payout_method,
        NULL::text AS payout_reference
      FROM public.cashbox_vouchers cv
      WHERE cv.tenant_id = p_tenant_id
        AND cv.client_id = v_target_client
        AND cv.status = 'approved'

      UNION ALL

      -- 4) Prepaid wallet consumption: the deposit credit is settled by the fee
      --    reserved on each PREPAID shipment, so the closing balance is real.
      SELECT
        s.id::text || ':prepaid_used' AS row_id,
        COALESCE(s.delivered_at, s.created_at)::date AS entry_date,
        COALESCE(s.delivered_at, s.created_at) AS sort_ts,
        4 AS sort_order,
        s.shipment_number AS reference_code,
        'prepaid_wallet_usage' AS entry_type,
        'استخدام رصيد مقدم في رسوم الشحنة (' || s.shipment_number || ')' AS description,
        0::numeric(14,2) AS credit_amount,
        COALESCE(s.prepaid_wallet_deducted_amount, 0)::numeric(14,2) AS debit_amount,
        NULL::text AS payout_method,
        NULL::text AS payout_reference
      FROM public.shipments s
      WHERE s.tenant_id = p_tenant_id
        AND s.client_id = v_target_client
        AND s.payment_term_code = 'PREPAID'
        AND s.operational_status <> 'cancelled'
        AND COALESCE(s.prepaid_wallet_deducted_amount, 0) > 0
    )
    SELECT *
    FROM raw_movements
    ORDER BY entry_date ASC, sort_ts ASC, sort_order ASC, row_id ASC
  LOOP
    IF p_date_from IS NOT NULL AND v_rec.entry_date < p_date_from THEN
      v_opening_balance := v_opening_balance + v_rec.credit_amount - v_rec.debit_amount;
      v_running := v_opening_balance;
    ELSIF p_date_to IS NOT NULL AND v_rec.entry_date > p_date_to THEN
      CONTINUE;
    ELSE
      v_running := v_running + v_rec.credit_amount - v_rec.debit_amount;
      v_total_credits := v_total_credits + v_rec.credit_amount;
      v_total_debits := v_total_debits + v_rec.debit_amount;
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'row_id', v_rec.row_id,
        'entry_date', v_rec.entry_date,
        'reference_code', v_rec.reference_code,
        'entry_type', v_rec.entry_type,
        'description', v_rec.description,
        'credit_amount', v_rec.credit_amount,
        'debit_amount', v_rec.debit_amount,
        'running_balance', v_running,
        'payout_method', v_rec.payout_method,
        'payout_reference', v_rec.payout_reference
      ));
    END IF;
  END LOOP;

  v_closing_balance := v_opening_balance + v_total_credits - v_total_debits;

  RETURN jsonb_build_object(
    'client', to_jsonb(v_client),
    'currency', COALESCE(v_currency, 'EGP'),
    'date_from', p_date_from,
    'date_to', p_date_to,
    'opening_balance', v_opening_balance,
    'total_credits', v_total_credits,
    'total_debits', v_total_debits,
    'closing_balance', v_closing_balance,
    'prepaid_wallet_balance', v_prepaid_available,
    'ready_unsettled_net', v_ready_net,
    'in_flight_cod_amount', v_in_flight_cod,
    'entries', v_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_client_account_statement(uuid, uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_client_account_statement(uuid, uuid, date, date) TO authenticated;
