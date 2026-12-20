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
  CheckCircle2,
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
import {
  Badge,
  Banner,
  Button,
  Card,
  CardHeader,
  CardSection,
  ObjectStatus,
  Page,
  PageHeader,
  Tile,
  TileGrid,
  type BadgeTone,
} from '@/design-system';

function shipmentStatusTone(status: ShipmentOperationalStatus): BadgeTone {
  if (status === 'delivered' || status === 'partially_delivered') return 'success';
  if (status === 'out_for_delivery' || status === 'rescheduled' || status === 'in_transit_branch') return 'info';
  if (
    status === 'delivery_failed' ||
    status === 'return_to_sender' ||
    status === 'out_for_return' ||
    status === 'returned'
  ) {
    return 'critical';
  }
  if (status === 'created' || status === 'pickup_scheduled' || status === 'picked_up') return 'warning';
  return 'subdued';
}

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


  const kpiTiles = [
    {
      key: 'total',
      title: t('إجمالي الشحنات'),
      value: shipmentCounts?.totalCount,
      icon: PackageCheck,
      tone: 'info' as const,
    },
    {
      key: 'delivered',
      title: t('تم التسليم'),
      value: shipmentCounts?.deliveredCount,
      icon: CheckCircle2,
      tone: 'success' as const,
    },
    {
      key: 'out',
      title: t('قيد التوصيل'),
      value: shipmentCounts?.outForDeliveryCount,
      icon: Truck,
      tone: 'info' as const,
    },
    {
      key: 'returns',
      title: t('المرتجعات'),
      value: shipmentCounts?.returnsCount,
      icon: RotateCcw,
      tone: 'critical' as const,
    },
  ];

  return (
    <Page>
      {dashboardError && (
        <Banner tone="critical">
          {t('تعذر تحميل مؤشرات لوحة التحكم')}: {dashboardError}
        </Banner>
      )}

      <PageHeader
        title={t('لوحة التحكم')}
        subtitle={tenant.name}
        actions={
          <div className="flex flex-wrap items-end gap-2">
            <div className="ds-field">
              <label htmlFor="overview-period" className="ds-label">
                {t('المدة')}
              </label>
              <select
                id="overview-period"
                value={period}
                onChange={(event) => setPeriod(event.target.value as OverviewPeriod)}
                className="w-auto"
              >
                <option value="all">{t('الكل')}</option>
                <option value="7">{t('7 أيام')}</option>
                <option value="30">{t('30 يومًا')}</option>
                <option value="90">{t('90 يومًا')}</option>
                <option value="custom">{t('مدة مخصصة')}</option>
              </select>
            </div>
            {period === 'custom' ? (
              <>
                <div className="ds-field">
                  <label htmlFor="overview-from" className="ds-label">
                    {t('من تاريخ')}
                  </label>
                  <input
                    id="overview-from"
                    type="date"
                    value={customFrom}
                    onChange={(event) => setCustomFrom(event.target.value)}
                    className="w-auto"
                  />
                </div>
                <div className="ds-field">
                  <label htmlFor="overview-to" className="ds-label">
                    {t('إلى تاريخ')}
                  </label>
                  <input
                    id="overview-to"
                    type="date"
                    value={customTo}
                    onChange={(event) => setCustomTo(event.target.value)}
                    className="w-auto"
                  />
                </div>
              </>
            ) : null}
          </div>
        }
      />

      <TileGrid variant="kpi" ariaLabel="مؤشرات الشحنات">
        {kpiTiles.map((tile) => {
          const TileIcon = tile.icon;
          return (
            <Tile
              key={tile.key}
              kpi
              tone={tile.tone}
              title={tile.title}
              value={loading || tile.value === undefined ? '…' : format(tile.value)}
              icon={<TileIcon className="h-4 w-4" aria-hidden="true" />}
            />
          );
        })}
      </TileGrid>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12" aria-label="إحصائيات الشحنات">
        <Card className="xl:col-span-8">
          <CardHeader title={t('إحصائيات الشحنات')} subtitle={t('توزيع حالات الشحنات حسب المؤشر')} />
          <CardSection>
            {loading ? (
              <div className="flex h-64 items-center justify-center">
                <div className="h-40 w-40 animate-pulse rounded-full border-[26px] border-[var(--fiori-color-bg-surface-secondary)]" />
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
          </CardSection>
        </Card>

        <div className="space-y-4 xl:col-span-4">
          {quickSections.map((section) => {
            const SectionIcon = section.icon;
            return (
              <Card key={section.title}>
                <CardHeader
                  title={section.title}
                  actions={
                    <span className="fiori-tile__icon">
                      <SectionIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                  }
                />
                <CardSection className="!py-2">
                  <div className="divide-y divide-[var(--fiori-color-border-secondary)]">
                    {section.rows.map((row) => {
                      const RowIcon = row.icon;
                      return (
                        <Link
                          key={row.label}
                          to={row.to}
                          className="flex items-center justify-between gap-2 rounded-[var(--fiori-radius-200)] px-2 py-2.5 text-[13px] font-medium text-[var(--fiori-color-text)] hover:bg-[var(--fiori-color-bg-surface-hover)]"
                        >
                          <span className="inline-flex items-center gap-2">
                            <RowIcon
                              className="h-4 w-4 text-[var(--fiori-color-icon-secondary)]"
                              aria-hidden="true"
                            />
                            {row.label}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Badge tone="subdued" className="font-mono-tabular">
                              {formatCount(row.value)}
                            </Badge>
                            <ArrowLeft
                              className="h-3.5 w-3.5 text-[var(--fiori-color-icon-secondary)]"
                              aria-hidden="true"
                            />
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </CardSection>
              </Card>
            );
          })}

          <Card>
            <CardHeader
              title="التسويات المالية"
              actions={
                <span className="fiori-tile__icon">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </span>
              }
            />
            <CardSection className="space-y-3">
              <Link
                to={`${basePath}/clients/settlements`}
                className="block rounded-[var(--fiori-radius-200)] border border-[var(--fiori-color-border-secondary)] p-3 hover:bg-[var(--fiori-color-bg-surface-hover)]"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--fiori-color-text)]">
                    <Users className="h-4 w-4 text-[var(--fiori-color-icon-secondary)]" aria-hidden="true" />
                    العملاء
                  </span>
                  <Badge tone="subdued" className="font-mono-tabular">
                    {formatCount(counts.clientsCount)}
                  </Badge>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <dt className="text-[var(--fiori-color-text-secondary)]">إجمالي الرصيد</dt>
                    <dd className="font-mono-tabular font-semibold text-[var(--fiori-color-text)]">
                      {formatMoney(counts.clientsBalance)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--fiori-color-text-secondary)]">المستحق للسداد</dt>
                    <dd className="font-mono-tabular font-semibold text-[var(--fiori-color-text-link)]">
                      {formatMoney(counts.clientsDue)}
                    </dd>
                  </div>
                </dl>
              </Link>

              <Link
                to={`${basePath}/couriers/settlements`}
                className="block rounded-[var(--fiori-radius-200)] border border-[var(--fiori-color-border-secondary)] p-3 hover:bg-[var(--fiori-color-bg-surface-hover)]"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--fiori-color-text)]">
                    <Truck className="h-4 w-4 text-[var(--fiori-color-icon-secondary)]" aria-hidden="true" />
                    مندوبي التوصيل
                  </span>
                  <Badge tone="subdued" className="font-mono-tabular">
                    {formatCount(counts.couriersCount)}
                  </Badge>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <dt className="text-[var(--fiori-color-text-secondary)]">إجمالي الرصيد</dt>
                    <dd className="font-mono-tabular font-semibold text-[var(--fiori-color-text)]">
                      {formatMoney(counts.couriersBalance)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--fiori-color-text-secondary)]">المستحق للسداد</dt>
                    <dd className="font-mono-tabular font-semibold text-[var(--fiori-color-text-link)]">
                      {formatMoney(counts.couriersDue)}
                    </dd>
                  </div>
                </dl>
              </Link>
            </CardSection>
          </Card>
        </div>
      </section>

      <Card className="overflow-hidden" aria-live="polite">
        <div className="fiori-table__toolbar">
          <div>
            <h2 className="fiori-table__toolbar-title">
              إجمالي الشحنات{activeSliceLabel ? ` · ${activeSliceLabel}` : ''}
            </h2>
            <p className="ds-caption mt-0.5">
              {filteredShipments.length ? `${format(filteredShipments.length)} شحنة` : 'لا توجد شحنات'}
              {activeSlice ? ' · عرض مفلتر من الرسم' : ''}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {activeSlice && (
              <Button
                variant="default"
                size="slim"
                onClick={() => {
                  setActiveSlice(null);
                  setVisibleCount(PAGE_SIZE);
                }}
              >
                إلغاء الفلتر
              </Button>
            )}
            <Link
              to={`${basePath}/shipments`}
              className="text-xs font-semibold text-[var(--fiori-color-text-link)] hover:underline"
            >
              عرض قسم الشحنات
            </Link>
          </div>
        </div>

        {shipmentsError ? (
          <div className="p-4">
            <Banner tone="critical">{shipmentsError}</Banner>
          </div>
        ) : shipmentsLoading ? (
          <div className="p-4">
            <Skeleton className="h-20 w-full" />
          </div>
        ) : (
          <>
            <div className="fiori-table-wrap">
              <table className="fiori-table min-w-full">
                <thead>
                  <tr>
                    <th scope="col" className="text-start">رقم الشحنة</th>
                    <th scope="col" className="text-start">الراسل</th>
                    <th scope="col" className="text-start">المرسل إليه</th>
                    <th scope="col" className="text-start">الوجهة</th>
                    <th scope="col" className="text-end">السعر</th>
                    <th scope="col" className="text-start">الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleShipments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center">
                        <p className="fiori-empty__title">لا توجد شحنات ضمن هذا المؤشر.</p>
                        <p className="ds-caption mt-1">
                          اختر مؤشرًا آخر أو افتح قسم الشحنات لعرض القائمة الكاملة.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    visibleShipments.map((shipment) => (
                      <tr key={shipment.id}>
                        <td data-label="رقم الشحنة">
                          <Link
                            to={`${basePath}/shipments/${shipment.id}`}
                            className="font-mono-tabular font-semibold text-[var(--fiori-color-text-link)] hover:underline"
                          >
                            {shipment.shipment_number}
                          </Link>
                        </td>
                        <td data-label="الراسل">{shipment.sender_name ?? '—'}</td>
                        <td data-label="المرسل إليه">{shipment.recipient_name ?? '—'}</td>
                        <td data-label="الوجهة">
                          {shipment.recipient_geo_label ?? shipment.recipient_address ?? '—'}
                        </td>
                        <td data-label="السعر" className="fiori-table__numeric">
                          {format(shipment.total_shipping_fee)}
                        </td>
                        <td data-label="الحالة">
                          <ObjectStatus tone={shipmentStatusTone(shipment.operational_status)}>
                            {SHIPMENT_STATUS_LABELS[shipment.operational_status]}
                          </ObjectStatus>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {filteredShipments.length > visibleShipments.length && (
              <div className="border-t border-[var(--fiori-color-border-secondary)] p-3 text-center">
                <Button
                  variant="default"
                  onClick={() => setVisibleCount((current) => current + PAGE_SIZE)}
                  icon={<ChevronDown className="h-4 w-4" aria-hidden="true" />}
                >
                  عرض المزيد ({format(filteredShipments.length - visibleShipments.length)})
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </Page>
  );
}
