import {useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent} from 'react';
import {Link} from 'react-router-dom';
import {buildTenantBasePath} from '@/config/brand';
import {BarcodeScanDialog} from '@/components/ui/BarcodeScanDialog';
import {CompanyLetterhead} from '@/components/common/CompanyLetterhead';
import {PushNotificationCard} from '@/components/common/PushNotificationCard';
import {LoadingOverlay, LoadingState} from '@/components/ui/LoadingState';
import {listExceptionReasons} from '@/features/definitions/definitionsService';
import {DeliveryExecutionModal} from '@/features/delivery/DeliveryExecutionModal';
import {getTenantDeliveryPolicy, listCourierMyTasks, recordCourierPickupResult} from '@/features/delivery/deliveryService';
import {
  getCourierCustodyOverview,
  getCourierLedger,
  listCourierCollectionVouchers,
  listCourierCommissionPayouts,
  listCourierPayableCommissions,
  listCourierUncollectedCashShipments,
} from '@/features/finance/financeService';
import {
  getTenantMapsSettings,
  listCourierMovementsTimeline,
  recordCourierLocationEvent,
} from '@/features/couriers/couriersService';
import {getBrowserDeviceFingerprint} from '@/lib/maps';
import {registerShipmentAttachment, uploadPrivateAttachment} from '@/features/messaging/messagingService';
import {CourierMapCanvas, type CourierMapMarkerItem} from '@/features/couriers/CourierMapCanvas';
import {useTenantWorkspace} from '@/features/tenants/TenantWorkspaceContext';
import {formatDateTime} from '@/lib/formatters';
import type {DeliveryExceptionReasonRecord} from '@/types/definitions';
import type {
  CourierPortalTasksFeed,
  DeliveryExecutionOutcome,
  TenantDeliveryPolicyRecord,
} from '@/types/delivery';
import type {
  CourierCollectionVoucherRecord,
  CourierCommissionPayoutRecord,
  CourierCustodyOverviewRecord,
  CourierLedgerResult,
  PayableCommissionShipmentItem,
  UncollectedCashShipmentItem,
} from '@/types/finance';
import type {CourierMovementsTimelineResult} from '@/types/couriers';
import type {TenantMapsSettingsRecord} from '@/types/couriers';
import {
  SHIPMENT_STATUS_LABELS,
  type ShipmentListItem,
  type ShipmentOperationalStatus,
} from '@/types/shipments';
import {
  ArrowLeft,
  Barcode,
  Camera,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  ImagePlus,
  MapPin,
  MessageCircle,
  MessageSquare,
  Navigation,
  Package,
  Phone,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Truck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';

type StatKey = 'all' | 'pickup' | 'out' | 'failed' | 'returns' | 'delivered';
type PartyMode = 'pickup' | 'delivery' | 'return';
type PortalView = 'shipments' | 'map' | 'settlement' | 'statement';

const STAT_META: ReadonlyArray<{key: StatKey; label: string; statuses: readonly ShipmentOperationalStatus[]}> = [
  {key: 'all', label: 'إحصاءات الشحنات', statuses: []},
  {key: 'pickup', label: 'قيد الالتقاط', statuses: ['created', 'pickup_scheduled', 'picked_up']},
  {key: 'out', label: 'قيد التوصيل', statuses: ['out_for_delivery']},
  {key: 'failed', label: 'لم يتم التوصيل', statuses: ['delivery_failed', 'rescheduled']},
  {key: 'returns', label: 'قيد الارتجاع', statuses: ['return_to_sender', 'out_for_return']},
  {key: 'delivered', label: 'شحنات مسلمة', statuses: ['delivered', 'partially_delivered']},
];

function partyModeFor(status: ShipmentOperationalStatus): PartyMode {
  if (status === 'pickup_scheduled' || status === 'created') return 'pickup';
  if (status === 'return_to_sender' || status === 'out_for_return' || status === 'return_in_warehouse' || status === 'returned') return 'return';
  return 'delivery';
}

function mapsUrl(label: string | null | undefined): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(label ?? '')}`;
}

export function CourierPortalPage() {
  const {tenant, membership, boundCourierId} = useTenantWorkspace();
  const basePath = `${buildTenantBasePath(tenant.slug)}/app`;

  const hasCourierIdentity =
    membership.account_subject_type === 'courier' ||
    membership.role_key === 'delivery_agent' ||
    Boolean(boundCourierId);
  const isBoundCourierAccount = hasCourierIdentity && Boolean(boundCourierId);

  const [feed, setFeed] = useState<CourierPortalTasksFeed | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapTimeline, setMapTimeline] = useState<CourierMovementsTimelineResult | null>(null);
  const [currentGpsMarker, setCurrentGpsMarker] = useState<{
    readonly lat: number;
    readonly lng: number;
    readonly recordedAt: string;
  } | null>(null);
  const [exceptionReasons, setExceptionReasons] = useState<readonly DeliveryExceptionReasonRecord[]>([]);
  const [policy, setPolicy] = useState<TenantDeliveryPolicyRecord>({
    tenant_id: tenant.id,
    max_delivery_attempts: 3,
    retry_extra_fee: 0,
    require_pod_on_delivery: false,
  });
  const [mapsPolicy, setMapsPolicy] = useState<TenantMapsSettingsRecord>({
    tenant_id: tenant.id,
    location_retention_days: 90,
    gps_ping_interval_seconds: 30,
    require_gps_on_delivery: false,
  });
  const [custody, setCustody] = useState<CourierCustodyOverviewRecord | null>(null);
  const [unsettled, setUnsettled] = useState<readonly UncollectedCashShipmentItem[]>([]);
  const [commissions, setCommissions] = useState<readonly PayableCommissionShipmentItem[]>([]);
  const [vouchers, setVouchers] = useState<readonly CourierCollectionVoucherRecord[]>([]);
  const [payouts, setPayouts] = useState<readonly CourierCommissionPayoutRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [view, setView] = useState<PortalView>('shipments');
  const [stat, setStat] = useState<StatKey>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ShipmentListItem | null>(null);
  const [execOutcome, setExecOutcome] = useState<Exclude<DeliveryExecutionOutcome, 'pending'>>('delivered');
  const [execShipment, setExecShipment] = useState<ShipmentListItem | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [ledger, setLedger] = useState<CourierLedgerResult | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [pickupShipment, setPickupShipment] = useState<ShipmentListItem | null>(null);
  const [pickupOutcome, setPickupOutcome] = useState<'picked_up' | 'pickup_failed'>('picked_up');
  const [pickupReasonId, setPickupReasonId] = useState('');
  const [pickupNotes, setPickupNotes] = useState('');
  const [pickupProof, setPickupProof] = useState<File | null>(null);
  const [pickupProofPreview, setPickupProofPreview] = useState<string | null>(null);
  const pickupCameraRef = useRef<HTMLInputElement | null>(null);
  const pickupGalleryRef = useRef<HTMLInputElement | null>(null);
  const [pickupBusy, setPickupBusy] = useState(false);
  const [dateFrom, setDateFrom] = useState(() => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [mapDateFrom, setMapDateFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [mapDateTo, setMapDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [offlineNotice, setOfflineNotice] = useState(false);
  const courierId = boundCourierId ?? feed?.courier?.id ?? null;
  const feedCacheKey = `courier-feed:${tenant.id}:${boundCourierId ?? 'self'}`;

  const load = useCallback(async () => {
    if (!isBoundCourierAccount) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [tasks, reasons, deliveryPolicy, mapSettings] = await Promise.all([
        listCourierMyTasks(tenant.id, boundCourierId ?? undefined),
        listExceptionReasons(tenant.id).catch(() => []),
        getTenantDeliveryPolicy(tenant.id).catch(() => null),
        getTenantMapsSettings(tenant.id).catch(() => null),
      ]);
      setFeed(tasks);
      setOfflineNotice(false);
      try {
        localStorage.setItem(feedCacheKey, JSON.stringify({savedAt: Date.now(), tasks}));
      } catch {
        // Storage can be full or blocked; the live feed still works.
      }
      setExceptionReasons(reasons.filter((reason) => reason.is_active));
      if (deliveryPolicy) setPolicy(deliveryPolicy);
      if (mapSettings) {
        setMapsPolicy({
          ...mapSettings,
          gps_ping_interval_seconds:
            mapSettings.gps_ping_interval_seconds >= 15 && mapSettings.gps_ping_interval_seconds <= 600
              ? mapSettings.gps_ping_interval_seconds
              : 30,
        });
      }

      const resolvedCourierId = boundCourierId ?? tasks.courier?.id ?? null;
      if (resolvedCourierId) {
        const [custodyRows, unsettledRows, commissionRows, voucherRows, payoutRows] = await Promise.all([
          getCourierCustodyOverview(tenant.id, resolvedCourierId).catch(() => []),
          listCourierUncollectedCashShipments(tenant.id, resolvedCourierId).catch(() => []),
          listCourierPayableCommissions(tenant.id, resolvedCourierId).catch(() => []),
          listCourierCollectionVouchers(tenant.id).catch(() => []),
          listCourierCommissionPayouts(tenant.id).catch(() => []),
        ]);
        setCustody(custodyRows.find((row) => row.courier_id === resolvedCourierId) ?? null);
        setUnsettled(unsettledRows);
        setCommissions(commissionRows);
        setVouchers(voucherRows.filter((row) => row.courier_id === resolvedCourierId));
        setPayouts(payoutRows.filter((row) => row.courier_id === resolvedCourierId));
      }
    } catch (err) {
      // Offline start: show the last saved task list instead of a full error.
      try {
        const cached = localStorage.getItem(feedCacheKey);
        if (cached) {
          const parsed = JSON.parse(cached) as {tasks?: CourierPortalTasksFeed};
          if (parsed.tasks) {
            setFeed(parsed.tasks);
            setOfflineNotice(true);
            setError(null);
            return;
          }
        }
      } catch {
        // Ignore a broken cache and show the normal error below.
      }
      setError(err instanceof Error ? err.message : 'تعذر تحميل مهام المندوب.');
    } finally {
      setLoading(false);
    }
  }, [tenant.id, boundCourierId, isBoundCourierAccount, feedCacheKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const shipments = feed?.shipments ?? [];

  const counts = useMemo(() => {
    const byStatus = (statuses: readonly ShipmentOperationalStatus[]) =>
      statuses.length === 0 ? shipments.length : shipments.filter((row) => statuses.includes(row.operational_status)).length;
    return {
      all: byStatus([]),
      pickup: byStatus(STAT_META.find((row) => row.key === 'pickup')!.statuses),
      out: byStatus(STAT_META.find((row) => row.key === 'out')!.statuses),
      failed: byStatus(STAT_META.find((row) => row.key === 'failed')!.statuses),
      returns: byStatus(STAT_META.find((row) => row.key === 'returns')!.statuses),
      delivered: byStatus(STAT_META.find((row) => row.key === 'delivered')!.statuses),
    } as Record<StatKey, number>;
  }, [shipments]);

  const visibleShipments = useMemo(() => {
    const statuses = STAT_META.find((row) => row.key === stat)?.statuses ?? [];
    const term = search.trim().toLowerCase();
    return shipments.filter((row) => {
      if (statuses.length > 0 && !statuses.includes(row.operational_status)) return false;
      if (!term) return true;
      return [
        row.shipment_number,
        row.barcode_token,
        row.recipient_name ?? '',
        row.recipient_mobile ?? '',
        row.recipient_address ?? '',
        row.sender_name ?? '',
        row.sender_mobile ?? '',
        row.sender_address ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [shipments, stat, search]);

  const recipientById = useMemo(
    () => new Map(shipments.map((row) => [row.id, row.recipient_name ?? '—'])),
    [shipments],
  );

  const totals = useMemo(() => {
    const collectionsInRange = unsettled.filter((row) => {
      const date = (row.delivered_at ?? '').slice(0, 10);
      return date >= dateFrom && date <= dateTo;
    });
    const collectionsBefore = unsettled.filter((row) => {
      const date = (row.delivered_at ?? '').slice(0, 10);
      return date && date < dateFrom;
    });
    const vouchersInRange = vouchers.filter((row) => row.status === 'approved' && row.voucher_date >= dateFrom && row.voucher_date <= dateTo);
    const vouchersBefore = vouchers.filter((row) => row.status === 'approved' && row.voucher_date < dateFrom);
    const payoutsInRange = payouts.filter((row) => row.status === 'approved' && row.payout_date >= dateFrom && row.payout_date <= dateTo);
    const payoutsBefore = payouts.filter((row) => row.status === 'approved' && row.payout_date < dateFrom);

    const sum = (rows: readonly {readonly expected_amount?: number; readonly net_payout_amount?: number; readonly total_collected_amount?: number}[]) =>
      rows.reduce((total, row) => total + Number(row.expected_amount ?? row.net_payout_amount ?? row.total_collected_amount ?? 0), 0);

    const opening = sum(collectionsBefore) - sum(vouchersBefore) - sum(payoutsBefore);
    const collected = sum(collectionsInRange);
    const paid = sum(vouchersInRange) + sum(payoutsInRange);
    const commission = commissions.reduce((total, row) => total + Number(row.accrued_courier_commission ?? 0), 0);

    return {
      opening,
      closing: opening + collected - paid,
      collected,
      paid,
      commission,
      payableCommission: custody?.payable_commission_amount ?? 0,
      uncollectedCash: custody?.uncollected_cash_amount ?? 0,
      cashVouchers: sum(vouchersInRange),
      agentPayouts: sum(payoutsInRange),
    };
  }, [unsettled, vouchers, payouts, commissions, custody, dateFrom, dateTo]);

  /**
   * Event-based capture: take one GPS point at the moment the courier records
   * an operational action (pickup, delivery, failure) and attach it to the
   * shipment. No background pings and no shift tracking.
   */
  const captureEventLocation = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return null;
    try {
      const coords = await new Promise<GeolocationCoordinates>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (position) => resolve(position.coords),
          (geoError) => reject(new Error(geoError.message || 'تعذر تحديد موقع الجهاز.')),
          {enableHighAccuracy: true, timeout: 10000, maximumAge: 15000},
        );
      });
      const point = {
        lat: Number(coords.latitude.toFixed(6)),
        lng: Number(coords.longitude.toFixed(6)),
        accuracy: Number.isFinite(coords.accuracy) ? Number(coords.accuracy.toFixed(1)) : null,
      };
      setCurrentGpsMarker({lat: point.lat, lng: point.lng, recordedAt: new Date().toISOString()});
      return point;
    } catch {
      return null;
    }
  }, []);

  const recordEventLocation = useCallback(
    async (
      shipmentId: string,
      eventType: 'pickup_stop' | 'delivery_attempt',
      notes: string,
    ) => {
      if (!boundCourierId) return;
      const point = await captureEventLocation();
      if (!point) return;
      try {
        const record = await recordCourierLocationEvent(tenant.id, {
          courier_id: boundCourierId,
          shipment_id: shipmentId,
          event_type: eventType,
          lat: point.lat,
          lng: point.lng,
          accuracy_meters: point.accuracy,
          source: 'gps_browser',
          device_fingerprint: getBrowserDeviceFingerprint(),
          device_label: 'بوابة المندوب',
          notes,
        });
        setMapTimeline((previous) =>
          previous ? {...previous, events: [...previous.events, record]} : previous,
        );
      } catch {
        // Location is a supporting proof; the operational action still succeeds.
      }
    },
    [tenant.id, boundCourierId, captureEventLocation],
  );

  const loadMapTimeline = useCallback(async () => {
    if (!courierId) {
      setMapTimeline(null);
      return;
    }
    setMapLoading(true);
    try {
      const result = await listCourierMovementsTimeline(tenant.id, courierId, mapDateFrom, mapDateTo);
      setMapTimeline(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل سجل مسار المندوب.');
    } finally {
      setMapLoading(false);
    }
  }, [tenant.id, courierId, mapDateFrom, mapDateTo]);

  useEffect(() => {
    if (view === 'map') void loadMapTimeline();
  }, [view, loadMapTimeline]);

  const loadLedger = useCallback(async () => {
    if (!courierId) {
      setLedger(null);
      return;
    }
    setLedgerLoading(true);
    try {
      setLedger(await getCourierLedger(tenant.id, courierId, dateFrom, dateTo));
    } catch {
      setLedger(null);
    } finally {
      setLedgerLoading(false);
    }
  }, [tenant.id, courierId, dateFrom, dateTo]);

  useEffect(() => {
    if (view === 'statement') void loadLedger();
  }, [view, loadLedger]);

  const openPickup = (shipment: ShipmentListItem, outcome: 'picked_up' | 'pickup_failed') => {
    setSelected(null);
    setPickupShipment(shipment);
    setPickupOutcome(outcome);
    setPickupReasonId(exceptionReasons[0]?.id ?? '');
    setPickupNotes('');
    setPickupProof(null);
    setPickupProofPreview(null);
    setError(null);
  };

  const handlePickupProofChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('إثبات الالتقاط يجب أن يكون صورة.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('حجم الصورة أكبر من 8 ميجابايت.');
      return;
    }
    setError(null);
    setPickupProof(file);
    setPickupProofPreview(URL.createObjectURL(file));
  };

  const submitPickup = async () => {
    if (!pickupShipment) return;
    if (!pickupProof) {
      setError('صورة الإثبات إجبارية: صوّر الشحنة أو باب التاجر قبل الحفظ.');
      return;
    }
    setPickupBusy(true);
    setError(null);
    try {
      const locationPromise = recordEventLocation(
        pickupShipment.id,
        pickupOutcome === 'pickup_failed' ? 'delivery_attempt' : 'pickup_stop',
        pickupOutcome === 'pickup_failed' ? 'تعذر الالتقاط من التاجر' : 'تأكيد الالتقاط من التاجر',
      );
      await recordCourierPickupResult(tenant.id, {
        shipment_id: pickupShipment.id,
        outcome: pickupOutcome,
        exception_reason_id: pickupOutcome === 'pickup_failed' ? pickupReasonId || null : null,
        notes: pickupNotes.trim() || null,
      });
      await locationPromise;

      try {
        const draft = await uploadPrivateAttachment(
          tenant.id,
          'delivery-proof',
          'delivery_proof',
          pickupShipment.id,
          pickupProof,
          8,
        );
        await registerShipmentAttachment(tenant.id, pickupShipment.id, {
          ...draft,
          category: pickupOutcome === 'picked_up' ? 'delivery_proof' : 'exception_photo',
          visibility: 'internal',
          notes: pickupOutcome === 'picked_up' ? 'إثبات التقاط من التاجر' : 'إثبات تعذر الالتقاط',
        });
      } catch {
        // The pickup result stays saved even when the photo upload fails.
      }

      setPickupShipment(null);
      setPickupProof(null);
      setPickupProofPreview(null);
      await load();
      setFeedback(
        pickupOutcome === 'picked_up'
          ? `تم تأكيد التقاط الشحنة ${pickupShipment.shipment_number} من التاجر.`
          : `تم تسجيل تعذر التقاط الشحنة ${pickupShipment.shipment_number}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ نتيجة الالتقاط.');
    } finally {
      setPickupBusy(false);
    }
  };

  const courierMapMarkers = useMemo<readonly CourierMapMarkerItem[]>(() => {
    const events = mapTimeline?.events ?? [];
    const toneFor = (eventType: string, status?: string | null): CourierMapMarkerItem['tone'] => {
      if (eventType === 'pickup_stop') return 'pickup';
      if (eventType === 'delivery_attempt') {
        if (status === 'delivered' || status === 'partially_delivered') return 'delivered';
        return 'failed';
      }
      return 'ping';
    };
    const markers: CourierMapMarkerItem[] = events.map((event, index) => ({
      id: event.id,
      lat: event.lat,
      lng: event.lng,
      title:
        event.event_type === 'pickup_stop'
          ? 'التقاط شحنة'
          : event.event_type === 'delivery_attempt'
            ? `عملية على الشحنة${event.shipment_number ? ` ${event.shipment_number}` : ''}`
            : 'نقطة موقع',
      subtitle: event.notes ?? 'موقع مسجل من بوابة المندوب',
      accuracyMeters: event.accuracy_meters,
      recordedAt: event.recorded_at,
      shipmentNumber: event.shipment_number ?? null,
      tone: toneFor(event.event_type, event.shipment_status),
      orderNumber: index + 1,
    }));
    const latestEvent = events[events.length - 1];
    if (
      currentGpsMarker &&
      (!latestEvent || latestEvent.recorded_at !== currentGpsMarker.recordedAt)
    ) {
      markers.push({
        id: 'current-gps',
        lat: currentGpsMarker.lat,
        lng: currentGpsMarker.lng,
        title: 'موقعي الحالي',
        subtitle: 'آخر موقع أرسلته هذه البوابة',
        recordedAt: currentGpsMarker.recordedAt,
        tone: 'live' as const,
      });
    }
    return markers;
  }, [mapTimeline, currentGpsMarker]);

  const openExecution = (shipment: ShipmentListItem, outcome: Exclude<DeliveryExecutionOutcome, 'pending'>) => {
    setSelected(null);
    setExecOutcome(outcome);
    setExecShipment(shipment);
  };

  if (!isBoundCourierAccount) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        هذا الحساب ليس مرتبطًا بمندوب توصيل. تواصل مع إدارة الشركة لربط الحساب بمندوب.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {busy ? <LoadingOverlay label="جارٍ حفظ حركة الشحنة" /> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-slate-400">بوابة المندوب · {tenant.name}</p>
            <h1 className="mt-1 text-lg font-extrabold text-slate-900">
              مهام اليوم{feed?.courier?.name ? ` · ${feed.courier.name}` : ''}
            </h1>
            <p className="mt-1 font-mono-tabular text-[11px] text-slate-500">
              {feed?.courier?.code ? `${feed.courier.code} · ` : ''}
              {new Date().toLocaleDateString('ar-EG', {weekday: 'long', day: 'numeric', month: 'long'})}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--tenant-brand)] px-3.5 py-2 text-xs font-bold text-white hover:brightness-95"
            >
              <Barcode className="h-4 w-4" />
              مسح باركود الشحنة
            </button>
            <Link
              to={`${basePath}/messaging`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <MessageSquare className="h-4 w-4" />
              الرسائل
            </Link>
          </div>
        </div>
      </section>

      <PushNotificationCard tenantId={tenant.id} />

      {offlineNotice ? (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          لا يوجد اتصال بالإنترنت. هذه آخر نسخة محفوظة من مهامك، وتظهر عند عودة الاتصال.
        </div>
      ) : null}
      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div> : null}
      {feedback ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{feedback}</div> : null}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-6" aria-label="إحصائيات المندوب">
        {STAT_META.map((card) => {
          const active = stat === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setStat(card.key);
                setView('shipments');
              }}
              className={`rounded-xl border bg-white p-3.5 text-right transition-colors ${
                active ? 'border-[var(--tenant-brand)] ring-1 ring-[var(--tenant-brand)]' : 'border-slate-200 hover:border-[var(--tenant-brand)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500">{card.label}</span>
                {card.key === 'failed' ? (
                  <XCircle className="h-4 w-4 text-rose-500" />
                ) : card.key === 'returns' ? (
                  <RotateCcw className="h-4 w-4 text-amber-500" />
                ) : card.key === 'out' ? (
                  <Truck className="h-4 w-4 text-[#2876D2]" />
                ) : card.key === 'pickup' ? (
                  <ClipboardList className="h-4 w-4 text-[#20B9B0]" />
                ) : (
                  <Package className="h-4 w-4 text-[var(--tenant-brand)]" />
                )}
              </div>
              <p className="mt-1.5 font-mono-tabular text-2xl font-extrabold text-slate-900">
                {loading ? '—' : counts[card.key].toLocaleString('en-US')}
              </p>
            </button>
          );
        })}
      </section>

      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
        {(
          [
            {key: 'shipments', label: 'بيانات الشحنات', icon: Package},
            {key: 'map', label: 'خريطة مساري', icon: MapPin},
            {key: 'settlement', label: 'قيد التسوية', icon: FileSpreadsheet},
            {key: 'statement', label: 'كشف الحساب', icon: Wallet},
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setView(tab.key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              view === tab.key ? 'bg-[var(--tenant-brand)] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <tab.icon className="h-3.5 w-3.5" />
            {tab.label === 'بيانات الشحنات' ? <span className="sr-only">شحنات المهام المسندة</span> : null}
            {tab.label}
          </button>
        ))}
      </div>

      {view === 'map' ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <label className="block">
              <span className="text-[11px] font-semibold text-slate-600">من تاريخ</span>
              <input
                type="date"
                value={mapDateFrom}
                onChange={(event) => setMapDateFrom(event.target.value)}
                className="mt-1 block"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold text-slate-600">إلى تاريخ</span>
              <input
                type="date"
                value={mapDateTo}
                onChange={(event) => setMapDateTo(event.target.value)}
                className="mt-1 block"
              />
            </label>
            <p className="text-xs text-slate-500">
              تُسجَّل نقطة الموقع تلقائيًا عند كل التقاط أو تسليم أو تعذر تسليم، وتظهر مرقمة حسب ترتيب العمليات.
            </p>
            {mapLoading ? (
              <div className="ms-auto"><LoadingState label="جارٍ تحميل المسار" /></div>
            ) : null}
          </div>
          <CourierMapCanvas
            markers={courierMapMarkers}
            drawRouteLine
            emptyTitle="لا توجد إحداثيات مسجلة خلال الفترة"
            emptyDescription="تظهر النقاط تلقائيًا بعد كل التقاط أو تسليم أو تعذر تسليم خلال الفترة المحددة."
          />
        </section>
      ) : null}

      {view === 'shipments' ? (
        <section className="space-y-3">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute end-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="بحث برقم الشحنة أو الباركود أو المستلم..."
                aria-label="بحث في شحنات المندوب"
                className="w-full pe-9"
              />
            </div>
          </div>

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white py-10"><LoadingState label="جارٍ تحميل المهام" /></div>
          ) : visibleShipments.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center">
              <Package className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-600">لا توجد شحنات في هذا القسم</p>
              <p className="mt-1 text-xs text-slate-500">ستظهر الشحنات هنا بمجرد إسنادها إليك من الشركة.</p>
            </div>
          ) : (
            <div className="grid gap-2.5">
              {visibleShipments.map((shipment) => {
                const mode = partyModeFor(shipment.operational_status);
                const isPickup = mode === 'pickup';
                const isReturn = mode === 'return';
                const partyName = isPickup || isReturn ? shipment.sender_name : shipment.recipient_name;
                const partyMobile = isPickup || isReturn ? shipment.sender_mobile : shipment.recipient_mobile;
                const partyAddress = isPickup || isReturn
                  ? [shipment.sender_governorate_name, shipment.sender_region_name, shipment.sender_address]
                      .filter(Boolean)
                      .join(' · ')
                  : [shipment.recipient_governorate_name, shipment.recipient_region_name, shipment.recipient_address]
                      .filter(Boolean)
                      .join(' · ');
                const canDeliver = ['out_for_delivery', 'rescheduled', 'delivery_failed'].includes(shipment.operational_status);
                const canPickup = ['created', 'pickup_scheduled'].includes(shipment.operational_status);
                const showCollect = !isPickup && !isReturn && shipment.payment_term_code === 'COD';
                const messageText = encodeURIComponent(
                  `مرحبًا، بخصوص شحنة ${shipment.shipment_number}` +
                    (showCollect ? ` — مبلغ التحصيل ${Number(shipment.recipient_collect_amount).toFixed(2)} ج.م` : ''),
                );

                return (
                  <article key={shipment.id} className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono-tabular text-[13px] font-bold text-slate-900">{shipment.shipment_number}</p>
                        <p className="mt-0.5 text-[10.5px] font-semibold text-slate-400">
                          {isPickup ? 'الاستلام من التاجر' : isReturn ? 'تسليم المرتجع للتاجر' : 'التسليم للمستلم'}
                        </p>
                        <p className="mt-0.5 text-[12.5px] font-semibold text-slate-800">{partyName ?? '—'}</p>
                        <p className="mt-0.5 flex items-start gap-1 text-[11px] text-slate-500">
                          <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>{partyAddress || '—'}</span>
                        </p>
                        <p className="mt-1 font-mono-tabular text-[11px] text-slate-500" dir="ltr">{partyMobile ?? ''}</p>
                        {shipment.package_description ? (
                          <p className="mt-0.5 text-[11px] text-slate-500">المحتوى: {shipment.package_description}</p>
                        ) : null}
                        <p className={`mt-0.5 text-[11px] font-semibold ${shipment.allow_package_opening ? 'text-emerald-700' : 'text-rose-700'}`}>
                          فتح الطرد: {shipment.allow_package_opening ? 'مسموح' : 'غير مسموح'}
                        </p>
                      </div>
                      <div className="text-left">
                        <span className="inline-flex rounded-full border border-slate-200 px-2 py-0.5 text-[10.5px] font-bold text-slate-700">
                          {SHIPMENT_STATUS_LABELS[shipment.operational_status]}
                        </span>
                        {shipment.payment_term_code === 'PREPAID' ? (
                          <span className="ms-1 inline-flex rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10.5px] font-bold text-sky-700">
                            مدفوعة مسبقاً · التحصيل: 0.00 ج.م
                          </span>
                        ) : null}
                        {showCollect ? (
                          <>
                            <p className="mt-1.5 font-mono-tabular text-sm font-bold text-slate-900">
                              {Number(shipment.recipient_collect_amount).toFixed(2)}
                            </p>
                            <p className="text-[10px] text-slate-400">مبلغ التحصيل</p>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => setSelected(shipment)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <ArrowLeft className="h-3 w-3" />
                        التفاصيل
                      </button>
                      {canPickup ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openPickup(shipment, 'picked_up')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            تأكيد الالتقاط من التاجر
                          </button>
                          <button
                            type="button"
                            onClick={() => openPickup(shipment, 'pickup_failed')}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                          >
                            <XCircle className="h-3 w-3" />
                            تعذر الالتقاط
                          </button>
                        </>
                      ) : null}
                      {canDeliver ? (
                        <>
                          <button
                            type="button"
                            aria-label="تسجيل التسليم / التعذر"
                            onClick={() => openExecution(shipment, 'delivered')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            تم التسليم
                          </button>
                          <button
                            type="button"
                            onClick={() => openExecution(shipment, 'delivery_failed')}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                          >
                            <XCircle className="h-3 w-3" />
                            لم يتم التسليم
                          </button>
                        </>
                      ) : null}
                      {shipment.operational_status === 'return_to_sender' ? (
                        <span className="text-[11px] font-semibold text-amber-700">بانتظار استلام المخزن للمرتجع — لا يوجد مبلغ تحصيل</span>
                      ) : null}
                      {shipment.operational_status === 'out_for_return' ? (
                        <span className="text-[11px] font-semibold text-amber-700">طرد مرتجع للتسليم للتاجر — لا يوجد مبلغ تحصيل</span>
                      ) : null}
                      {partyMobile ? (
                        <>
                          <a
                            href={`tel:${partyMobile}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Phone className="h-3 w-3" />
                            اتصال
                          </a>
                          <a
                            href={`https://wa.me/${partyMobile.replace(/\D/g, '')}?text=${messageText}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3 w-3" />
                            واتساب
                          </a>
                          <a
                            href={mapsUrl(partyAddress)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Navigation className="h-3 w-3" />
                            الخريطة
                          </a>
                        </>
                      ) : null}
                      <Link
                        to={`${basePath}/messaging?shipment=${shipment.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <MessageSquare className="h-3 w-3" />
                        رسالة
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {view === 'settlement' ? (
        <section className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500">المبلغ المستحق توريده</p>
              <p className="mt-1 font-mono-tabular text-xl font-extrabold text-rose-600">
                {Number(totals.uncollectedCash).toFixed(2)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500">شحنات مسلمة بعهدتك</p>
              <p className="mt-1 font-mono-tabular text-xl font-extrabold text-slate-900">{unsettled.length}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500">عمولتي المستحقة</p>
              <p className="mt-1 font-mono-tabular text-xl font-extrabold text-emerald-700">
                {Number(totals.payableCommission || totals.commission).toFixed(2)}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-right text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">رقم الشحنة</th>
                  <th className="px-4 py-3 font-semibold">المرسل إليه</th>
                  <th className="px-4 py-3 font-semibold">التاريخ</th>
                  <th className="px-4 py-3 font-semibold">الحالة</th>
                  <th className="px-4 py-3 font-semibold">المبلغ المستحق للشركة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unsettled.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">لا توجد مبالغ مستحقة حاليًا.</td></tr>
                ) : (
                  unsettled.map((row) => (
                    <tr key={`${row.shipment_id}-${row.cash_source_type}`}>
                      <td className="px-4 py-3 font-mono-tabular font-semibold text-slate-900">{row.shipment_number}</td>
                      <td className="px-4 py-3 text-slate-800">{recipientById.get(row.shipment_id) ?? row.client_name ?? '—'}</td>
                      <td className="px-4 py-3 font-mono-tabular text-slate-500 whitespace-nowrap">
                        {row.delivered_at ? formatDateTime(row.delivered_at) : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {SHIPMENT_STATUS_LABELS[row.operational_status as ShipmentOperationalStatus] ?? row.operational_status}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular font-bold text-rose-600">
                        - {Number(row.expected_amount).toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {view === 'statement' ? (
        <section className="space-y-3">
          <div className="hidden print:block">
            <CompanyLetterhead compact />
          </div>
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <label className="block">
              <span className="text-[11px] font-semibold text-slate-600">من تاريخ</span>
              <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 block" />
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold text-slate-600">إلى تاريخ</span>
              <input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="mt-1 block" />
            </label>
            <button type="button" onClick={() => window.print()} className="ms-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Printer className="h-3.5 w-3.5" />
              طباعة كشف الحساب
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              {label: 'الرصيد الافتتاحي', value: ledger?.opening_balance ?? 0, tone: 'text-slate-800'},
              {label: 'إجمالي المبالغ المقبوضة (عهدة)', value: ledger?.total_debit ?? 0, tone: 'text-red-600'},
              {label: 'إجمالي المورد للخزينة', value: ledger?.total_credit ?? 0, tone: 'text-emerald-700'},
              {label: 'العمولات المصروفة', value: ledger?.commissions_paid ?? 0, tone: 'text-emerald-700'},
              {label: 'رصيد العهدة الختامي', value: ledger?.closing_balance ?? 0, tone: 'text-[var(--tenant-brand)]'},
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-[10.5px] font-semibold text-slate-500">{card.label}</p>
                <p className={`mt-1 font-mono-tabular text-base font-extrabold ${card.tone}`}>
                  {ledgerLoading ? '—' : Number(card.value).toFixed(2)}
                </p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-right text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">التاريخ</th>
                  <th className="px-4 py-3 font-semibold">المرجع</th>
                  <th className="px-4 py-3 font-semibold">البيان</th>
                  <th className="px-4 py-3 font-semibold">مدين</th>
                  <th className="px-4 py-3 font-semibold">دائن</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerLoading ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">جارٍ تحميل كشف الحساب...</td></tr>
                ) : (ledger?.entries.length ?? 0) === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">لا توجد حركات في الفترة المحددة.</td></tr>
                ) : (
                  ledger!.entries.map((row, index) => (
                    <tr key={`${row.kind}-${row.reference_code}-${index}`}>
                      <td className="px-4 py-2.5 font-mono-tabular text-slate-500">{row.entry_date}</td>
                      <td className="px-4 py-2.5 font-mono-tabular text-slate-700">{row.reference_code}</td>
                      <td className="px-4 py-2.5 text-slate-700">{row.description}</td>
                      <td className="px-4 py-2.5 font-mono-tabular font-semibold text-red-600">
                        {Number(row.debit) > 0 ? `+ ${Number(row.debit).toFixed(2)}` : '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono-tabular font-semibold text-emerald-700">
                        {Number(row.credit) > 0 ? `- ${Number(row.credit).toFixed(2)}` : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">
            المدين (الأحمر) هو مبلغ قبضته من العملاء وأصبح عهدة في ذمتك، والدائن (الأخضر) هو مبلغ وردته للخزينة أو عمولة صُرفت لك.
            رصيد العهدة الختامي يجب أن يصل إلى 0.00 بعد توريد كامل المبالغ.
          </p>
        </section>
      ) : null}

      {selected ? (
        <div role="dialog" aria-modal="true" aria-label="تفاصيل الشحنة" className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div>
                <p className="text-[10.5px] font-semibold text-slate-500">تفاصيل الشحنة</p>
                <p className="font-mono-tabular text-sm font-bold text-slate-900">{selected.shipment_number}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)} aria-label="إغلاق" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              {(() => {
                const mode = partyModeFor(selected.operational_status);
                const isPickup = mode === 'pickup';
                const isReturn = mode === 'return';
                const name = isPickup || isReturn ? selected.sender_name : selected.recipient_name;
                const mobile = isPickup || isReturn ? selected.sender_mobile : selected.recipient_mobile;
                const address = isPickup || isReturn
                  ? [selected.sender_governorate_name, selected.sender_region_name, selected.sender_address].filter(Boolean).join(' · ')
                  : [selected.recipient_governorate_name, selected.recipient_region_name, selected.recipient_address].filter(Boolean).join(' · ');
                return (
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      {isPickup ? 'الراسل / التاجر (مكان الالتقاط)' : isReturn ? 'الراسل / التاجر (مكان إرجاع الطرد)' : 'المرسل إليه'}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900">{name ?? '—'}</p>
                    <p className="font-mono-tabular text-[11px] text-slate-600" dir="ltr">{mobile ?? '—'}</p>
                    <p className="mt-1 text-[11.5px] text-slate-600">{address || '—'}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {mobile ? (
                        <a href={`tel:${mobile}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700">
                          <Phone className="h-3 w-3" /> اتصال
                        </a>
                      ) : null}
                      {mobile ? (
                        <a href={`https://wa.me/${mobile.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
                          <MessageCircle className="h-3 w-3" /> واتساب
                        </a>
                      ) : null}
                      {address ? (
                        <a href={mapsUrl(address)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700">
                          <Navigation className="h-3 w-3" /> الخريطة
                        </a>
                      ) : null}
                    </div>
                  </div>
                );
              })()}
              <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <span className="block text-[10px] text-slate-500">الحالة</span>
                  <strong>{SHIPMENT_STATUS_LABELS[selected.operational_status]}</strong>
                </div>
                {partyModeFor(selected.operational_status) === 'delivery' && selected.payment_term_code === 'COD' ? (
                  <div className="rounded-lg bg-slate-50 px-3 py-2">
                    <span className="block text-[10px] text-slate-500">مبلغ التحصيل</span>
                    <strong className="font-mono-tabular">{Number(selected.recipient_collect_amount).toFixed(2)}</strong>
                  </div>
                ) : (
                  <div className="rounded-lg bg-slate-50 px-3 py-2">
                    <span className="block text-[10px] text-slate-500">نوع الحركة</span>
                    <strong>{partyModeFor(selected.operational_status) === 'pickup' ? 'التقاط من التاجر' : partyModeFor(selected.operational_status) === 'return' ? 'مرتجع — بدون تحصيل' : 'تسليم'}</strong>
                  </div>
                )}
                {selected.payment_term_code === 'PREPAID' ? (
                  <div className="col-span-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sky-900">
                    <span className="block text-[10px] text-sky-700">طريقة الدفع</span>
                    <strong>مدفوعة مسبقاً · التحصيل: 0.00 ج.م</strong>
                  </div>
                ) : null}
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <span className="block text-[10px] text-slate-500">القطع / الوزن</span>
                  <strong className="font-mono-tabular">{selected.pieces_count} · {selected.chargeable_weight_kg} كجم</strong>
                </div>
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <span className="block text-[10px] text-slate-500">فتح الطرد</span>
                  <strong>{selected.allow_package_opening ? 'مسموح' : 'غير مسموح'}</strong>
                </div>
                {selected.package_description ? (
                  <div className="col-span-2 rounded-lg bg-slate-50 px-3 py-2">
                    <span className="block text-[10px] text-slate-500">وصف المحتوى</span>
                    <strong>{selected.package_description}</strong>
                  </div>
                ) : null}
                {selected.notes ? (
                  <div className="col-span-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                    <span className="block text-[10px] text-amber-700">ملاحظات التوصيل</span>
                    <strong>{selected.notes}</strong>
                  </div>
                ) : null}
                <div className="rounded-lg bg-slate-50 px-3 py-2">
                  <span className="block text-[10px] text-slate-500">الباركود</span>
                  <strong className="font-mono-tabular text-[10.5px]">{selected.barcode_token}</strong>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {['created', 'pickup_scheduled'].includes(selected.operational_status) ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openPickup(selected, 'picked_up')}
                      className="flex-1 rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      تأكيد الالتقاط من التاجر
                    </button>
                    <button
                      type="button"
                      onClick={() => openPickup(selected, 'pickup_failed')}
                      className="flex-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      تعذر الالتقاط
                    </button>
                  </>
                ) : ['out_for_delivery', 'rescheduled', 'delivery_failed'].includes(selected.operational_status) ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openExecution(selected, 'delivered')}
                      className="flex-1 rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      تم التسليم
                    </button>
                    <button
                      type="button"
                      onClick={() => openExecution(selected, 'delivery_failed')}
                      className="flex-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      لم يتم التسليم
                    </button>
                  </>
                ) : (
                  <p className="w-full rounded-lg bg-slate-50 px-3 py-2.5 text-center text-[11.5px] font-semibold text-slate-600">
                    {selected.operational_status === 'return_to_sender'
                      ? 'الشحنة في طريقها للمخزن كمرتجع — لا يوجد إجراء تحصيل على المندوب.'
                      : selected.operational_status === 'out_for_return'
                        ? 'مرتجع بعهدتك لتسليمه للتاجر — لا يوجد مبلغ تحصيل.'
                        : 'لا توجد إجراءات ميدانية مطلوبة لهذه الشحنة حاليًا.'}
                  </p>
                )}
              </div>
              <Link
                to={`${basePath}/messaging?shipment=${selected.id}`}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                مراسلة العميل / التاجر بخصوص الشحنة
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {pickupShipment ? (
        <div role="dialog" aria-modal="true" aria-label="تسجيل نتيجة الالتقاط" className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-4 sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-[10.5px] font-semibold text-slate-500">نتيجة الالتقاط من التاجر</p>
                <p className="font-mono-tabular text-sm font-bold text-slate-900">{pickupShipment.shipment_number}</p>
              </div>
              <button type="button" onClick={() => setPickupShipment(null)} aria-label="إغلاق" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-3">
              <div className="rounded-lg border border-slate-200 p-3 text-[11.5px]">
                <p className="font-semibold text-slate-800">{pickupShipment.sender_name ?? '—'}</p>
                <p className="font-mono-tabular text-slate-600" dir="ltr">{pickupShipment.sender_mobile ?? ''}</p>
                <p className="mt-1 text-slate-600">
                  {[pickupShipment.sender_governorate_name, pickupShipment.sender_region_name, pickupShipment.sender_address].filter(Boolean).join(' · ') || '—'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPickupOutcome('picked_up')}
                  className={`rounded-lg border px-3 py-2 text-xs font-bold ${pickupOutcome === 'picked_up' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 text-slate-700'}`}
                >
                  تم الالتقاط
                </button>
                <button
                  type="button"
                  onClick={() => setPickupOutcome('pickup_failed')}
                  className={`rounded-lg border px-3 py-2 text-xs font-bold ${pickupOutcome === 'pickup_failed' ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-200 text-slate-700'}`}
                >
                  تعذر الالتقاط
                </button>
              </div>
              {pickupOutcome === 'pickup_failed' ? (
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-600">سبب تعذر الالتقاط *</span>
                  <select value={pickupReasonId} onChange={(event) => setPickupReasonId(event.target.value)} className="mt-1 w-full">
                    <option value="">اختر السبب...</option>
                    {exceptionReasons.map((reason) => (
                      <option key={reason.id} value={reason.id}>{reason.name}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-3">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                  <ImagePlus className="h-3.5 w-3.5" />
                  صورة إثبات الالتقاط (إجبارية) *
                </p>
                <input ref={pickupCameraRef} type="file" accept="image/*" capture="environment" onChange={handlePickupProofChange} className="hidden" />
                <input ref={pickupGalleryRef} type="file" accept="image/*" onChange={handlePickupProofChange} className="hidden" />
                {pickupProofPreview ? (
                  <div className="mt-2 space-y-2">
                    <img src={pickupProofPreview} alt="معاينة إثبات الالتقاط" className="max-h-40 w-full rounded-lg border border-slate-200 bg-white object-contain" />
                    <button type="button" onClick={() => { setPickupProof(null); setPickupProofPreview(null); }} className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700">
                      <Trash2 className="h-3 w-3" /> حذف الصورة
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => pickupCameraRef.current?.click()} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-2 py-2 text-[11px] font-bold text-white">
                      <Camera className="h-3.5 w-3.5" /> تصوير
                    </button>
                    <button type="button" onClick={() => pickupGalleryRef.current?.click()} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 py-2 text-[11px] font-bold text-slate-700">
                      <ImagePlus className="h-3.5 w-3.5" /> رفع صورة
                    </button>
                  </div>
                )}
              </div>
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-600">ملاحظات</span>
                <textarea rows={2} value={pickupNotes} onChange={(event) => setPickupNotes(event.target.value)} className="mt-1 w-full" placeholder="ملاحظات اختيارية..." />
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button type="button" onClick={() => setPickupShipment(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">إلغاء</button>
                <button type="button" disabled={pickupBusy} onClick={() => void submitPickup()} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">
                  {pickupBusy ? 'جارٍ الحفظ...' : 'حفظ نتيجة الالتقاط'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <BarcodeScanDialog
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onDetected={(value) => {
          const term = value.trim().toLowerCase();
          const found = shipments.find(
            (row) => row.barcode_token.toLowerCase() === term || row.shipment_number.toLowerCase() === term,
          );
          if (found) {
            setSelected(found);
            setFeedback(null);
            setError(null);
          } else {
            setSearch(value);
            setError('لم يتم العثور على الشحنة ضمن شحناتك. تأكد من الباركود أو تواصل مع الشركة.');
          }
        }}
      />

      <DeliveryExecutionModal
        open={execShipment !== null}
        tenantId={tenant.id}
        shipment={execShipment}
        courierId={courierId}
        requirePod={policy.require_pod_on_delivery}
        requireGps={mapsPolicy.require_gps_on_delivery}
        maxAttempts={policy.max_delivery_attempts}
        initialOutcome={execOutcome}
        exceptionReasons={exceptionReasons}
        onClose={() => setExecShipment(null)}
        onExecuted={async () => {
          setBusy(true);
          try {
            await load();
            setFeedback('تم تسجيل نتيجة الشحنة وتحديثها في النظام وبوابة العميل.');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
