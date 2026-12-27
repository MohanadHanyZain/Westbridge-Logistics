import {useCallback, useEffect, useMemo, useState, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {ActiveStatus} from '@/components/ui/ActiveStatus';
import {BarcodeScanDialog} from '@/components/ui/BarcodeScanDialog';
import {buildTenantBasePath} from '@/config/brand';
import {listBranches} from '@/features/definitions/definitionsService';
import {listCouriers} from '@/features/couriers/couriersService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {
  addStorageDocumentItems,
  approveStorageDocument,
  approveStorageStocktake,
  cancelStorageDocument,
  createStorageDocument,
  createStoragePickupRequest,
  createStorageStocktake,
  getStorageDocumentItems,
  getStoragePickupRequestItems,
  getStorageStocktakeItems,
  listPendingTransferIns,
  listStorageDischargeCandidates,
  listStorageDocuments,
  listStorageEnabledClients,
  listStorageMovements,
  listStoragePickupRequests,
  listStorageProducts,
  listStorageStocktakes,
  receiveStoragePickupAsReceipt,
  receiveStorageTransfer,
  saveStorageProduct,
  setStorageProductActive,
  updateStoragePickupStatus,
  updateStorageStocktakeItem,
  type StorageDischargeCandidate,
} from '@/features/storage/storageService';
import {barcodeSvg, openPrintWindow} from '@/features/storage/barcode';
import {formatDateTime} from '@/lib/formatters';
import type {BranchRecord} from '@/types/definitions';
import type {CourierRecord} from '@/types/couriers';
import {SHIPMENT_STATUS_LABELS} from '@/types/shipments';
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
  type StorageStocktakeItemRecord,
  type StorageStocktakeRecord,
} from '@/types/storage';
import {Check, ClipboardCheck, ClipboardList, Package, PackagePlus, Printer, RefreshCw, Search, Trash2, X} from 'lucide-react';
import {StatusBadge} from '@/components/ui/StatusBadge';
import type {StatusTone} from '@/lib/status/statusTones';

type StorageClient = {id: string; code: string; name: string};

const DOCUMENT_STATUS_TONES: Record<string, StatusTone> = {
  draft: 'neutral',
  approved: 'success',
  cancelled: 'danger',
};

const PICKUP_STATUS_TONES: Record<string, StatusTone> = {
  pending: 'warning',
  assigned: 'info',
  picked_up: 'info',
  received: 'success',
  cancelled: 'danger',
};

function documentStatusTone(status: string): StatusTone {
  return DOCUMENT_STATUS_TONES[status] ?? 'neutral';
}

function pickupStatusTone(status: string): StatusTone {
  return PICKUP_STATUS_TONES[status] ?? 'neutral';
}

function Field({label, children}: {readonly label: string; readonly children: React.ReactNode}) {
  return (
    <label className="block min-w-0 text-xs font-semibold text-slate-600">
      <span>{label}</span>
      <div className="mt-1 min-w-0 [&_input]:w-full [&_select]:w-full [&_textarea]:w-full">{children}</div>
    </label>
  );
}

function ErrorBanner({message}: {readonly message: string | null}) {
  if (!message) return null;
  return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{message}</p>;
}

function totalItemsWeight(items: readonly StorageDocumentItemRecord[]): number {
  return items.reduce((sum, item) => sum + item.unit_weight * item.quantity, 0);
}

// ---------------------------------------------------------------------------
// Product labels (Code128, thermal 50x25mm or A4)
// ---------------------------------------------------------------------------
function printProductLabels(
  products: readonly StorageProductRecord[],
  copies: number,
  size: 'a4' | 'thermal',
  companyName: string,
) {
  const cells = products.flatMap((product) =>
    Array.from({length: copies}, () => `
      <div class="label">
        <div class="company">${escapeText(companyName)}</div>
        <div class="client">${escapeText(product.client_name)}</div>
        <div class="name">${escapeText(product.name)}</div>
        <div style="height:${size === 'thermal' ? 30 : 42}px">${barcodeSvg(product.barcode || product.code, {height: size === 'thermal' ? 24 : 36, showText: false})}</div>
        <div class="code">${escapeText(product.barcode || product.code)}</div>
      </div>`),
  ).join('');
  openPrintWindow('طباعة استيكرات المنتجات', `<div class="labels">${cells}</div>`, size);
}

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
const EMPTY_PRODUCT_FORM = {
  clientId: '',
  name: '',
  weight: '0',
  price: '0',
  active: true,
  barcode: '',
  sku: '',
  minStockAlert: '0',
  shortDescription: '',
  handlingFee: '0',
};

export function StorageProductsPage() {
  const {tenant} = useTenantWorkspace();
  const [products, setProducts] = useState<readonly StorageProductRecord[]>([]);
  const [clients, setClients] = useState<readonly StorageClient[]>([]);
  const [branches, setBranches] = useState<readonly BranchRecord[]>([]);
  const [branchId, setBranchId] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<StorageProductRecord | null>(null);
  const [form, setForm] = useState(EMPTY_PRODUCT_FORM);
  const [saving, setSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [printCenterOpen, setPrintCenterOpen] = useState(false);
  const [copies, setCopies] = useState('1');
  const [labelSize, setLabelSize] = useState<'a4' | 'thermal'>('a4');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, cl, br] = await Promise.all([
        listStorageProducts(tenant.id, null, branchId || null),
        listStorageEnabledClients(tenant.id),
        listBranches(tenant.id),
      ]);
      setProducts(rows);
      setClients(cl);
      setBranches(br);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المنتجات.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, branchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((row) => {
      if (clientFilter && row.client_id !== clientFilter) return false;
      if (!term) return true;
      return `${row.code} ${row.name} ${row.client_name} ${row.barcode ?? ''} ${row.sku ?? ''}`.toLowerCase().includes(term);
    });
  }, [products, clientFilter, search]);

  const openCreate = () => {
    setEditing(null);
    setForm({...EMPTY_PRODUCT_FORM, clientId: clients[0]?.id ?? ''});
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
      barcode: product.barcode ?? '',
      sku: product.sku ?? '',
      minStockAlert: String(product.min_stock_alert ?? 0),
      shortDescription: product.short_description ?? '',
      handlingFee: String(product.handling_fee ?? 0),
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
        barcode: form.barcode,
        sku: form.sku,
        minStockAlert: Number(form.minStockAlert || 0),
        shortDescription: form.shortDescription,
        handlingFee: Number(form.handlingFee || 0),
      });
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ المنتج.');
    } finally {
      setSaving(false);
    }
  };

  const labelTargets = selectedIds.length > 0
    ? visible.filter((product) => selectedIds.includes(product.id))
    : visible;

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((row) => row !== id) : [...current, id]));
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">قائمة المنتجات</h1>
          <p className="mt-1 text-sm text-slate-600">منتجات العملاء المخزنة داخل الشركة مع الكمية المتاحة لكل فرع.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPrintCenterOpen(true)}
            disabled={visible.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Printer className="h-4 w-4" /> طباعة استيكرات
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <PackagePlus className="h-4 w-4" /> منتج جديد
          </button>
        </div>
      </header>

      <ErrorBanner message={error} />
      {clients.length === 0 && !loading ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          لا يوجد عميل مفعّل للتخزين. فعّل خيار التخزين من ملف العميل أولًا.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-3 right-3 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="بحث بالكود أو الباركود أو الاسم أو العميل"
            className="w-full pe-9"
          />
        </div>
        <select value={branchId} onChange={(event) => setBranchId(event.target.value)} className="w-auto min-w-36">
          <option value="">كل الفروع (الإجمالي)</option>
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>{branch.name}</option>
          ))}
        </select>
        <select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)} className="w-auto min-w-36">
          <option value="">كل العملاء</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>{client.name}</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-3 font-semibold"> </th>
              <th className="px-3 py-3 font-semibold">الاسم</th>
              <th className="px-3 py-3 font-semibold">الكود / الباركود</th>
              <th className="px-3 py-3 font-semibold">{branchId ? 'كمية الفرع' : 'الإجمالي'}</th>
              <th className="px-3 py-3 font-semibold">الوزن</th>
              <th className="px-3 py-3 font-semibold">السعر</th>
              <th className="px-3 py-3 font-semibold">العميل</th>
              <th className="px-3 py-3 font-semibold">الحالة</th>
              <th className="px-3 py-3 font-semibold">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : visible.length === 0 ? (
              <tr><td colSpan={9} className="px-4 py-10 text-center text-slate-500">لا توجد نتائج.</td></tr>
            ) : visible.map((product) => {
              const qty = branchId ? (product.branch_quantity ?? 0) : product.stock_quantity;
              const low = (product.min_stock_alert ?? 0) > 0 && qty <= (product.min_stock_alert ?? 0);
              return (
                <tr key={product.id} className="hover:bg-slate-50/70">
                  <td data-label="تحديد" className="px-3 py-3">
                    <input type="checkbox" checked={selectedIds.includes(product.id)} onChange={() => toggleSelected(product.id)} aria-label={`تحديد ${product.name}`} />
                  </td>
                  <td data-label="الاسم" className="px-3 py-3 font-semibold text-slate-900">
                    {product.name}
                    {product.short_description ? <span className="mt-0.5 block text-[10.5px] font-normal text-slate-500">{product.short_description}</span> : null}
                  </td>
                  <td data-label="الكود / الباركود" className="px-3 py-3 font-mono-tabular">
                    <span className="block">{product.code}</span>
                    <span className="block text-[10.5px] text-slate-500">{product.barcode ?? '—'} · SKU {product.sku ?? '—'}</span>
                  </td>
                  <td data-label="الكمية" className={`px-3 py-3 font-mono-tabular font-bold ${low ? 'text-amber-700' : ''}`}>
                    {qty > 0 ? qty : 'لا توجد كمية متاحة'}
                    {low ? <span className="mt-0.5 block text-[10px] font-semibold text-amber-700">أقل من حد التنبيه ({product.min_stock_alert})</span> : null}
                  </td>
                  <td data-label="الوزن" className="px-3 py-3">{product.weight_kg}</td>
                  <td data-label="السعر" className="px-3 py-3">{product.price}</td>
                  <td data-label="العميل" className="px-3 py-3">{product.client_name}</td>
                  <td data-label="الحالة" className="px-3 py-3">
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
                  <td data-label="إجراء" className="px-3 py-3">
                    <button type="button" onClick={() => openEdit(product)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                      تعديل
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showForm ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
          <form onSubmit={(event) => void handleSave(event)} className="my-3 w-full max-w-xl rounded-2xl bg-white p-4 shadow-xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-slate-900">{editing ? 'تعديل المنتج' : 'إنشاء منتج'}</h2>
              <button type="button" onClick={() => setShowForm(false)} aria-label="إغلاق" className="text-slate-400"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                  الكود والباركود يُولّدان تلقائيًا عند تركهما فارغين.
                </p>
              </div>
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
              <Field label="الباركود (اختياري)">
                <input value={form.barcode} onChange={(event) => setForm((prev) => ({...prev, barcode: event.target.value}))} placeholder="تلقائي من الكود" />
              </Field>
              <Field label="SKU (اختياري)">
                <input value={form.sku} onChange={(event) => setForm((prev) => ({...prev, sku: event.target.value}))} placeholder="تلقائي من الكود" />
              </Field>
              <Field label="الوزن (كجم)">
                <input type="number" min="0" step="0.001" value={form.weight} onChange={(event) => setForm((prev) => ({...prev, weight: event.target.value}))} />
              </Field>
              <Field label="السعر">
                <input type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm((prev) => ({...prev, price: event.target.value}))} />
              </Field>
              <Field label="حد التنبيه لنقص المخزون">
                <input type="number" min="0" step="0.001" value={form.minStockAlert} onChange={(event) => setForm((prev) => ({...prev, minStockAlert: event.target.value}))} />
              </Field>
              <Field label="رسوم التجهيز / التخزين (اختياري)">
                <input type="number" min="0" step="0.01" value={form.handlingFee} onChange={(event) => setForm((prev) => ({...prev, handlingFee: event.target.value}))} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="وصف مختصر (اختياري)">
                  <textarea rows={2} value={form.shortDescription} onChange={(event) => setForm((prev) => ({...prev, shortDescription: event.target.value}))} />
                </Field>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 sm:col-span-2">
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

      {printCenterOpen ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
          <div className="my-3 w-full max-w-lg rounded-2xl bg-white p-4 shadow-xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-slate-900">مركز طباعة استيكرات المنتجات</h2>
              <button type="button" onClick={() => setPrintCenterOpen(false)} aria-label="إغلاق" className="text-slate-400"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="عدد النسخ لكل منتج">
                <input type="number" min="1" max="200" value={copies} onChange={(event) => setCopies(event.target.value)} />
              </Field>
              <Field label="مقاس الطباعة">
                <select value={labelSize} onChange={(event) => setLabelSize(event.target.value as 'a4' | 'thermal')}>
                  <option value="a4">A4 (3 استيكرات بالصف)</option>
                  <option value="thermal">حراري 50 × 25 مم</option>
                </select>
              </Field>
            </div>
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              سيتم طباعة {labelTargets.length} منتج × {Math.max(1, Number(copies) || 1)} نسخة. يحتوي كل استيكر على اسم الشركة والعميل واسم المنتج والكود وباركود Code128.
            </p>
            <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setPrintCenterOpen(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
              <button
                type="button"
                onClick={() => {
                  printProductLabels(labelTargets, Math.max(1, Number(copies) || 1), labelSize, tenant.name);
                  setPrintCenterOpen(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white"
              >
                <Printer className="h-4 w-4" /> طباعة
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Documents (receipt / client return / transfer out)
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
  const [form, setForm] = useState({date: new Date().toISOString().slice(0, 10), branchId: '', destinationBranchId: '', clientId: '', notes: ''});
  const [saving, setSaving] = useState(false);
  const [activeDoc, setActiveDoc] = useState<StorageDocumentRecord | null>(null);

  const isTransferOut = documentType === 'transfer_out';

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
      destinationBranchId: branches[1]?.id ?? '',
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
    if (!form.branchId) {
      setError('اختر الفرع.');
      return;
    }
    if (isTransferOut && (!form.destinationBranchId || form.destinationBranchId === form.branchId)) {
      setError('اختر فرع وجهة مختلف عن فرع المنشأ.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const doc = await createStorageDocument(tenant.id, {
        documentType,
        clientId: form.clientId,
        branchId: form.branchId,
        destinationBranchId: isTransferOut ? form.destinationBranchId : null,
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
          <p className="mt-1 text-sm text-slate-600">
            {isTransferOut
              ? 'تُخصم الكمية من فرع المنشأ عند الاعتماد وتُنشأ مسودة استلام لفرع الوجهة.'
              : 'كل حركة تُسجَّل بالمستند وتؤثر على الكمية بعد الاعتماد فقط.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
            <RefreshCw className="h-4 w-4" /> تحديث
          </button>
          <button type="button" onClick={openCreate} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
            <PackagePlus className="h-4 w-4" /> مستند جديد
          </button>
        </div>
      </header>

      <ErrorBanner message={error} />

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الكود</th>
              <th className="px-4 py-3">التاريخ</th>
              <th className="px-4 py-3">الفرع</th>
              {isTransferOut ? <th className="px-4 py-3">فرع الوجهة</th> : null}
              <th className="px-4 py-3">العميل</th>
              <th className="px-4 py-3">عدد المنتجات</th>
              <th className="px-4 py-3">الحالة</th>
              <th className="px-4 py-3">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={isTransferOut ? 8 : 7} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : documents.length === 0 ? (
              <tr><td colSpan={isTransferOut ? 8 : 7} className="px-4 py-10 text-center text-slate-500">لا يوجد نتائج.</td></tr>
            ) : documents.map((doc) => (
              <tr key={doc.id} className="hover:bg-slate-50/70">
                <td data-label="الكود" className="px-4 py-3 font-mono-tabular font-semibold">{doc.code}</td>
                <td data-label="التاريخ" className="px-4 py-3">{doc.document_date}</td>
                <td data-label="الفرع" className="px-4 py-3">{doc.branch_name ?? '—'}</td>
                {isTransferOut ? <td data-label="فرع الوجهة" className="px-4 py-3">{doc.destination_branch_name ?? '—'}</td> : null}
                <td data-label="العميل" className="px-4 py-3">{doc.client_name ?? '—'}</td>
                <td data-label="عدد المنتجات" className="px-4 py-3">{doc.item_count ?? 0}</td>
                <td data-label="الحالة" className="px-4 py-3">
                  <StatusBadge tone={documentStatusTone(doc.status)}>
                    {STORAGE_DOCUMENT_STATUS_LABELS[doc.status]}
                  </StatusBadge>
                </td>
                <td data-label="إجراء" className="px-4 py-3">
                  <button type="button" onClick={() => setActiveDoc(doc)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                    فتح
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showForm ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
          <form onSubmit={(event) => void handleCreate(event)} className="my-3 w-full max-w-lg rounded-2xl bg-white p-4 shadow-xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold">{STORAGE_DOCUMENT_LABELS[documentType]} — جديد</h2>
              <button type="button" onClick={() => setShowForm(false)} aria-label="إغلاق" className="text-slate-400"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500 sm:col-span-2">كود المستند يُولّد تلقائيًا. الحفظ يبقى مسودة ولا يغيّر الأرصدة.</p>
              <Field label="التاريخ">
                <input type="date" value={form.date} onChange={(event) => setForm((prev) => ({...prev, date: event.target.value}))} />
              </Field>
              <Field label={isTransferOut ? 'فرع المنشأ' : 'الفرع'}>
                <select value={form.branchId} onChange={(event) => setForm((prev) => ({...prev, branchId: event.target.value}))} required>
                  <option value="">اختر الفرع...</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>{branch.name}</option>
                  ))}
                </select>
              </Field>
              {isTransferOut ? (
                <Field label="الفرع الوجهة (المستقبِل) *">
                  <select value={form.destinationBranchId} onChange={(event) => setForm((prev) => ({...prev, destinationBranchId: event.target.value}))} required>
                    <option value="">اختر الفرع المستقبل...</option>
                    {branches.filter((branch) => branch.id !== form.branchId).map((branch) => (
                      <option key={branch.id} value={branch.id}>{branch.name}</option>
                    ))}
                  </select>
                </Field>
              ) : null}
              <Field label="العميل">
                <select value={form.clientId} onChange={(event) => setForm((prev) => ({...prev, clientId: event.target.value}))} required>
                  <option value="">اختر العميل...</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>{client.name}</option>
                  ))}
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="ملاحظات">
                  <textarea rows={2} value={form.notes} onChange={(event) => setForm((prev) => ({...prev, notes: event.target.value}))} />
                </Field>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setShowForm(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
              <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
                {saving ? 'جارٍ الحفظ...' : 'حفظ كمسودة'}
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
  const [barcodeValue, setBarcodeValue] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, prods] = await Promise.all([
        getStorageDocumentItems(tenant.id, doc.id),
        listStorageProducts(tenant.id, doc.client_id, doc.branch_id),
      ]);
      setItems(rows);
      setProducts(prods);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المستند.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, doc.id, doc.client_id, doc.branch_id]);

  useEffect(() => {
    void load();
  }, [load]);

  const isOutgoing = doc.document_type === 'client_return' || doc.document_type === 'transfer_out' || doc.document_type === 'discharge';

  const handleAdd = async (extra?: readonly {product: StorageProductRecord; qty: number}[]) => {
    const selected = extra ?? products
      .map((product) => ({product, qty: Number(quantities[product.id] ?? '0')}))
      .filter((row) => row.qty > 0);
    if (selected.length === 0) {
      setError('حدد منتجًا واحدًا واكتب الكمية.');
      return;
    }
    if (isOutgoing) {
      for (const row of selected) {
        const available = row.product.branch_quantity ?? row.product.stock_quantity;
        if (row.qty > available) {
          setError(`الكمية المتاحة من ${row.product.name} في هذا الفرع هي ${available}.`);
          return;
        }
      }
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

  const handleBarcodeSubmit = (raw: string) => {
    const value = raw.trim();
    if (!value) return;
    const product = products.find((row) => (row.barcode || row.code).toLowerCase() === value.toLowerCase() || row.code.toLowerCase() === value.toLowerCase());
    if (!product) {
      setScanMessage(`لم يتم العثور على منتج بالباركود ${value}.`);
      return;
    }
    setScanMessage(null);
    setQuantities((prev) => ({...prev, [product.id]: String(Number(prev[product.id] ?? '0') + 1)}));
    setShowAdd(true);
    setBarcodeValue('');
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

  const printDocument = (size: 'a4' | 'thermal') => {
    const rows = items.map((item, index) => `
      <tr><td>${index + 1}</td><td>${escapeText(item.product_code)}</td><td>${escapeText(item.product_name)}</td><td>${item.quantity}</td><td>${item.unit_weight}</td><td>${(item.unit_weight * item.quantity).toFixed(2)}</td></tr>
    `).join('');
    const html = `
      <h1>${STORAGE_DOCUMENT_LABELS[doc.document_type]} — ${escapeText(doc.code)}</h1>
      <div class="meta">
        <div>التاريخ: ${doc.document_date}</div>
        <div>الحالة: ${STORAGE_DOCUMENT_STATUS_LABELS[doc.status]}</div>
        <div>الفرع: ${escapeText(doc.branch_name ?? '—')}</div>
        <div>العميل: ${escapeText(doc.client_name ?? '—')}</div>
      </div>
      <table><thead><tr><th>#</th><th>الكود</th><th>المنتج</th><th>الكمية</th><th>الوزن</th><th>إجمالي الوزن</th></tr></thead><tbody>${rows}</tbody></table>
      <p>إجمالي الوزن: ${totalItemsWeight(items).toFixed(2)} كجم</p>
      ${doc.notes ? `<p>ملاحظات: ${escapeText(doc.notes)}</p>` : ''}
      <div class="sign"><span>أمين المخزن: ..................</span><span>المستلم: ..................</span></div>
    `;
    openPrintWindow(doc.code, `${size === 'thermal' ? '<div style="font-size:11px">' : ''}${html}${size === 'thermal' ? '</div>' : ''}`, size);
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-2 sm:p-4">
      <div className="my-2 w-full max-w-4xl rounded-2xl bg-white p-3 shadow-xl sm:my-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="min-w-0">
            <p className="font-mono-tabular text-sm font-bold text-slate-900">{doc.code}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {STORAGE_DOCUMENT_LABELS[doc.document_type]} · {doc.client_name ?? 'بدون عميل'} · {doc.document_date}
              {doc.branch_name ? ` · ${doc.branch_name}` : ''}
              {doc.destination_branch_name ? ` → ${doc.destination_branch_name}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => printDocument('a4')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700">
              <Printer className="h-3.5 w-3.5" /> A4
            </button>
            <button type="button" onClick={() => printDocument('thermal')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700">
              <Printer className="h-3.5 w-3.5" /> حراري
            </button>
            <button type="button" onClick={onClose} aria-label="إغلاق" className="ms-1 rounded p-1 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <ErrorBanner message={error} />

        {doc.status === 'draft' ? (
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[180px] flex-1">
                <label className="block text-[11px] font-semibold text-slate-600">إضافة بالباركود</label>
                <input
                  value={barcodeValue}
                  onChange={(event) => setBarcodeValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      handleBarcodeSubmit(barcodeValue);
                    }
                  }}
                  placeholder="امسح أو اكتب الباركود ثم Enter"
                  className="mt-1 w-full"
                />
              </div>
              <button type="button" onClick={() => setScanOpen(true)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
                السكانر
              </button>
              <button type="button" onClick={() => handleBarcodeSubmit(barcodeValue)} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">
                إضافة
              </button>
              <button type="button" onClick={() => setShowAdd((prev) => !prev)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
                اختيار منتجات
              </button>
            </div>
            {scanMessage ? <p className="mt-2 rounded bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">{scanMessage}</p> : null}
          </div>
        ) : null}

        {barcodeValue ? null : null}
        <BarcodeScanDialog open={scanOpen} onClose={() => setScanOpen(false)} onDetected={(value) => handleBarcodeSubmit(value)} title="مسح باركود المنتج" />

        {showAdd && doc.status === 'draft' ? (
          <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-slate-200">
            <table className="min-w-full text-right text-[11px]">
              <thead className="sticky top-0 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-2 py-1.5">الكود</th>
                  <th className="px-2 py-1.5">الاسم</th>
                  <th className="px-2 py-1.5">المتاح بالفرع</th>
                  <th className="px-2 py-1.5">الكمية المطلوبة</th>
                  <th className="px-2 py-1.5">السعر</th>
                  <th className="px-2 py-1.5">الوزن</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.length === 0 ? (
                  <tr><td colSpan={6} className="px-2 py-4 text-center text-slate-500">لا توجد منتجات لهذا العميل.</td></tr>
                ) : products.map((product) => (
                  <tr key={product.id}>
                    <td className="px-2 py-1.5 font-mono-tabular">{product.code}</td>
                    <td className="px-2 py-1.5">{product.name}</td>
                    <td className="px-2 py-1.5 font-mono-tabular">{product.branch_quantity ?? product.stock_quantity}</td>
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
              <button type="button" disabled={busy} onClick={() => void handleAdd()} className="rounded bg-slate-900 px-2 py-1 text-[11px] font-bold text-white disabled:opacity-60">حفظ البنود</button>
            </div>
          </div>
        ) : null}

        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-right text-[11px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-2 py-2">المنتج</th>
                <th className="px-2 py-2">الكمية المطلوبة</th>
                <th className="px-2 py-2">السعر</th>
                <th className="px-2 py-2">الوزن</th>
                <th className="px-2 py-2">إجمالي الوزن</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={5} className="px-2 py-4 text-center text-slate-500">جارٍ التحميل...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={5} className="px-2 py-4 text-center text-slate-500">لا يوجد بنود.</td></tr>
              ) : items.map((item) => (
                <tr key={item.id}>
                  <td className="px-2 py-2">{item.product_code} — {item.product_name}</td>
                  <td className="px-2 py-2 font-mono-tabular">{item.quantity}</td>
                  <td className="px-2 py-2">{item.unit_price}</td>
                  <td className="px-2 py-2">{item.unit_weight}</td>
                  <td className="px-2 py-2 font-mono-tabular">{(item.unit_weight * item.quantity).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {items.length > 0 ? (
          <p className="mt-2 text-[11px] font-semibold text-slate-700">إجمالي الوزن: <span className="font-mono-tabular">{totalItemsWeight(items).toFixed(2)} كجم</span></p>
        ) : null}

        <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          {doc.status === 'draft' ? (
            <>
              <button type="button" disabled={busy} onClick={() => void handleCancel()} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
                إلغاء المستند
              </button>
              <button type="button" disabled={busy || items.length === 0} onClick={() => void handleApprove()} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
                <Check className="h-3.5 w-3.5" /> اعتماد وتنفيذ الحركة
              </button>
            </>
          ) : (
            <StatusBadge tone={documentStatusTone(doc.status)}>
              {STORAGE_DOCUMENT_STATUS_LABELS[doc.status]}
            </StatusBadge>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Transfer in: receive pending transfers with shortage support
// ---------------------------------------------------------------------------
export function StorageTransferInPage() {
  const {tenant} = useTenantWorkspace();
  const [branches, setBranches] = useState<readonly BranchRecord[]>([]);
  const [branchId, setBranchId] = useState('');
  const [rows, setRows] = useState<readonly StorageDocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<StorageDocumentRecord | null>(null);

  useEffect(() => {
    void listBranches(tenant.id).then((list) => {
      setBranches(list);
      setBranchId((current) => current || list[0]?.id || '');
    }).catch(() => setBranches([]));
  }, [tenant.id]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await listPendingTransferIns(tenant.id, branchId || null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل التحويلات الواردة.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, branchId]);

  useEffect(() => {
    if (branchId) void load();
  }, [load, branchId]);

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">استلام منتجات من فرع آخر</h1>
          <p className="mt-1 text-sm text-slate-600">التحويلات الصادرة من الفروع الأخرى بانتظار الاستلام في هذا الفرع.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={branchId} onChange={(event) => setBranchId(event.target.value)} className="w-auto min-w-40">
            <option value="">كل الفروع</option>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
            <RefreshCw className="h-4 w-4" /> تحديث
          </button>
        </div>
      </header>
      <ErrorBanner message={error} />
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">كود الاستلام</th>
              <th className="px-4 py-3">التحويل الصادر</th>
              <th className="px-4 py-3">التاريخ</th>
              <th className="px-4 py-3">من فرع</th>
              <th className="px-4 py-3">إلى فرع</th>
              <th className="px-4 py-3">العميل</th>
              <th className="px-4 py-3">الحالة</th>
              <th className="px-4 py-3">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">لا توجد تحويلات بانتظار الاستلام.</td></tr>
            ) : rows.map((doc) => (
              <tr key={doc.id} className="hover:bg-slate-50/70">
                <td data-label="كود الاستلام" className="px-4 py-3 font-mono-tabular font-semibold">{doc.code}</td>
                <td data-label="التحويل الصادر" className="px-4 py-3 font-mono-tabular">{doc.source_document_id ? '—' : '—'}</td>
                <td data-label="التاريخ" className="px-4 py-3">{doc.document_date}</td>
                <td data-label="من فرع" className="px-4 py-3">{doc.destination_branch_name ?? '—'}</td>
                <td data-label="إلى فرع" className="px-4 py-3">{doc.branch_name ?? '—'}</td>
                <td data-label="العميل" className="px-4 py-3">{doc.client_name ?? '—'}</td>
                <td data-label="الحالة" className="px-4 py-3">
                  <StatusBadge tone={documentStatusTone(doc.status)}>{STORAGE_DOCUMENT_STATUS_LABELS[doc.status]}</StatusBadge>
                </td>
                <td data-label="إجراء" className="px-4 py-3">
                  <button type="button" onClick={() => setActive(doc)} className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white">استيراد البنود / استلام</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {active ? (
        <ReceiveTransferPanel
          doc={active}
          onClose={() => setActive(null)}
          onDone={async () => {
            setActive(null);
            await load();
          }}
        />
      ) : null}
    </div>
  );
}

function ReceiveTransferPanel({
  doc,
  onClose,
  onDone,
}: {
  readonly doc: StorageDocumentRecord;
  readonly onClose: () => void;
  readonly onDone: () => Promise<void>;
}) {
  const {tenant} = useTenantWorkspace();
  const [items, setItems] = useState<readonly StorageDocumentItemRecord[]>([]);
  const [received, setReceived] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanValue, setScanValue] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getStorageDocumentItems(tenant.id, doc.id);
      setItems(list);
      const init: Record<string, string> = {};
      for (const item of list) init[item.product_id] = String(item.quantity);
      setReceived(init);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل بنود التحويل.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, doc.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalReceived = items.reduce((sum, item) => sum + Number(received[item.product_id] ?? 0), 0);
  const totalSent = items.reduce((sum, item) => sum + item.quantity, 0);

  const handleConfirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await receiveStorageTransfer(
        tenant.id,
        doc.id,
        items.map((item) => ({productId: item.product_id, quantity: Number(received[item.product_id] ?? 0)})),
        notes,
      );
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر استلام التحويل.');
    } finally {
      setBusy(false);
    }
  };

  const handleScan = (value: string) => {
    const term = value.trim();
    if (!term) return;
    const item = getStorageDocumentItems(tenant.id, doc.id);
    void item.then((list) => {
      const found = list.find((row) => row.product_code.toLowerCase() === term.toLowerCase());
      if (!found) {
        setScanMessage(`لا يوجد صنف بالكود ${term} في التحويل.`);
        return;
      }
      setScanMessage(null);
      setReceived((prev) => ({...prev, [found.product_id]: String(Number(prev[found.product_id] ?? '0') + 1)}));
      setScanValue('');
    });
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-2 sm:p-4">
      <div className="my-2 w-full max-w-3xl rounded-2xl bg-white p-3 shadow-xl sm:p-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-bold">استلام تحويل {doc.code}</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              من {doc.destination_branch_name ?? '—'} إلى {doc.branch_name ?? '—'} · {doc.client_name ?? ''}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="text-slate-400"><X className="h-4 w-4" /></button>
        </div>
        <ErrorBanner message={error} />
        <div className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2">
          <div className="min-w-[180px] flex-1">
            <label className="block text-[11px] font-semibold text-slate-600">استلام بالباركود</label>
            <input
              value={scanValue}
              onChange={(event) => setScanValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleScan(scanValue);
                }
              }}
              placeholder="امسح كود المنتج ثم Enter"
              className="mt-1 w-full"
            />
          </div>
          <button type="button" onClick={() => setScanOpen(true)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold">السكانر</button>
        </div>
        {scanMessage ? <p className="mt-2 rounded bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">{scanMessage}</p> : null}
        <BarcodeScanDialog open={scanOpen} onClose={() => setScanOpen(false)} onDetected={handleScan} title="مسح باركود المنتج" />

        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-right text-[11px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-2 py-2">المنتج</th>
                <th className="px-2 py-2">المرسل</th>
                <th className="px-2 py-2">المستلم فعليًا</th>
                <th className="px-2 py-2">العجز</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={4} className="px-2 py-4 text-center text-slate-500">جارٍ التحميل...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={4} className="px-2 py-4 text-center text-slate-500">لا توجد بنود.</td></tr>
              ) : items.map((item) => {
                const qty = Number(received[item.product_id] ?? 0);
                const shortage = Math.max(0, item.quantity - qty);
                return (
                  <tr key={item.id}>
                    <td className="px-2 py-2">{item.product_code} — {item.product_name}</td>
                    <td className="px-2 py-2 font-mono-tabular">{item.quantity}</td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        min="0"
                        max={item.quantity}
                        step="0.001"
                        value={received[item.product_id] ?? ''}
                        onChange={(event) => setReceived((prev) => ({...prev, [item.product_id]: event.target.value}))}
                        className="w-20"
                      />
                    </td>
                    <td className={`px-2 py-2 font-mono-tabular font-bold ${shortage > 0 ? 'text-red-700' : 'text-emerald-700'}`}>{shortage}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Field label="ملاحظات (تُسجَّل مع أي عجز أو فرق كميات)">
          <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <p className="mt-2 text-[11px] text-slate-600">المرسل: {totalSent} · المستلم: {totalReceived} · العجز: {Math.max(0, totalSent - totalReceived)}</p>
        <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
          <button type="button" disabled={busy || loading} onClick={() => void handleConfirm()} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
            {busy ? 'جارٍ الاستلام...' : 'تأكيد الاستلام بالمخزن'}
          </button>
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
        <p className="mt-1 text-sm text-slate-600">كل دخول أو خروج للكميات مع رصيد المنتج بالفرع بعد الحركة.</p>
      </header>
      <ErrorBanner message={error} />
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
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
            ) : rows.map((row) => (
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
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Discharge: returned goods back to warehouse stock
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
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">تفريغ محتوى الشحنات</h1>
          <p className="mt-1 text-sm text-slate-600">
            تظهر هنا فقط الشحنات التي سُحبت منتجاتها من مخزن العميل وعادت فعليًا للمخزن ولم يتم تفريغها بعد.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
          <RefreshCw className="h-4 w-4" /> تحديث
        </button>
      </header>
      <ErrorBanner message={error} />
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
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
            ) : rows.map((row) => (
              <tr key={row.id}>
                <td data-label="الشحنة" className="px-4 py-3 font-mono-tabular">{row.shipment_number}</td>
                <td data-label="العميل" className="px-4 py-3">{row.client_name ?? '—'}</td>
                <td data-label="القطع" className="px-4 py-3">{row.delivered_pieces_count} / {row.pieces_count}</td>
                <td data-label="الحالة" className="px-4 py-3">
                  {SHIPMENT_STATUS_LABELS[row.operational_status as keyof typeof SHIPMENT_STATUS_LABELS] ?? row.operational_status}
                </td>
                <td data-label="إجراء" className="px-4 py-3">
                  <button type="button" onClick={() => setCandidate(row)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white">
                    <Package className="h-3.5 w-3.5" /> تفريغ
                  </button>
                </td>
              </tr>
            ))}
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
  const [branches, setBranches] = useState<readonly BranchRecord[]>([]);
  const [branchId, setBranchId] = useState(candidate.branch_id ?? '');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listStorageProducts(tenant.id, candidate.client_id, branchId || null).then(setProducts).catch(() => setProducts([]));
  }, [tenant.id, candidate.client_id, branchId]);

  useEffect(() => {
    void listBranches(tenant.id).then((list) => {
      setBranches(list);
      setBranchId((current) => current || list[0]?.id || '');
    }).catch(() => setBranches([]));
  }, [tenant.id]);

  const handleConfirm = async () => {
    if (!branchId) {
      setError('اختر الفرع المستلم.');
      return;
    }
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
        branchId,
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
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-2 sm:p-4">
      <div className="my-2 w-full max-w-lg rounded-2xl bg-white p-4 shadow-xl sm:p-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold">تفريغ الشحنة {candidate.shipment_number}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
        </div>
        <ErrorBanner message={error} />
        <div className="mt-3">
          <Field label="الفرع المستلم للمرتجع *">
            <select value={branchId} onChange={(event) => setBranchId(event.target.value)}>
              <option value="">اختر الفرع...</option>
              {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-3 max-h-64 overflow-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-right text-[11px]">
            <thead className="sticky top-0 bg-slate-50 text-slate-600">
              <tr><th className="px-2 py-1.5">المنتج</th><th className="px-2 py-1.5">المتاح</th><th className="px-2 py-1.5">الكمية المرتجعة</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.length === 0 ? (
                <tr><td colSpan={3} className="px-2 py-4 text-center text-slate-500">لا توجد منتجات لهذا العميل.</td></tr>
              ) : products.map((product) => (
                <tr key={product.id}>
                  <td className="px-2 py-1.5">{product.code} — {product.name}</td>
                  <td className="px-2 py-1.5 font-mono-tabular">{product.branch_quantity ?? product.stock_quantity}</td>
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
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
          <button type="button" disabled={busy} onClick={() => void handleConfirm()} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
            {busy ? 'جارٍ التنفيذ...' : 'تأكيد التفريغ للمخزن'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stocktaking
// ---------------------------------------------------------------------------
export function StorageStocktakePage() {
  const {tenant} = useTenantWorkspace();
  const [rows, setRows] = useState<readonly StorageStocktakeRecord[]>([]);
  const [clients, setClients] = useState<readonly StorageClient[]>([]);
  const [branches, setBranches] = useState<readonly BranchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({branchId: '', clientId: '', date: new Date().toISOString().slice(0, 10), notes: ''});
  const [saving, setSaving] = useState(false);
  const [active, setActive] = useState<StorageStocktakeRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, cl, br] = await Promise.all([
        listStorageStocktakes(tenant.id),
        listStorageEnabledClients(tenant.id),
        listBranches(tenant.id),
      ]);
      setRows(list);
      setClients(cl);
      setBranches(br);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل مستندات الجرد.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.branchId) {
      setError('اختر الفرع.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const doc = await createStorageStocktake(tenant.id, {
        branchId: form.branchId,
        clientId: form.clientId || null,
        documentDate: form.date,
        notes: form.notes,
      });
      setShowForm(false);
      await load();
      setActive(doc);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الجرد.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">جرد المخزن</h1>
          <p className="mt-1 text-sm text-slate-600">يحسب الفرق بين رصيد النظام والكمية الفعلية ويولّد تسوية جردية عند الاعتماد.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({branchId: branches[0]?.id ?? '', clientId: '', date: new Date().toISOString().slice(0, 10), notes: ''});
            setShowForm(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white"
        >
          <ClipboardCheck className="h-4 w-4" /> جرد جديد
        </button>
      </header>
      <ErrorBanner message={error} />

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table data-responsive-table="true" className="min-w-full divide-y divide-slate-200 text-right text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3">الكود</th>
              <th className="px-4 py-3">التاريخ</th>
              <th className="px-4 py-3">الفرع</th>
              <th className="px-4 py-3">العميل</th>
              <th className="px-4 py-3">الحالة</th>
              <th className="px-4 py-3">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">جارٍ التحميل...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">لا توجد مستندات جرد.</td></tr>
            ) : rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50/70">
                <td data-label="الكود" className="px-4 py-3 font-mono-tabular font-semibold">{row.code}</td>
                <td data-label="التاريخ" className="px-4 py-3">{row.document_date}</td>
                <td data-label="الفرع" className="px-4 py-3">{row.branch_name ?? '—'}</td>
                <td data-label="العميل" className="px-4 py-3">{row.client_name ?? 'كل العملاء'}</td>
                <td data-label="الحالة" className="px-4 py-3">
                  <StatusBadge tone={documentStatusTone(row.status)}>
                    {STORAGE_DOCUMENT_STATUS_LABELS[row.status]}
                  </StatusBadge>
                </td>
                <td data-label="إجراء" className="px-4 py-3">
                  <button type="button" onClick={() => setActive(row)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold">فتح</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showForm ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center">
          <form onSubmit={(event) => void handleCreate(event)} className="my-3 w-full max-w-md rounded-2xl bg-white p-4 shadow-xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold">جرد مخزن جديد</h2>
              <button type="button" onClick={() => setShowForm(false)} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="الفرع *">
                <select value={form.branchId} onChange={(event) => setForm((prev) => ({...prev, branchId: event.target.value}))} required>
                  <option value="">اختر الفرع...</option>
                  {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </Field>
              <Field label="العميل (اختياري)">
                <select value={form.clientId} onChange={(event) => setForm((prev) => ({...prev, clientId: event.target.value}))}>
                  <option value="">كل عملاء التخزين</option>
                  {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
                </select>
              </Field>
              <Field label="التاريخ">
                <input type="date" value={form.date} onChange={(event) => setForm((prev) => ({...prev, date: event.target.value}))} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="ملاحظات">
                  <textarea rows={2} value={form.notes} onChange={(event) => setForm((prev) => ({...prev, notes: event.target.value}))} />
                </Field>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setShowForm(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">إلغاء</button>
              <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
                {saving ? 'جارٍ الإنشاء...' : 'إنشاء المسودة'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {active ? (
        <StocktakePanel
          stocktake={active}
          onClose={() => setActive(null)}
          onChanged={async () => {
            await load();
            setActive(null);
          }}
        />
      ) : null}
    </div>
  );
}

function StocktakePanel({
  stocktake,
  onClose,
  onChanged,
}: {
  readonly stocktake: StorageStocktakeRecord;
  readonly onClose: () => void;
  readonly onChanged: () => Promise<void>;
}) {
  const {tenant} = useTenantWorkspace();
  const [items, setItems] = useState<readonly StorageStocktakeItemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanValue, setScanValue] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await getStorageStocktakeItems(tenant.id, stocktake.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل أصناف الجرد.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, stocktake.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveCount = async (item: StorageStocktakeItemRecord, actual: number) => {
    setItems((prev) => prev.map((row) => (row.product_id === item.product_id
      ? {...row, actual_quantity: actual, difference: actual - row.book_quantity, counted: true}
      : row)));
    try {
      await updateStorageStocktakeItem(tenant.id, stocktake.id, item.product_id, actual);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ كمية الجرد.');
    }
  };

  const handleScan = (raw: string) => {
    const value = raw.trim().toLowerCase();
    if (!value) return;
    const found = items.find((row) =>
      (row.product_barcode ?? '').toLowerCase() === value || row.product_code.toLowerCase() === value,
    );
    if (!found) {
      setScanMessage(`لا يوجد صنف بالباركود ${raw}.`);
      return;
    }
    setScanMessage(null);
    const next = Number(found.actual_quantity ?? 0) + 1;
    void saveCount(found, next);
    setScanValue('');
  };

  const approve = async () => {
    if (!window.confirm('اعتماد الجرد وتوليد حركات التسوية؟')) return;
    setBusy(true);
    setError(null);
    try {
      await approveStorageStocktake(tenant.id, stocktake.id);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر اعتماد الجرد.');
    } finally {
      setBusy(false);
    }
  };

  const totals = useMemo(() => {
    const counted = items.filter((item) => item.counted).length;
    const shortage = items.reduce((sum, item) => sum + Math.min(0, item.difference), 0);
    const extra = items.reduce((sum, item) => sum + Math.max(0, item.difference), 0);
    return {counted, shortage, extra};
  }, [items]);

  const printReport = () => {
    const rows = items.map((item, index) => `
      <tr><td>${index + 1}</td><td>${escapeText(item.product_code)}</td><td>${escapeText(item.product_name)}</td><td>${item.book_quantity}</td><td>${item.counted ? item.actual_quantity : '—'}</td><td>${item.counted ? item.difference : '—'}</td></tr>
    `).join('');
    openPrintWindow(
      `جرد ${stocktake.code}`,
      `<h1>تقرير جرد المخزن — ${escapeText(stocktake.code)}</h1>
       <div class="meta"><div>الفرع: ${escapeText(stocktake.branch_name ?? '—')}</div><div>التاريخ: ${stocktake.document_date}</div><div>العميل: ${escapeText(stocktake.client_name ?? 'كل العملاء')}</div><div>الحالة: ${STORAGE_DOCUMENT_STATUS_LABELS[stocktake.status]}</div></div>
       <table><thead><tr><th>#</th><th>الكود</th><th>المنتج</th><th>الرصيد الدفتري</th><th>الكمية الفعلية</th><th>الفرق</th></tr></thead><tbody>${rows}</tbody></table>
       <p>عجز إجمالي: ${Math.abs(totals.shortage).toFixed(2)} · زيادة إجمالية: ${totals.extra.toFixed(2)}</p>
       <div class="sign"><span>أمين المخزن: ..................</span><span>المعتمد: ..................</span></div>`,
      'a4',
    );
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-2 sm:p-4">
      <div className="my-2 w-full max-w-4xl rounded-2xl bg-white p-3 shadow-xl sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <p className="font-mono-tabular text-sm font-bold">{stocktake.code}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {stocktake.branch_name ?? '—'} · {stocktake.client_name ?? 'كل العملاء'} · {stocktake.document_date}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={printReport} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold">
              <Printer className="h-3.5 w-3.5" /> طباعة
            </button>
            <button type="button" onClick={onClose} aria-label="إغلاق" className="rounded p-1 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
          </div>
        </div>
        <ErrorBanner message={error} />

        {stocktake.status === 'draft' ? (
          <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="min-w-[180px] flex-1">
              <label className="block text-[11px] font-semibold text-slate-600">عد بالباركود (كل مسح يزيد الكمية الفعلية 1)</label>
              <input
                value={scanValue}
                onChange={(event) => setScanValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    handleScan(scanValue);
                  }
                }}
                placeholder="امسح الباركود ثم Enter"
                className="mt-1 w-full"
              />
            </div>
            <button type="button" onClick={() => setScanOpen(true)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold">السكانر</button>
          </div>
        ) : null}
        {scanMessage ? <p className="mt-2 rounded bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">{scanMessage}</p> : null}
        <BarcodeScanDialog open={scanOpen} onClose={() => setScanOpen(false)} onDetected={handleScan} title="مسح باركود المنتج" />

        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-right text-[11px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-2 py-2">الكود</th>
                <th className="px-2 py-2">المنتج</th>
                <th className="px-2 py-2">الرصيد الدفتري</th>
                <th className="px-2 py-2">الكمية الفعلية</th>
                <th className="px-2 py-2">الفرق (عجز / زيادة)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={5} className="px-2 py-4 text-center text-slate-500">جارٍ التحميل...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={5} className="px-2 py-4 text-center text-slate-500">لا توجد أصناف في هذا الفرع.</td></tr>
              ) : items.map((item) => {
                const diff = item.counted ? item.actual_quantity - item.book_quantity : 0;
                return (
                  <tr key={item.id}>
                    <td className="px-2 py-2 font-mono-tabular">{item.product_code}</td>
                    <td className="px-2 py-2">{item.product_name}</td>
                    <td className="px-2 py-2 font-mono-tabular">{item.book_quantity}</td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        min="0"
                        step="0.001"
                        disabled={stocktake.status !== 'draft'}
                        defaultValue={item.actual_quantity}
                        key={`${item.product_id}-${item.actual_quantity}`}
                        onBlur={(event) => {
                          const value = Number(event.target.value);
                          if (Number.isFinite(value) && value >= 0) void saveCount(item, value);
                        }}
                        className="w-20"
                      />
                    </td>
                    <td className={`px-2 py-2 font-mono-tabular font-bold ${diff < 0 ? 'text-red-700' : diff > 0 ? 'text-emerald-700' : 'text-slate-500'}`}>
                      {item.counted ? (diff > 0 ? `+${diff}` : diff) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-600">
          <span>تم عدّ {totals.counted} من {items.length} · عجز {Math.abs(totals.shortage).toFixed(2)} · زيادة {totals.extra.toFixed(2)}</span>
          {stocktake.status === 'draft' ? (
            <button type="button" disabled={busy || totals.counted === 0} onClick={() => void approve()} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
              {busy ? 'جارٍ الاعتماد...' : 'اعتماد الجرد وتوليد التسوية'}
            </button>
          ) : (
            <StatusBadge tone={documentStatusTone(stocktake.status)}>{STORAGE_DOCUMENT_STATUS_LABELS[stocktake.status]}</StatusBadge>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pickup requests (company side)
// ---------------------------------------------------------------------------
export function StoragePickupRequestsPage() {
  const {tenant} = useTenantWorkspace();
  const [rows, setRows] = useState<readonly StoragePickupRequestRecord[]>([]);
  const [couriers, setCouriers] = useState<readonly CourierRecord[]>([]);
  const [branches, setBranches] = useState<readonly BranchRecord[]>([]);
  const [branchId, setBranchId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<StoragePickupRequestRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [requests, courierRows, branchRows] = await Promise.all([
        listStoragePickupRequests(tenant.id),
        listCouriers(tenant.id).catch(() => []),
        listBranches(tenant.id).catch(() => []),
      ]);
      setRows(requests);
      setCouriers(courierRows);
      setBranches(branchRows);
      setBranchId((current) => current || branchRows[0]?.id || '');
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
      if (status === 'received') {
        if (!branchId) {
          setError('اختر الفرع الذي سيُستلم فيه الطلب.');
          return;
        }
        await receiveStoragePickupAsReceipt(tenant.id, row.id, branchId);
      } else {
        await updateStoragePickupStatus(tenant.id, row.id, status, courierId);
      }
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
          <p className="mt-1 text-sm text-slate-600">طلبات العملاء لالتقاط منتجاتهم. عند الاستلام يُنشأ إذن استلام معتمد بنفس الأصناف.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={branchId} onChange={(event) => setBranchId(event.target.value)} className="w-auto min-w-36" aria-label="فرع الاستلام">
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
            <RefreshCw className="h-4 w-4" /> تحديث
          </button>
        </div>
      </header>
      <ErrorBanner message={error} />
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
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
            ) : rows.map((row) => (
              <tr key={row.id}>
                <td data-label="الكود" className="px-4 py-3 font-mono-tabular font-semibold">{row.code}</td>
                <td data-label="العميل" className="px-4 py-3">{row.client_name ?? '—'}</td>
                <td data-label="التاريخ" className="px-4 py-3">{row.requested_date}</td>
                <td data-label="المنتجات" className="px-4 py-3">{row.item_count ?? 0}</td>
                <td data-label="المندوب" className="px-4 py-3">
                  <select
                    value={row.assigned_courier_id ?? ''}
                    onChange={(event) => void changeStatus(row, 'assigned', event.target.value)}
                    className="w-auto max-w-36 text-[11px]"
                    disabled={row.status === 'received' || row.status === 'cancelled'}
                  >
                    <option value="">بدون مندوب</option>
                    {couriers.map((courier) => <option key={courier.id} value={courier.id}>{courier.name}</option>)}
                  </select>
                </td>
                <td data-label="الحالة" className="px-4 py-3">
                  <StatusBadge tone={pickupStatusTone(row.status)}>
                    {STORAGE_PICKUP_STATUS_LABELS[row.status]}
                  </StatusBadge>
                </td>
                <td data-label="إجراء" className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    <button type="button" onClick={() => setDetail(row)} className="rounded border border-slate-200 px-2 py-1 text-[11px]">عرض</button>
                    {row.status === 'assigned' ? (
                      <button type="button" onClick={() => void changeStatus(row, 'picked_up')} className="rounded bg-indigo-700 px-2 py-1 text-[11px] font-bold text-white">تم الالتقاط</button>
                    ) : null}
                    {row.status === 'picked_up' || row.status === 'assigned' ? (
                      <button type="button" onClick={() => void changeStatus(row, 'received')} className="rounded bg-emerald-700 px-2 py-1 text-[11px] font-bold text-white">إنشاء إذن استلام</button>
                    ) : null}
                    {row.status !== 'received' && row.status !== 'cancelled' ? (
                      <button type="button" onClick={() => void changeStatus(row, 'cancelled')} className="rounded border border-red-200 px-2 py-1 text-[11px] text-red-700">إلغاء</button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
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
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-right text-[11px]">
            <thead className="bg-slate-50 text-slate-600">
              <tr><th className="px-2 py-1.5">المنتج</th><th className="px-2 py-1.5">الكمية</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={2} className="px-2 py-3 text-center text-slate-500">جارٍ التحميل...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={2} className="px-2 py-3 text-center text-slate-500">لا يوجد منتجات.</td></tr>
              ) : items.map((item) => (
                <tr key={item.id}>
                  <td className="px-2 py-1.5">{item.product_code} — {item.product_name}</td>
                  <td className="px-2 py-1.5 font-mono-tabular">{item.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Client portal: products and pickup request (multi-line builder)
// ---------------------------------------------------------------------------
export function ClientStoragePickupPage() {
  const {tenant, boundClientId} = useTenantWorkspace();
  const [products, setProducts] = useState<readonly StorageProductRecord[]>([]);
  const [requests, setRequests] = useState<readonly StoragePickupRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<readonly {productId: string; quantity: string}[]>([{productId: '', quantity: '1'}]);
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
    const totalByProduct = new Map<string, number>();
    for (const line of lines) {
      const qty = Number(line.quantity || 0);
      if (!line.productId || qty <= 0) continue;
      totalByProduct.set(line.productId, (totalByProduct.get(line.productId) ?? 0) + qty);
    }
    if (totalByProduct.size === 0) {
      setError('أضف منتجًا واحدًا على الأقل بكمية أكبر من صفر.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createStoragePickupRequest(
        tenant.id,
        Array.from(totalByProduct.entries()).map(([productId, quantity]) => ({productId, quantity})),
        notes,
      );
      setOpen(false);
      setLines([{productId: '', quantity: '1'}]);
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

      <ErrorBanner message={error} />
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
                <p className="font-mono-tabular text-[11px] text-slate-500">{product.code} · {product.barcode ?? '—'}</p>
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
          <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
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
          <div className="my-3 w-full max-w-lg rounded-2xl bg-white p-4 shadow-xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold">طلب التقاط منتجات</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق"><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <ErrorBanner message={error} />
            <div className="mt-3 space-y-2">
              {lines.map((line, index) => (
                <div key={index} className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <label className="block text-[11px] font-semibold text-slate-600">المنتج</label>
                    <select
                      value={line.productId}
                      onChange={(event) => setLines((prev) => prev.map((row, i) => (i === index ? {...row, productId: event.target.value} : row)))}
                      className="mt-1 w-full"
                    >
                      <option value="">اختر المنتج...</option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>{product.code} — {product.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="w-24 shrink-0">
                    <label className="block text-[11px] font-semibold text-slate-600">الكمية</label>
                    <input
                      type="number"
                      min="0"
                      step="0.001"
                      value={line.quantity}
                      onChange={(event) => setLines((prev) => prev.map((row, i) => (i === index ? {...row, quantity: event.target.value} : row)))}
                      className="mt-1 w-full"
                    />
                  </div>
                  <button
                    type="button"
                    aria-label="حذف السطر"
                    disabled={lines.length === 1}
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                    className="mb-0.5 rounded border border-red-200 p-2 text-red-700 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, {productId: '', quantity: '1'}])}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--tenant-brand)]"
              >
                + إضافة منتج
              </button>
            </div>
            <div className="mt-3">
              <Field label="ملاحظات">
                <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
              </Field>
            </div>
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
