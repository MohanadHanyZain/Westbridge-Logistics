import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {buildTenantBasePath} from '@/config/brand';
import {listCouriers} from '@/features/couriers/couriersService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {
  createClientRequest,
  listClientRequests,
  updateClientRequestStatus,
} from '@/features/support/supportService';
import {formatDateTime} from '@/lib/formatters';
import type {CourierRecord} from '@/types/couriers';
import {
  CLIENT_REQUEST_DELIVERY_LABELS,
  CLIENT_REQUEST_STATUS_LABELS,
  CLIENT_REQUEST_TYPE_LABELS,
  type ClientRequestDeliveryMethod,
  type ClientRequestRecord,
  type ClientRequestType,
} from '@/types/support';
import {Plus, X} from 'lucide-react';

const statusBadge: Record<string, string> = {
  new: 'bg-amber-100 text-amber-800',
  scheduled: 'bg-sky-100 text-sky-800',
  delivered: 'bg-indigo-100 text-indigo-800',
  completed: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-700',
};

const DELIVERY_METHODS: readonly ClientRequestDeliveryMethod[] =
  ['office', 'courier', 'instapay', 'wallet', 'bank'];

function RequestModal({
  requestType,
  onClose,
  onSaved,
}: {
  readonly requestType: ClientRequestType;
  readonly onClose: () => void;
  readonly onSaved: () => Promise<void>;
}) {
  const {tenant} = useTenantWorkspace();
  const [beneficiary, setBeneficiary] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<ClientRequestDeliveryMethod>(
    requestType === 'return' || requestType === 'packaging' ? 'courier' : 'office',
  );
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!beneficiary.trim()) {
      setError('اسم المستفيد إجباري.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createClientRequest(tenant.id, {
        requestType,
        beneficiary,
        deliveryMethod,
        notes,
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الطلب.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
      <form onSubmit={(event) => void handleSubmit(event)} className="w-full max-w-md rounded-2xl bg-white p-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold">{CLIENT_REQUEST_TYPE_LABELS[requestType]} — جديد</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
        </div>
        {error ? <p role="alert" className="mt-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
        <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          الكود وتاريخ الطلب يُسجَّلان تلقائيًا.
        </p>
        <div className="mt-3 space-y-3">
          <label className="block text-xs font-semibold text-slate-600">المستفيد *
            <input value={beneficiary} onChange={(event) => setBeneficiary(event.target.value)} className="mt-1 w-full" required />
          </label>
          <label className="block text-xs font-semibold text-slate-600">نوع التسليم *
            <select value={deliveryMethod} onChange={(event) => setDeliveryMethod(event.target.value as ClientRequestDeliveryMethod)} className="mt-1 w-full">
              {DELIVERY_METHODS.map((method) => (
                <option key={method} value={method}>{CLIENT_REQUEST_DELIVERY_LABELS[method]}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-600">ملاحظات
            <textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-1 w-full" />
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
          <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
            {busy ? 'جارٍ الحفظ...' : 'حفظ'}
          </button>
        </div>
      </form>
    </div>
  );
}

function RequestDetail({
  request,
  couriers,
  isStaff,
  onClose,
  onChanged,
}: {
  readonly request: ClientRequestRecord;
  readonly couriers: readonly CourierRecord[];
  readonly isStaff: boolean;
  readonly onClose: () => void;
  readonly onChanged: () => Promise<void>;
}) {
  const {tenant} = useTenantWorkspace();
  const [courierId, setCourierId] = useState(request.courier_id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (status: ClientRequestRecord['status'], withCourier = false) => {
    setBusy(true);
    setError(null);
    try {
      await updateClientRequestStatus(tenant.id, request.id, status, withCourier ? courierId || null : null);
      await onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث الطلب.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="font-mono-tabular text-sm font-bold">{request.code}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
        </div>
        {error ? <p role="alert" className="mt-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
          <p>النوع: <strong>{CLIENT_REQUEST_TYPE_LABELS[request.request_type]}</strong></p>
          <p>الحالة: <strong>{CLIENT_REQUEST_STATUS_LABELS[request.status]}</strong></p>
          <p>المستفيد: <strong>{request.beneficiary}</strong></p>
          <p>التسليم: <strong>{CLIENT_REQUEST_DELIVERY_LABELS[request.delivery_method]}</strong></p>
          <p>العميل: <strong>{request.client_name ?? '—'}</strong></p>
          <p>التاريخ: {formatDateTime(request.created_at)}</p>
          <p>المندوب: <strong>{request.courier_name ?? request.courier_name_snapshot ?? '—'}</strong></p>
          <p>
            تاريخ التسليم:{' '}
            {request.delivered_at
              ? formatDateTime(request.delivered_at)
              : request.delivery_date
                ? formatDateTime(request.delivery_date)
                : '—'}
          </p>
        </div>
        {request.notes ? <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">{request.notes}</p> : null}

        {isStaff && request.status !== 'completed' && request.status !== 'cancelled' ? (
          <label className="mt-3 block text-xs font-semibold text-slate-600">مندوب التسليم
            <select value={courierId} onChange={(event) => setCourierId(event.target.value)} className="mt-1 w-full">
              <option value="">بدون مندوب</option>
              {couriers.map((courier) => <option key={courier.id} value={courier.id}>{courier.name}</option>)}
            </select>
          </label>
        ) : null}

        <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          {isStaff && request.status === 'new' ? (
            <button type="button" disabled={busy} onClick={() => void change('scheduled', true)} className="rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white">جدولة مع المندوب</button>
          ) : null}
          {isStaff && (request.status === 'new' || request.status === 'scheduled') ? (
            <button type="button" disabled={busy} onClick={() => void change('delivered')} className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white">تم التسليم</button>
          ) : null}
          {request.status === 'delivered' ? (
            <button type="button" disabled={busy} onClick={() => void change('completed')} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">إنهاء</button>
          ) : null}
          {request.status !== 'completed' && request.status !== 'cancelled' ? (
            <button type="button" disabled={busy} onClick={() => void change('cancelled')} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">إلغاء</button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Staff page
// ---------------------------------------------------------------------------
export function ClientRequestsPage({requestType}: {readonly requestType: ClientRequestType}) {
  const {tenant} = useTenantWorkspace();
  const [rows, setRows] = useState<readonly ClientRequestRecord[]>([]);
  const [couriers, setCouriers] = useState<readonly CourierRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<ClientRequestRecord | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [requests, courierRows] = await Promise.all([
        listClientRequests(tenant.id, requestType),
        listCouriers(tenant.id).catch(() => []),
      ]);
      setRows(requests);
      setCouriers(courierRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الطلبات.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, requestType]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{CLIENT_REQUEST_TYPE_LABELS[requestType]}</h1>
          <p className="mt-1 text-sm text-slate-600">الطلبات الواردة من العملاء ومتابعة تسليمها.</p>
        </div>
        <button type="button" onClick={() => setCreating(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
          <Plus className="h-4 w-4" /> طلب جديد
        </button>
      </header>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الكود</th>
              <th className="px-4 py-3">التاريخ</th>
              <th className="px-4 py-3">العميل</th>
              <th className="px-4 py-3">المستفيد</th>
              <th className="px-4 py-3">نوع التسليم</th>
              <th className="px-4 py-3">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">لا يوجد طلبات.</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} onClick={() => setActive(row)} className="cursor-pointer hover:bg-slate-50">
                  <td data-label="الكود" className="px-4 py-3 font-mono-tabular">{row.code}</td>
                  <td data-label="التاريخ" className="px-4 py-3">{formatDateTime(row.created_at)}</td>
                  <td data-label="العميل" className="px-4 py-3">{row.client_name ?? '—'}</td>
                  <td data-label="المستفيد" className="px-4 py-3">{row.beneficiary}</td>
                  <td data-label="نوع التسليم" className="px-4 py-3">{CLIENT_REQUEST_DELIVERY_LABELS[row.delivery_method]}</td>
                  <td data-label="الحالة" className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusBadge[row.status]}`}>
                      {CLIENT_REQUEST_STATUS_LABELS[row.status]}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {creating ? <RequestModal requestType={requestType} onClose={() => setCreating(false)} onSaved={load} /> : null}
      {active ? (
        <RequestDetail request={active} couriers={couriers} isStaff onClose={() => setActive(null)} onChanged={load} />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Client portal page
// ---------------------------------------------------------------------------
export function ClientPortalRequestsPage() {
  const {tenant, boundClientId} = useTenantWorkspace();
  const [tab, setTab] = useState<ClientRequestType>('settlement');
  const [rows, setRows] = useState<readonly ClientRequestRecord[]>([]);
  const [couriers] = useState<readonly CourierRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [active, setActive] = useState<ClientRequestRecord | null>(null);

  const load = useCallback(async () => {
    if (!boundClientId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const all = await listClientRequests(tenant.id);
      setRows(all.filter((row) => row.client_id === boundClientId && row.request_type === tab));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الطلبات.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, boundClientId, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">طلبات العملاء</h1>
          <p className="mt-1 text-sm text-slate-600">طلبات التسوية المالية والمرتجعات ومواد التغليف.</p>
        </div>
        <button type="button" onClick={() => setCreating(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
          <Plus className="h-4 w-4" /> طلب جديد
        </button>
      </header>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
        {(['settlement', 'return'] as const).map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setTab(type)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === type ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {CLIENT_REQUEST_TYPE_LABELS[type]}
          </button>
        ))}
      </div>

      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الكود</th>
              <th className="px-4 py-3">التاريخ</th>
              <th className="px-4 py-3">المستفيد</th>
              <th className="px-4 py-3">نوع التسليم</th>
              <th className="px-4 py-3">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">لا يوجد طلبات.</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} onClick={() => setActive(row)} className="cursor-pointer hover:bg-slate-50">
                  <td data-label="الكود" className="px-4 py-3 font-mono-tabular">{row.code}</td>
                  <td data-label="التاريخ" className="px-4 py-3">{formatDateTime(row.created_at)}</td>
                  <td data-label="المستفيد" className="px-4 py-3">{row.beneficiary}</td>
                  <td data-label="نوع التسليم" className="px-4 py-3">{CLIENT_REQUEST_DELIVERY_LABELS[row.delivery_method]}</td>
                  <td data-label="الحالة" className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusBadge[row.status]}`}>
                      {CLIENT_REQUEST_STATUS_LABELS[row.status]}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Link to={basePath} className="text-xs font-semibold text-[var(--tenant-brand)]">العودة للوحة</Link>

      {creating ? <RequestModal requestType={tab} onClose={() => setCreating(false)} onSaved={load} /> : null}
      {active ? (
        <RequestDetail request={active} couriers={couriers} isStaff={false} onClose={() => setActive(null)} onChanged={load} />
      ) : null}
    </div>
  );
}
