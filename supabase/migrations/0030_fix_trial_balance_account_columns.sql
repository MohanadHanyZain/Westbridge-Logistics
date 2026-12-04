CREATE OR REPLACE FUNCTION public.get_trial_balance(
  p_tenant_id uuid,
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE (
  account_id uuid,
  account_code text,
  account_name text,
  account_type text,
  is_group boolean,
  total_debit numeric(14,2),
  total_credit numeric(14,2),
  net_balance numeric(14,2)
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
BEGIN
  RETURN QUERY
  SELECT
    a.id AS account_id,
    a.code AS account_code,
    a.name AS account_name,
    a.account_type::text AS account_type,
    a.is_group,
    coalesce(sum(l.debit) FILTER (WHERE e.id IS NOT NULL), 0)::numeric(14,2) AS total_debit,
    coalesce(sum(l.credit) FILTER (WHERE e.id IS NOT NULL), 0)::numeric(14,2) AS total_credit,
    CASE
      WHEN a.account_type IN ('asset', 'expense') THEN
        (coalesce(sum(l.debit) FILTER (WHERE e.id IS NOT NULL), 0) -
         coalesce(sum(l.credit) FILTER (WHERE e.id IS NOT NULL), 0))::numeric(14,2)
      ELSE
        (coalesce(sum(l.credit) FILTER (WHERE e.id IS NOT NULL), 0) -
         coalesce(sum(l.debit) FILTER (WHERE e.id IS NOT NULL), 0))::numeric(14,2)
    END AS net_balance
  FROM public.chart_of_accounts a
  LEFT JOIN public.journal_entry_lines l
    ON l.account_id = a.id
    AND l.tenant_id = p_tenant_id
    AND (p_branch_id IS NULL OR l.branch_id = p_branch_id)
  LEFT JOIN public.journal_entries e
    ON e.id = l.entry_id
    AND e.status = 'approved'
    AND e.tenant_id = p_tenant_id
  WHERE a.tenant_id = p_tenant_id
  GROUP BY a.id, a.code, a.name, a.account_type, a.is_group
  ORDER BY a.code;
END;
$$;
