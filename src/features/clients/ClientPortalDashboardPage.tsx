import {useCallback, useEffect, useMemo, useState} from 'react';
import {Link} from 'react-router-dom';
import {buildTenantBasePath} from '@/config/brand';
import {LoadingState} from '@/components/ui/LoadingState';
import {getClientPortalSummary} from '@/features/clients/clientPortalService';
import {listShipments} from '@/features/shipments/shipmentsService';
import {ShipmentTrackingDialog} from '@/features/shipments/ShipmentTrackingDialog';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {formatDateTime} from '@/lib/formatters';
import type {ClientPortalSummary} from '@/types/clientPortal';
import {
  SHIPMENT_STATUS_LABELS,
  type ShipmentListItem,
  type ShipmentOperationalStatus,
} from '@/types/shipments';
import {
  ArrowLeft,
  Barcode,
  Calculator,
  ClipboardList,
  FileSpreadsheet,
  Package,
  PackageCheck,
  PackagePlus,
  RotateCcw,
  Search,
  Truck,
  Wallet,
  XCircle,
} from 'lucide-react';

export function ClientPortalDashboardPage() {
  const {tenant, boundClientId, can} = useTenantWorkspace();
  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  const [summary, setSummary] = useState<ClientPortalSummary | null>(null);
  const [shipments, setShipments] = useState<readonly ShipmentListItem[]>([]);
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
      const [sum, rows] = await Promise.all([
        getClientPortalSummary(tenant.id, targetClientId, 'all'),
        listShipments(tenant.id, {preset: 'all', clientId: targetClientId}),
      ]);
      setSummary(sum);
      setShipments(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات لوحة التاجر.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, targetClientId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const counts = useMemo(() => {
    const countBy = (statuses: readonly ShipmentOperationalStatus[]) =>
      shipments.filter((row) => statuses.includes(row.operational_status)).length;
    return {
      total: shipments.length,
      waiting: countBy(['created', 'pickup_scheduled', 'picked_up', 'return_in_warehouse']),
      delivered: countBy(['delivered', 'partially_delivered']),
      out: countBy(['out_for_delivery']),
      redelivery: countBy(['rescheduled', 'delivery_failed']),
      returns: countBy(['return_to_sender', 'out_for_return', 'returned']),
    };
  }, [shipments]);

  const stats = [
    {key: 'total', label: 'إجمالي الشحنات', value: counts.total, icon: Package, tone: 'text-[var(--tenant-brand)]'},
    {key: 'waiting', label: 'انتظار الشحن', value: counts.waiting, icon: PackagePlus, tone: 'text-[#2876D2]'},
    {key: 'out', label: 'قيد التوصيل', value: counts.out, icon: Truck, tone: 'text-[#20B9B0]'},
    {key: 'delivered', label: 'تم التسليم', value: counts.delivered, icon: PackageCheck, tone: 'text-emerald-600'},
    {key: 'redelivery', label: 'إعادة التوصيل', value: counts.redelivery, icon: XCircle, tone: 'text-amber-600'},
    {key: 'returns', label: 'المرتجعات', value: counts.returns, icon: RotateCcw, tone: 'text-rose-600'},
  ] as const;

  const recentShipments = shipments.slice(0, 8);

  const sectionClass = 'overflow-hidden rounded-xl border border-slate-200 bg-white';

  return (
    <div className="space-y-4">
      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">{error}</div>
      ) : null}

      <section aria-label="إحصائيات التاجر" className="grid grid-cols-2 gap-2 lg:grid-cols-6">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.key} to={`${basePath}/portal/shipments`} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 hover:border-[var(--tenant-brand)]">
              <span className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500">{stat.label}</span>
                <Icon className={`h-4 w-4 ${stat.tone}`} strokeWidth={1.9} />
              </span>
              <span className="mt-1 block font-mono-tabular text-xl font-extrabold text-slate-900">
                {loading ? '—' : stat.value.toLocaleString('en-US')}
              </span>
            </Link>
          );
        })}
      </section>

      <div className="grid gap-3 lg:grid-cols-3">
        <section className={sectionClass}>
          <div className="px-3 py-2.5">
            <h2 className="text-[12.5px] font-bold text-slate-900">الشحنات</h2>
          </div>
          <div className="grid gap-1 p-2">
            {[
              ...(can('shipments.create')
                ? [{label: 'شحنة جديدة', to: `${basePath}/shipments/new`, icon: PackagePlus}]
                : []),
              {label: 'تتبع شحنة', to: `${basePath}/portal/tracking`, icon: Barcode},
              {label: 'البحث والاستعلام', to: `${basePath}/portal/search`, icon: Search},
              ...(can('shipments.create')
                ? [{label: 'حساب مصاريف الشحن', to: `${basePath}/shipments/new`, icon: Calculator}]
                : []),
            ].map(({label, to, icon: Icon}) => (
              <Link
                key={label}
                to={to}
                className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className="h-4 w-4 text-slate-400" />
                  {label}
                </span>
                <ArrowLeft className="h-3.5 w-3.5 text-slate-300" />
              </Link>
            ))}
          </div>
        </section>

        <section className={sectionClass}>
          <div className="px-3 py-2.5">
            <h2 className="text-[12.5px] font-bold text-slate-900">طلبات الالتقاط</h2>
          </div>
          <div className="grid gap-1 p-2">
            {[
              {label: 'طلب جديد', to: `${basePath}/portal/pickups`, icon: Truck},
              {label: 'البحث والاستعلام', to: `${basePath}/portal/search`, icon: Search},
            ].map(({label, to, icon: Icon}) => (
              <Link
                key={label}
                to={to}
                className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className="h-4 w-4 text-slate-400" />
                  {label}
                </span>
                <ArrowLeft className="h-3.5 w-3.5 text-slate-300" />
              </Link>
            ))}
          </div>
        </section>

        <section className={sectionClass}>
          <div className="px-3 py-2.5">
            <h2 className="text-[12.5px] font-bold text-slate-900">التفاصيل المالية</h2>
          </div>
          <div className="grid gap-1 p-2">
            {[
              {label: 'قيد التسوية', to: `${basePath}/portal/finance?tab=unsettled`, icon: FileSpreadsheet},
              {label: 'التسويات المالية', to: `${basePath}/portal/finance`, icon: ClipboardList},
              {label: 'كشف حساب', to: `${basePath}/portal/finance?tab=statement`, icon: Wallet},
            ].map(({label, to, icon: Icon}) => (
              <Link
                key={label}
                to={to}
                className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className="h-4 w-4 text-slate-400" />
                  {label}
                </span>
                <ArrowLeft className="h-3.5 w-3.5 text-slate-300" />
              </Link>
            ))}
            <div className="mt-1 grid grid-cols-2 gap-2 px-1">
              <div className="rounded-lg border border-slate-200 px-2.5 py-2">
                <p className="text-[10px] text-slate-500">صافي مستحق جاهز</p>
                <p className="mt-0.5 font-mono-tabular text-sm font-bold text-emerald-700">
                  {Number(summary?.ready_net_settlement_amount ?? 0).toFixed(2)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 px-2.5 py-2">
                <p className="text-[10px] text-slate-500">شحنات جاهزة للتسوية</p>
                <p className="mt-0.5 font-mono-tabular text-sm font-bold text-slate-900">
                  {summary?.ready_unsettled_count ?? 0}
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className={sectionClass}>
        <div className="flex items-center justify-between px-3 py-2.5">
          <h2 className="text-[12.5px] font-bold text-slate-900">أحدث الشحنات</h2>
          <Link to={`${basePath}/portal/shipments`} className="text-[11px] font-bold text-[var(--tenant-brand)] hover:underline">
            عرض الكل
          </Link>
        </div>
        <div className="grid gap-2.5 px-3 pb-3 min-[641px]:hidden">
          {recentShipments.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-500">
              {loading ? 'جارٍ تحميل الشحنات' : 'لا توجد شحنات مسجلة بعد.'}
            </p>
          ) : (
            recentShipments.map((shipment) => (
              <article key={shipment.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono-tabular text-sm font-bold text-slate-900">{shipment.shipment_number}</p>
                    <p className="mt-1 font-mono-tabular text-[11px] text-slate-500">{shipment.recipient_mobile ?? '—'}</p>
                  </div>
                  <span className="whitespace-nowrap text-xs font-semibold text-slate-700">
                    {SHIPMENT_STATUS_LABELS[shipment.operational_status]}
                  </span>
                </div>
                <dl className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">المرسل إليه</dt>
                    <dd className="text-left text-slate-900">{shipment.recipient_name ?? '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">التحصيل</dt>
                    <dd className="text-left font-mono-tabular text-slate-900">
                      {Number(shipment.recipient_collect_amount).toFixed(2)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">التاريخ</dt>
                    <dd className="text-left font-mono-tabular text-slate-500">{formatDateTime(shipment.created_at)}</dd>
                  </div>
                </dl>
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => setTrackingId(shipment.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Barcode className="h-3 w-3" />
                    تتبع
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
        <div className="hidden overflow-x-auto min-[641px]:block">
          <table data-responsive-table="true" className="shipments-table min-w-full divide-y divide-slate-200 text-right text-xs">
            <thead className="bg-[#F8FAFC] text-slate-600">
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
                    <td data-label="رقم الشحنة" className="px-4 py-3 font-mono-tabular font-semibold text-slate-900">{shipment.shipment_number}</td>
                    <td data-label="المرسل إليه" className="px-4 py-3 text-slate-800">
                      {shipment.recipient_name ?? '—'}
                      <span className="block font-mono-tabular text-[10.5px] text-slate-500">{shipment.recipient_mobile ?? ''}</span>
                    </td>
                    <td data-label="الحالة" className="px-4 py-3 font-semibold text-slate-800">{SHIPMENT_STATUS_LABELS[shipment.operational_status]}</td>
                    <td data-label="التحصيل" className="px-4 py-3 font-mono-tabular text-slate-700">{Number(shipment.recipient_collect_amount).toFixed(2)}</td>
                    <td data-label="التاريخ" className="px-4 py-3 font-mono-tabular whitespace-nowrap text-slate-500">{formatDateTime(shipment.created_at)}</td>
                    <td data-label="إجراء" className="px-4 py-3">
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
