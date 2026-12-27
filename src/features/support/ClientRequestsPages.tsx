import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {StatusBadge} from '@/components/ui/StatusBadge';
import {buildTenantBasePath} from '@/config/brand';
import {listClients} from '@/features/clients/clientsService';
import {listStorageProducts} from '@/features/storage/storageService';
import {listCouriers} from '@/features/couriers/couriersService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {
  createClientRequest,
  listClientRequests,
  setClientRequestPackagingFee,
  updateClientRequestStatus,
} from '@/features/support/supportService';
import {formatDateTime} from '@/lib/formatters';
import type {StatusTone} from '@/lib/status/statusTones';
import type {CourierRecord} from '@/types/couriers';
import type {ClientRecord} from '@/types/pricing';
import type {StorageProductRecord} from '@/types/storage';
import {
  CLIENT_REQUEST_DELIVERY_LABELS,
  CLIENT_REQUEST_STATUS_LABELS,
  CLIENT_REQUEST_TYPE_LABELS,
  type ClientRequestDeliveryMethod,
  type ClientRequestRecord,
  type ClientRequestType,
} from '@/types/support';
import {Plus, X} from 'lucide-react';

const REQUEST_STATUS_TONES: Record<string, StatusTone> = {
  new: 'warning',
  scheduled: 'info',
  delivered: 'info',
  completed: 'success',
  cancelled: 'danger',
};

function requestStatusTone(status: string): StatusTone {
  return REQUEST_STATUS_TONES[status] ?? 'neutral';
}

const DELIVERY_METHODS: readonly ClientRequestDeliveryMethod[] =
  ['office', 'courier', 'instapay', 'wallet', 'bank'];

const MATERIAL_TYPES = ['كرتون', 'أكياس شحن', 'بابلز', 'استيكرات', 'مواد أخرى'] as const;
const PACKING_TYPES = ['تغليف عادي', 'تغليف حراري', 'تغليف هدية', 'مع ملصق باركود'] as const;

function RequestModal({
  requestType,
  isStaff,
  onClose,
  onSaved,
}: {
  readonly requestType: ClientRequestType;
  readonly isStaff: boolean;
  readonly onClose: () => void;
  readonly onSaved: () => Promise<void>;
}) {
  const {tenant} = useTenantWorkspace();
  const [clients, setClients] = useState<readonly ClientRecord[]>([]);
  const [clientId, setClientId] = useState('');
  const [beneficiary, setBeneficiary] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<ClientRequestDeliveryMethod>(
    requestType === 'return' || requestType === 'packaging' ? 'courier' : 'office',
  );
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [packagingMode, setPackagingMode] = useState<'materials' | 'products'>('materials');
  const [materialType, setMaterialType] = useState<string>(MATERIAL_TYPES[0]);
  const [packagingQuantity, setPackagingQuantity] = useState('1');
  const [packagingFee, setPackagingFee] = useState('0');
  const [products, setProducts] = useState<readonly StorageProductRecord[]>([]);
  const [productLines, setProductLines] = useState<readonly {productId: string; quantity: string; packagingType: string}[]>([
    {productId: '', quantity: '1', packagingType: PACKING_TYPES[0]},
  ]);

  useEffect(() => {
    if (!isStaff) return;
    void listClients(tenant.id).then((rows) => {
      setClients(rows.filter((row) => row.is_active));
      setClientId((current) => current || rows[0]?.id || '');
    }).catch(() => setClients([]));
  }, [tenant.id, isStaff]);

  useEffect(() => {
    if (requestType !== 'packaging' || packagingMode !== 'products' || !clientId) {
      setProducts([]);
      return;
    }
    void listStorageProducts(tenant.id, clientId).then((rows) => setProducts(rows.filter((row) => row.is_active))).catch(() => setProducts([]));
  }, [tenant.id, requestType, packagingMode, clientId]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!beneficiary.trim()) {
      setError('اسم المستفيد إجباري.');
      return;
    }
    if (isStaff && !clientId) {
      setError('اختر العميل.');
      return;
    }
    const isPackaging = requestType === 'packaging';
    const details = isPackaging && packagingMode === 'products'
      ? productLines
          .map((line) => {
            const product = products.find((row) => row.id === line.productId);
            return product
              ? {product_id: product.id, name: product.name, quantity: Number(line.quantity || 0), packaging_type: line.packagingType}
              : null;
          })
          .filter((line): line is {product_id: string; name: string; quantity: number; packaging_type: string} => Boolean(line && line.quantity > 0))
      : null;
    if (isPackaging && packagingMode === 'products' && (!details || details.length === 0)) {
      setError('أضف منتجًا واحدًا على الأقل مع الكمية.');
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
        clientId: isStaff ? clientId : null,
        packagingMode: isPackaging ? packagingMode : null,
        packagingMaterialType: isPackaging && packagingMode === 'materials' ? materialType : null,
        packagingQuantity: isPackaging
          ? packagingMode === 'materials'
            ? Math.max(1, Number(packagingQuantity) || 1)
            : details?.reduce((sum, line) => sum + line.quantity, 0) ?? 0
          : null,
        packagingFee: isPackaging ? Math.max(0, Number(packagingFee) || 0) : 0,
        packagingDetails: details,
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
      <form onSubmit={(event) => void handleSubmit(event)} className="my-3 w-full max-w-xl rounded-2xl bg-white p-4 shadow-xl sm:p-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold">{CLIENT_REQUEST_TYPE_LABELS[requestType]} — جديد</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
        </div>
        {error ? <p role="alert" className="mt-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
        <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          الكود وتاريخ الطلب يُسجَّلان تلقائيًا. {requestType === 'packaging' ? 'رقم الطلب يبدأ بـ CRP-' : ''}
        </p>

        {requestType === 'packaging' ? (
          <div className="mt-3 flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1.5">
            <button
              type="button"
              onClick={() => setPackagingMode('materials')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${packagingMode === 'materials' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'}`}
            >
              طلب مواد تغليف
            </button>
            <button
              type="button"
              onClick={() => setPackagingMode('products')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${packagingMode === 'products' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'}`}
            >
              تجهيز وتغليف منتجات مخزنة
            </button>
          </div>
        ) : null}

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {isStaff ? (
            <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">العميل *
              <select value={clientId} onChange={(event) => setClientId(event.target.value)} className="mt-1 w-full" required>
                <option value="">اختر العميل...</option>
                {clients.map((client) => <option key={client.id} value={client.id}>{client.code} — {client.name}</option>)}
              </select>
            </label>
          ) : null}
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

          {requestType === 'packaging' && packagingMode === 'materials' ? (
            <>
              <label className="block text-xs font-semibold text-slate-600">نوع المادة *
                <select value={materialType} onChange={(event) => setMaterialType(event.target.value)} className="mt-1 w-full">
                  {MATERIAL_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-600">الكمية *
                <input type="number" min="1" value={packagingQuantity} onChange={(event) => setPackagingQuantity(event.target.value)} className="mt-1 w-full" />
              </label>
            </>
          ) : null}

          {requestType === 'packaging' && packagingMode === 'products' ? (
            <div className="sm:col-span-2">
              <p className="text-xs font-semibold text-slate-600">المنتجات المطلوب تجهيزها وتغليفها *</p>
              {products.length === 0 && clientId ? (
                <p className="mt-1 rounded bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">
                  لا توجد منتجات متاحة في مخزن هذا العميل، أو أن التخزين غير مفعل له.
                </p>
              ) : null}
              <div className="mt-1.5 space-y-2">
                {productLines.map((line, index) => (
                  <div key={index} className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[140px] flex-1">
                      <label className="block text-[10.5px] font-semibold text-slate-500">المنتج</label>
                      <select
                        value={line.productId}
                        onChange={(event) => setProductLines((prev) => prev.map((row, i) => (i === index ? {...row, productId: event.target.value} : row)))}
                        className="mt-1 w-full"
                      >
                        <option value="">اختر المنتج...</option>
                        {products.map((product) => (
                          <option key={product.id} value={product.id}>{product.code} — {product.name} (متاح {product.stock_quantity})</option>
                        ))}
                      </select>
                    </div>
                    <div className="w-20">
                      <label className="block text-[10.5px] font-semibold text-slate-500">الكمية</label>
                      <input
                        type="number"
                        min="0"
                        value={line.quantity}
                        onChange={(event) => setProductLines((prev) => prev.map((row, i) => (i === index ? {...row, quantity: event.target.value} : row)))}
                        className="mt-1 w-full"
                      />
                    </div>
                    <div className="w-32">
                      <label className="block text-[10.5px] font-semibold text-slate-500">نوع التغليف</label>
                      <select
                        value={line.packagingType}
                        onChange={(event) => setProductLines((prev) => prev.map((row, i) => (i === index ? {...row, packagingType: event.target.value} : row)))}
                        className="mt-1 w-full"
                      >
                        {PACKING_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                      </select>
                    </div>
                    <button
                      type="button"
                      aria-label="حذف السطر"
                      disabled={productLines.length === 1}
                      onClick={() => setProductLines((prev) => prev.filter((_, i) => i !== index))}
                      className="mb-1 rounded border border-red-200 px-2 py-1.5 text-[11px] text-red-700 disabled:opacity-40"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setProductLines((prev) => [...prev, {productId: '', quantity: '1', packagingType: PACKING_TYPES[0]}])}
                  className="text-[11px] font-bold text-[var(--tenant-brand)]"
                >
                  + إضافة منتج
                </button>
              </div>
            </div>
          ) : null}

          {requestType === 'packaging' ? (
            <label className="block text-xs font-semibold text-slate-600">رسوم تغليف (اختياري — تُضاف لتسوية العميل)
              <input type="number" min="0" step="0.01" value={packagingFee} onChange={(event) => setPackagingFee(event.target.value)} className="mt-1 w-full" />
            </label>
          ) : null}

          <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">ملاحظات
            <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-1 w-full" />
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
  const [fee, setFee] = useState(String(request.packaging_fee ?? 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (status: ClientRequestRecord['status'], withCourier = false) => {
    setBusy(true);
    setError(null);
    try {
      if (isStaff && request.request_type === 'packaging') {
        await setClientRequestPackagingFee(tenant.id, request.id, Math.max(0, Number(fee) || 0));
      }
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
      <div className="my-3 w-full max-w-lg rounded-2xl bg-white p-4 shadow-xl sm:p-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="font-mono-tabular text-sm font-bold">{request.code}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
        </div>
        {error ? <p role="alert" className="mt-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
        <div className="mt-3 grid grid-cols-1 gap-2 text-[11px] text-slate-600 sm:grid-cols-2">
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

        {request.request_type === 'packaging' ? (
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-[11px] text-slate-700">
            <p className="font-bold text-slate-900">
              {request.packaging_mode === 'products' ? 'تجهيز وتغليف منتجات مخزنة' : 'طلب مواد تغليف'}
            </p>
            {request.packaging_mode === 'materials' ? (
              <p className="mt-1">المادة: <strong>{request.packaging_material_type ?? '—'}</strong> · الكمية: <strong>{request.packaging_quantity ?? 0}</strong></p>
            ) : (
              <ul className="mt-1 space-y-1">
                {(request.packaging_details ?? []).map((line, index) => (
                  <li key={index}>• {line.name ?? 'منتج'} × {line.quantity ?? 0} — {line.packaging_type ?? 'تغليف'}</li>
                ))}
              </ul>
            )}
            <p className="mt-2">رسوم التغليف: <strong className="font-mono-tabular">{Number(request.packaging_fee ?? 0).toFixed(2)} ج.م</strong></p>
            {isStaff && request.status !== 'completed' && request.status !== 'cancelled' ? (
              <label className="mt-2 block text-[11px] font-semibold text-slate-600">تسعير الطلب (رسوم التغليف)
                <input type="number" min="0" step="0.01" value={fee} onChange={(event) => setFee(event.target.value)} className="mt-1 w-full" />
              </label>
            ) : null}
          </div>
        ) : null}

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
            <button type="button" disabled={busy} onClick={() => void change('scheduled', true)} className="rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white">
              {request.request_type === 'packaging' ? 'بدء التجهيز' : 'جدولة مع المندوب'}
            </button>
          ) : null}
          {isStaff && (request.status === 'new' || request.status === 'scheduled') ? (
            <button type="button" disabled={busy} onClick={() => void change('delivered')} className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white">تم التسليم</button>
          ) : null}
          {request.status === 'delivered' ? (
            <button type="button" disabled={busy} onClick={() => void change('completed')} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">إنهاء واعتماد الرسوم</button>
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
          <p className="mt-1 text-sm text-slate-600">الطلبات الواردة من العملاء ومتابعة تجهيزها وتسليمها.</p>
        </div>
        <button type="button" onClick={() => setCreating(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
          <Plus className="h-4 w-4" /> طلب جديد
        </button>
      </header>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الكود</th>
              <th className="px-4 py-3">التاريخ</th>
              <th className="px-4 py-3">العميل</th>
              <th className="px-4 py-3">المستفيد</th>
              {requestType === 'packaging' ? <th className="px-4 py-3">التفاصيل</th> : null}
              <th className="px-4 py-3">نوع التسليم</th>
              <th className="px-4 py-3">الحالة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={requestType === 'packaging' ? 7 : 6} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={requestType === 'packaging' ? 7 : 6} className="px-4 py-10 text-center text-slate-500">لا يوجد طلبات.</td></tr>
            ) : rows.map((row) => (
              <tr key={row.id} onClick={() => setActive(row)} className="cursor-pointer hover:bg-slate-50">
                <td data-label="الكود" className="px-4 py-3 font-mono-tabular">{row.code}</td>
                <td data-label="التاريخ" className="px-4 py-3">{formatDateTime(row.created_at)}</td>
                <td data-label="العميل" className="px-4 py-3">{row.client_name ?? '—'}</td>
                <td data-label="المستفيد" className="px-4 py-3">{row.beneficiary}</td>
                {requestType === 'packaging' ? (
                  <td data-label="التفاصيل" className="px-4 py-3">
                    {row.packaging_mode === 'products'
                      ? `${(row.packaging_details ?? []).length} منتج`
                      : `${row.packaging_material_type ?? 'مواد'} × ${row.packaging_quantity ?? 0}`}
                    {Number(row.packaging_fee ?? 0) > 0 ? <span className="block font-mono-tabular text-[10.5px] text-slate-500">رسوم {Number(row.packaging_fee).toFixed(2)} ج.م</span> : null}
                  </td>
                ) : null}
                <td data-label="نوع التسليم" className="px-4 py-3">{CLIENT_REQUEST_DELIVERY_LABELS[row.delivery_method]}</td>
                <td data-label="الحالة" className="px-4 py-3">
                  <StatusBadge tone={requestStatusTone(row.status)}>
                    {CLIENT_REQUEST_STATUS_LABELS[row.status]}
                  </StatusBadge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {creating ? <RequestModal requestType={requestType} isStaff onClose={() => setCreating(false)} onSaved={load} /> : null}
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
        {(['settlement', 'return', 'packaging'] as const).map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setTab(type)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${tab === type ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {type === 'packaging' ? 'طلب تغليف / مواد تغليف' : CLIENT_REQUEST_TYPE_LABELS[type]}
          </button>
        ))}
      </div>

      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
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
            ) : rows.map((row) => (
              <tr key={row.id} onClick={() => setActive(row)} className="cursor-pointer hover:bg-slate-50">
                <td data-label="الكود" className="px-4 py-3 font-mono-tabular">{row.code}</td>
                <td data-label="التاريخ" className="px-4 py-3">{formatDateTime(row.created_at)}</td>
                <td data-label="المستفيد" className="px-4 py-3">{row.beneficiary}</td>
                <td data-label="نوع التسليم" className="px-4 py-3">{CLIENT_REQUEST_DELIVERY_LABELS[row.delivery_method]}</td>
                <td data-label="الحالة" className="px-4 py-3">
                  <StatusBadge tone={requestStatusTone(row.status)}>
                    {CLIENT_REQUEST_STATUS_LABELS[row.status]}
                  </StatusBadge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Link to={basePath} className="text-xs font-semibold text-[var(--tenant-brand)]">العودة للوحة</Link>

      {creating ? <RequestModal requestType={tab} isStaff={false} onClose={() => setCreating(false)} onSaved={load} /> : null}
      {active ? (
        <RequestDetail request={active} couriers={couriers} isStaff={false} onClose={() => setActive(null)} onChanged={load} />
      ) : null}
    </div>
  );
}
