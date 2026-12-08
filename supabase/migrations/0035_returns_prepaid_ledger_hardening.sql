-- ============================================================================
-- Migration 0035: Partial-delivery (PDP) returns, RTD/RTN eligibility,
-- CST journal equation, prepaid liability (2103) and cashbox <-> GL routing.
-- ============================================================================
-- Depends on 0031, 0032, 0033 and 0034.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Prepaid client balances account: 2103 "أرصدة العملاء المدفوعة مقدماً"
-- ----------------------------------------------------------------------------
INSERT INTO public.chart_of_accounts (
  tenant_id, code, name, account_type, parent_id, is_group, is_system, is_active
)
SELECT
  t.id,
  '2103',
  'أرصدة العملاء المدفوعة مقدماً (Prepaid)',
  'liability',
  (SELECT p.id FROM public.chart_of_accounts p
    WHERE p.tenant_id = t.id AND p.code = '2000' LIMIT 1),
  false,
  true,
  true
FROM public.tenants t
ON CONFLICT (tenant_id, code) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_coa_tenant_code_active
  ON public.chart_of_accounts (tenant_id, code)
  WHERE archived_at IS NULL;

-- Opening-balance / equity account used by the historical balance repair script.
INSERT INTO public.chart_of_accounts (
  tenant_id, code, name, account_type, parent_id, is_group, is_system, is_active
)
SELECT
  t.id,
  '3101',
  'أرصدة افتتاحية وحقوق ملكية',
  'equity',
  NULL,
  false,
  true,
  true
FROM public.tenants t
ON CONFLICT (tenant_id, code) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 1. Return manifests: keep PDP shipments delivered, move return custody only
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_return_manifest(
  p_tenant_id uuid,
  p_manifest_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_manifest public.return_manifests%ROWTYPE;
  v_item_count integer;
  v_actor_name text;
  v_rec record;
  v_next_status text;
  v_next_partial text;
  v_next_exchange text;
  v_next_returned_at timestamptz;
  v_event_code text;
BEGIN
  SELECT * INTO v_manifest
  FROM public.return_manifests
  WHERE tenant_id = p_tenant_id AND id = p_manifest_id
  FOR UPDATE;

  IF v_manifest.id IS NULL THEN
    RAISE EXCEPTION 'قائمة المرتجع غير موجودة.';
  END IF;

  IF v_manifest.status <> 'draft' THEN
    RAISE EXCEPTION 'قائمة المرتجع معتمدة أو ملغاة بالفعل.';
  END IF;

  IF NOT (
    app_private.current_user_is_platform_super_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'operations.pickup.approve', v_manifest.branch_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'operations.delivery.execute', v_manifest.branch_id)
  ) THEN
    RAISE EXCEPTION 'Forbidden: branch return manifest permission required';
  END IF;

  SELECT count(*) INTO v_item_count
  FROM public.return_manifest_items
  WHERE tenant_id = p_tenant_id AND return_manifest_id = v_manifest.id;

  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'لا يمكن اعتماد قائمة مرتجع فارغة. أضف شحنة واحدة على الأقل.';
  END IF;

  SELECT COALESCE(display_name, 'مستخدم النظام') INTO v_actor_name
  FROM public.profiles WHERE id = auth.uid();

  PERFORM set_config('app_private.allow_shipment_mutation', 'on', true);

  FOR v_rec IN
    SELECT s.*, rmi.id AS item_id
    FROM public.return_manifest_items rmi
    JOIN public.shipments s ON s.tenant_id = rmi.tenant_id AND s.id = rmi.shipment_id
    WHERE rmi.tenant_id = p_tenant_id AND rmi.return_manifest_id = v_manifest.id
    FOR UPDATE OF s
  LOOP
    v_next_status := v_rec.operational_status;
    v_next_partial := v_rec.partial_return_custody;
    v_next_exchange := v_rec.exchange_status;
    v_next_returned_at := v_rec.returned_at;

    IF v_manifest.manifest_type = 'courier_return_inbound' THEN
      v_event_code := 'return.courier_inbound_received';

      -- A PTP exchange return keeps the delivered status of the original parcel,
      -- and a partial delivery (PDP) stays partially_delivered: only the return
      -- custody moves from the courier to the warehouse.
      IF v_rec.operational_status IN ('delivered', 'partially_delivered') THEN
        v_next_status := v_rec.operational_status;
      ELSE
        v_next_status := 'return_in_warehouse';
      END IF;

      IF v_rec.partial_return_custody = 'with_courier' THEN
        v_next_partial := 'in_warehouse';
      END IF;
      IF v_rec.exchange_status = 'with_courier' THEN
        v_next_exchange := 'in_warehouse';
        UPDATE public.shipment_relations
        SET custody_status = 'in_warehouse'
        WHERE tenant_id = p_tenant_id AND shipment_id = v_rec.id AND relation_type = 'ptp_exchange_return';
      END IF;

      -- A PDP / PTP return keeps the delivery courier attributed to the shipment
      -- so his collected COD, return fee and commission stay in his ledger (COL /
      -- CMP) until the cash is handed to the treasury.
      UPDATE public.shipments
      SET operational_status = v_next_status,
          current_branch_id = v_manifest.branch_id,
          assigned_courier_id = CASE
            WHEN v_next_status IN ('delivered', 'partially_delivered') THEN v_rec.assigned_courier_id
            ELSE NULL
          END,
          partial_return_custody = v_next_partial,
          exchange_status = v_next_exchange,
          returned_pieces_count = GREATEST(
            returned_pieces_count,
            CASE WHEN pieces_count > delivered_pieces_count THEN pieces_count - delivered_pieces_count ELSE 0 END
          ),
          movement_type_id = COALESCE(v_manifest.movement_type_id, movement_type_id),
          updated_by = auth.uid()
      WHERE id = v_rec.id AND tenant_id = p_tenant_id;

    ELSIF v_manifest.manifest_type = 'client_return_dispatch' THEN
      v_event_code := 'return.client_dispatch_assigned';

      -- Never regress a partially delivered shipment out of its delivered state.
      IF v_rec.operational_status <> 'partially_delivered'
         AND v_rec.operational_status IN ('in_warehouse', 'delivery_failed', 'return_to_sender', 'return_in_warehouse') THEN
        v_next_status := 'out_for_return';
      END IF;

      UPDATE public.shipments
      SET operational_status = v_next_status,
          current_branch_id = v_manifest.branch_id,
          assigned_courier_id = v_manifest.courier_id,
          movement_type_id = COALESCE(v_manifest.movement_type_id, movement_type_id),
          updated_by = auth.uid()
      WHERE id = v_rec.id AND tenant_id = p_tenant_id;

    ELSE
      -- client_return_handover (RTN-*) -> final handover to the merchant/client
      v_event_code := 'return.handed_over_to_client';

      IF v_rec.operational_status = 'partially_delivered' THEN
        -- PDP: the delivered pieces stay delivered, the returned part is closed.
        v_next_status := 'partially_delivered';
      ELSIF v_rec.operational_status IN ('return_to_sender', 'return_in_warehouse', 'out_for_return', 'delivery_failed', 'in_warehouse') THEN
        v_next_status := 'returned';
        v_next_returned_at := COALESCE(v_rec.returned_at, now());
      END IF;

      IF v_rec.partial_return_custody IN ('with_courier', 'in_warehouse') THEN
        v_next_partial := 'returned_to_client';
      END IF;
      IF v_rec.exchange_status IN ('with_courier', 'in_warehouse') THEN
        v_next_exchange := 'returned_to_client';
        UPDATE public.shipment_relations
        SET custody_status = 'returned_to_client'
        WHERE tenant_id = p_tenant_id AND shipment_id = v_rec.id AND relation_type = 'ptp_exchange_return';
      END IF;

      UPDATE public.shipments
      SET operational_status = v_next_status,
          partial_return_custody = v_next_partial,
          exchange_status = v_next_exchange,
          returned_at = v_next_returned_at,
          movement_type_id = COALESCE(v_manifest.movement_type_id, movement_type_id),
          updated_by = auth.uid()
      WHERE id = v_rec.id AND tenant_id = p_tenant_id;
    END IF;

    UPDATE public.return_manifest_items
    SET handover_status = 'completed',
        completed_at = now(),
        completed_by = auth.uid()
    WHERE id = v_rec.item_id AND tenant_id = p_tenant_id;

    INSERT INTO public.shipment_status_events (
      tenant_id, shipment_id, event_code, from_status, to_status,
      branch_id, courier_id, movement_type_id, list_type, list_code,
      return_type, fees_snapshot, notes, actor_user_id, actor_display_name
    )
    VALUES (
      p_tenant_id, v_rec.id, v_event_code, v_rec.operational_status, v_next_status,
      v_manifest.branch_id, COALESCE(v_manifest.courier_id, v_rec.assigned_courier_id),
      v_manifest.movement_type_id, v_manifest.manifest_type, v_manifest.manifest_code,
      NULLIF(v_rec.return_liability, 'none'),
      v_rec.total_shipping_fee,
      COALESCE(v_manifest.notes, 'حركة مرتجع عبر القائمة ' || v_manifest.manifest_code),
      auth.uid(), v_actor_name
    );
  END LOOP;

  PERFORM set_config('app_private.allow_shipment_mutation', 'off', true);

  UPDATE public.return_manifests
  SET status = 'approved',
      approved_at = now(),
      approved_by = auth.uid(),
      updated_by = auth.uid()
  WHERE id = v_manifest.id AND tenant_id = p_tenant_id;

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source)
  VALUES (
    p_tenant_id, auth.uid(), 'return_manifest.approved', 'return_manifests', v_manifest.id,
    jsonb_build_object('manifest_code', v_manifest.manifest_code, 'manifest_type', v_manifest.manifest_type, 'shipments_count', v_item_count),
    'rpc'
  );

  RETURN jsonb_build_object(
    'id', v_manifest.id,
    'manifest_code', v_manifest.manifest_code,
    'manifest_type', v_manifest.manifest_type,
    'status', 'approved',
    'shipments_count', v_item_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_return_manifest(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_return_manifest(uuid, uuid) TO authenticated;

-- Repair: previously approved RTH lists that wrongly flipped PDP shipments to
-- return_in_warehouse. Restore the delivered state and keep the warehouse custody.
DO $$
BEGIN
  PERFORM set_config('app_private.allow_shipment_mutation', 'on', true);

  UPDATE public.shipments s
  SET operational_status = 'partially_delivered',
      updated_by = COALESCE(s.updated_by, auth.uid())
  FROM public.return_manifest_items rmi
  JOIN public.return_manifests rm
    ON rm.tenant_id = rmi.tenant_id AND rm.id = rmi.return_manifest_id
  WHERE s.tenant_id = rmi.tenant_id
    AND s.id = rmi.shipment_id
    AND rm.manifest_type = 'courier_return_inbound'
    AND rm.status = 'approved'
    AND s.shipment_type_code = 'PDP'
    AND s.operational_status = 'return_in_warehouse'
    AND s.delivered_pieces_count > 0
    AND s.partial_return_custody IN ('in_warehouse', 'returned_to_client');

  PERFORM set_config('app_private.allow_shipment_mutation', 'off', true);
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. RTD / RTN eligibility: read the new warehouse return states and exclude
--    shipments already attached to an active manifest of the same type.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.add_shipments_to_return_manifest(
  p_tenant_id uuid,
  p_manifest_id uuid,
  p_shipment_ids uuid[] DEFAULT ARRAY[]::uuid[],
  p_barcode_query text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_manifest public.return_manifests%ROWTYPE;
  v_clean_q text := trim(COALESCE(p_barcode_query, ''));
  v_via text := CASE WHEN char_length(trim(COALESCE(p_barcode_query, ''))) > 0 THEN 'barcode' ELSE 'manual' END;
  v_target_ids uuid[] := ARRAY[]::uuid[];
  v_shp public.shipments%ROWTYPE;
  v_sid uuid;
  v_added integer := 0;
  v_skipped integer := 0;
  v_eligible boolean;
BEGIN
  SELECT * INTO v_manifest
  FROM public.return_manifests
  WHERE tenant_id = p_tenant_id AND id = p_manifest_id
  FOR UPDATE;

  IF v_manifest.id IS NULL THEN
    RAISE EXCEPTION 'قائمة المرتجع غير موجودة.';
  END IF;

  IF v_manifest.status <> 'draft' THEN
    RAISE EXCEPTION 'لا يمكن تعديل شحنات قائمة مرتجع بعد اعتمادها.';
  END IF;

  IF NOT (
    app_private.current_user_is_platform_super_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'operations.pickup.approve', v_manifest.branch_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'operations.delivery.execute', v_manifest.branch_id)
  ) THEN
    RAISE EXCEPTION 'Forbidden: branch return manifest permission required';
  END IF;

  IF char_length(v_clean_q) > 0 THEN
    SELECT s.id INTO v_sid
    FROM public.shipments s
    WHERE s.tenant_id = p_tenant_id
      AND (upper(s.shipment_number) = upper(v_clean_q) OR upper(s.barcode_token) = upper(v_clean_q))
    LIMIT 1;

    IF v_sid IS NULL THEN
      RAISE EXCEPTION 'لم يتم العثور على شحنة مطابقة للباركود أو الرقم المدخل (%).', v_clean_q;
    END IF;

    v_target_ids := ARRAY[v_sid];
  ELSE
    v_target_ids := COALESCE(p_shipment_ids, ARRAY[]::uuid[]);
  END IF;

  IF COALESCE(array_length(v_target_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'لم يتم تحديد أي شحنات للإضافة.';
  END IF;

  FOREACH v_sid IN ARRAY v_target_ids LOOP
    SELECT * INTO v_shp
    FROM public.shipments
    WHERE tenant_id = p_tenant_id AND id = v_sid;

    IF v_shp.id IS NULL THEN
      IF v_via = 'barcode' THEN RAISE EXCEPTION 'الشحنة غير موجودة.'; END IF;
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    IF v_manifest.client_id IS NOT NULL AND v_shp.client_id <> v_manifest.client_id THEN
      IF v_via = 'barcode' THEN
        RAISE EXCEPTION 'الشحنة (%) لا تتبع العميل المحدد في رأس القائمة.', v_shp.shipment_number;
      END IF;
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    IF v_manifest.manifest_type = 'courier_return_inbound' THEN
      v_eligible :=
        v_shp.operational_status IN ('return_to_sender', 'delivery_failed')
        OR (v_shp.operational_status = 'partially_delivered' AND v_shp.partial_return_custody = 'with_courier')
        OR (v_shp.operational_status = 'delivered' AND v_shp.shipment_type_code = 'PTP' AND v_shp.exchange_status = 'with_courier');

    ELSIF v_manifest.manifest_type = 'client_return_dispatch' THEN
      v_eligible := (
          v_shp.operational_status IN ('return_in_warehouse', 'return_to_sender')
          OR (v_shp.operational_status IN ('partially_delivered', 'delivered')
              AND (v_shp.partial_return_custody = 'in_warehouse' OR v_shp.exchange_status = 'in_warehouse'))
        )
        AND NOT EXISTS (
          SELECT 1
          FROM public.return_manifest_items ri
          JOIN public.return_manifests rm
            ON rm.tenant_id = ri.tenant_id AND rm.id = ri.return_manifest_id
          WHERE ri.tenant_id = p_tenant_id
            AND ri.shipment_id = v_shp.id
            AND rm.manifest_type = 'client_return_dispatch'
            AND rm.status IN ('draft', 'approved')
        );

    ELSE
      v_eligible := (
          v_shp.operational_status = 'out_for_return'
          OR v_shp.operational_status IN ('return_in_warehouse', 'return_to_sender', 'in_warehouse', 'delivery_failed')
          OR (v_shp.operational_status IN ('partially_delivered', 'delivered')
              AND (v_shp.partial_return_custody IN ('with_courier', 'in_warehouse')
                   OR v_shp.exchange_status IN ('with_courier', 'in_warehouse')))
        )
        AND NOT EXISTS (
          SELECT 1
          FROM public.return_manifest_items ri
          JOIN public.return_manifests rm
            ON rm.tenant_id = ri.tenant_id AND rm.id = ri.return_manifest_id
          WHERE ri.tenant_id = p_tenant_id
            AND ri.shipment_id = v_shp.id
            AND rm.manifest_type = 'client_return_handover'
            AND rm.status IN ('draft', 'approved')
        );
    END IF;

    IF NOT v_eligible THEN
      IF v_via = 'barcode' THEN
        RAISE EXCEPTION 'حالة الشحنة (%) هي (%) ولا تقبل الإضافة لهذا النوع من قوائم المرتجعات.', v_shp.shipment_number, v_shp.operational_status;
      END IF;
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.return_manifest_items (tenant_id, return_manifest_id, shipment_id, added_via, created_by)
    VALUES (p_tenant_id, v_manifest.id, v_sid, v_via, auth.uid())
    ON CONFLICT (tenant_id, return_manifest_id, shipment_id) DO NOTHING;

    IF FOUND THEN
      v_added := v_added + 1;
    ELSE
      v_skipped := v_skipped + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('added_count', v_added, 'skipped_count', v_skipped);
END;
$$;

REVOKE ALL ON FUNCTION public.add_shipments_to_return_manifest(uuid, uuid, uuid[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_shipments_to_return_manifest(uuid, uuid, uuid[], text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Client settlement journal (CST): total debit = gross_cod_collected
--    Dr COD receivable (gross) + Dr prepaid liability (wallet used)
--    Cr transport revenue (shipping + return fees + wallet used)
--    Cr cashbox (net payable to the merchant)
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
  v_cod_account uuid;
  v_prepaid_account uuid;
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

  IF v_stl.status <> 'approved' THEN
    RETURN COALESCE(v_res, '{}'::jsonb);
  END IF;

  SELECT COALESCE(SUM(csi.prepaid_wallet_covered_amount), 0)
  INTO v_prepaid_covered
  FROM public.client_settlement_items csi
  WHERE csi.tenant_id = p_tenant_id AND csi.settlement_id = p_settlement_id;

  v_gross := ROUND(COALESCE(v_stl.gross_cod_collected, 0), 2);
  v_ship := ROUND(COALESCE(v_stl.shipping_fees_deducted, 0), 2);
  v_ret := ROUND(COALESCE(v_stl.return_fees_deducted, 0), 2);
  v_net := ROUND(COALESCE(v_stl.net_payable_amount, 0), 2);
  v_adj := ROUND(COALESCE(v_stl.adjustment_amount, 0), 2);
  v_prepaid_covered := ROUND(v_prepaid_covered, 2);
  v_cash_out := GREATEST(v_net, 0);
  v_cash_in := GREATEST(-v_net, 0);

  v_cod_account := app_private.resolve_ledger_account(p_tenant_id, NULL, '2102');
  v_prepaid_account := app_private.resolve_ledger_account(p_tenant_id, NULL, '2103');
  v_revenue_account := app_private.resolve_ledger_account(p_tenant_id, NULL, '4101');

  IF v_stl.cashbox_id IS NOT NULL THEN
    SELECT ledger_account_id INTO v_cash_account
    FROM public.cashboxes
    WHERE tenant_id = p_tenant_id AND id = v_stl.cashbox_id;
  END IF;
  v_cash_account := app_private.resolve_ledger_account(p_tenant_id, v_cash_account, '1101');

  -- COD collected on behalf of the merchant is the receivable being cleared.
  IF v_gross > 0 AND v_cod_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_cod_account, 'debit', v_gross, 'credit', 0,
        'description', 'تسوية مستحقات تحصيل COD - ' || v_stl.settlement_code)
    );
  END IF;

  -- Wallet balance consumed by PREPAID shipments is a liability settlement.
  IF v_prepaid_covered > 0 AND v_prepaid_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_prepaid_account, 'debit', v_prepaid_covered, 'credit', 0,
        'description', 'خصم رصيد مدفوع مقدماً - ' || v_stl.settlement_code)
    );
  END IF;

  IF (v_ship + v_ret + v_prepaid_covered + GREATEST(-v_adj, 0)) > 0 AND v_revenue_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_revenue_account, 'debit', 0,
        'credit', v_ship + v_ret + v_prepaid_covered + GREATEST(-v_adj, 0),
        'description', 'إيرادات شحن ورسوم مرتجعات - ' || v_stl.settlement_code)
    );
  END IF;

  IF v_adj > 0 AND v_revenue_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_revenue_account, 'debit', v_adj, 'credit', 0,
        'description', 'تسوية إضافية لصالح التاجر - ' || v_stl.settlement_code)
    );
  END IF;

  IF v_cash_out > 0 AND v_cash_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_cash_account, 'debit', 0, 'credit', v_cash_out,
        'description', 'صرف مستحقات التاجر - ' || v_stl.settlement_code)
    );
  END IF;

  IF v_cash_in > 0 AND v_cash_account IS NOT NULL THEN
    v_lines := v_lines || jsonb_build_array(
      jsonb_build_object('account_id', v_cash_account, 'debit', v_cash_in, 'credit', 0,
        'description', 'تحصيل مستحق من التاجر - ' || v_stl.settlement_code)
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
-- 4. Cashbox vouchers: every RCV / PAY / prepaid deposit is always posted to
--    the GL. Prepaid deposits are forced to the 2103 liability account.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_cashbox_voucher(
  p_tenant_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_type text := COALESCE(NULLIF(trim(p_payload->>'voucher_type'), ''), 'receipt');
  v_cashbox_id uuid := (p_payload->>'cashbox_id')::uuid;
  v_client_id uuid := NULLIF(p_payload->>'client_id', '')::uuid;
  v_contra_account_id uuid := NULLIF(p_payload->>'contra_account_id', '')::uuid;
  v_amount numeric(14,2) := COALESCE(NULLIF(p_payload->>'amount', '')::numeric, 0);
  v_date date := COALESCE(NULLIF(p_payload->>'voucher_date', '')::date, current_date);
  v_party text := NULLIF(trim(COALESCE(p_payload->>'party_name', '')), '');
  v_notes text := NULLIF(trim(COALESCE(p_payload->>'notes', '')), '');
  v_cashbox public.cashboxes%ROWTYPE;
  v_code text;
  v_id uuid;
BEGIN
  IF v_type NOT IN ('receipt', 'payment', 'prepaid_deposit') THEN
    RAISE EXCEPTION 'نوع السند غير صالح.';
  END IF;

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'مبلغ السند يجب أن يكون أكبر من صفر.';
  END IF;

  SELECT * INTO v_cashbox FROM public.cashboxes
  WHERE tenant_id = p_tenant_id AND id = v_cashbox_id AND archived_at IS NULL AND is_active = true;
  IF v_cashbox.id IS NULL THEN
    RAISE EXCEPTION 'الخزينة المحددة غير موجودة أو غير نشطة.';
  END IF;

  IF v_type IN ('receipt', 'prepaid_deposit') AND NOT v_cashbox.allow_deposit THEN
    RAISE EXCEPTION 'الخزينة لا تسمح بالإيداع.';
  END IF;

  IF v_type = 'payment' AND NOT v_cashbox.allow_withdraw THEN
    RAISE EXCEPTION 'الخزينة لا تسمح بالصرف.';
  END IF;

  IF v_type = 'prepaid_deposit' THEN
    IF v_client_id IS NULL THEN
      RAISE EXCEPTION 'سند إيداع رصيد مقدم يتطلب تحديد العميل.';
    END IF;
    -- Always tied to the prepaid client balances account, never to a cashbox.
    v_contra_account_id := app_private.resolve_ledger_account(p_tenant_id, NULL, '2103');
    IF v_contra_account_id IS NULL THEN
      RAISE EXCEPTION 'حساب أرصدة العملاء المدفوعة مقدماً (2103) غير موجود في شجرة الحسابات.';
    END IF;
  ELSIF v_contra_account_id IS NULL THEN
    RAISE EXCEPTION 'يجب اختيار الحساب المقابل للسند ليُرحّل إلى الخزينة والأستاذ العام في نفس اللحظة.';
  END IF;

  IF v_contra_account_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.chart_of_accounts
    WHERE tenant_id = p_tenant_id AND id = v_contra_account_id AND archived_at IS NULL AND is_group = false
  ) THEN
    RAISE EXCEPTION 'الحساب المقابل المحدد غير موجود في شجرة الحسابات.';
  END IF;

  -- A manual voucher may not move money between two cashboxes: that is CTR.
  IF EXISTS (
    SELECT 1 FROM public.cashboxes
    WHERE tenant_id = p_tenant_id AND ledger_account_id = v_contra_account_id
  ) THEN
    RAISE EXCEPTION 'لا يمكن استخدام حساب خزينة كحساب مقابل. استخدم تحويل الخزائن (CTR) لنقل النقدية بين الخزائن.';
  END IF;

  IF NOT (
    app_private.current_user_is_platform_super_admin()
    OR app_private.user_is_tenant_admin(p_tenant_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.collections.create', v_cashbox.branch_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.collections.approve', v_cashbox.branch_id)
    OR app_private.user_is_staff_with_permission(p_tenant_id, 'finance.payouts.approve', NULL)
  ) THEN
    RAISE EXCEPTION 'Forbidden: صلاحية إنشاء السند النقدي غير متوفرة.';
  END IF;

  v_code := app_private.next_document_number(
    p_tenant_id,
    CASE WHEN v_type = 'payment' THEN 'payment_vouchers' ELSE 'receipt_vouchers' END
  );

  INSERT INTO public.cashbox_vouchers (
    tenant_id, voucher_code, voucher_type, voucher_date, branch_id, cashbox_id,
    client_id, contra_account_id, amount, party_name, status, notes, created_by, updated_by
  )
  VALUES (
    p_tenant_id, v_code, v_type, v_date, v_cashbox.branch_id, v_cashbox.id,
    v_client_id, v_contra_account_id, v_amount, v_party, 'draft', v_notes, auth.uid(), auth.uid()
  )
  RETURNING id INTO v_id;

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source)
  VALUES (
    p_tenant_id, auth.uid(), 'cashbox_voucher.created', 'cashbox_vouchers', v_id,
    jsonb_build_object('voucher_code', v_code, 'voucher_type', v_type, 'amount', v_amount, 'contra_account_id', v_contra_account_id),
    'rpc'
  );

  RETURN jsonb_build_object('id', v_id, 'voucher_code', v_code, 'voucher_type', v_type, 'status', 'draft');
END;
$$;

REVOKE ALL ON FUNCTION public.create_cashbox_voucher(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_cashbox_voucher(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.approve_cashbox_voucher(
  p_tenant_id uuid,
  p_voucher_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private, audit
AS $$
DECLARE
  v_cv public.cashbox_vouchers%ROWTYPE;
  v_cashbox public.cashboxes%ROWTYPE;
  v_contra_account_id uuid;
  v_bal numeric(14,2);
  v_tx_code text;
  v_entry_id uuid;
  v_entry_code text;
BEGIN
  SELECT * INTO v_cv
  FROM public.cashbox_vouchers
  WHERE tenant_id = p_tenant_id AND id = p_voucher_id
  FOR UPDATE;

  IF v_cv.id IS NULL OR v_cv.status <> 'draft' THEN
    RAISE EXCEPTION 'السند غير موجود أو غير متاح للاعتماد.';
  END IF;

  PERFORM app_private.assert_finance_approval_policy(
    p_tenant_id,
    v_cv.created_by,
    v_cv.amount,
    CASE WHEN v_cv.voucher_type = 'payment' THEN 'finance.payouts.approve' ELSE 'finance.collections.approve' END,
    CASE WHEN v_cv.voucher_type = 'payment' THEN NULL ELSE v_cv.branch_id END
  );

  IF v_cv.voucher_type = 'payment' THEN
    v_bal := app_private.get_cashbox_balance(p_tenant_id, v_cv.cashbox_id);
    IF v_bal < v_cv.amount THEN
      RAISE EXCEPTION 'رصيد الخزينة (% ج.م) غير كافٍ لصرف السند (% ج.م).', round(v_bal, 2), round(v_cv.amount, 2);
    END IF;
  END IF;

  SELECT * INTO v_cashbox FROM public.cashboxes
  WHERE tenant_id = p_tenant_id AND id = v_cv.cashbox_id;

  IF v_cashbox.ledger_account_id IS NULL THEN
    RAISE EXCEPTION 'الخزينة (%) غير مرتبطة بحساب في شجرة الحسابات؛ اربط حسابها أولاً لترحيل السند للأستاذ العام.',
      COALESCE(v_cashbox.name, v_cashbox.code);
  END IF;

  -- Prepaid deposits always land on the prepaid liability; other vouchers must
  -- carry a contra account so cash and the general ledger move together.
  v_contra_account_id := v_cv.contra_account_id;
  IF v_cv.voucher_type = 'prepaid_deposit' THEN
    v_contra_account_id := app_private.resolve_ledger_account(p_tenant_id, NULL, '2103');
  END IF;

  IF v_contra_account_id IS NULL THEN
    RAISE EXCEPTION 'السند % بلا حساب مقابل؛ أنشئ السند من جديد مع تحديد الحساب المقابل ليُرحّل للخزينة والأستاذ العام.', v_cv.voucher_code;
  END IF;

  v_tx_code := app_private.next_document_number(p_tenant_id, 'cashbox_transactions');

  INSERT INTO public.cashbox_transactions (
    tenant_id, transaction_code, cashbox_id, branch_id, transaction_date,
    transaction_type, direction, amount, reference_type, reference_id, reference_code,
    notes, actor_user_id
  )
  VALUES (
    p_tenant_id, v_tx_code, v_cv.cashbox_id, v_cv.branch_id, v_cv.voucher_date,
    CASE v_cv.voucher_type
      WHEN 'payment' THEN 'manual_payment_out'
      WHEN 'prepaid_deposit' THEN 'prepaid_deposit_in'
      ELSE 'manual_receipt_in'
    END,
    CASE WHEN v_cv.voucher_type = 'payment' THEN 'out' ELSE 'in' END,
    v_cv.amount, 'cashbox_vouchers', v_cv.id, v_cv.voucher_code,
    COALESCE(v_cv.notes, v_cv.party_name, 'اعتماد سند ' || v_cv.voucher_code),
    auth.uid()
  );

  UPDATE public.cashbox_vouchers
  SET status = 'approved',
      contra_account_id = v_contra_account_id,
      approved_at = now(),
      approved_by = auth.uid(),
      updated_by = auth.uid()
  WHERE id = v_cv.id AND tenant_id = p_tenant_id;

  v_entry_code := app_private.next_document_number(p_tenant_id, 'journal_entry');

  INSERT INTO public.journal_entries (
    tenant_id, entry_code, entry_date, branch_id,
    reference_type, reference_id, reference_code, description,
    total_debit, total_credit, status, created_by
  )
  VALUES (
    p_tenant_id, v_entry_code, v_cv.voucher_date, v_cv.branch_id,
    'cashbox_voucher', v_cv.id, v_cv.voucher_code,
    COALESCE(v_cv.notes, v_cv.party_name, 'سند نقدي ' || v_cv.voucher_code),
    v_cv.amount, v_cv.amount, 'draft', auth.uid()
  )
  RETURNING id INTO v_entry_id;

  IF v_cv.voucher_type = 'payment' THEN
    INSERT INTO public.journal_entry_lines (tenant_id, entry_id, account_id, branch_id, debit, credit, description)
    VALUES
      (p_tenant_id, v_entry_id, v_contra_account_id, v_cv.branch_id, v_cv.amount, 0, 'مصروف/حساب مقابل - ' || v_cv.voucher_code),
      (p_tenant_id, v_entry_id, v_cashbox.ledger_account_id, v_cv.branch_id, 0, v_cv.amount, 'صرف من الخزينة - ' || v_cv.voucher_code);
  ELSE
    INSERT INTO public.journal_entry_lines (tenant_id, entry_id, account_id, branch_id, debit, credit, description)
    VALUES
      (p_tenant_id, v_entry_id, v_cashbox.ledger_account_id, v_cv.branch_id, v_cv.amount, 0, 'قبض بالخزينة - ' || v_cv.voucher_code),
      (p_tenant_id, v_entry_id, v_contra_account_id, v_cv.branch_id, 0, v_cv.amount,
        CASE WHEN v_cv.voucher_type = 'prepaid_deposit'
          THEN 'إيداع رصيد مقدم للعميل - ' || v_cv.voucher_code
          ELSE 'إيراد/حساب مقابل - ' || v_cv.voucher_code END);
  END IF;

  -- Approve only after the balanced lines exist so the integrity trigger passes.
  UPDATE public.journal_entries
  SET status = 'approved', approved_at = now(), approved_by = auth.uid()
  WHERE id = v_entry_id AND tenant_id = p_tenant_id;

  INSERT INTO audit.audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, after_data, source)
  VALUES (
    p_tenant_id, auth.uid(), 'cashbox_voucher.approved', 'cashbox_vouchers', v_cv.id,
    jsonb_build_object(
      'voucher_code', v_cv.voucher_code,
      'voucher_type', v_cv.voucher_type,
      'amount', v_cv.amount,
      'contra_account_id', v_contra_account_id,
      'journal_entry_id', v_entry_id
    ),
    'rpc'
  );

  RETURN jsonb_build_object(
    'id', v_cv.id,
    'voucher_code', v_cv.voucher_code,
    'status', 'approved',
    'journal_entry_id', v_entry_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_cashbox_voucher(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_cashbox_voucher(uuid, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Manual journal entries may not touch a cashbox ledger account directly.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_manual_journal_entry(
  p_tenant_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_branch_id uuid := (p_payload->>'branch_id')::uuid;
  v_journal_id uuid := (p_payload->>'journal_id')::uuid;
  v_entry_type_id uuid := (p_payload->>'entry_type_id')::uuid;
  v_entry_date date := coalesce((p_payload->>'entry_date')::date, CURRENT_DATE);
  v_description text := p_payload->>'description';
  v_notes text := p_payload->>'notes';
  v_lines jsonb := p_payload->'lines';
  v_entry_id uuid;
  v_entry_code text;
  v_tot_debit numeric(14,2) := 0;
  v_tot_credit numeric(14,2) := 0;
  v_line jsonb;
  v_debit numeric(14,2);
  v_credit numeric(14,2);
  v_account_id uuid;
  v_cashbox_name text;
BEGIN
  IF NOT app_private.user_can_access_finance_branch(p_tenant_id, v_branch_id) THEN
    RAISE EXCEPTION 'ليس لديك صلاحية على الفرع المختار لإنشاء القيد.';
  END IF;

  IF jsonb_array_length(v_lines) < 2 THEN
    RAISE EXCEPTION 'يجب أن يتكون القيد من سطرين متوازنين على الأقل (مدين ودائن).';
  END IF;

  FOR v_line IN SELECT * FROM jsonb_array_elements(v_lines) LOOP
    v_debit := coalesce((v_line->>'debit')::numeric, 0);
    v_credit := coalesce((v_line->>'credit')::numeric, 0);
    v_account_id := (v_line->>'account_id')::uuid;

    SELECT c.name INTO v_cashbox_name
    FROM public.cashboxes c
    WHERE c.tenant_id = p_tenant_id AND c.ledger_account_id = v_account_id
    LIMIT 1;

    IF v_cashbox_name IS NOT NULL THEN
      RAISE EXCEPTION 'لا يمكن استخدام حساب الخزينة (%) في قيد يدوي. يتم القبض والصرف حصراً عبر سندات القبض والصرف (RCV/PAY) من شاشة إدارة الخزائن.',
        v_cashbox_name;
    END IF;

    v_tot_debit := v_tot_debit + v_debit;
    v_tot_credit := v_tot_credit + v_credit;
  END LOOP;

  IF v_tot_debit <> v_tot_credit THEN
    RAISE EXCEPTION 'القيد غير متوازن: إجمالي المدين (%) لا يساوي إجمالي الدائن (%).', v_tot_debit, v_tot_credit;
  END IF;

  v_entry_code := app_private.next_document_number(p_tenant_id, 'journal_entry');

  INSERT INTO public.journal_entries (
    tenant_id, entry_code, entry_date, journal_id, entry_type_id, branch_id,
    reference_type, description, total_debit, total_credit, status, notes, created_by
  )
  VALUES (
    p_tenant_id, v_entry_code, v_entry_date, v_journal_id, v_entry_type_id, v_branch_id,
    'manual', v_description, v_tot_debit, v_tot_credit, 'draft', v_notes, v_user_id
  )
  RETURNING id INTO v_entry_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(v_lines) LOOP
    INSERT INTO public.journal_entry_lines (
      tenant_id, entry_id, account_id, branch_id, debit, credit, description
    )
    VALUES (
      p_tenant_id,
      v_entry_id,
      (v_line->>'account_id')::uuid,
      coalesce((v_line->>'branch_id')::uuid, v_branch_id),
      coalesce((v_line->>'debit')::numeric, 0),
      coalesce((v_line->>'credit')::numeric, 0),
      v_line->>'description'
    );
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_entry_id,
    'entry_code', v_entry_code,
    'total_amount', v_tot_debit
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_manual_journal_entry(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_manual_journal_entry(uuid, jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Courier ledger: return fees stay attributed to the courier even after the
--    RTH manifest releases him (assigned_courier_id becomes NULL).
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

    -- Return fees collected from the recipient at the door: debit custody even
    -- after the return manifest released the courier from the shipment.
    SELECT
      COALESCE(s.returned_at, s.delivered_at, s.updated_at)::date,
      s.shipment_number,
      'تحصيل رسوم إرجاع من المستلم'::text,
      COALESCE(s.return_collected_from_recipient, 0)::numeric(14,2),
      0::numeric(14,2),
      'shipment'::text
    FROM public.shipments s
    WHERE s.tenant_id = p_tenant_id
      AND COALESCE(s.return_collected_from_recipient, 0) > 0
      AND (
        s.assigned_courier_id = p_courier_id
        OR EXISTS (
          SELECT 1
          FROM public.return_manifest_items rmi
          JOIN public.return_manifests rm
            ON rm.tenant_id = rmi.tenant_id AND rm.id = rmi.return_manifest_id
          WHERE rmi.tenant_id = s.tenant_id
            AND rmi.shipment_id = s.id
            AND rm.courier_id = p_courier_id
        )
      )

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
