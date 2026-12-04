import {useCallback, useEffect, useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {buildTenantBasePath} from '@/config/brand';
import {listBranches, listGovernorates, listRegions} from '@/features/definitions/definitionsService';
import {listClients} from '@/features/clients/clientsService';
import {
  cancelClientPickupRequest,
  listClientPickupRequests,
  updatePickupRequestStatus,
} from '@/features/clients/clientPortalService';
import {listCouriers} from '@/features/couriers/couriersService';
import {createPickupList} from '@/features/operations/operationsService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {LoadingOverlay} from '@/components/ui/LoadingState';
import {Skeleton} from '@/components/ui/Skeleton';
import {
  PICKUP_REQUEST_STATUS_LABELS,
  type ClientPickupRequestRecord,
  type ClientPickupRequestStatus,
} from '@/types/clientPortal';
import type {BranchRecord, GovernorateRecord, RegionRecord} from '@/types/definitions';
import type {CourierRecord} from '@/types/couriers';
import type {ClientRecord} from '@/types/pricing';
import {CalendarClock, CheckCircle2, ClipboardList, Search, Truck, XCircle} from 'lucide-react';

const STATUS_ORDER: readonly ClientPickupRequestStatus[] = ['pending', 'scheduled', 'picked_up', 'cancelled'];

const STATUS_TONE: Record<ClientPickupRequestStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  scheduled: 'bg-sky-50 text-sky-800 border-sky-200',
  picked_up: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function PickupRequestsPage() {
  const {tenant, can} = useTenantWorkspace();
  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  const [requests, setRequests] = useState<readonly ClientPickupRequestRecord[]>([]);
  const [clients, setClients] = useState<readonly ClientRecord[]>([]);
  const [branches, setBranches] = useState<readonly BranchRecord[]>([]);
  const [couriers, setCouriers] = useState<readonly CourierRecord[]>([]);
  const [governorates, setGovernorates] = useState<readonly GovernorateRecord[]>([]);
  const [regions, setRegions] = useState<readonly RegionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [status, setStatus] = useState<ClientPickupRequestStatus | ''>('');
  const [search, setSearch] = useState('');
  const [scheduleTarget, setScheduleTarget] = useState<ClientPickupRequestRecord | null>(null);
  const [scheduleBranch, setScheduleBranch] = useState('');
  const [scheduleCourier, setScheduleCourier] = useState('');
  const [scheduleDate, setScheduleDate] = useState(new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, cl, br, cr, gov, reg] = await Promise.all([
        listClientPickupRequests(tenant.id, {status: status || undefined}),
        listClients(tenant.id),
        listBranches(tenant.id),
        listCouriers(tenant.id),
        listGovernorates(tenant.id),
        listRegions(tenant.id),
      ]);
      setRequests(rows);
      setClients(cl);
      setBranches(br.filter((b) => b.is_active));
      setCouriers(cr.filter((c) => c.is_active));
      setGovernorates(gov);
      setRegions(reg);
      setScheduleBranch((current) => current || br[0]?.id || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل طلبات الالتقاط.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const clientName = useMemo(() => new Map(clients.map((c) => [c.id, c.name])), [clients]);
  const govName = useMemo(() => new Map(governorates.map((g) => [g.id, g.name])), [governorates]);
  const regName = useMemo(() => new Map(regions.map((r) => [r.id, r.name])), [regions]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return requests;
    return requests.filter((row) =>
      [row.request_code, row.pickup_address, row.contact_phone, clientName.get(row.client_id) ?? '']
        .join(' ')
        .toLowerCase()
        .includes(term),
    );
  }, [requests, search, clientName]);

  const counters = useMemo(
    () => ({
      pending: requests.filter((r) => r.status === 'pending').length,
      scheduled: requests.filter((r) => r.status === 'scheduled').length,
      picked: requests.filter((r) => r.status === 'picked_up').length,
      cancelled: requests.filter((r) => r.status === 'cancelled').length,
    }),
    [requests],
  );

  const handleSchedule = async () => {
    if (!scheduleTarget || !scheduleBranch) return;
    setBusy(true);
    setError(null);
    try {
      const list = await createPickupList(tenant.id, {
        list_date: scheduleDate,
        branch_id: scheduleBranch,
        courier_id: scheduleCourier || null,
        route_id: null,
        movement_type_id: null,
        client_id: scheduleTarget.client_id,
        notes: `طلب التقاط ${scheduleTarget.request_code} — ${scheduleTarget.pickup_address}`,
      });
      await updatePickupRequestStatus(tenant.id, scheduleTarget.id, 'scheduled', list.id);
      setScheduleTarget(null);
      setFeedback(`تم جدولة الطلب ${scheduleTarget.request_code} داخل قائمة الالتقاط ${list.list_code}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر جدولة طلب الالتقاط.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatus = async (row: ClientPickupRequestRecord, next: ClientPickupRequestStatus) => {
    setBusy(true);
    setError(null);
    try {
      if (next === 'cancelled') {
        await cancelClientPickupRequest(tenant.id, row.id);
      } else {
        await updatePickupRequestStatus(tenant.id, row.id, next, row.pickup_list_id);
      }
      setFeedback(`تم تحديث طلب الالتقاط ${row.request_code}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة الطلب.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {busy ? <LoadingOverlay label="جارٍ تحديث طلب الالتقاط" /> : null}

      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">الشحنات</p>
          <h1 className="mt-1 flex items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
            <ClipboardList className="h-5 w-5 text-[var(--tenant-brand)]" aria-hidden="true" />
            طلبات الالتقاط
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            طلبات العملاء لالتقاط الشحنات من عناوينهم، جدولتها مع مندوب، وتحويلها لقوائم التقاط معتمدة.
          </p>
        </div>
        <Link
          to={`${basePath}/operations/pickup`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Truck className="h-3.5 w-3.5" />
          قوائم الالتقاط
        </Link>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            {key: 'pending', label: 'قيد الانتظار', tone: 'text-amber-600'},
            {key: 'scheduled', label: 'مجدول مع مندوب', tone: 'text-sky-600'},
            {key: 'picked', label: 'تم الالتقاط', tone: 'text-emerald-600'},
            {key: 'cancelled', label: 'ملغي', tone: 'text-slate-500'},
          ] as const
        ).map((card) => (
          <div key={card.key} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className={`text-xs font-semibold ${card.tone}`}>{card.label}</p>
            <p className="mt-1 font-mono-tabular text-2xl font-extrabold text-slate-900">{counters[card.key]}</p>
          </div>
        ))}
      </section>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      ) : null}
      {feedback ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{feedback}</div>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute end-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="بحث بكود الطلب أو العميل أو العنوان..."
              aria-label="بحث في طلبات الالتقاط"
              className="w-full pe-9"
            />
          </div>
          <select
            aria-label="حالة طلب الالتقاط"
            value={status}
            onChange={(event) => setStatus(event.target.value as ClientPickupRequestStatus | '')}
          >
            <option value="">كل الحالات</option>
            {STATUS_ORDER.map((key) => (
              <option key={key} value={key}>{PICKUP_REQUEST_STATUS_LABELS[key]}</option>
            ))}
          </select>
        </div>
      </section>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">كود الطلب</th>
              <th className="px-4 py-3 font-semibold">العميل</th>
              <th className="px-4 py-3 font-semibold">العنوان والمنطقة</th>
              <th className="px-4 py-3 font-semibold">الهاتف</th>
              <th className="px-4 py-3 font-semibold">موعد الالتقاط</th>
              <th className="px-4 py-3 font-semibold">القطع</th>
              <th className="px-4 py-3 font-semibold">الحالة</th>
              <th className="px-4 py-3 font-semibold">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              Array.from({length: 4}).map((_, index) => (
                <tr key={index}><td colSpan={8} className="px-4 py-4"><Skeleton className="h-5 w-full" /></td></tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                  لا توجد طلبات التقاط مطابقة. الطلبات تصل من بوابة التاجر عند إنشاء طلب التقاط.
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 align-top">
                    <p className="font-mono-tabular font-bold text-slate-900">{row.request_code}</p>
                    <p className="mt-0.5 text-[10.5px] text-slate-400">{row.created_at.slice(0, 10)}</p>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <Link to={`${basePath}/clients/${row.client_id}`} className="font-semibold text-slate-900 hover:text-[var(--tenant-brand)]">
                      {clientName.get(row.client_id) ?? 'عميل مسجل'}
                    </Link>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <p className="text-slate-800">{row.pickup_address}</p>
                    <p className="mt-0.5 text-[10.5px] text-slate-500">
                      {govName.get(row.governorate_id) ?? '—'}
                      {row.region_id ? ` · ${regName.get(row.region_id) ?? ''}` : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3 align-top font-mono-tabular text-slate-700" dir="ltr">{row.contact_phone}</td>
                  <td className="px-4 py-3 align-top font-mono-tabular text-slate-700">
                    {row.preferred_date}
                    <span className="block text-[10.5px] text-slate-500">{row.preferred_time_slot}</span>
                  </td>
                  <td className="px-4 py-3 align-top font-mono-tabular text-slate-700">{row.estimated_shipments_count}</td>
                  <td className="px-4 py-3 align-top">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${STATUS_TONE[row.status]}`}>
                      {PICKUP_REQUEST_STATUS_LABELS[row.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.status === 'pending' && can('operations.pickup.create') ? (
                        <button
                          type="button"
                          onClick={() => setScheduleTarget(row)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--tenant-brand)] px-2.5 py-1 text-[11px] font-semibold text-white hover:brightness-95"
                        >
                          <CalendarClock className="h-3 w-3" />
                          جدولة
                        </button>
                      ) : null}
                      {row.status === 'scheduled' ? (
                        <button
                          type="button"
                          onClick={() => void handleStatus(row, 'picked_up')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          تم الالتقاط
                        </button>
                      ) : null}
                      {row.status !== 'cancelled' && row.status !== 'picked_up' ? (
                        <button
                          type="button"
                          onClick={() => void handleStatus(row, 'cancelled')}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          <XCircle className="h-3 w-3" />
                          إلغاء
                        </button>
                      ) : null}
                      {row.status === 'picked_up' ? <span className="text-[11px] text-emerald-700">مكتمل</span> : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {scheduleTarget ? (
        <div role="dialog" aria-modal="true" aria-label="جدولة طلب الالتقاط" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">جدولة طلب {scheduleTarget.request_code}</h2>
            <p className="mt-1 text-xs text-slate-500">{scheduleTarget.pickup_address}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="store-label">الفرع المسؤول</span>
                <select value={scheduleBranch} onChange={(event) => setScheduleBranch(event.target.value)} className="store-field">
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>{branch.name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="store-label">المندوب</span>
                <select value={scheduleCourier} onChange={(event) => setScheduleCourier(event.target.value)} className="store-field">
                  <option value="">بدون تعيين</option>
                  {couriers.map((courier) => (
                    <option key={courier.id} value={courier.id}>{courier.name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="store-label">تاريخ الالتقاط</span>
                <input type="date" value={scheduleDate} onChange={(event) => setScheduleDate(event.target.value)} className="store-field" />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setScheduleTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                إلغاء
              </button>
              <button
                type="button"
                disabled={!scheduleBranch}
                onClick={() => void handleSchedule()}
                className="rounded-lg bg-[var(--tenant-brand)] px-4 py-2 text-xs font-bold text-white hover:brightness-95 disabled:opacity-60"
              >
                إنشاء قائمة التقاط
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
