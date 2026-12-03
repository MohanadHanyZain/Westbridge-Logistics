import {useEffect, useMemo, useState} from 'react';
import {listChartOfAccounts} from '@/features/definitions/definitionsService';
import {listAccountStatementLines, type AccountStatementLine} from '@/features/accounting/accountingService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {formatCurrency} from '@/lib/formatters';
import type {ChartOfAccountRecord} from '@/types/definitions';

function localDateInput(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function monthStart() {
  const now = new Date();
  return localDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
}

export function AccountStatementPage() {
  const {tenant} = useTenantWorkspace();
  const [accounts, setAccounts] = useState<readonly ChartOfAccountRecord[]>([]);
  const [accountId, setAccountId] = useState('');
  const [dateFrom, setDateFrom] = useState(monthStart);
  const [dateTo, setDateTo] = useState(() => localDateInput(new Date()));
  const [lines, setLines] = useState<readonly AccountStatementLine[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingLines, setLoadingLines] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingAccounts(true);
    void listChartOfAccounts(tenant.id)
      .then((rows) => {
        if (!active) return;
        const selectable = rows.filter((row) => row.is_active && !row.is_group);
        setAccounts(selectable);
        setAccountId((current) => current && selectable.some((row) => row.id === current)
          ? current
          : selectable[0]?.id ?? '');
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'تعذر تحميل دليل الحسابات.');
      })
      .finally(() => {
        if (active) setLoadingAccounts(false);
      });
    return () => {
      active = false;
    };
  }, [tenant.id]);

  useEffect(() => {
    if (!accountId || !dateFrom || !dateTo) {
      setLines([]);
      return;
    }
    if (dateFrom > dateTo) {
      setError('تاريخ البداية يجب أن يسبق تاريخ النهاية.');
      setLines([]);
      return;
    }
    let active = true;
    setLoadingLines(true);
    setError(null);
    void listAccountStatementLines(tenant.id, accountId, dateFrom, dateTo)
      .then((rows) => {
        if (active) setLines(rows);
      })
      .catch((cause: unknown) => {
        if (active) {
          setLines([]);
          setError(cause instanceof Error ? cause.message : 'تعذر تحميل كشف الحساب.');
        }
      })
      .finally(() => {
        if (active) setLoadingLines(false);
      });
    return () => {
      active = false;
    };
  }, [tenant.id, accountId, dateFrom, dateTo]);

  const totals = useMemo(() => {
    return {
      debit: lines.reduce((total, line) => total + Number(line.debit), 0),
      credit: lines.reduce((total, line) => total + Number(line.credit), 0),
    };
  }, [lines]);
  const account = accounts.find((row) => row.id === accountId);
  let runningBalance = 0;

  return (
    <div className="space-y-5">
      <header className="border-b border-slate-200 pb-4">
        <p className="text-xs font-medium text-slate-500">الحسابات · الأستاذ العام</p>
        <h1 className="mt-1 text-xl font-bold text-slate-900">كشف حساب</h1>
      </header>

      <section className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <label htmlFor="account-statement-account" className="block text-xs font-medium text-slate-700">الحساب</label>
          <select
            id="account-statement-account"
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
            disabled={loadingAccounts}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {accounts.map((row) => <option key={row.id} value={row.id}>{row.code} — {row.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="account-statement-from" className="block text-xs font-medium text-slate-700">من تاريخ</label>
          <input id="account-statement-from" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label htmlFor="account-statement-to" className="block text-xs font-medium text-slate-700">إلى تاريخ</label>
          <input id="account-statement-to" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
      </section>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs text-slate-500">الحساب المحدد</span>
          <p className="mt-1 text-sm font-bold text-slate-900">{account ? `${account.code} — ${account.name}` : '—'}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs text-slate-500">إجمالي المدين</span>
          <p className="mt-1 font-mono-tabular text-lg font-bold text-slate-900">{formatCurrency(totals.debit, tenant.default_currency)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-xs text-slate-500">إجمالي الدائن</span>
          <p className="mt-1 font-mono-tabular text-lg font-bold text-slate-900">{formatCurrency(totals.credit, tenant.default_currency)}</p>
        </div>
      </section>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-3 text-right font-semibold">التاريخ</th>
              <th className="px-3 py-3 text-right font-semibold">رقم القيد</th>
              <th className="px-3 py-3 text-right font-semibold">البيان</th>
              <th className="px-3 py-3 text-right font-semibold">مدين</th>
              <th className="px-3 py-3 text-right font-semibold">دائن</th>
              <th className="px-3 py-3 text-right font-semibold">صافي الحركة التراكمي</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loadingAccounts || loadingLines ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">جارٍ تحميل كشف الحساب...</td></tr>
            ) : lines.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">لا توجد قيود معتمدة لهذا الحساب في الفترة المحددة.</td></tr>
            ) : lines.map((line) => {
              runningBalance += Number(line.debit) - Number(line.credit);
              return (
                <tr key={line.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono-tabular">{line.entry_date}</td>
                  <td className="px-3 py-2.5 font-mono-tabular font-semibold">{line.entry_code}</td>
                  <td className="px-3 py-2.5">{line.description || line.entry_description}</td>
                  <td className="px-3 py-2.5 font-mono-tabular">{formatCurrency(line.debit, tenant.default_currency)}</td>
                  <td className="px-3 py-2.5 font-mono-tabular">{formatCurrency(line.credit, tenant.default_currency)}</td>
                  <td className="px-3 py-2.5 font-mono-tabular font-bold">{formatCurrency(runningBalance, tenant.default_currency)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">يعرض الكشف القيود المعتمدة فقط وضمن الفترة المحددة.</p>
    </div>
  );
}
