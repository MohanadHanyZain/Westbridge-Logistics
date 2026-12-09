import {useEffect, useMemo, useState} from 'react';
import {CourierMapCanvas, type CourierMapMarkerItem} from '@/features/couriers/CourierMapCanvas';
import {listShipmentLocationEvents} from '@/features/couriers/couriersService';
import type {ShipmentOperationalStatus} from '@/types/shipments';
import {MapPinned, X} from 'lucide-react';

interface ShipmentLocationDialogProps {
  readonly open: boolean;
  readonly tenantId: string;
  readonly shipmentId: string;
  readonly shipmentNumber: string;
  readonly status: ShipmentOperationalStatus;
  readonly onClose: () => void;
}

/**
 * Shows where the courier stood when the delivery or failure was recorded.
 * This is the evidence used when a buyer says "the courier never came".
 */
export function ShipmentLocationDialog({
  open,
  tenantId,
  shipmentId,
  shipmentNumber,
  status,
  onClose,
}: ShipmentLocationDialogProps) {
  const [markers, setMarkers] = useState<readonly CourierMapMarkerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    void listShipmentLocationEvents(tenantId, shipmentId)
      .then((events) => {
        if (!active) return;
        setMarkers(
          events.map((event, index) => ({
            id: event.id,
            lat: event.lat,
            lng: event.lng,
            title:
              event.event_type === 'pickup_stop'
                ? 'التقاط الشحنة'
                : status === 'delivered' || status === 'partially_delivered'
                  ? 'موقع التسليم'
                  : 'موقع التعذر / المحاولة',
            subtitle: event.notes ?? 'موقع مسجل عند تنفيذ العملية',
            recordedAt: event.recorded_at,
            shipmentNumber,
            accuracyMeters: event.accuracy_meters,
            tone:
              event.event_type === 'pickup_stop'
                ? ('pickup' as const)
                : status === 'delivered' || status === 'partially_delivered'
                  ? ('delivered' as const)
                  : ('failed' as const),
            orderNumber: index + 1,
          })),
        );
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'تعذر تحميل المواقع.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, tenantId, shipmentId, shipmentNumber, status]);

  const title = useMemo(() => {
    if (status === 'delivered' || status === 'partially_delivered') return 'موقع التسليم على الخريطة';
    return 'موقع التعذر / المحاولة على الخريطة';
  }, [status]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[130] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center sm:p-5"
    >
      <div className="my-3 w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:p-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="inline-flex items-center gap-2 text-base font-bold text-slate-900">
              <MapPinned className="h-4 w-4 text-slate-500" />
              {title}
            </h2>
            <p className="mt-1 font-mono-tabular text-xs text-slate-500">{shipmentNumber}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الخريطة"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">
          {loading ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              جارٍ تحميل النقاط...
            </p>
          ) : error ? (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          ) : (
            <CourierMapCanvas
              markers={markers}
              emptyTitle="لا يوجد موقع مسجل لهذه الشحنة"
              emptyDescription="يُسجَّل الموقع تلقائيًا لحظة تأكيد التسليم أو التعذر من بوابة المندوب."
            />
          )}
        </div>
      </div>
    </div>
  );
}
