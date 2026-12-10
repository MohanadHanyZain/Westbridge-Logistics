import {useCallback, useEffect, useMemo, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {buildTenantBasePath} from '@/config/brand';
import {ActionMenu} from '@/components/ui/ActionMenu';
import {BarcodeScanDialog} from '@/components/ui/BarcodeScanDialog';
import {LoadingState} from '@/components/ui/LoadingState';
import {listGovernorates, listRegions} from '@/features/definitions/definitionsService';
import {ShipmentTrackingDialog} from '@/features/shipments/ShipmentTrackingDialog';
import {cancelClientShipment, listShipments} from '@/features/shipments/shipmentsService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {WaybillPrintModal} from '@/features/reports/WaybillPrintModal';
import {formatDateTime} from '@/lib/formatters';
import type {GovernorateRecord, RegionRecord} from '@/types/definitions';
import {
  SHIPMENT_STATUS_LABELS,
  type ShipmentListItem,
  type ShipmentOperationalStatus,
} from '@/types/shipments';
import type {PrintableWaybillItem} from '@/types/reports';
import {
  Barcode,
  ChevronLeft,
  Copy,
  Edit3,
  Eye,
  PackagePlus,
  Printer,
  Search,
  Share2,
  XCircle,
} from 'lucide-react';

export type ClientShipmentsMode = 'list' | 'track' | 'search';

const MODE_TITLE: Record<ClientShipmentsMode, {title: string; subtitle: string}> = {
  list: {title: 'شحناتي', subtitle: 'كل شحنات حسابك مع حالتها وتاريخها وإمكانية التتبع والطباعة.'},
  track: {title: 'تتبع شحنة', subtitle: 'امسح باركود الشحنة بالكاميرا أو أدخل رقمها لعرض كل حالاتها.'},
  search: {title: 'البحث والاستعلام', subtitle: 'ابحث في شحناتك حسب المنطقة والتاريخ والحالة.'},
};

export function ClientPortalShipmentsPage({mode = 'list'}: {readonly mode?: ClientShipmentsMode}) {
  const {tenant, boundClientId, can} = useTenantWorkspace();
  const navigate = useNavigate();
  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  const [items, setItems] = useState<readonly ShipmentListItem[]>([]);
  const [governorates, setGovernorates] = useState<readonly GovernorateRecord[]>([]);
  const [regions, setRegions] = useState<readonly RegionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ShipmentOperationalStatus | ''>('');
  const [govId, setGovId] = useState('');
  const [regId, setRegId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [trackingId, setTrackingId] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [trackQuery, setTrackQuery] = useState('');
  const [printItem, setPrintItem] = useState<ShipmentListItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!boundClientId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const rows = await listShipments(tenant.id, {
        clientId: boundClientId,
        search: search.trim(),
        status,
        destinationGovId: govId,
        destinationRegionId: regId,
        dateFrom,
        dateTo,
      });
      setItems(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل الشحنات.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, boundClientId, search, status, govId, regId, dateFrom, dateTo]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void Promise.all([listGovernorates(tenant.id), listRegions(tenant.id)])
      .then(([gov, reg]) => {
        setGovernorates(gov);
        setRegions(reg);
      })
      .catch(() => undefined);
  }, [tenant.id]);

  const filteredRegions = useMemo(
    () => (govId ? regions.filter((region) => region.governorate_id === govId) : regions),
    [regions, govId],
  );

  const trackingUrlFor = (shipment: ShipmentListItem) =>
    shipment.tracking_token
      ? `${window.location.origin}/c/${tenant.slug}/track/${shipment.tracking_token}`
      : '';

  const share = async (shipment: ShipmentListItem) => {
    const url = trackingUrlFor(shipment);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(shipment.id);
      window.setTimeout(() => setCopiedId((current) => (current === shipment.id ? null : current)), 1600);
    } catch {
      // ignore
    }
  };

  const handleCancel = async (shipment: ShipmentListItem) => {
    if (!window.confirm(`تأكيد إلغاء الشحنة ${shipment.shipment_number}؟ لا يمكن التراجع بعد الإلغاء.`)) return;
    setCancellingId(shipment.id);
    setError(null);
    try {
      await cancelClientShipment(tenant.id, shipment.id, 'إلغاء من بوابة التاجر قبل الالتقاط');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إلغاء الشحنة.');
    } finally {
      setCancellingId(null);
    }
  };

  const findAndOpen = async (value: string) => {
    const term = value.trim();
    if (!term) return;
    setError(null);
    try {
      const rows = await listShipments(tenant.id, {clientId: boundClientId ?? undefined, search: term});
      const exact =
        rows.find((row) => row.barcode_token.toLowerCase() === term.toLowerCase()) ??
        rows.find((row) => row.shipment_number.toLowerCase() === term.toLowerCase()) ??
        rows[0];
      if (!exact) {
        setError('لم يتم العثور على شحنة بهذا الرقم داخل حسابك.');
        return;
      }
      setTrackingId(exact.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر البحث عن الشحنة.');
    }
  };

  const printableItem: PrintableWaybillItem | null = printItem
    ? {
        id: printItem.id,
        shipment_number: printItem.shipment_number,
        barcode_token: printItem.barcode_token,
        pickup_date: printItem.pickup_date,
        sender_name: printItem.sender_name ?? '—',
        sender_mobile: printItem.sender_mobile ?? null,
        sender_geo_label: printItem.sender_geo_label ?? null,
        client_name: printItem.client_name ?? 'حسابي',
        recipient_name: printItem.recipient_name ?? '—',
        recipient_mobile: printItem.recipient_mobile ?? '—',
        recipient_address: printItem.recipient_address ?? '—',
        destination_gov_name: printItem.recipient_geo_label ?? '—',
        destination_reg_name: '',
        service_name: printItem.service_name ?? '—',
        shipment_type_code: printItem.shipment_type_code,
        payment_term_code: printItem.payment_term_code,
        chargeable_weight_kg: Number(printItem.chargeable_weight_kg),
        pieces_count: printItem.pieces_count,
        recipient_collect_amount: Number(printItem.recipient_collect_amount),
        total_shipping_fee: Number(printItem.total_shipping_fee),
        allow_package_opening: printItem.allow_package_opening,
        package_description: printItem.package_description,
        notes: printItem.notes,
        external_reference: printItem.external_reference,
      }
    : null;

  const meta = MODE_TITLE[mode];

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-400">الشحنات</p>
          <h1 className="mt-1 text-xl font-extrabold text-slate-900 sm:text-2xl">{meta.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{meta.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScanOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Barcode className="h-4 w-4" />
            مسح باركود
          </button>
          {can('shipments.create') ? (
            <Link
              to={`${basePath}/shipments/new`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--tenant-brand)] px-3.5 py-2 text-xs font-bold text-white hover:brightness-95"
            >
              <PackagePlus className="h-4 w-4" />
              إضافة شحنة جديدة
            </Link>
          ) : null}
        </div>
      </section>

      {mode === 'track' ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <label className="block text-xs font-semibold text-slate-700">رقم الشحنة أو الباركود</label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Barcode className="pointer-events-none absolute end-3 top-3 h-4 w-4 text-slate-400" />
              <input
                value={trackQuery}
                onChange={(event) => setTrackQuery(event.target.value)}
                placeholder="SHP-0001234"
                className="w-full pe-9"
                autoFocus
              />
            </div>
            <button
              type="button"
              onClick={() => void findAndOpen(trackQuery)}
              className="rounded-lg bg-[var(--tenant-brand)] px-5 py-2.5 text-sm font-bold text-white hover:brightness-95"
            >
              تتبع الشحنة
            </button>
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Barcode className="h-4 w-4" />
              الكاميرا
            </button>
          </div>
          <p className="mt-2 text-[11.5px] text-slate-500">
            يمكنك أيضاً فتح الشحنة من القائمة أدناه والضغط على زر التتبع أو التحديد من البحث.
          </p>
        </section>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute end-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="بحث بالمرسل إليه أو الكود..."
              aria-label="بحث في الشحنات"
              className="w-full pe-9"
            />
          </div>
          <select value={status} onChange={(event) => setStatus(event.target.value as ShipmentOperationalStatus | '')} aria-label="الحالة">
            <option value="">كل الحالات</option>
            {Object.entries(SHIPMENT_STATUS_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
          <select
            value={govId}
            onChange={(event) => {
              setGovId(event.target.value);
              setRegId('');
            }}
            aria-label="المحافظة"
          >
            <option value="">كل المحافظات</option>
            {governorates.map((gov) => (
              <option key={gov.id} value={gov.id}>{gov.name}</option>
            ))}
          </select>
          <select value={regId} onChange={(event) => setRegId(event.target.value)} aria-label="المنطقة">
            <option value="">كل المناطق</option>
            {filteredRegions.map((region) => (
              <option key={region.id} value={region.id}>{region.name}</option>
            ))}
          </select>
          <div className="flex items-center gap-1.5">
            <label className="min-w-0 flex-1 text-[10px] font-semibold text-slate-500">
              من تاريخ
              <input lang="ar-EG" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} aria-label="من تاريخ" className="mt-0.5 w-full min-w-0" />
            </label>
            <label className="min-w-0 flex-1 text-[10px] font-semibold text-slate-500">
              إلى تاريخ
              <input lang="ar-EG" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} aria-label="إلى تاريخ" className="mt-0.5 w-full min-w-0" />
            </label>
          </div>
        </div>
        {error ? <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p> : null}
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-bold text-slate-900">إجمالي عدد الشحنات</h2>
          <span className="font-mono-tabular text-sm font-extrabold text-[var(--tenant-brand)]">
            {loading ? '—' : items.length.toLocaleString('en-US')}
          </span>
        </div>

        <div className="grid gap-2.5 p-3 min-[641px]:hidden">
          {loading ? (
            Array.from({length: 3}).map((_, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
                <div className="mt-3 h-3 w-full animate-pulse rounded bg-slate-100" />
                <div className="mt-2 h-3 w-4/5 animate-pulse rounded bg-slate-100" />
              </div>
            ))
          ) : items.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
              لا توجد شحنات مطابقة. جرّب مسح الباركود أو إضافة شحنة جديدة.
            </p>
          ) : (
            items.map((shipment) => (
              <article key={shipment.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setTrackingId(shipment.id)}
                      className="font-mono-tabular text-sm font-bold text-slate-900 hover:text-[var(--tenant-brand)]"
                    >
                      {shipment.shipment_number}
                    </button>
                    <p className="mt-1 font-mono-tabular text-[11px] text-slate-400">{shipment.barcode_token}</p>
                  </div>
                  <span className="whitespace-nowrap text-xs font-semibold text-slate-700">
                    {SHIPMENT_STATUS_LABELS[shipment.operational_status]}
                  </span>
                </div>
                <dl className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">المرسل إليه</dt>
                    <dd className="text-left text-slate-900">
                      {shipment.recipient_name ?? '—'}
                      <span className="mt-0.5 block font-mono-tabular text-[11px] text-slate-500" dir="ltr">
                        {shipment.recipient_mobile ?? '—'}
                      </span>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="shrink-0 text-slate-500">المحافظة / المنطقة</dt>
                    <dd className="text-left text-slate-900">
                      {shipment.recipient_geo_label
                        || [shipment.recipient_governorate_name, shipment.recipient_region_name].filter(Boolean).join(' · ')
                        || '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">التاريخ</dt>
                    <dd className="text-left font-mono-tabular text-slate-500">{formatDateTime(shipment.created_at)}</dd>
                  </div>
                </dl>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTrackingId(shipment.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Eye className="h-3 w-3" />
                    تتبع
                  </button>
                  <button
                    type="button"
                    onClick={() => void share(shipment)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Share2 className="h-3 w-3" />
                    {copiedId === shipment.id ? 'تم النسخ' : 'مشاركة'}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`${basePath}/shipments/${shipment.id}`)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    التفاصيل
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
        <div className="hidden overflow-x-auto min-[641px]:block">
          <table data-responsive-table="true" className="shipments-table min-w-full divide-y divide-slate-200 text-right text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">رقم الشحنة</th>
                <th className="px-4 py-3 font-semibold">المرسل إليه</th>
                <th className="px-4 py-3 font-semibold">المحافظة / المنطقة</th>
                <th className="px-4 py-3 font-semibold">الحالة</th>
                <th className="px-4 py-3 font-semibold">التاريخ</th>
                <th className="px-4 py-3 font-semibold">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-8"><LoadingState label="جارٍ تحميل الشحنات" /></td></tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    لا توجد شحنات مطابقة. جرّب مسح الباركود أو إضافة شحنة جديدة.
                  </td>
                </tr>
              ) : (
                items.map((shipment) => (
                  <tr key={shipment.id} className="hover:bg-slate-50/70">
                    <td data-label="رقم الشحنة" className="px-4 py-3 align-top">
                      <button
                        type="button"
                        onClick={() => setTrackingId(shipment.id)}
                        className="font-mono-tabular font-bold text-slate-900 hover:text-[var(--tenant-brand)]"
                      >
                        {shipment.shipment_number}
                      </button>
                      <p className="mt-0.5 font-mono-tabular text-[10.5px] text-slate-400">{shipment.barcode_token}</p>
                    </td>
                    <td data-label="المرسل إليه" className="px-4 py-3 align-top">
                      <p className="font-semibold text-slate-900">{shipment.recipient_name ?? '—'}</p>
                      <p className="font-mono-tabular text-[10.5px] text-slate-500" dir="ltr">{shipment.recipient_mobile ?? '—'}</p>
                    </td>
                    <td data-label="المحافظة / المنطقة" className="px-4 py-3 align-top text-slate-700">
                      {shipment.recipient_geo_label 
                        || [shipment.recipient_governorate_name, shipment.recipient_region_name].filter(Boolean).join(' · ')
                        || '—'}
                    </td>
                    <td data-label="الحالة" className="px-4 py-3 align-top font-semibold text-slate-800">
                      {SHIPMENT_STATUS_LABELS[shipment.operational_status]}
                    </td>
                    <td data-label="التاريخ" className="px-4 py-3 align-top font-mono-tabular text-slate-500 whitespace-nowrap">
                      {formatDateTime(shipment.created_at)}
                    </td>
                    <td data-label="إجراء" className="px-4 py-3 align-top">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setTrackingId(shipment.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="h-3 w-3" />
                          تتبع
                        </button>
                        <ActionMenu
                          label="خيارات الشحنة"
                          triggerContent={<span className="text-[13px] leading-none">•••</span>}
                          items={[
                            {
                              key: 'share',
                              label: copiedId === shipment.id ? 'تم نسخ الرابط' : 'مشاركة',
                              icon: <Share2 className="h-3.5 w-3.5" />,
                              onSelect: () => void share(shipment),
                            },
                            {
                              key: 'print',
                              label: 'طباعة',
                              icon: <Printer className="h-3.5 w-3.5" />,
                              onSelect: () => setPrintItem(shipment),
                            },
                            {
                              key: 'details',
                              label: shipment.operational_status === 'created' ? 'تعديل الشحنة' : 'عرض التفاصيل',
                              icon: <Edit3 className="h-3.5 w-3.5" />,
                              onSelect: () => navigate(`${basePath}/shipments/${shipment.id}`),
                            },
                            ...(shipment.operational_status === 'created'
                              ? [
                                  {
                                    key: 'cancel',
                                    label: cancellingId === shipment.id ? 'جارٍ الإلغاء...' : 'إلغاء الشحنة',
                                    icon: <XCircle className="h-3.5 w-3.5" />,
                                    tone: 'danger' as const,
                                    disabled: cancellingId === shipment.id,
                                    onSelect: () => void handleCancel(shipment),
                                  },
                                ]
                              : []),
                            {
                              key: 'copy',
                              label: 'نسخ رابط التتبع',
                              icon: <Copy className="h-3.5 w-3.5" />,
                              onSelect: () => void share(shipment),
                            },
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex items-center justify-between text-[11.5px] text-slate-500">
        <span>تُعرض شحنات حسابك فقط.</span>
        <Link to={`${basePath}/portal/search`} className="inline-flex items-center gap-1 font-semibold text-[var(--tenant-brand)] hover:underline">
          البحث والاستعلام
          <ChevronLeft className="h-3.5 w-3.5" />
        </Link>
      </div>

      <BarcodeScanDialog open={scanOpen} onClose={() => setScanOpen(false)} onDetected={(value) => void findAndOpen(value)} />

      <ShipmentTrackingDialog open={Boolean(trackingId)} shipmentId={trackingId} onClose={() => setTrackingId(null)} />

      {printableItem ? (
        <WaybillPrintModal
          open
          tenantId={tenant.id}
          tenantName={tenant.name}
          tenantCode={tenant.code}
          items={[printableItem]}
          onClose={() => setPrintItem(null)}
        />
      ) : null}
    </div>
  );
}
