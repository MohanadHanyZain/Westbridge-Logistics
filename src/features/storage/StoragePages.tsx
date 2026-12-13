import {useCallback, useEffect, useMemo, useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {ActiveStatus} from '@/components/ui/ActiveStatus';
import {buildTenantBasePath} from '@/config/brand';
import {listBranches} from '@/features/definitions/definitionsService';
import {listCouriers} from '@/features/couriers/couriersService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {
  addStorageDocumentItems,
  approveStorageDocument,
  cancelStorageDocument,
  createStorageDocument,
  getStorageDocumentItems,
  getStoragePickupRequestItems,
  listStorageDischargeCandidates,
  listStorageDocuments,
  listStorageEnabledClients,
  listStorageMovements,
  listStoragePickupRequests,
  listStorageProducts,
  saveStorageProduct,
  setStorageProductActive,
  updateStoragePickupStatus,
  type StorageDischargeCandidate,
} from '@/features/storage/storageService';
import {formatDateTime} from '@/lib/formatters';
import type {BranchRecord} from '@/types/definitions';
import type {CourierRecord} from '@/types/couriers';
import {
  STORAGE_DOCUMENT_LABELS,
  STORAGE_DOCUMENT_STATUS_LABELS,
  STORAGE_MOVEMENT_LABELS,
  STORAGE_PICKUP_STATUS_LABELS,
  type StorageDocumentItemRecord,
  type StorageDocumentRecord,
  type StorageDocumentType,
  type StorageMovementRecord,
  type StoragePickupRequestItemRecord,
  type StoragePickupRequestRecord,
  type StorageProductRecord,
} from '@/types/storage';
import {Check, ClipboardList, Package, PackagePlus, Printer, RefreshCw, Search, X} from 'lucide-react';

type StorageClient = {id: string; code: string; name: string};

const statusClass: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  approved: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-700',
  pending: 'bg-amber-100 text-amber-800',
  assigned: 'bg-sky-100 text-sky-800',
  picked_up: 'bg-indigo-100 text-indigo-800',
  received: 'bg-emerald-100 text-emerald-800',
};

function Field({label, children}: {readonly label: string; readonly children: React.ReactNode}) {
  return (
    <label className="block text-xs font-semibold text-slate-600">
      <span>{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
export function StorageProductsPage() {
  const {tenant} = useTenantWorkspace();
  const [products, setProducts] = useState<readonly StorageProductRecord[]>([]);
  const [clients, setClients] = useState<readonly StorageClient[]>([]);
  const [clientFilter, setClientFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<StorageProductRecord | null>(null);
  const [form, setForm] = useState({clientId: '', name: '', weight: '0', price: '0', active: true});
  const [saving, setSaving] = useState(false);
  const [printed, setPrinted] = useState<readonly StorageProductRecord[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, cl] = await Promise.all([
        listStorageProducts(tenant.id),
        listStorageEnabledClients(tenant.id),
      ]);
      setProducts(rows);
      setClients(cl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المنتجات.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((row) => {
      if (clientFilter && row.client_id !== clientFilter) return false;
      if (!term) return true;
      return `${row.code} ${row.name} ${row.client_name}`.toLowerCase().includes(term);
    });
  }, [products, clientFilter, search]);

  const openCreate = () => {
    setEditing(null);
    setForm({clientId: clients[0]?.id ?? '', name: '', weight: '0', price: '0', active: true});
    setShowForm(true);
  };

  const openEdit = (product: StorageProductRecord) => {
    setEditing(product);
    setForm({
      clientId: product.client_id,
      name: product.name,
      weight: String(product.weight_kg),
      price: String(product.price),
      active: product.is_active,
    });
    setShowForm(true);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.clientId || !form.name.trim()) {
      setError('العميل واسم المنتج مطلوبان.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveStorageProduct(tenant.id, {
        productId: editing?.id,
        clientId: form.clientId,
        name: form.name,
        weightKg: Number(form.weight || 0),
        price: Number(form.price || 0),
        isActive: form.active,
      });
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ المنتج.');
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = () => {
    if (visible.length === 0) return;
    const count = Number(window.prompt('كم استيكر لكل منتج؟', '1') ?? '0');
    if (!Number.isFinite(count) || count <= 0) return;
    setPrinted(visible.flatMap((product) => Array.from({length: Math.floor(count)}, () => product)));
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">قائمة المنتجات</h1>
          <p className="mt-1 text-sm text-slate-600">منتجات العملاء المخزنة داخل الشركة مع الكمية المتاحة.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" />
            طباعة استيكرات
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <PackagePlus className="h-4 w-4" />
            منتج جديد
          </button>
        </div>
      </header>

      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
      {clients.length === 0 && !loading ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          لا يوجد عميل مفعّل للتخزين. فعّل خيار التخزين من ملف العميل أولًا.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-3 right-3 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="بحث بالكود أو الاسم أو العميل"
            className="w-full pe-9"
          />
        </div>
        <select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)}>
          <option value="">كل العملاء</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>{client.name}</option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">الاسم</th>
              <th className="px-4 py-3 font-semibold">الكود</th>
              <th className="px-4 py-3 font-semibold">الكمية</th>
              <th className="px-4 py-3 font-semibold">الوزن</th>
              <th className="px-4 py-3 font-semibold">السعر</th>
              <th className="px-4 py-3 font-semibold">العميل</th>
              <th className="px-4 py-3 font-semibold">الحالة</th>
              <th className="px-4 py-3 font-semibold">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : visible.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">لا توجد نتائج.</td></tr>
            ) : (
              visible.map((product) => (
                <tr key={product.id} className="hover:bg-slate-50/70">
                  <td data-label="الاسم" className="px-4 py-3 font-semibold text-slate-900">{product.name}</td>
                  <td data-label="الكود" className="px-4 py-3 font-mono-tabular">{product.code}</td>
                  <td data-label="الكمية" className="px-4 py-3 font-mono-tabular">
                    {product.stock_quantity > 0 ? product.stock_quantity : 'لا توجد كمية متاحة'}
                  </td>
                  <td data-label="الوزن" className="px-4 py-3">{product.weight_kg}</td>
                  <td data-label="السعر" className="px-4 py-3">{product.price}</td>
                  <td data-label="العميل" className="px-4 py-3">{product.client_name}</td>
                  <td data-label="الحالة" className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => void setStorageProductActive(tenant.id, product, !product.is_active).then(load)}
                      aria-label={product.is_active ? 'فعال' : 'غير فعال'}
                      title={product.is_active ? 'فعال — اضغط للتعطيل' : 'غير فعال — اضغط للتفعيل'}
                      className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-50"
                    >
                      <ActiveStatus active={product.is_active} />
                    </button>
                  </td>
                  <td data-label="إجراء" className="px-4 py-3">
                    <button type="button" onClick={() => openEdit(product)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                      تعديل
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showForm ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
          <form onSubmit={(event) => void handleSave(event)} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-slate-900">{editing ? 'تعديل المنتج' : 'إنشاء منتج'}</h2>
              <button type="button" onClick={() => setShowForm(false)} aria-label="إغلاق" className="text-slate-400"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-3 space-y-3">
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                الكود يُولّد تلقائيًا عند الحفظ.
              </p>
              <Field label="العميل">
                <select value={form.clientId} onChange={(event) => setForm((prev) => ({...prev, clientId: event.target.value}))} required>
                  <option value="">اختر العميل...</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>{client.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="اسم المنتج">
                <input value={form.name} onChange={(event) => setForm((prev) => ({...prev, name: event.target.value}))} required />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="الوزن (كجم)">
                  <input type="number" min="0" step="0.001" value={form.weight} onChange={(event) => setForm((prev) => ({...prev, weight: event.target.value}))} />
                </Field>
                <Field label="السعر">
                  <input type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm((prev) => ({...prev, price: event.target.value}))} />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input type="checkbox" checked={form.active} onChange={(event) => setForm((prev) => ({...prev, active: event.target.checked}))} />
                فعال
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setShowForm(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">إلغاء</button>
              <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
                {saving ? 'جارٍ الحفظ...' : 'حفظ'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {printed ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] overflow-y-auto bg-slate-900/60 p-4">
          <div className="mx-auto max-w-4xl rounded-xl bg-white p-4">
            <div className="mb-3 flex justify-between">
              <h2 className="text-sm font-bold">استيكرات المنتجات</h2>
              <button type="button" onClick={() => setPrinted(null)} className="rounded border border-slate-200 px-2 py-1 text-xs">إغلاق</button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {printed.map((product, index) => (
                <div key={`${product.id}-${index}`} className="rounded border border-slate-300 p-3 text-center">
                  <div className="mx-auto flex h-20 items-end justify-center gap-[1px]">
                    {Array.from({length: 28}).map((_, bar) => (
                      <span
                        key={bar}
                        className="h-full bg-slate-900"
                        style={{width: bar % 3 === 0 ? 3 : 1.5, opacity: bar % 5 === 0 ? 0.55 : 1}}
                      />
                    ))}
                  </div>
                  <p className="mt-1 font-mono-tabular text-[11px]">{product.code}</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-slate-800">{product.name}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={() => window.print()} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">طباعة</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Documents (receipt / client return / transfer out / transfer in / discharge)
// ---------------------------------------------------------------------------
interface StorageDocumentsPageProps {
  readonly documentType: StorageDocumentType;
}

export function StorageDocumentsPage({documentType}: StorageDocumentsPageProps) {
  const {tenant} = useTenantWorkspace();
  const [documents, setDocuments] = useState<readonly StorageDocumentRecord[]>([]);
  const [clients, setClients] = useState<readonly StorageClient[]>([]);
  const [branches, setBranches] = useState<readonly BranchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({date: new Date().toISOString().slice(0, 10), branchId: '', clientId: '', notes: ''});
  const [saving, setSaving] = useState(false);
  const [activeDoc, setActiveDoc] = useState<StorageDocumentRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [docs, cl, br] = await Promise.all([
        listStorageDocuments(tenant.id, documentType),
        listStorageEnabledClients(tenant.id),
        listBranches(tenant.id),
      ]);
      setDocuments(docs);
      setClients(cl);
      setBranches(br);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المستندات.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, documentType]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setForm({
      date: new Date().toISOString().slice(0, 10),
      branchId: branches[0]?.id ?? '',
      clientId: clients[0]?.id ?? '',
      notes: '',
    });
    setShowForm(true);
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.clientId) {
      setError('اختر العميل.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const doc = await createStorageDocument(tenant.id, {
        documentType,
        clientId: form.clientId,
        branchId: form.branchId || null,
        shipmentId: null,
        documentDate: form.date,
        notes: form.notes,
      });
      setShowForm(false);
      await load();
      setActiveDoc(doc);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء المستند.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{STORAGE_DOCUMENT_LABELS[documentType]}</h1>
          <p className="mt-1 text-sm text-slate-600">كل الحركة تُسجَّل بالمستند وتؤثر على الكمية بعد الاعتماد فقط.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
            <RefreshCw className="h-4 w-4" /> تحديث
          </button>
          <button type="button" onClick={openCreate} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
            <PackagePlus className="h-4 w-4" /> مستند جديد
          </button>
        </div>
      </header>

      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الكود</th>
              <th className="px-4 py-3">التاريخ</th>
              <th className="px-4 py-3">الفرع</th>
              <th className="px-4 py-3">العميل</th>
              <th className="px-4 py-3">عدد المنتجات</th>
              <th className="px-4 py-3">الحالة</th>
              <th className="px-4 py-3">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : documents.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">لا يوجد نتائج.</td></tr>
            ) : (
              documents.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50/70">
                  <td data-label="الكود" className="px-4 py-3 font-mono-tabular font-semibold">{doc.code}</td>
                  <td data-label="التاريخ" className="px-4 py-3">{doc.document_date}</td>
                  <td data-label="الفرع" className="px-4 py-3">{doc.branch_name ?? '—'}</td>
                  <td data-label="العميل" className="px-4 py-3">{doc.client_name ?? '—'}</td>
                  <td data-label="عدد المنتجات" className="px-4 py-3">{doc.item_count ?? 0}</td>
                  <td data-label="الحالة" className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusClass[doc.status]}`}>
                      {STORAGE_DOCUMENT_STATUS_LABELS[doc.status]}
                    </span>
                  </td>
                  <td data-label="إجراء" className="px-4 py-3">
                    <button type="button" onClick={() => setActiveDoc(doc)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                      فتح
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showForm ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
          <form onSubmit={(event) => void handleCreate(event)} className="w-full max-w-md rounded-2xl bg-white p-5">
            <h2 className="border-b border-slate-100 pb-3 text-sm font-bold">{STORAGE_DOCUMENT_LABELS[documentType]} — جديد</h2>
            <div className="mt-3 space-y-3">
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">كود المستند يُولّد تلقائيًا.</p>
              <Field label="التاريخ">
                <input type="date" value={form.date} onChange={(event) => setForm((prev) => ({...prev, date: event.target.value}))} />
              </Field>
              <Field label="الفرع">
                <select value={form.branchId} onChange={(event) => setForm((prev) => ({...prev, branchId: event.target.value}))}>
                  <option value="">بدون فرع</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>{branch.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="العميل">
                <select value={form.clientId} onChange={(event) => setForm((prev) => ({...prev, clientId: event.target.value}))} required>
                  <option value="">اختر العميل...</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>{client.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="ملاحظات">
                <textarea rows={2} value={form.notes} onChange={(event) => setForm((prev) => ({...prev, notes: event.target.value}))} />
              </Field>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setShowForm(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
              <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
                {saving ? 'جارٍ الحفظ...' : 'حفظ'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {activeDoc ? (
        <StorageDocumentPanel
          document={activeDoc}
          onClose={() => setActiveDoc(null)}
          onChanged={async () => {
            await load();
            setActiveDoc(null);
          }}
        />
      ) : null}
    </div>
  );
}

function StorageDocumentPanel({
  document: doc,
  onClose,
  onChanged,
}: {
  readonly document: StorageDocumentRecord;
  readonly onClose: () => void;
  readonly onChanged: () => Promise<void>;
}) {
  const {tenant} = useTenantWorkspace();
  const [items, setItems] = useState<readonly StorageDocumentItemRecord[]>([]);
  const [products, setProducts] = useState<readonly StorageProductRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, prods] = await Promise.all([
        getStorageDocumentItems(tenant.id, doc.id),
        listStorageProducts(tenant.id, doc.client_id),
      ]);
      setItems(rows);
      setProducts(prods);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المستند.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, doc.id, doc.client_id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async () => {
    const selected = products
      .map((product) => ({product, qty: Number(quantities[product.id] ?? '0')}))
      .filter((row) => row.qty > 0);
    if (selected.length === 0) {
      setError('حدد منتجًا واحدًا واكتب الكمية.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addStorageDocumentItems(
        tenant.id,
        doc.id,
        selected.map((row) => ({
          productId: row.product.id,
          quantity: row.qty,
          unitPrice: row.product.price,
          unitWeight: row.product.weight_kg,
        })),
      );
      setShowAdd(false);
      setQuantities({});
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة المنتجات.');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    setBusy(true);
    setError(null);
    try {
      await approveStorageDocument(tenant.id, doc.id);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر اعتماد المستند.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!window.confirm('إلغاء المستند؟')) return;
    setBusy(true);
    try {
      await cancelStorageDocument(tenant.id, doc.id);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إلغاء المستند.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
      <div className="my-3 w-full max-w-2xl rounded-2xl bg-white p-5">
        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
          <div>
            <p className="font-mono-tabular text-sm font-bold text-slate-900">{doc.code}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {STORAGE_DOCUMENT_LABELS[doc.document_type]} · {doc.client_name ?? 'بدون عميل'} · {doc.document_date}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="text-slate-400"><X className="h-4 w-4" /></button>
        </div>

        {error ? <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}

        <div className="mt-3 flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-800">المنتجات ({items.length})</h3>
          {doc.status === 'draft' ? (
            <button type="button" onClick={() => setShowAdd((prev) => !prev)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
              + إضافة منتجات
            </button>
          ) : null}
        </div>

        {showAdd ? (
          <div className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-slate-200">
            <table className="min-w-full text-right text-[11px]">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-2 py-1.5">الكود</th>
                  <th className="px-2 py-1.5">الاسم</th>
                  <th className="px-2 py-1.5">المتاح</th>
                  <th className="px-2 py-1.5">الكمية</th>
                  <th className="px-2 py-1.5">السعر</th>
                  <th className="px-2 py-1.5">الوزن</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product) => (
                  <tr key={product.id}>
                    <td className="px-2 py-1.5 font-mono-tabular">{product.code}</td>
                    <td className="px-2 py-1.5">{product.name}</td>
                    <td className="px-2 py-1.5 font-mono-tabular">{product.stock_quantity}</td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.001"
                        value={quantities[product.id] ?? ''}
                        onChange={(event) => setQuantities((prev) => ({...prev, [product.id]: event.target.value}))}
                        className="w-20"
                      />
                    </td>
                    <td className="px-2 py-1.5">{product.price}</td>
                    <td className="px-2 py-1.5">{product.weight_kg}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end gap-2 border-t border-slate-100 p-2">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded border border-slate-200 px-2 py-1 text-[11px]">إلغاء</button>
              <button type="button" disabled={busy} onClick={() => void handleAdd()} className="rounded bg-slate-900 px-2 py-1 text-[11px] font-bold text-white disabled:opacity-60">حفظ</button>
            </div>
          </div>
        ) : null}

        <div className="mt-2 overflow-hidden rounded-lg border border-slate-200">
          <table className="min-w-full text-right text-[11px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-2 py-1.5">المنتج</th>
                <th className="px-2 py-1.5">الكمية</th>
                <th className="px-2 py-1.5">السعر</th>
                <th className="px-2 py-1.5">الوزن</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={4} className="px-2 py-4 text-center text-slate-500">جارٍ التحميل...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={4} className="px-2 py-4 text-center text-slate-500">لا يوجد نتائج.</td></tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-2 py-1.5">{item.product_code} — {item.product_name}</td>
                    <td className="px-2 py-1.5 font-mono-tabular">{item.quantity}</td>
                    <td className="px-2 py-1.5">{item.unit_price}</td>
                    <td className="px-2 py-1.5">{item.unit_weight}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          {doc.status === 'draft' ? (
            <>
              <button type="button" disabled={busy} onClick={() => void handleCancel()} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                إلغاء المستند
              </button>
              <button type="button" disabled={busy || items.length === 0} onClick={() => void handleApprove()} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
                <Check className="h-3.5 w-3.5" /> اعتماد
              </button>
            </>
          ) : (
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusClass[doc.status]}`}>
              {STORAGE_DOCUMENT_STATUS_LABELS[doc.status]}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Movements
// ---------------------------------------------------------------------------
export function StorageMovementsPage() {
  const {tenant} = useTenantWorkspace();
  const [rows, setRows] = useState<readonly StorageMovementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void listStorageMovements(tenant.id)
      .then((data) => {
        if (active) setRows(data);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'تعذر تحميل الحركات.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tenant.id]);

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-bold text-slate-900">حركات المنتجات</h1>
        <p className="mt-1 text-sm text-slate-600">كل دخول أو خروج للكميات مع رصيد المنتج بعد الحركة.</p>
      </header>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-3">تاريخ الإنشاء</th>
              <th className="px-3 py-3">المنتج</th>
              <th className="px-3 py-3">الكمية</th>
              <th className="px-3 py-3">الفرع</th>
              <th className="px-3 py-3">الشحنة</th>
              <th className="px-3 py-3">المستند</th>
              <th className="px-3 py-3">نوع الحركة</th>
              <th className="px-3 py-3">الرصيد بعد</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-10 text-center text-slate-500">لا يوجد نتائج.</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="التاريخ" className="px-3 py-2.5">{formatDateTime(row.created_at)}</td>
                  <td data-label="المنتج" className="px-3 py-2.5">{row.product_code} — {row.product_name}</td>
                  <td data-label="الكمية" className={`px-3 py-2.5 font-mono-tabular font-bold ${row.quantity >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{row.quantity}</td>
                  <td data-label="الفرع" className="px-3 py-2.5">{row.branch_name ?? '—'}</td>
                  <td data-label="الشحنة" className="px-3 py-2.5">{row.shipment_number ?? '—'}</td>
                  <td data-label="المستند" className="px-3 py-2.5 font-mono-tabular">{row.reference_code ?? '—'}</td>
                  <td data-label="نوع الحركة" className="px-3 py-2.5">{STORAGE_MOVEMENT_LABELS[row.movement_type] ?? row.movement_type}</td>
                  <td data-label="الرصيد بعد" className="px-3 py-2.5 font-mono-tabular">{row.balance_after}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Discharge: confirm returned goods went back to stock
// ---------------------------------------------------------------------------
export function StorageDischargePage() {
  const {tenant} = useTenantWorkspace();
  const [rows, setRows] = useState<readonly StorageDischargeCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<StorageDischargeCandidate | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await listStorageDischargeCandidates(tenant.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الشحنات.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-bold text-slate-900">تفريغ محتوى الشحنات</h1>
        <p className="mt-1 text-sm text-slate-600">بعد استلام الشركة للمرتجع، أكّد تفريغ المنتجات لإعادتها إلى المخزون.</p>
      </header>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الشحنة</th>
              <th className="px-4 py-3">العميل</th>
              <th className="px-4 py-3">القطع</th>
              <th className="px-4 py-3">الحالة</th>
              <th className="px-4 py-3">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">لا يوجد شحنات بمرتجعات مستلمة.</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="الشحنة" className="px-4 py-3 font-mono-tabular">{row.shipment_number}</td>
                  <td data-label="العميل" className="px-4 py-3">{row.client_name ?? '—'}</td>
                  <td data-label="القطع" className="px-4 py-3">{row.delivered_pieces_count} / {row.pieces_count}</td>
                  <td data-label="الحالة" className="px-4 py-3">{row.operational_status}</td>
                  <td data-label="إجراء" className="px-4 py-3">
                    <button type="button" onClick={() => setCandidate(row)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white">
                      <Package className="h-3.5 w-3.5" /> تفريغ
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {candidate ? (
        <DischargeDialog
          candidate={candidate}
          onClose={() => setCandidate(null)}
          onDone={async () => {
            setCandidate(null);
            await load();
          }}
        />
      ) : null}
    </div>
  );
}

function DischargeDialog({
  candidate,
  onClose,
  onDone,
}: {
  readonly candidate: StorageDischargeCandidate;
  readonly onClose: () => void;
  readonly onDone: () => Promise<void>;
}) {
  const {tenant} = useTenantWorkspace();
  const [products, setProducts] = useState<readonly StorageProductRecord[]>([]);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listStorageProducts(tenant.id, candidate.client_id).then(setProducts).catch(() => setProducts([]));
  }, [tenant.id, candidate.client_id]);

  const handleConfirm = async () => {
    const selected = products
      .map((product) => ({product, qty: Number(quantities[product.id] ?? '0')}))
      .filter((row) => row.qty > 0);
    if (selected.length === 0) {
      setError('اكتب الكمية المرتجعة لمنتج واحد على الأقل.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const doc = await createStorageDocument(tenant.id, {
        documentType: 'discharge',
        clientId: candidate.client_id,
        branchId: null,
        shipmentId: candidate.id,
        documentDate: new Date().toISOString().slice(0, 10),
        notes: notes || `تفريغ مرتجع الشحنة ${candidate.shipment_number}`,
      });
      await addStorageDocumentItems(
        tenant.id,
        doc.id,
        selected.map((row) => ({
          productId: row.product.id,
          quantity: row.qty,
          unitPrice: row.product.price,
          unitWeight: row.product.weight_kg,
        })),
      );
      await approveStorageDocument(tenant.id, doc.id);
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر التفريغ.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
      <div className="my-3 w-full max-w-lg rounded-2xl bg-white p-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold">تفريغ الشحنة {candidate.shipment_number}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
        </div>
        {error ? <p role="alert" className="mt-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
        <div className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-right text-[11px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr><th className="px-2 py-1.5">المنتج</th><th className="px-2 py-1.5">المتاح</th><th className="px-2 py-1.5">الكمية المرتجعة</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.length === 0 ? (
                <tr><td colSpan={3} className="px-2 py-4 text-center text-slate-500">لا توجد منتجات لهذا العميل.</td></tr>
              ) : (
                products.map((product) => (
                  <tr key={product.id}>
                    <td className="px-2 py-1.5">{product.code} — {product.name}</td>
                    <td className="px-2 py-1.5 font-mono-tabular">{product.stock_quantity}</td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.001"
                        value={quantities[product.id] ?? ''}
                        onChange={(event) => setQuantities((prev) => ({...prev, [product.id]: event.target.value}))}
                        className="w-20"
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Field label="ملاحظات">
          <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
          <button type="button" disabled={busy} onClick={() => void handleConfirm()} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
            {busy ? 'جارٍ التنفيذ...' : 'تأكيد التفريغ'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pickup requests
// ---------------------------------------------------------------------------
export function StoragePickupRequestsPage() {
  const {tenant} = useTenantWorkspace();
  const [rows, setRows] = useState<readonly StoragePickupRequestRecord[]>([]);
  const [couriers, setCouriers] = useState<readonly CourierRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<StoragePickupRequestRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [requests, courierRows] = await Promise.all([
        listStoragePickupRequests(tenant.id),
        listCouriers(tenant.id).catch(() => []),
      ]);
      setRows(requests);
      setCouriers(courierRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل طلبات الالتقاط.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeStatus = async (
    row: StoragePickupRequestRecord,
    status: 'assigned' | 'picked_up' | 'received' | 'cancelled',
    courierId?: string,
  ) => {
    setError(null);
    try {
      await updateStoragePickupStatus(tenant.id, row.id, status, courierId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث الطلب.');
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">قائمة طلبات الالتقاط</h1>
          <p className="mt-1 text-sm text-slate-600">طلبات العملاء لالتقاط منتجاتهم من مقرهم وإدخالها المخزن.</p>
        </div>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
          <RefreshCw className="h-4 w-4" /> تحديث
        </button>
      </header>
      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الكود</th>
              <th className="px-4 py-3">العميل</th>
              <th className="px-4 py-3">التاريخ</th>
              <th className="px-4 py-3">المنتجات</th>
              <th className="px-4 py-3">المندوب</th>
              <th className="px-4 py-3">الحالة</th>
              <th className="px-4 py-3">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">لا يوجد نتائج.</td></tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="الكود" className="px-4 py-3 font-mono-tabular font-semibold">{row.code}</td>
                  <td data-label="العميل" className="px-4 py-3">{row.client_name ?? '—'}</td>
                  <td data-label="التاريخ" className="px-4 py-3">{row.requested_date}</td>
                  <td data-label="المنتجات" className="px-4 py-3">{row.item_count ?? 0}</td>
                  <td data-label="المندوب" className="px-4 py-3">
                    <select
                      value={row.assigned_courier_id ?? ''}
                      onChange={(event) => void changeStatus(row, 'assigned', event.target.value)}
                      className="max-w-32 text-[11px]"
                      disabled={row.status === 'received' || row.status === 'cancelled'}
                    >
                      <option value="">بدون مندوب</option>
                      {couriers.map((courier) => (
                        <option key={courier.id} value={courier.id}>{courier.name}</option>
                      ))}
                    </select>
                  </td>
                  <td data-label="الحالة" className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusClass[row.status]}`}>
                      {STORAGE_PICKUP_STATUS_LABELS[row.status]}
                    </span>
                  </td>
                  <td data-label="إجراء" className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <button type="button" onClick={() => setDetail(row)} className="rounded border border-slate-200 px-2 py-1 text-[11px]">عرض</button>
                      {row.status === 'assigned' ? (
                        <button type="button" onClick={() => void changeStatus(row, 'picked_up')} className="rounded bg-indigo-700 px-2 py-1 text-[11px] font-bold text-white">تم الالتقاط</button>
                      ) : null}
                      {row.status === 'picked_up' || row.status === 'assigned' ? (
                        <button type="button" onClick={() => void changeStatus(row, 'received')} className="rounded bg-emerald-700 px-2 py-1 text-[11px] font-bold text-white">استلام</button>
                      ) : null}
                      {row.status !== 'received' && row.status !== 'cancelled' ? (
                        <button type="button" onClick={() => void changeStatus(row, 'cancelled')} className="rounded border border-red-200 px-2 py-1 text-[11px] text-red-700">إلغاء</button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {detail ? <PickupDetailDialog request={detail} onClose={() => setDetail(null)} /> : null}
    </div>
  );
}

function PickupDetailDialog({request, onClose}: {readonly request: StoragePickupRequestRecord; readonly onClose: () => void}) {
  const {tenant} = useTenantWorkspace();
  const [items, setItems] = useState<readonly StoragePickupRequestItemRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void getStoragePickupRequestItems(tenant.id, request.id)
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [tenant.id, request.id]);

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="font-mono-tabular text-sm font-bold">{request.code}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
        </div>
        <p className="mt-2 text-xs text-slate-600">العميل: {request.client_name ?? '—'}</p>
        <p className="text-xs text-slate-600">الحالة: {STORAGE_PICKUP_STATUS_LABELS[request.status]}</p>
        {request.notes ? <p className="mt-1 text-xs text-slate-500">ملاحظات: {request.notes}</p> : null}
        <div className="mt-3 rounded-lg border border-slate-200">
          <table className="min-w-full text-right text-[11px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr><th className="px-2 py-1.5">المنتج</th><th className="px-2 py-1.5">الكمية</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={2} className="px-2 py-3 text-center text-slate-500">جارٍ التحميل...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={2} className="px-2 py-3 text-center text-slate-500">لا يوجد منتجات.</td></tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-2 py-1.5">{item.product_code} — {item.product_name}</td>
                    <td className="px-2 py-1.5 font-mono-tabular">{item.quantity}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Client portal: products and pickup request
// ---------------------------------------------------------------------------
export function ClientStoragePickupPage() {
  const {tenant, boundClientId} = useTenantWorkspace();
  const [products, setProducts] = useState<readonly StorageProductRecord[]>([]);
  const [requests, setRequests] = useState<readonly StoragePickupRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!boundClientId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [productRows, requestRows] = await Promise.all([
        listStorageProducts(tenant.id, boundClientId),
        listStoragePickupRequests(tenant.id),
      ]);
      setProducts(productRows);
      setRequests(requestRows.filter((row) => row.client_id === boundClientId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات التخزين.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, boundClientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async () => {
    const selected = products
      .map((product) => ({product, qty: Number(quantities[product.id] ?? '0')}))
      .filter((row) => row.qty > 0);
    if (selected.length === 0) {
      setError('حدد منتجًا واحدًا على الأقل واكتب الكمية.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const {createStoragePickupRequest} = await import('@/features/storage/storageService');
      await createStoragePickupRequest(
        tenant.id,
        selected.map((row) => ({productId: row.product.id, quantity: row.qty})),
        notes,
      );
      setOpen(false);
      setQuantities({});
      setNotes('');
      setFeedback('تم إرسال طلب الالتقاط للشركة.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء طلب الالتقاط.');
    } finally {
      setBusy(false);
    }
  };

  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">التخزين وطلبات الالتقاط</h1>
          <p className="mt-1 text-sm text-slate-600">منتجاتك داخل مخزن الشركة، واطلب التقاط منتجات من مقرك.</p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
          <ClipboardList className="h-4 w-4" /> طلب التقاط جديد
        </button>
      </header>

      {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
      {feedback ? <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{feedback}</p> : null}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold text-slate-900">منتجاتي في المخزن</h2>
        {loading ? <p className="mt-2 text-xs text-slate-500">جارٍ التحميل...</p> : products.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">لا يوجد منتجات مسجلة. تواصل مع الشركة.</p>
        ) : (
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <div key={product.id} className="rounded-lg border border-slate-200 p-3">
                <p className="font-semibold text-slate-900">{product.name}</p>
                <p className="font-mono-tabular text-[11px] text-slate-500">{product.code}</p>
                <p className="mt-1 text-xs text-slate-600">
                  المتاح: <strong>{product.stock_quantity > 0 ? product.stock_quantity : 'لا توجد كمية متاحة'}</strong>
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold text-slate-900">طلبات الالتقاط</h2>
        {requests.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">لا يوجد طلبات.</p>
        ) : (
          <div className="mt-2 overflow-hidden rounded-lg border border-slate-200">
            <table data-responsive-table="true" className="min-w-full text-right text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">الكود</th>
                  <th className="px-3 py-2">التاريخ</th>
                  <th className="px-3 py-2">المنتجات</th>
                  <th className="px-3 py-2">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((row) => (
                  <tr key={row.id}>
                    <td data-label="الكود" className="px-3 py-2 font-mono-tabular">{row.code}</td>
                    <td data-label="التاريخ" className="px-3 py-2">{row.requested_date}</td>
                    <td data-label="المنتجات" className="px-3 py-2">{row.item_count ?? 0}</td>
                    <td data-label="الحالة" className="px-3 py-2">{STORAGE_PICKUP_STATUS_LABELS[row.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Link className="text-xs font-semibold text-[var(--tenant-brand)]" to={basePath}>العودة للوحة</Link>

      {open ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold">طلب التقاط منتجات</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            {error ? <p role="alert" className="mt-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
            <div className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-right text-[11px]">
                <thead className="bg-slate-50 text-slate-600">
                  <tr><th className="px-2 py-1.5">المنتج</th><th className="px-2 py-1.5">الكمية</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((product) => (
                    <tr key={product.id}>
                      <td className="px-2 py-1.5">{product.code} — {product.name}</td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min="0"
                          step="0.001"
                          value={quantities[product.id] ?? ''}
                          onChange={(event) => setQuantities((prev) => ({...prev, [product.id]: event.target.value}))}
                          className="w-20"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Field label="ملاحظات">
              <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </Field>
            <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
              <button type="button" disabled={busy} onClick={() => void handleCreate()} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
                {busy ? 'جارٍ الإرسال...' : 'إرسال الطلب'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
