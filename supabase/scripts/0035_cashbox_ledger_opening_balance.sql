-- ============================================================================
-- Script: reconcile the cashbox ledger with the general ledger (opening entry)
-- ============================================================================
-- Run AFTER migrations 0034, 0035 and 0036 are applied.
-- Safe to run more than once: every correction is posted with
-- reference_type = 'opening_balance' and reference_id = cashbox id, and the
-- journal poster skips a document that already has an entry.
--
-- 1) Inspect the gaps first (read-only):
--
--   SELECT
--     c.tenant_id,
--     c.code,
--     c.name,
--     app_private.get_cashbox_balance(c.tenant_id, c.id) AS cashbox_balance,
--     COALESCE((
--       SELECT SUM(l.debit - l.credit)
--       FROM public.journal_entry_lines l
--       JOIN public.journal_entries e
--         ON e.id = l.entry_id AND e.tenant_id = l.tenant_id AND e.status = 'approved'
--       WHERE l.tenant_id = c.tenant_id
--         AND l.account_id = c.ledger_account_id
--     ), 0) AS ledger_balance
--   FROM public.cashboxes c
--   WHERE c.archived_at IS NULL AND c.ledger_account_id IS NOT NULL
--   ORDER BY c.tenant_id, c.code;
--
-- 2) Then run the block below to post the difference to account 3101
--    "أرصدة افتتاحية وحقوق ملكية".
-- ============================================================================

DO $$
DECLARE
  v_box record;
  v_ledger numeric(14,2);
  v_cash numeric(14,2);
  v_diff numeric(14,2);
  v_opening_account uuid;
  v_lines jsonb;
  v_entry_id uuid;
BEGIN
  FOR v_box IN
    SELECT c.tenant_id, c.id, c.code, c.name, c.ledger_account_id, c.branch_id
    FROM public.cashboxes c
    WHERE c.archived_at IS NULL
      AND c.ledger_account_id IS NOT NULL
  LOOP
    SELECT COALESCE(SUM(l.debit - l.credit), 0)::numeric(14,2)
    INTO v_ledger
    FROM public.journal_entry_lines l
    JOIN public.journal_entries e
      ON e.id = l.entry_id AND e.tenant_id = l.tenant_id AND e.status = 'approved'
    WHERE l.tenant_id = v_box.tenant_id
      AND l.account_id = v_box.ledger_account_id;

    v_cash := ROUND(app_private.get_cashbox_balance(v_box.tenant_id, v_box.id), 2);
    v_diff := ROUND(v_cash - v_ledger, 2);

    IF v_diff = 0 THEN
      CONTINUE;
    END IF;

    SELECT id INTO v_opening_account
    FROM public.chart_of_accounts
    WHERE tenant_id = v_box.tenant_id AND code = '3101' AND archived_at IS NULL
    LIMIT 1;

    IF v_opening_account IS NULL THEN
      RAISE NOTICE 'تخطي الخزينة %: حساب الأرصدة الافتتاحية 3101 غير موجود.', v_box.code;
      CONTINUE;
    END IF;

    IF v_diff > 0 THEN
      v_lines := jsonb_build_array(
        jsonb_build_object('account_id', v_box.ledger_account_id, 'debit', v_diff, 'credit', 0,
          'description', 'تسوية افتتاحية لرصيد الخزينة ' || v_box.code),
        jsonb_build_object('account_id', v_opening_account, 'debit', 0, 'credit', v_diff,
          'description', 'رصيد افتتاحي مقابل الخزينة ' || v_box.code)
      );
    ELSE
      v_lines := jsonb_build_array(
        jsonb_build_object('account_id', v_opening_account, 'debit', ABS(v_diff), 'credit', 0,
          'description', 'رصيد افتتاحي مقابل الخزينة ' || v_box.code),
        jsonb_build_object('account_id', v_box.ledger_account_id, 'debit', 0, 'credit', ABS(v_diff),
          'description', 'تسوية افتتاحية لرصيد الخزينة ' || v_box.code)
      );
    END IF;

    v_entry_id := app_private.post_balanced_journal_entry(
      v_box.tenant_id,
      CURRENT_DATE,
      v_box.branch_id,
      'opening_balance',
      v_box.id,
      'OPN-' || v_box.code,
      'قيد افتتاحي لتسوية رصيد الخزينة ' || v_box.code || ' مع الأستاذ العام',
      v_lines,
      'JRN-GEN'
    );

    RAISE NOTICE 'الخزينة % : فرق % ج.م — قيد التسوية %', v_box.code, v_diff, v_entry_id;
  END LOOP;
END;
$$;

-- 3) Verify the result: every row must show a zero difference.
--
--   SELECT
--     c.code,
--     app_private.get_cashbox_balance(c.tenant_id, c.id) AS cashbox_balance,
--     COALESCE((
--       SELECT SUM(l.debit - l.credit)
--       FROM public.journal_entry_lines l
--       JOIN public.journal_entries e
--         ON e.id = l.entry_id AND e.tenant_id = l.tenant_id AND e.status = 'approved'
--       WHERE l.tenant_id = c.tenant_id AND l.account_id = c.ledger_account_id
--     ), 0) AS ledger_balance
--   FROM public.cashboxes c
--   WHERE c.archived_at IS NULL AND c.ledger_account_id IS NOT NULL;
