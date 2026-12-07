-- ============================================================================
-- Migration 0034: Restore chart_of_accounts archive/sort columns
-- ============================================================================
-- public.chart_of_accounts (created in 0003) never defined `archived_at` or
-- `sort_order`, yet these functions already reference them:
--   * public.get_trial_balance                (0011, uses archived_at + sort_order)
--   * public.create_cashbox_voucher           (0031, validates contra_account_id)
--   * app_private.resolve_ledger_account      (0032, archive-aware account lookup)
--   * app_private.post_balanced_journal_entry (0032, validates journal accounts)
-- Until now every cashbox voucher with a contra account, automatic COL/CMP/CST
-- journal and the trial balance failed with:
--   ERROR: column "archived_at" does not exist
-- ============================================================================

ALTER TABLE public.chart_of_accounts
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.chart_of_accounts.archived_at IS
  'Archive timestamp. Archived accounts stay referenced by historical journals but are excluded from new postings and from the trial balance.';
COMMENT ON COLUMN public.chart_of_accounts.sort_order IS
  'Optional manual ordering hint for reporting screens; defaults to 0.';

-- Keep lookup of active accounts fast for the journal poster.
CREATE INDEX IF NOT EXISTS idx_coa_tenant_active
  ON public.chart_of_accounts (tenant_id, code)
  WHERE archived_at IS NULL;

-- ----------------------------------------------------------------------------
-- Verification: fail loudly if the referenced objects are still unreachable.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'chart_of_accounts'
      AND column_name = 'archived_at'
  ) OR NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'chart_of_accounts'
      AND column_name = 'sort_order'
  ) THEN
    RAISE EXCEPTION 'chart_of_accounts is missing archived_at/sort_order after migration 0034.';
  END IF;

  RAISE NOTICE 'chart_of_accounts.archived_at and sort_order are available for voucher journals, automatic journals and the trial balance.';
END;
$$;
