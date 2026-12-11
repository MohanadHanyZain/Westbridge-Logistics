import {useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {recordCourierLocationEvent} from '@/features/couriers/couriersService';
import {recordDeliveryExecution} from '@/features/delivery/deliveryService';
import {registerShipmentAttachment, uploadPrivateAttachment} from '@/features/messaging/messagingService';
import {getBrowserDeviceFingerprint} from '@/lib/maps';
import {
  DELIVERY_OUTCOME_LABELS,
  RETURN_TYPE_LABELS,
  type DeliveryExecutionOutcome,
  type DeliveryExecutionResult,
  type ProofOfDeliveryMethod,
  type ReturnCostChoice,
} from '@/types/delivery';
import type {DeliveryExceptionReasonRecord} from '@/types/definitions';
import type {ShipmentListItem} from '@/types/shipments';
import {Camera, CheckCircle2, ImagePlus, LocateFixed, Trash2, X} from 'lucide-react';

interface DeliveryExecutionModalProps {
  readonly open: boolean;
  readonly tenantId: string;
  readonly shipment: ShipmentListItem | null;
  readonly deliveryListId?: string | null;
  readonly courierId?: string | null;
  readonly requirePod?: boolean;
  readonly requireGps?: boolean;
  readonly initialOutcome?: Exclude<DeliveryExecutionOutcome, 'pending'>;
  readonly maxAttempts?: number;
  readonly exceptionReasons: readonly DeliveryExceptionReasonRecord[];
  readonly onClose: () => void;
  readonly onExecuted: (result: DeliveryExecutionResult) => Promise<void> | void;
}

/**
 * Delivery outcome dialog.
 * Proof is always a photo taken or uploaded on the spot, for every outcome.
 * The GPS point is captured automatically when the dialog opens (event-based).
 */
export function DeliveryExecutionModal({
  open,
  tenantId,
  shipment,
  deliveryListId = null,
  courierId = null,
  requirePod = false,
  requireGps = false,
  initialOutcome = 'delivered',
  maxAttempts = 3,
  exceptionReasons,
  onClose,
  onExecuted,
}: DeliveryExecutionModalProps) {
  const [outcome, setOutcome] = useState<Exclude<DeliveryExecutionOutcome, 'pending'>>('delivered');
  const [deliveredAmount, setDeliveredAmount] = useState('0');
  const [deliveredPieces, setDeliveredPieces] = useState('1');
  const [exceptionReasonId, setExceptionReasonId] = useState('');
  const [rescheduledDate, setRescheduledDate] = useState('');
  const [returnTypeCode, setReturnTypeCode] = useState<ReturnCostChoice>('waived');
  const [appliedReturnFee, setAppliedReturnFee] = useState('0');
  const [returnCollectedAmount, setReturnCollectedAmount] = useState('0');
  const [podRecipientName, setPodRecipientName] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [capturedGps, setCapturedGps] = useState<{lat: number; lng: number; accuracy?: number} | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  const captureGps = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setCapturingGps(true);
    try {
      const coords = await new Promise<GeolocationCoordinates>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve(pos.coords),
          (err) => reject(err),
          {enableHighAccuracy: true, timeout: 12000, maximumAge: 10000},
        );
      });
      setCapturedGps({
        lat: Number(coords.latitude.toFixed(6)),
        lng: Number(coords.longitude.toFixed(6)),
        accuracy: Number.isFinite(coords.accuracy) ? Number(coords.accuracy.toFixed(1)) : undefined,
      });
    } catch {
      // The courier can retry from the button. Photo proof stays mandatory.
    } finally {
      setCapturingGps(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !shipment) return;
    setOutcome(initialOutcome);
    setDeliveredAmount(String(Number(shipment.recipient_collect_amount ?? 0)));
    setDeliveredPieces(String(Math.max(1, Number(shipment.pieces_count ?? 1) - 1)));
    setExceptionReasonId(exceptionReasons[0]?.id ?? '');
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    setRescheduledDate(tomorrow);
    setReturnTypeCode('waived');
    setAppliedReturnFee(String(Number(shipment.return_fee ?? 0)));
    setReturnCollectedAmount(String(Number(shipment.return_fee ?? 0)));
    setPodRecipientName(shipment.recipient_name ?? '');
    setProofFile(null);
    setProofPreview(null);
    setNotes('');
    setCapturedGps(null);
    setError(null);
    void captureGps();
  }, [open, shipment, exceptionReasons, initialOutcome, captureGps]);

  useEffect(() => {
    if (!proofFile) {
      setProofPreview(null);
      return;
    }
    const url = URL.createObjectURL(proofFile);
    setProofPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [proofFile]);

  // Partial delivery: pieces and amount come from the shipment numbers.
  useEffect(() => {
    if (!open || !shipment) return;
    if (outcome !== 'partially_delivered') return;
    const totalPieces = Math.max(1, Number(shipment.pieces_count ?? 1));
    const maxDelivered = Math.max(1, totalPieces - 1);
    const parsed = Math.trunc(Number(deliveredPieces));
    const safePieces = Number.isFinite(parsed) ? Math.min(Math.max(1, parsed), maxDelivered) : maxDelivered;
    const collect = Number(shipment.recipient_collect_amount ?? 0);
    const proportional = totalPieces > 0 ? (collect * safePieces) / totalPieces : 0;
    setDeliveredAmount(proportional.toFixed(2));
    if (String(safePieces) !== deliveredPieces) setDeliveredPieces(String(safePieces));
  }, [open, shipment, outcome, deliveredPieces]);

  if (!open || !shipment) return null;

  const isDeliverySuccess = outcome === 'delivered' || outcome === 'partially_delivered';
  const isFailureOrReschedule = outcome === 'delivery_failed' || outcome === 'rescheduled';
  const isCourierSettlement = returnTypeCode === 'courier_settlement';
  const nextAttemptNumber = Number(shipment.delivery_attempts_count ?? 0) + 1;
  const willExceedAttempts = isFailureOrReschedule && nextAttemptNumber >= maxAttempts;
  const hasMultiplePieces = Number(shipment.pieces_count ?? 1) >= 2;
  const isPartialEligibleType = shipment.shipment_type_code === 'PDP';
  const canPartialDeliver = hasMultiplePieces && isPartialEligibleType;
  const isCourierContext = Boolean(courierId);
  const canForceReturn = !isCourierContext || nextAttemptNumber >= maxAttempts;
  // Photo proof is required for every outcome except a full successful delivery.
  const proofRequired = outcome !== 'delivered';

  const handleProofChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('إثبات العملية يجب أن يكون صورة. اختر صورة من الكاميرا أو من ملفات الجهاز.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('حجم الصورة أكبر من 8 ميجابايت. اختر صورة أصغر.');
      return;
    }
    setError(null);
    setProofFile(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (proofRequired && !proofFile) {
      setError('صورة الإثبات إجبارية لهذه النتيجة. صوّر الشحنة أو المستند الآن قبل الحفظ.');
      return;
    }

    if (requirePod && !podRecipientName.trim()) {
      setError('سياسة الشركة تتطلب إدخال اسم المستلم الفعلي قبل الحفظ.');
      return;
    }

    if (requireGps && !capturedGps) {
      setError('سياسة الشركة تتطلب توثيق إحداثيات الموقع. اضغط «التقاط الموقع الآن».');
      return;
    }

    if (outcome === 'return_to_sender' && (returnTypeCode === 'recipient_paid_fee' || isCourierSettlement)) {
      const collectedVal = Number(returnCollectedAmount);
      if (!Number.isFinite(collectedVal) || collectedVal <= 0) {
        setError('يرجى إدخال المبلغ المحصل من المستلم عند الباب (أكبر من صفر).');
        return;
      }
    }

    setBusy(true);
    try {
      const podMethod: ProofOfDeliveryMethod = 'photo';
      const res = await recordDeliveryExecution(tenantId, {
        shipment_id: shipment.id,
        delivery_list_id: deliveryListId,
        outcome,
        delivered_amount: isDeliverySuccess ? Number(deliveredAmount || 0) : null,
        delivered_pieces: outcome === 'partially_delivered' ? Number(deliveredPieces || 1) : null,
        exception_reason_id: !isDeliverySuccess && exceptionReasonId ? exceptionReasonId : null,
        rescheduled_for_date: outcome === 'rescheduled' && rescheduledDate ? rescheduledDate : null,
        return_type_code:
          outcome === 'return_to_sender'
            ? returnTypeCode === 'waived' || isCourierSettlement
              ? returnTypeCode === 'waived' ? 'sender_partial_fee' : 'recipient_paid_fee'
              : returnTypeCode
            : null,
        applied_return_fee:
          outcome === 'return_to_sender' && (returnTypeCode === 'sender_partial_fee' || returnTypeCode === 'waived')
            ? returnTypeCode === 'waived' ? 0 : Number(appliedReturnFee || 0)
            : null,
        return_collected_amount:
          outcome === 'return_to_sender' && (returnTypeCode === 'recipient_paid_fee' || isCourierSettlement)
            ? Number(returnCollectedAmount || 0)
            : null,
        pod_method: podMethod,
        pod_recipient_name: isDeliverySuccess ? podRecipientName.trim() || null : null,
        pod_signature_data: proofFile?.name ?? null,
        pod_otp_verified: false,
        notes: notes.trim() || null,
      });

      if (proofFile) {
      try {
        const draft = await uploadPrivateAttachment(
          tenantId,
          'delivery-proof',
          'delivery_proof',
          shipment.id,
          proofFile,
          8,
        );
        await registerShipmentAttachment(tenantId, shipment.id, {
          ...draft,
          category: isDeliverySuccess ? 'delivery_proof' : 'exception_photo',
          visibility: 'internal',
          notes: `إثبات ${DELIVERY_OUTCOME_LABELS[outcome]} · ${shipment.shipment_number}`,
        });
      } catch {
        // The result is saved. The photo may fail if storage is not ready.
      }
      }

      if (capturedGps) {
        try {
          await recordCourierLocationEvent(tenantId, {
            courier_id: courierId ?? shipment.assigned_courier_id ?? undefined,
            shipment_id: shipment.id,
            delivery_list_id: deliveryListId,
            event_type: 'delivery_attempt',
            lat: capturedGps.lat,
            lng: capturedGps.lng,
            accuracy_meters: capturedGps.accuracy ?? null,
            source: 'delivery_pod',
            device_fingerprint: getBrowserDeviceFingerprint(),
            notes: `نتيجة التنفيذ: ${DELIVERY_OUTCOME_LABELS[outcome]}`,
          });
        } catch {
          // Non-blocking.
        }
      }

      await onExecuted(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ نتيجة التوصيل.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`تسجيل نتيجة التوصيل - ${shipment.shipment_number}`}
      className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-slate-900/55 p-3 sm:items-center sm:p-4"
    >
      <div className="my-2 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:my-4 sm:p-5">
        <div className="flex items-start justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">تسجيل نتيجة التوصيل وإثبات الاستلام</h2>
            <p className="mt-1 text-xs text-slate-500">
              <span className="font-mono-tabular font-semibold text-slate-700">{shipment.shipment_number}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{shipment.recipient_name ?? 'مستلم'}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                تحصيل: {Number(shipment.recipient_collect_amount).toFixed(2)} ج.م
              </span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                المحاولات: {shipment.delivery_attempts_count} / {maxAttempts}
              </span>
            </p>
          </div>
          <button
            type="button"
            aria-label="إغلاق نافذة تسجيل النتيجة"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          <div>
            <span className="block text-xs font-medium text-slate-700">نتيجة الزيارة الميدانية</span>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(
                ['delivered', 'partially_delivered', 'rescheduled', 'delivery_failed', 'return_to_sender'] as const
              ).map((opt) => {
                const disabled =
                  (opt === 'partially_delivered' && !canPartialDeliver) ||
                  (opt === 'return_to_sender' && !canForceReturn);
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={disabled}
                    onClick={() => setOutcome(opt)}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      outcome === opt
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    {DELIVERY_OUTCOME_LABELS[opt]}
                  </button>
                );
              })}
            </div>
            {!canPartialDeliver && (
              <p className="mt-1.5 text-[11px] text-slate-500">
                التسليم الجزئي متاح فقط لشحنات نوع (PDP) وبعدد قطع أكبر من قطعة.
              </p>
            )}
          </div>

          {willExceedAttempts && (
            <div role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              هذه المحاولة ستبلغ الحد المسموح ({maxAttempts})، وسيتم تحويل الشحنة تلقائيًا إلى قيد الإرجاع للراسل.
            </div>
          )}

          {isDeliverySuccess && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
              <div>
                <label htmlFor="exec-delivered-amount" className="block text-xs font-medium text-slate-700">
                  المبلغ المحصل فعليًا (ج.م)
                </label>
                <input
                  id="exec-delivered-amount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={deliveredAmount}
                  onChange={(e) => setDeliveredAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-xs"
                />
              </div>

              {outcome === 'partially_delivered' && (
                <div>
                  <label htmlFor="exec-delivered-pieces" className="block text-xs font-medium text-slate-700">
                    عدد القطع المسلمة (من أصل {shipment.pieces_count})
                  </label>
                  <input
                    id="exec-delivered-pieces"
                    type="number"
                    min={1}
                    max={Math.max(1, shipment.pieces_count - 1)}
                    value={deliveredPieces}
                    onChange={(e) => setDeliveredPieces(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-xs"
                  />
                </div>
              )}

              <div className="sm:col-span-2">
                <label htmlFor="exec-pod-recipient" className="block text-xs font-medium text-slate-700">
                  اسم المستلم الفعلي
                </label>
                <input
                  id="exec-pod-recipient"
                  type="text"
                  value={podRecipientName}
                  onChange={(e) => setPodRecipientName(e.target.value)}
                  placeholder="الاسم الثلاثي للمستلم"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {!isDeliverySuccess && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div>
                <label htmlFor="exec-exception-reason" className="block text-xs font-medium text-slate-700">
                  سبب التعذر / التأجيل / الإرجاع *
                </label>
                <select
                  id="exec-exception-reason"
                  value={exceptionReasonId}
                  onChange={(e) => setExceptionReasonId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="">اختر السبب...</option>
                  {exceptionReasons.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              {outcome === 'rescheduled' && (
                <div>
                  <label htmlFor="exec-reschedule-date" className="block text-xs font-medium text-slate-700">
                    تاريخ إعادة التوصيل المقترح
                  </label>
                  <input
                    id="exec-reschedule-date"
                    type="date"
                    value={rescheduledDate}
                    onChange={(e) => setRescheduledDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-xs"
                  />
                </div>
              )}

              {outcome === 'return_to_sender' && (
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <div>
                    <label htmlFor="exec-return-type" className="block text-xs font-medium text-slate-700">
                      طريقة تسوية مصروفات المرتجع
                    </label>
                    <select
                      id="exec-return-type"
                      value={returnTypeCode}
                      onChange={(e) => setReturnTypeCode(e.target.value as ReturnCostChoice)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      {Object.entries(RETURN_TYPE_LABELS)
                        .filter(([k]) => k !== 'recipient_paid_fee' || Number(shipment.return_fee ?? 0) > 0)
                        .map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                    </select>
                  </div>

                  {(returnTypeCode === 'recipient_paid_fee' || isCourierSettlement) && (
                    <div>
                      <label htmlFor="exec-return-collected" className="block text-xs font-medium text-slate-700">
                        المبلغ المحصل من المستلم عند الباب — عهدة على المندوب (ج.م) *
                      </label>
                      <input
                        id="exec-return-collected"
                        type="number"
                        min="0.01"
                        max={Number(shipment.return_fee ?? 0)}
                        step="0.01"
                        value={returnCollectedAmount}
                        onChange={(e) => setReturnCollectedAmount(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono-tabular text-xs"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Mandatory photo proof */}
          <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <ImagePlus className="h-4 w-4" />
                  صورة الإثبات (إجبارية) *
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  صوّر الشحنة في مكان التسليم، أو المستند المرفوض، أو باب العميل. لا يمكن الحفظ بدون صورة.
                </p>
              </div>
              {proofPreview ? (
                <button
                  type="button"
                  onClick={() => setProofFile(null)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  حذف
                </button>
              ) : null}
            </div>

            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="التقاط صورة إثبات التسليم"
              onChange={handleProofChange}
              className="hidden"
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              aria-label="رفع صورة إثبات التسليم"
              onChange={handleProofChange}
              className="hidden"
            />

            {proofPreview ? (
              <img
                src={proofPreview}
                alt="معاينة صورة الإثبات"
                className="mt-3 max-h-56 w-full rounded-lg border border-slate-200 object-contain bg-white"
              />
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => cameraRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Camera className="h-4 w-4" />
                  تصوير الآن بالكاميرا
                </button>
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <ImagePlus className="h-4 w-4" />
                  رفع صورة من الجهاز
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <div>
              <p className="font-medium text-slate-800">إحداثيات الموقع (تلقائية عند فتح النافذة)</p>
              <p className="mt-0.5 font-mono-tabular text-[11px] text-slate-500" dir="ltr">
                {capturingGps
                  ? '... جارٍ الالتقاط'
                  : capturedGps
                    ? `${capturedGps.lat.toFixed(5)}, ${capturedGps.lng.toFixed(5)}${
                        capturedGps.accuracy ? ` (±${Math.round(capturedGps.accuracy)}m)` : ''
                      }`
                    : 'لم يتم التقاط موقع بعد'}
              </p>
            </div>
            <button
              type="button"
              disabled={capturingGps}
              onClick={() => void captureGps()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              {capturingGps ? 'جاري الالتقاط...' : capturedGps ? 'تحديث الموقع' : 'التقاط الموقع الآن'}
            </button>
          </div>

          <div>
            <label htmlFor="exec-notes" className="block text-xs font-medium text-slate-700">
              ملاحظات التنفيذ
            </label>
            <textarea
              id="exec-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="أي تفاصيل إضافية عن حالة التسليم أو سبب التعذر..."
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy || !proofFile}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {busy ? 'جاري التسجيل...' : 'حفظ نتيجة التوصيل'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
