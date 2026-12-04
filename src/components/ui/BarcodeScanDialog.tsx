import {useEffect, useRef, useState} from 'react';
import {Camera, Keyboard, ScanBarcode, X} from 'lucide-react';

interface BarcodeScanDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDetected: (value: string) => void;
  readonly title?: string;
}

type DetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<Array<{rawValue: string}>>;
};

/**
 * Camera barcode scanner. Uses the native BarcodeDetector when available and
 * always offers a manual entry fallback (desktop browsers without a camera or
 * without BarcodeDetector support).
 */
export function BarcodeScanDialog({open, onClose, onDetected, title = 'مسح باركود الشحنة'}: BarcodeScanDialogProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [manual, setManual] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let timer: number | undefined;

    const start = async () => {
      const detectorCtor = (window as unknown as {BarcodeDetector?: new (options?: {formats?: string[]}) => DetectorLike})
        .BarcodeDetector;
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('المتصفح لا يدعم الكاميرا. استخدم الإدخال اليدوي للباركود.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {facingMode: {ideal: 'environment'}},
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setScanning(true);
        setError(detectorCtor ? null : 'المتصفح لا يدعم قراءة الباركود تلقائيًا. اكتب الرقم يدويًا.');
        if (!detectorCtor) return;
        const detector = new detectorCtor({
          formats: ['code_128', 'code_39', 'ean_13', 'qr_code', 'code_93', 'itf'],
        });
        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const value = codes[0]?.rawValue?.trim();
            if (value) {
              onDetected(value);
              onClose();
              return;
            }
          } catch {
            // Detection frames can fail while the video warms up.
          }
          timer = window.setTimeout(() => void tick(), 350);
        };
        timer = window.setTimeout(() => void tick(), 600);
      } catch {
        if (!cancelled) setError('تعذر فتح الكاميرا. تأكد من منح الإذن أو استخدم الإدخال اليدوي.');
      }
    };

    void start();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setScanning(false);
    };
  }, [open, onDetected, onClose]);

  if (!open) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ScanBarcode className="h-4 w-4 text-[var(--tenant-brand)]" />
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="إغلاق الماسح" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4">
          <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
            <video ref={videoRef} muted playsInline className="h-56 w-full object-cover" />
            <div className="pointer-events-none absolute inset-6 rounded-lg border-2 border-dashed border-white/70" />
            <span className="absolute bottom-2 start-2 rounded-md bg-black/50 px-2 py-1 text-[10px] font-semibold text-white">
              {scanning ? 'وجّه الكاميرا نحو الباركود' : 'جارٍ تشغيل الكاميرا...'}
            </span>
          </div>

          {error ? <p className="mt-2 text-[11.5px] text-amber-700">{error}</p> : null}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              const value = manual.trim();
              if (!value) return;
              onDetected(value);
              onClose();
            }}
            className="mt-4"
          >
            <label className="block text-xs font-semibold text-slate-700">أو أدخل رقم الشحنة / الباركود</label>
            <div className="mt-1.5 flex gap-2">
              <div className="relative flex-1">
                <Keyboard className="pointer-events-none absolute end-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={manual}
                  onChange={(event) => setManual(event.target.value)}
                  placeholder="SHP-0001234 أو رمز الباركود"
                  className="w-full pe-9"
                  autoFocus
                />
              </div>
              <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--tenant-brand)] px-4 py-2 text-xs font-bold text-white">
                <Camera className="h-3.5 w-3.5" />
                فتح
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
