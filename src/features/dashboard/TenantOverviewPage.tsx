import {useEffect, useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {buildTenantBasePath} from '@/config/brand';
import {ClientPortalDashboardPage} from '@/features/clients/ClientPortalDashboardPage';
import {listClients} from '@/features/clients/clientsService';
import {getClientsSettlementOverview, getCourierCustodyOverview} from '@/features/finance/financeService';
import {listPickupLists} from '@/features/operations/operationsService';
import {listClientRequests, listSupportTickets} from '@/features/support/supportService';
import {fetchShipmentDashboardCounts, listShipments} from '@/features/shipments/shipmentsService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {AccountSubjectType} from '@/types/common';
import {translateUi, useLocale} from '@/lib/i18n';
import {
  SHIPMENT_STATUS_LABELS,
  type ShipmentDashboardCounts,
  type ShipmentListItem,
  type ShipmentOperationalStatus,
} from '@/types/shipments';
import {
  ArrowLeft,
  Banknote,
  ChevronDown,
  ClipboardList,
  MessagesSquare,
  PackageCheck,
  RotateCcw,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import {Skeleton} from '@/components/ui/Skeleton';
import {DistributionDonut, type DonutSlice} from '@/components/ui/DistributionDonut';
import {ShipmentStatusBadge} from '@/components/ui/StatusBadge';

const SLICE_COLORS = {
  pickup: 'var(--donut-pickup)',
  warehouse: 'var(--donut-warehouse)',
  outForDelivery: 'var(--donut-out)',
  delivered: 'var(--donut-delivered)',
  returns: 'var(--donut-returns)',
  other: 'var(--donut-other)',
} as const;

const SLICE_STATUSES: Record<string, readonly ShipmentOperationalStatus[]> = {
  pickup: ['created', 'pickup_scheduled', 'picked_up'],
  warehouse: ['in_warehouse', 'in_transit_branch', 'return_in_warehouse'],
  outForDelivery: ['out_for_delivery', 'rescheduled'],
  delivered: ['delivered', 'partially_delivered'],
  returns: ['delivery_failed', 'return_to_sender', 'out_for_return', 'returned'],
  other: ['cancelled'],
};

const PAGE_SIZE = 7;

type OverviewPeriod = 'all' | '7' | '30' | '90' | 'custom';

interface OpsCounts {
  readonly pendingClients: number | null;
  readonly pendingPickups: number | null;
  readonly openTickets: number | null;
  readonly settlementRequests: number | null;
  readonly returnRequests: number | null;
  readonly packagingRequests: number | null;
  readonly clientsCount: number | null;
  readonly clientsBalance: number | null;
  readonly clientsDue: number | null;
  readonly couriersCount: number | null;
  readonly couriersBalance: number | null;
  readonly couriersDue: number | null;
}

const EMPTY_COUNTS: OpsCounts = {
  pendingClients: null,
  pendingPickups: null,
  openTickets: null,
  settlementRequests: null,
  returnRequests: null,
  packagingRequests: null,
  clientsCount: null,
  clientsBalance: null,
  clientsDue: null,
  couriersCount: null,
  couriersBalance: null,
  couriersDue: null,
};

export function TenantOverviewPage() {
  const {membership} = useTenantWorkspace();
  if (membership.account_subject_type === AccountSubjectType.CLIENT) {
    return <ClientPortalDashboardPage />;
  }
  return <StaffTenantOverviewInner />;
}

function StaffTenantOverviewInner() {
  const {tenant} = useTenantWorkspace();
  const locale = useLocale();
  const t = (text: string) => translateUi(text, locale);
  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  const [shipmentCounts, setShipmentCounts] = useState<ShipmentDashboardCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [period, setPeriod] = useState<OverviewPeriod>('30');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const [activeSlice, setActiveSlice] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [shipments, setShipments] = useState<readonly ShipmentListItem[]>([]);
  const [shipmentsLoading, setShipmentsLoading] = useState(true);
  const [shipmentsError, setShipmentsError] = useState<string | null>(null);

  const [counts, setCounts] = useState<OpsCounts>(EMPTY_COUNTS);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDashboardError(null);

    const isoDate = (value: Date) => value.toISOString().slice(0, 10);
    let range: {from: string; to: string} | null = null;
    if (period === 'custom') {
      if (customFrom && customTo) range = {from: customFrom, to: customTo};
    } else if (period !== 'all') {
      const dateTo = new Date();
      const dateFrom = new Date();
      dateFrom.setDate(dateTo.getDate() - Number(period));
      range = {from: isoDate(dateFrom), to: isoDate(dateTo)};
    }

    if (period !== 'all' && !range) {
      setLoading(false);
      return;
    }

    const load = range
      ? fetchShipmentDashboardCounts(tenant.id, range.from, range.to)
      : fetchShipmentDashboardCounts(tenant.id);

    load
      .then((res) => {
        if (active) setShipmentCounts(res);
      })
      .catch((error: unknown) => {
        if (active) {
          setShipmentCounts(null);
          setDashboardError(error instanceof Error ? error.message : 'تعذر تحميل مؤشرات لوحة التحكم.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [tenant.id, period, customFrom, customTo]);

  // Shipment list used by the "إجمالي الشحنات" table and the donut filter.
  useEffect(() => {
    let active = true;
    setShipmentsLoading(true);
    setShipmentsError(null);
    void listShipments(tenant.id, {limit: 200})
      .then((rows) => {
        if (active) setShipments(rows);
      })
      .catch((error: unknown) => {
        if (active) {
          setShipments([]);
          setShipmentsError(error instanceof Error ? error.message : 'تعذر تحميل قائمة الشحنات.');
        }
      })
      .finally(() => {
        if (active) setShipmentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tenant.id]);

  // Approval, support and finance figures.
  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      listClients(tenant.id),
      listPickupLists(tenant.id),
      listSupportTickets(tenant.id),
      listClientRequests(tenant.id),
      getClientsSettlementOverview(tenant.id),
      getCourierCustodyOverview(tenant.id),
    ]).then((results) => {
      if (!active) return;
      const [clientsRes, pickupsRes, ticketsRes, requestsRes, clientFinanceRes, courierFinanceRes] = results;

      const clients = clientsRes.status === 'fulfilled' ? clientsRes.value : null;
      const pickups = pickupsRes.status === 'fulfilled' ? pickupsRes.value : null;
      const tickets = ticketsRes.status === 'fulfilled' ? ticketsRes.value : null;
      const requests = requestsRes.status === 'fulfilled' ? requestsRes.value : null;
      const clientFinance = clientFinanceRes.status === 'fulfilled' ? clientFinanceRes.value : null;
      const courierFinance = courierFinanceRes.status === 'fulfilled' ? courierFinanceRes.value : null;

      const activeRequest = (status: string) => status !== 'completed' && status !== 'cancelled';

      setCounts({
        pendingClients: clients ? clients.filter((row) => row.approval_status === 'pending_approval').length : null,
        pendingPickups: pickups ? pickups.filter((row) => row.status === 'draft').length : null,
        openTickets: tickets ? tickets.filter((row) => row.status !== 'closed').length : null,
        settlementRequests: requests
          ? requests.filter((row) => row.request_type === 'settlement' && activeRequest(row.status)).length
          : null,
        returnRequests: requests
          ? requests.filter((row) => row.request_type === 'return' && activeRequest(row.status)).length
          : null,
        packagingRequests: requests
          ? requests.filter((row) => row.request_type === 'packaging' && activeRequest(row.status)).length
          : null,
        clientsCount: clients ? clients.length : null,
        clientsBalance: clientFinance
          ? clientFinance.reduce((sum, row) => sum + Number(row.gross_cod_amount ?? 0), 0)
          : null,
        clientsDue: clientFinance
          ? clientFinance.reduce((sum, row) => sum + Number(row.ready_net_balance ?? 0), 0)
          : null,
        couriersCount: courierFinance ? courierFinance.length : null,
        couriersBalance: courierFinance
          ? courierFinance.reduce((sum, row) => sum + Number(row.uncollected_cash_amount ?? 0), 0)
          : null,
        couriersDue: courierFinance
          ? courierFinance.reduce((sum, row) => sum + Number(row.payable_commission_amount ?? 0), 0)
          : null,
      });
    });
    return () => {
      active = false;
    };
  }, [tenant.id]);

  const format = (value: number) => value.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-US');
  const formatMoney = (value: number | null) => (value === null ? '—' : `${format(Math.round(value))} ج.م`);
  const formatCount = (value: number | null) => (value === null ? '—' : format(value));

  const slices: DonutSlice[] = [
    {key: 'pickup', label: t('قيد الالتقاط'), value: shipmentCounts?.pickupCount ?? 0, color: SLICE_COLORS.pickup},
    {key: 'warehouse', label: t('في المخزون'), value: shipmentCounts?.inWarehouseCount ?? 0, color: SLICE_COLORS.warehouse},
    {
      key: 'outForDelivery',
      label: t('قيد التوصيل'),
      value: shipmentCounts?.outForDeliveryCount ?? 0,
      color: SLICE_COLORS.outForDelivery,
    },
    {key: 'delivered', label: t('تم التسليم'), value: shipmentCounts?.deliveredCount ?? 0, color: SLICE_COLORS.delivered},
    {key: 'returns', label: t('المرتجعات'), value: shipmentCounts?.returnsCount ?? 0, color: SLICE_COLORS.returns},
    {key: 'other', label: t('حالات أخرى'), value: shipmentCounts?.otherCount ?? 0, color: SLICE_COLORS.other},
  ];

  const filteredShipments = useMemo(() => {
    if (!activeSlice) return shipments;
    const allowed = SLICE_STATUSES[activeSlice] ?? [];
    if (allowed.length === 0) return shipments;
    return shipments.filter((row) => allowed.includes(row.operational_status));
  }, [shipments, activeSlice]);

  const visibleShipments = filteredShipments.slice(0, visibleCount);
  const activeSliceLabel = slices.find((slice) => slice.key === activeSlice)?.label;

  const quickSections = [
    {
      title: 'انتظار الموافقة',
      icon: ClipboardList,
      rows: [
        {
          label: 'الشحنات',
          value: shipmentCounts?.totalCount ?? null,
          to: `${basePath}/shipments/warehouse`,
          icon: PackageCheck,
        },
        {label: 'طلبات الالتقاط', value: counts.pendingPickups, to: `${basePath}/pickups`, icon: ClipboardList},
        {label: 'حسابات العملاء', value: counts.pendingClients, to: `${basePath}/clients/registrations`, icon: Users},
      ],
    },
    {
      title: 'الدعم الفني',
      icon: MessagesSquare,
      rows: [
        {label: 'الشكاوي', value: counts.openTickets, to: `${basePath}/support/tickets`, icon: MessagesSquare},
        {label: 'طلبات المرتجعات', value: counts.returnRequests, to: `${basePath}/requests/returns`, icon: RotateCcw},
        {
          label: 'طلبات التسوية المالية',
          value: counts.settlementRequests,
          to: `${basePath}/requests/settlements`,
          icon: Banknote,
        },
      ],
    },
  ];

  return (
    <div className="space-y-5">
      {dashboardError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {t('تعذر تحميل مؤشرات لوحة التحكم')}: {dashboardError}
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12" aria-label="إحصائيات الشحنات">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">{t('إحصائيات الشحنات')}</h2>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="overview-period" className="text-[11px] font-semibold text-slate-500">
                {t('المدة')}
              </label>
              <select
                id="overview-period"
                value={period}
                onChange={(event) => setPeriod(event.target.value as OverviewPeriod)}
                className="h-9 min-h-0 w-auto rounded-lg border border-slate-200 bg-white px-2 py-0 text-xs font-semibold text-slate-700"
              >
                <option value="all">{t('الكل')}</option>
                <option value="7">{t('7 أيام')}</option>
                <option value="30">{t('30 يومًا')}</option>
                <option value="90">{t('90 يومًا')}</option>
                <option value="custom">{t('مدة مخصصة')}</option>
              </select>
              {period === 'custom' ? (
                <span className="flex items-center gap-1">
                  <input
                    type="date"
                    aria-label={t('من تاريخ')}
                    value={customFrom}
                    onChange={(event) => setCustomFrom(event.target.value)}
                    className="h-9 min-h-0 w-auto rounded-lg border border-slate-200 bg-white px-2 py-0 text-xs"
                  />
                  <input
                    type="date"
                    aria-label={t('إلى تاريخ')}
                    value={customTo}
                    onChange={(event) => setCustomTo(event.target.value)}
                    className="h-9 min-h-0 w-auto rounded-lg border border-slate-200 bg-white px-2 py-0 text-xs"
                  />
                </span>
              ) : null}
            </div>
          </div>

          <div className="mt-4">
            {loading ? (
              <div className="flex h-64 items-center justify-center">
                <div className="h-40 w-40 animate-pulse rounded-full border-[26px] border-slate-100" />
              </div>
            ) : (
              <DistributionDonut
                slices={slices}
                total={shipmentCounts?.totalCount ?? 0}
                centerLabel={t('إجمالي الشحنات')}
                formatValue={format}
                activeKey={activeSlice}
                onSliceSelect={(key) => {
                  setVisibleCount(PAGE_SIZE);
                  setActiveSlice((current) => (current === key ? null : key));
                }}
              />
            )}
          </div>
        </div>

        <div className="space-y-4 xl:col-span-4">
          {quickSections.map((section) => {
            const SectionIcon = section.icon;
            return (
              <div key={section.title} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                  <SectionIcon className="h-4 w-4 text-[var(--tenant-brand)]" />
                  <h2 className="text-sm font-bold text-slate-900">{section.title}</h2>
                </div>
                <div className="mt-2 space-y-1">
                  {section.rows.map((row) => {
                    const RowIcon = row.icon;
                    return (
                      <Link
                        key={row.label}
                        to={row.to}
                        className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-[var(--tenant-brand)]"
                      >
                        <span className="inline-flex items-center gap-2">
                          <RowIcon className="h-3.5 w-3.5 text-slate-400" />
                          {row.label}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-slate-700">
                            {formatCount(row.value)}
                          </span>
                          <ArrowLeft className="h-3 w-3 text-slate-300" />
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
              <Wallet className="h-4 w-4 text-[var(--tenant-brand)]" />
              <h2 className="text-sm font-bold text-slate-900">التسويات المالية</h2>
            </div>
            <div className="mt-2 space-y-3">
              <Link to={`${basePath}/clients/settlements`} className="block rounded-xl border border-slate-100 p-2.5 hover:bg-slate-50">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[12.5px] font-bold text-slate-800">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    العملاء
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-slate-700">
                    {formatCount(counts.clientsCount)}
                  </span>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <dt className="text-slate-500">إجمالي الرصيد</dt>
                    <dd className="font-mono-tabular font-bold text-slate-900">{formatMoney(counts.clientsBalance)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">المستحق للسداد</dt>
                    <dd className="font-mono-tabular font-bold text-[var(--tenant-brand)]">{formatMoney(counts.clientsDue)}</dd>
                  </div>
                </dl>
              </Link>

              <Link to={`${basePath}/couriers/settlements`} className="block rounded-xl border border-slate-100 p-2.5 hover:bg-slate-50">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[12.5px] font-bold text-slate-800">
                    <Truck className="h-3.5 w-3.5 text-slate-400" />
                    مندوبي التوصيل
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-slate-700">
                    {formatCount(counts.couriersCount)}
                  </span>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <dt className="text-slate-500">إجمالي الرصيد</dt>
                    <dd className="font-mono-tabular font-bold text-slate-900">{formatMoney(counts.couriersBalance)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">المستحق للسداد</dt>
                    <dd className="font-mono-tabular font-bold text-[var(--tenant-brand)]">{formatMoney(counts.couriersDue)}</dd>
                  </div>
                </dl>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              إجمالي الشحنات{activeSliceLabel ? ` · ${activeSliceLabel}` : ''}
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {filteredShipments.length ? `${format(filteredShipments.length)} شحنة` : 'لا توجد شحنات'}
              {activeSlice ? ' · عرض مفلتر من الرسم' : ''}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {activeSlice && (
              <button
                type="button"
                onClick={() => {
                  setActiveSlice(null);
                  setVisibleCount(PAGE_SIZE);
                }}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                إلغاء الفلتر
              </button>
            )}
            <Link to={`${basePath}/shipments`} className="text-xs font-bold text-[var(--tenant-brand)] hover:underline">
              عرض قسم الشحنات
            </Link>
          </div>
        </div>

        {shipmentsError ? (
          <p role="alert" className="p-4 text-sm text-red-700">{shipmentsError}</p>
        ) : shipmentsLoading ? (
          <div className="p-4"><Skeleton className="h-20 w-full" /></div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-3 text-right font-semibold">رقم الشحنة</th>
                    <th className="px-3 py-3 text-right font-semibold">الراسل</th>
                    <th className="px-3 py-3 text-right font-semibold">المرسل إليه</th>
                    <th className="px-3 py-3 text-right font-semibold">الوجهة</th>
                    <th className="px-3 py-3 text-right font-semibold">السعر</th>
                    <th className="px-3 py-3 text-right font-semibold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleShipments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center">
                        <p className="text-sm font-semibold text-slate-700">لا توجد شحنات ضمن هذا المؤشر.</p>
                        <p className="mt-1 text-xs text-slate-500">اختر مؤشرًا آخر أو افتح قسم الشحنات لعرض القائمة الكاملة.</p>
                      </td>
                    </tr>
                  ) : (
                    visibleShipments.map((shipment) => (
                      <tr key={shipment.id} className="hover:bg-slate-50">
                        <td data-label="رقم الشحنة" className="px-3 py-2.5">
                          <Link
                            to={`${basePath}/shipments/${shipment.id}`}
                            className="font-mono-tabular font-semibold text-[var(--tenant-brand)] hover:underline"
                          >
                            {shipment.shipment_number}
                          </Link>
                        </td>
                        <td data-label="الراسل" className="px-3 py-2.5">{shipment.sender_name ?? '—'}</td>
                        <td data-label="المرسل إليه" className="px-3 py-2.5">{shipment.recipient_name ?? '—'}</td>
                        <td data-label="الوجهة" className="px-3 py-2.5">
                          {shipment.recipient_geo_label ?? shipment.recipient_address ?? '—'}
                        </td>
                        <td data-label="السعر" className="px-3 py-2.5 font-mono-tabular">
                          {format(shipment.total_shipping_fee)}
                        </td>
                        <td data-label="الحالة" className="px-3 py-2.5">
                          <ShipmentStatusBadge
                            status={shipment.operational_status}
                            label={SHIPMENT_STATUS_LABELS[shipment.operational_status]}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {filteredShipments.length > visibleShipments.length && (
              <div className="border-t border-slate-100 p-3 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((current) => current + PAGE_SIZE)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                  عرض المزيد ({format(filteredShipments.length - visibleShipments.length)})
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
