import {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {CompanyLetterhead, CompanyLetterheadFooter} from '@/components/common/CompanyLetterhead';
import {LoadingState} from '@/components/ui/LoadingState';
import {buildTenantBasePath} from '@/config/brand';
import {getShipmentDetail} from '@/features/shipments/shipmentsService';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {formatDateTime} from '@/lib/formatters';
import {
  SHIPMENT_STATUS_LABELS,
  type ShipmentFullDetail,
  type ShipmentOperationalStatus,
} from '@/types/shipments';
import {Check, Copy, MessageSquare, Printer, Truck, X} from 'lucide-react';

const STAGES: ReadonlyArray<{
  readonly key: string;
  readonly label: string;
  readonly statuses: readonly ShipmentOperationalStatus[];
}> = [
  {key: 'request', label: 'طلب شحن', statuses: ['created', 'pickup_scheduled']},
  {
    key: 'pickup',
    label: 'قيد الالتقاط',
    statuses: ['pickup_scheduled', 'picked_up', 'in_warehouse', 'in_transit_branch', 'out_for_delivery', 'delivered', 'partially_delivered', 'delivery_failed', 'rescheduled', 'return_to_sender', 'returned'],
  },
  {
    key: 'warehouse',
    label: 'بالمخزن',
    statuses: ['picked_up', 'in_warehouse', 'in_transit_branch', 'out_for_delivery', 'delivered', 'partially_delivered', 'delivery_failed', 'rescheduled', 'return_to_sender', 'returned'],
  },
  {
    key: 'delivery',
    label: 'قيد التوصيل',
    statuses: ['out_for_delivery', 'delivered', 'partially_delivered', 'delivery_failed', 'rescheduled'],
  },
  {key: 'delivered', label: 'تم التسليم', statuses: ['delivered', 'partially_delivered']},
];

export function ShipmentTrackingDialog({
  open,
  shipmentId,
  onClose,
}: {
  readonly open: boolean;
  readonly shipmentId: string | null;
  readonly onClose: () => void;
}) {
  const {tenant} = useTenantWorkspace();
  const [detail, setDetail] = useState<ShipmentFullDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !shipmentId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setDetail(null);
    void getShipmentDetail(tenant.id, shipmentId)
      .then((row) => {
        if (active) {
          if (row) setDetail(row);
          else setError('لم يتم العثور على الشحنة.');
        }
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات الشحنة.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, shipmentId, tenant.id]);

  if (!open || !shipmentId) return null;

  const shipment = detail?.shipment;
  const recipient = detail?.parties.find((party) => party.party_type === 'recipient');
  const sender = detail?.parties.find((party) => party.party_type === 'sender');
  const status = shipment?.operational_status;
  const trackingUrl = shipment?.barcode_token
    ? `${window.location.origin}${buildTenantBasePath(tenant.slug)}/track/${shipment.barcode_token}`
    : '';

  const copyTracking = async () => {
    if (!trackingUrl) return;
    try {
      await navigator.clipboard.writeText(trackingUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="تتبع الشحنة" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-3 sm:items-center sm:p-5">
      <div className="my-2 w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 print:hidden">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">تتبع الشحنة</p>
            <h2 className="font-mono-tabular text-base font-bold text-slate-900">{shipment?.shipment_number ?? shipmentId}</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => void copyTracking()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              مشاركة
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
              <Printer className="h-3.5 w-3.5" />
              طباعة
            </button>
            <Link
              to={`${buildTenantBasePath(tenant.slug)}/app/messaging?shipment=${shipmentId}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              محادثة
            </Link>
            <button type="button" onClick={onClose} aria-label="إغلاق" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-4">
          {loading ? (
            <div className="py-10"><LoadingState label="جارٍ تحميل الشحنة" /></div>
          ) : error ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
          ) : shipment ? (
            <>
              <div className="mb-3 hidden print:block">
                <CompanyLetterhead compact />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[10.5px] font-semibold text-slate-500">المرسل إليه</p>
                  <p className="mt-0.5 text-sm font-bold text-slate-900">{recipient?.name ?? '—'}</p>
                  <p className="font-mono-tabular text-[11px] text-slate-600" dir="ltr">{recipient?.mobile ?? '—'}</p>
                  <p className="mt-1 text-[11px] text-slate-600">{recipient?.address_line ?? '—'}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[10.5px] font-semibold text-slate-500">الراسل / التاجر</p>
                  <p className="mt-0.5 text-sm font-bold text-slate-900">{sender?.name ?? '—'}</p>
                  <p className="font-mono-tabular text-[11px] text-slate-600" dir="ltr">{sender?.mobile ?? '—'}</p>
                  <p className="mt-1 text-[11px] text-slate-600">{sender?.address_line ?? '—'}</p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <span className="block text-[10px] text-slate-500">الحالة</span>
                  <strong className="text-slate-900">{status ? SHIPMENT_STATUS_LABELS[status] : '—'}</strong>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <span className="block text-[10px] text-slate-500">القطع / الوزن</span>
                  <strong className="font-mono-tabular text-slate-900">{shipment.pieces_count} · {shipment.chargeable_weight_kg} كجم</strong>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <span className="block text-[10px] text-slate-500">التحصيل</span>
                  <strong className="font-mono-tabular text-slate-900">{Number(shipment.recipient_collect_amount).toFixed(2)}</strong>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <span className="block text-[10px] text-slate-500">رسوم الشحن</span>
                  <strong className="font-mono-tabular text-slate-900">{Number(shipment.total_shipping_fee).toFixed(2)}</strong>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-5 gap-1.5">
                {STAGES.map((stage) => {
                  const done = status ? stage.statuses.includes(status) : false;
                  return (
                    <div key={stage.key} className={`rounded-lg border px-1.5 py-2 text-center ${done ? 'border-[var(--tenant-brand)] bg-[#E8F1FC]' : 'border-slate-200 bg-white'}`}>
                      <span className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${done ? 'bg-[var(--tenant-brand)] text-white' : 'bg-slate-100 text-slate-400'}`}>
                        {done ? <Truck className="h-3 w-3" /> : '·'}
                      </span>
                      <p className={`mt-1 text-[10px] font-semibold ${done ? 'text-[#174A9C]' : 'text-slate-400'}`}>{stage.label}</p>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 overflow-hidden rounded-lg border border-slate-200">
                <div className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-700">سجل الحالات</div>
                <table className="min-w-full text-right text-[11px]">
                  <thead className="bg-white text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-semibold">التاريخ</th>
                      <th className="px-3 py-2 font-semibold">الكود</th>
                      <th className="px-3 py-2 font-semibold">الحالة</th>
                      <th className="px-3 py-2 font-semibold">ملاحظات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detail.events.length === 0 ? (
                      <tr><td colSpan={4} className="px-3 py-5 text-center text-slate-500">لا توجد حركات مسجلة بعد.</td></tr>
                    ) : (
                      detail.events.map((event) => (
                        <tr key={event.id}>
                          <td className="px-3 py-2 font-mono-tabular text-slate-600 whitespace-nowrap">{formatDateTime(event.created_at)}</td>
                          <td className="px-3 py-2 font-mono-tabular text-slate-700">{event.event_code}</td>
                          <td className="px-3 py-2 font-semibold text-slate-800">
                            {SHIPMENT_STATUS_LABELS[event.to_status as ShipmentOperationalStatus] ?? event.to_status}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{event.notes ?? '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="hidden print:block">
                <CompanyLetterheadFooter />
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
