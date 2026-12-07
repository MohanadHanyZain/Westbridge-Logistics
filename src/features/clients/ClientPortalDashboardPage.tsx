import {useCallback, useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {buildTenantBasePath} from '@/config/brand';
import {LoadingState} from '@/components/ui/LoadingState';
import {getClientPortalSummary} from '@/features/clients/clientPortalService';
import {listShipments} from '@/features/shipments/shipmentsService';
import {ShipmentTrackingDialog} from '@/features/shipments/ShipmentTrackingDialog';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {useAuth} from '@/lib/auth';
import {formatCurrency, formatDateTime} from '@/lib/formatters';
import type {ClientPortalPeriod, ClientPortalSummary} from '@/types/clientPortal';
import {SHIPMENT_STATUS_LABELS, type ShipmentListItem} from '@/types/shipments';
import {
  ArrowLeft,
  Barcode,
  FileSpreadsheet,
  Package,
  PackageCheck,
  PackagePlus,
  Search,
  Truck,
  Wallet,
} from 'lucide-react';

const PERIOD_OPTIONS: ReadonlyArray<{readonly key: ClientPortalPeriod; readonly label: string}> = [
  {key: 'all', label: 'كل الفترات'},
  {key: '7d', label: '7 أيام'},
  {key: '30d', label: '30 يومًا'},
  {key: '90d', label: '90 يومًا'},
];

export function ClientPortalDashboardPage() {
  const {tenant, membership, boundClientId, can} = useTenantWorkspace();
  const {profile} = useAuth();
  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  const [period, setPeriod] = useState<ClientPortalPeriod>('all');
  const [summary, setSummary] = useState<ClientPortalSummary | null>(null);
  const [recentShipments, setRecentShipments] = useState<readonly ShipmentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(null);

  const targetClientId = boundClientId;

  const loadDashboard = useCallback(async () => {
    if (!targetClientId) {
      setError('حساب التاجر غير مربوط بسجل تجاري. تواصل مع إدارة الشركة.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [sum, shipments] = await Promise.all([
        getClientPortalSummary(tenant.id, targetClientId, period),
        listShipments(tenant.id, {preset: 'all', clientId: targetClientId}),
      ]);
      setSummary(sum);
      setRecentShipments(shipments.slice(0, 8));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات لوحة التاجر.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, targetClientId, period]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const stats = [
    {
      key: 'total',
      label: 'إجمالي عدد الشحنات',
      value: summary?.total_shipments ?? 0,
      icon: Package,
      tone: 'text-[var(--tenant-brand)]',
      to: `${basePath}/portal/shipments`,
    },
    {
      key: 'waiting',
      label: 'انتظار الشحن',
      value: summary?.in_progress_count ?? 0,
      icon: PackagePlus,
      tone: 'text-[#2876D2]',
      to: `${basePath}/portal/shipments`,
    },
    {
      key: 'out',
      label: 'قيد التوصيل',
      value: summary?.out_for_delivery_count ?? 0,
      icon: Truck,
      tone: 'text-[#20B9B0]',
      to: `${basePath}/portal/shipments`,
    },
    {
      key: 'delivered',
      label: 'تم التسليم',
      value: summary?.delivered_count ?? 0,
      icon: PackageCheck,
      tone: 'text-emerald-600',
      to: `${basePath}/portal/shipments`,
    },
    {
      key: 'returns',
      label: 'المرتجعات',
      value: summary?.returned_count ?? 0,
      icon: Truck,
      tone: 'text-amber-600',
      to: `${basePath}/portal/shipments`,
    },
    {
      key: 'prepaid-wallet',
      label: 'الرصيد المتاح بالمحفظة',
      value: summary?.prepaid_wallet_balance ?? 0,
      icon: Wallet,
      tone: 'text-emerald-600',
      to: `${basePath}/portal/finance`,
      currency: true,
    },
    {
      key: 'collecting',
      label: 'قيد التحصيل',
      value: summary?.in_flight_cod_amount ?? 0,
      icon: Wallet,
      tone: 'text-[#20B9B0]',
      to: `${basePath}/portal/finance`,
      currency: true,
    },
  ] as const;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-slate-400">بوابة التاجر · {tenant.name}</p>
            <h1 className="mt-1 text-lg font-extrabold text-slate-900 sm:text-xl">
              مرحبًا، {summary?.client?.name ?? profile?.display_name ?? membership.username}
            </h1>
            {summary?.client ? (
              <p className="mt-1 font-mono-tabular text-[11px] text-slate-500">
                كود التاجر: {summary.client.code}
                {summary.client.governorate_name ? ` · ${summary.client.governorate_name}` : ''}
                {summary.client.region_name ? ` · ${summary.client.region_name}` : ''}
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[#F3F6FA] p-1">
            {PERIOD_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setPeriod(option.key)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  period === option.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          {can('shipments.create') ? (
            <Link to={`${basePath}/shipments/new`} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--tenant-brand)] px-3.5 py-2 text-xs font-bold text-white">
              <PackagePlus className="h-3.5 w-3.5" />
              إضافة شحنة جديدة
            </Link>
          ) : null}
          <Link to={`${basePath}/portal/tracking`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Barcode className="h-3.5 w-3.5" />
            تتبع شحنة
          </Link>
          <Link to={`${basePath}/portal/finance`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            قيد التسوية وكشف الحساب
          </Link>
          <Link to={`${basePath}/portal/pickups`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Truck className="h-3.5 w-3.5" />
            طلب التقاط
          </Link>
        </div>
      </section>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">{error}</div>
      ) : null}

      <section aria-label="إحصائيات التاجر" className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link
              key={stat.key}
              to={stat.to}
              className="group rounded-xl border border-slate-200 bg-white p-3.5 hover:border-[var(--tenant-brand)] hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <Icon className={`h-5 w-5 ${stat.tone}`} strokeWidth={1.9} />
                <ArrowLeft className="h-3.5 w-3.5 text-slate-300 group-hover:text-[var(--tenant-brand)]" />
              </div>
              <p className="mt-2.5 text-[11px] font-semibold text-slate-500">{stat.label}</p>
              <p className="mt-0.5 font-mono-tabular text-xl font-extrabold text-slate-900">
                {loading
                  ? '—'
                  : 'currency' in stat && stat.currency
                    ? formatCurrency(Number(stat.value), tenant.default_currency)
                    : Number(stat.value).toLocaleString('en-US')}
              </p>
            </Link>
          );
        })}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-bold text-slate-900">الشحنات</h2>
          <p className="mt-1 text-[11.5px] text-slate-500">إدارة شحناتك ومتابعتها لحظة بلحظة.</p>
          <div className="mt-3 grid gap-2">
            {[
              {label: 'شحناتي', to: `${basePath}/portal/shipments`, icon: Package},
              ...(can('shipments.create')
                ? [{label: 'إضافة شحنة جديدة', to: `${basePath}/shipments/new`, icon: PackagePlus}]
                : []),
              {label: 'تتبع شحنة بالكاميرا أو الرقم', to: `${basePath}/portal/tracking`, icon: Barcode},
              {label: 'البحث والاستعلام المتقدم', to: `${basePath}/portal/search`, icon: Search},
            ].map(({label, to, icon: Icon}) => (
              <Link key={to} to={to} className="portal-tile">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E8F1FC] text-[#174A9C]">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="flex-1 text-[12.5px] font-semibold text-slate-800">{label}</span>
                <ArrowLeft className="h-4 w-4 text-slate-300" />
              </Link>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-bold text-slate-900">التفاصيل المالية</h2>
          <p className="mt-1 text-[11.5px] text-slate-500">مستحقاتك وكشف حسابك وحركة التحصيل.</p>
          <div className="mt-3 grid gap-2">
            <Link to={`${basePath}/portal/finance`} className="portal-tile">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <FileSpreadsheet className="h-4 w-4" />
              </span>
              <span className="flex-1 text-[12.5px] font-semibold text-slate-800">قيد التسوية</span>
              <ArrowLeft className="h-4 w-4 text-slate-300" />
            </Link>
            <Link to={`${basePath}/portal/finance?tab=statement`} className="portal-tile">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                <Wallet className="h-4 w-4" />
              </span>
              <span className="flex-1 text-[12.5px] font-semibold text-slate-800">كشف الحساب</span>
              <ArrowLeft className="h-4 w-4 text-slate-300" />
            </Link>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-[10.5px] text-slate-500">صافي مستحق جاهز</p>
                <p className="mt-1 font-mono-tabular text-base font-bold text-emerald-700">
                  {Number(summary?.ready_net_settlement_amount ?? 0).toFixed(2)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-[10.5px] text-slate-500">شحنات جاهزة للتسوية</p>
                <p className="mt-1 font-mono-tabular text-base font-bold text-slate-900">
                  {summary?.ready_unsettled_count ?? 0}
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-bold text-slate-900">أحدث الشحنات</h2>
          <Link to={`${basePath}/portal/shipments`} className="text-[11.5px] font-bold text-[var(--tenant-brand)] hover:underline">
            عرض الكل
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="shipments-table min-w-full divide-y divide-slate-200 text-right text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">رقم الشحنة</th>
                <th className="px-4 py-3 font-semibold">المرسل إليه</th>
                <th className="px-4 py-3 font-semibold">الحالة</th>
                <th className="px-4 py-3 font-semibold">التحصيل</th>
                <th className="px-4 py-3 font-semibold">التاريخ</th>
                <th className="px-4 py-3 font-semibold">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentShipments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    {loading ? <LoadingState label="جارٍ تحميل الشحنات" /> : 'لا توجد شحنات مسجلة بعد.'}
                  </td>
                </tr>
              ) : (
                recentShipments.map((shipment) => (
                  <tr key={shipment.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono-tabular font-semibold text-slate-900">{shipment.shipment_number}</td>
                    <td className="px-4 py-3 text-slate-800">
                      {shipment.recipient_name ?? '—'}
                      <span className="block font-mono-tabular text-[10.5px] text-slate-500">{shipment.recipient_mobile ?? ''}</span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{SHIPMENT_STATUS_LABELS[shipment.operational_status]}</td>
                    <td className="px-4 py-3 font-mono-tabular text-slate-700">{Number(shipment.recipient_collect_amount).toFixed(2)}</td>
                    <td className="px-4 py-3 font-mono-tabular text-slate-500 whitespace-nowrap">{formatDateTime(shipment.created_at)}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setTrackingId(shipment.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Barcode className="h-3 w-3" />
                        تتبع
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ShipmentTrackingDialog open={Boolean(trackingId)} shipmentId={trackingId} onClose={() => setTrackingId(null)} />
    </div>
  );
}
