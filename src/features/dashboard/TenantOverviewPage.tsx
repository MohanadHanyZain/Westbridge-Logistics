import {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {buildTenantBasePath} from '@/config/brand';
import {ClientPortalDashboardPage} from '@/features/clients/ClientPortalDashboardPage';
import {fetchShipmentDashboardCounts, listShipments} from '@/features/shipments/shipmentsService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {AccountSubjectType} from '@/types/common';
import {translateUi, useLocale} from '@/lib/i18n';
import {
  SHIPMENT_STATUS_LABELS,
  type ShipmentDashboardCounts,
  type ShipmentListItem,
  type ShipmentListPreset,
  type ShipmentOperationalStatus,
} from '@/types/shipments';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  ClipboardList,
  FileSpreadsheet,
  MessagesSquare,
  Package,
  PackageCheck,
  RotateCcw,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import {Skeleton} from '@/components/ui/Skeleton';
import {DistributionDonut, type DonutSlice} from '@/components/ui/DistributionDonut';

const SLICE_COLORS = {
  pickup: '#F2B44B',
  warehouse: '#2876D2',
  outForDelivery: '#20B9B0',
  delivered: '#174A9C',
  returns: '#8EA6C0',
  other: '#CBD5E1',
} as const;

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
  const [period, setPeriod] = useState<'all' | '7d' | '30d'>('all');
  const [selectedCard, setSelectedCard] = useState<string | null>(null);
  const [selectedShipments, setSelectedShipments] = useState<readonly ShipmentListItem[]>([]);
  const [selectedShipmentsLoading, setSelectedShipmentsLoading] = useState(false);
  const [selectedShipmentsError, setSelectedShipmentsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDashboardError(null);

    const load = (() => {
      if (period === 'all') return fetchShipmentDashboardCounts(tenant.id);
      const days = period === '7d' ? 7 : 30;
      const dateTo = new Date();
      const dateFrom = new Date();
      dateFrom.setDate(dateTo.getDate() - days);
      return fetchShipmentDashboardCounts(
        tenant.id,
        dateFrom.toISOString().slice(0, 10),
        dateTo.toISOString().slice(0, 10),
      );
    })();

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
  }, [tenant.id, period]);

  const format = (value: number) => value.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-US');

  const cards: {
    readonly id: string;
    readonly label: string;
    readonly value: number | null;
    readonly icon: typeof Package;
    readonly tone: string;
    readonly preset?: ShipmentListPreset;
    readonly status?: ShipmentOperationalStatus;
  }[] = [
    {
      id: 'all',
      label: 'إجمالي الشحنات',
      value: shipmentCounts?.totalCount ?? (dashboardError ? null : 0),
      icon: Package,
      tone: 'text-[var(--tenant-brand)]',
    },
    {
      id: 'pickup',
      label: 'قيد الالتقاط',
      value: shipmentCounts?.pickupCount ?? (dashboardError ? null : 0),
      icon: Package,
      tone: 'text-[#B7791F]',
    },
    {
      id: 'warehouse',
      label: 'في المخزون',
      value: shipmentCounts?.inWarehouseCount ?? (dashboardError ? null : 0),
      preset: 'warehouse',
      icon: PackageCheck,
      tone: 'text-[#2876D2]',
    },
    {
      id: 'out-for-delivery',
      label: 'قيد التوصيل',
      value: shipmentCounts?.outForDeliveryCount ?? (dashboardError ? null : 0),
      preset: 'out-for-delivery',
      icon: Truck,
      tone: 'text-[#20B9B0]',
    },
    {
      id: 'delivered',
      label: 'تم التسليم',
      value: shipmentCounts?.deliveredCount ?? (dashboardError ? null : 0),
      status: 'delivered',
      icon: PackageCheck,
      tone: 'text-[#174A9C]',
    },
    {
      id: 'returns',
      label: 'المرتجعات',
      value: shipmentCounts?.returnsCount ?? (dashboardError ? null : 0),
      preset: 'returns',
      icon: AlertCircle,
      tone: 'text-[#5C7FA8]',
    },
  ];

  useEffect(() => {
    if (!selectedCard) return;
    const selected = cards.find((card) => card.id === selectedCard);
    if (!selected) return;
    let active = true;
    setSelectedShipmentsLoading(true);
    setSelectedShipmentsError(null);
    void listShipments(tenant.id, {
      preset: selected.preset,
      status: selected.status,
      limit: 200,
    })
      .then((rows) => {
        if (active) setSelectedShipments(rows);
      })
      .catch((error: unknown) => {
        if (active) {
          setSelectedShipments([]);
          setSelectedShipmentsError(error instanceof Error ? error.message : 'تعذر تحميل قائمة الشحنات.');
        }
      })
      .finally(() => {
        if (active) setSelectedShipmentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCard, tenant.id]);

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

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('لوحة الإدارة')}</p>
          <h1 className="mt-1 text-xl font-extrabold text-slate-900 sm:text-2xl">{t('نظرة عامة على العمليات')}</h1>
        </div>
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1" role="group" aria-label={t('نطاق المؤشرات الزمني')}>
          {([
            ['all', 'الكل'],
            ['7d', '7 أيام'],
            ['30d', '30 يومًا'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPeriod(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                period === id
                  ? 'bg-[var(--tenant-brand)] text-white shadow-sm'
                  : 'text-slate-500 hover:text-[var(--tenant-brand)]'
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3" aria-label="أقسام المتابعة السريعة">
        {[
          {
            title: 'انتظار الموافقة',
            icon: ClipboardList,
            links: [
              {label: 'الشحنات', to: `${basePath}/shipments/warehouse`, icon: PackageCheck},
              {label: 'طلبات الالتقاط', to: `${basePath}/pickups`, icon: ClipboardList},
              {label: 'حسابات العملاء', to: `${basePath}/clients/registrations`, icon: Users},
            ],
          },
          {
            title: 'الدعم الفني',
            icon: MessagesSquare,
            links: [
              {label: 'طلبات التسوية المالية', to: `${basePath}/requests/settlements`, icon: Banknote},
              {label: 'طلبات المرتجعات', to: `${basePath}/requests/returns`, icon: RotateCcw},
              {label: 'طلبات مواد التغليف', to: `${basePath}/requests/packaging`, icon: Package},
              {label: 'الشكاوي', to: `${basePath}/support/tickets`, icon: MessagesSquare},
            ],
          },
          {
            title: 'التسويات المالية',
            icon: Wallet,
            links: [
              {label: 'العملاء', to: `${basePath}/clients/settlements`, icon: FileSpreadsheet},
              {label: 'مندوبي التوصيل', to: `${basePath}/couriers/settlements`, icon: Truck},
              {label: 'إجمالي الرصيد', to: `${basePath}/accounting/trial-balance`, icon: Wallet},
              {label: 'المستحق للسداد', to: `${basePath}/finance/collections`, icon: Banknote},
            ],
          },
        ].map((group) => {
          const GroupIcon = group.icon;
          return (
            <div key={group.title} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                <GroupIcon className="h-4 w-4 text-[var(--tenant-brand)]" />
                <h2 className="text-sm font-bold text-slate-900">{group.title}</h2>
              </div>
              <div className="mt-2 space-y-1">
                {group.links.map((link) => {
                  const Icon = link.icon;
                  return (
                    <Link
                      key={link.label}
                      to={link.to}
                      className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-[var(--tenant-brand)]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Icon className="h-3.5 w-3.5 text-slate-400" />
                        {link.label}
                      </span>
                      <ArrowLeft className="h-3 w-3 text-slate-300" />
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {dashboardError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {t('تعذر تحميل مؤشرات لوحة التحكم')}: {dashboardError}
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12" aria-label="مؤشرات حركة الشحنات">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:col-span-7">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-slate-900">{t('مؤشرات حركة الشحنات')}</p>
            <p className="mt-1 text-xs text-slate-500">{t('توزيع حالات الشحنات ونسبها من الإجمالي للفترة المحددة')}</p>
          </div>
          <Link to={`${basePath}/reports`} className="shrink-0 text-xs font-bold text-[var(--tenant-brand)] hover:underline">
            {t('عرض التقرير')}
          </Link>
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
            />
          )}
        </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:col-span-5">
          {cards.map((card) => {
            const Icon = card.icon;
            const isSelected = selectedCard === card.id;
            return (
              <button
                key={card.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedCard((current) => current === card.id ? null : card.id)}
                className={`group rounded-xl border bg-white p-4 text-right transition-colors hover:border-[var(--tenant-brand)] hover:shadow-sm ${
                  isSelected ? 'border-[var(--tenant-brand)] ring-1 ring-[var(--tenant-brand)]' : 'border-slate-200'
                }`}
              >
                {loading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-5 w-5 rounded-md" />
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-6 w-16" />
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between">
                      <Icon strokeWidth={1.9} className={`h-5 w-5 ${card.tone}`} />
                      <ArrowLeft
                        strokeWidth={2}
                        className="h-3.5 w-3.5 text-slate-300 opacity-0 transition-all duration-200 group-hover:-translate-x-0.5 group-hover:text-[var(--tenant-brand)] group-hover:opacity-100"
                      />
                    </div>
                    <p className="mt-3 text-xs font-semibold text-slate-500">{t(card.label)}</p>
                    <p className="mt-0.5 font-mono-tabular text-2xl font-extrabold tracking-tight text-slate-900">
                      {card.value === null ? '—' : format(card.value)}
                    </p>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {selectedCard && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-bold text-slate-900">
              {t(cards.find((card) => card.id === selectedCard)?.label ?? 'الشحنات')}
            </h2>
            <span className="text-xs text-slate-500">
              {selectedShipments.length ? `${format(selectedShipments.length)} شحنة` : ''}
              {selectedShipments.length === 200 ? ' · يعرض حتى 200 شحنة' : ''}
            </span>
          </div>
          {selectedShipmentsError ? (
            <p role="alert" className="p-4 text-sm text-red-700">{selectedShipmentsError}</p>
          ) : selectedShipmentsLoading ? (
            <div className="p-4"><Skeleton className="h-20 w-full" /></div>
          ) : (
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
                  {selectedShipments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center">
                        <p className="text-sm font-semibold text-slate-700">لا توجد شحنات ضمن هذا المؤشر.</p>
                        <p className="mt-1 text-xs text-slate-500">اختر مؤشرًا آخر أو افتح قسم الشحنات لعرض القائمة الكاملة.</p>
                        <Link
                          to={`${basePath}/shipments`}
                          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[var(--tenant-brand)] hover:bg-slate-50"
                        >
                          عرض قسم الشحنات
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ) : selectedShipments.map((shipment) => (
                    <tr key={shipment.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <Link to={`${basePath}/shipments/${shipment.id}`} className="font-mono-tabular font-semibold text-[var(--tenant-brand)] hover:underline">
                          {shipment.shipment_number}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">{shipment.sender_name ?? '—'}</td>
                      <td className="px-3 py-2.5">{shipment.recipient_name ?? '—'}</td>
                      <td className="px-3 py-2.5">{shipment.recipient_geo_label ?? shipment.recipient_address ?? '—'}</td>
                      <td className="px-3 py-2.5 font-mono-tabular">{format(shipment.total_shipping_fee)}</td>
                      <td className="px-3 py-2.5">{SHIPMENT_STATUS_LABELS[shipment.operational_status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
