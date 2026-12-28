import {useEffect, useState} from 'react';
import {RefreshCw, WifiOff} from 'lucide-react';

/**
 * Full-screen notice when the device has no network.
 * It offers one action: reload the page.
 */
export function OfflineNotice() {
  const [offline, setOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  );

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="offline-title"
      dir="rtl"
      className="fixed inset-0 z-[300] flex items-center justify-center bg-[#0F172A]/55 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-sm rounded-[10px] border border-[#FECACA] bg-white p-6 text-center shadow-[0_24px_60px_-24px_rgba(15,23,42,.5)]">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FEF2F2] text-[#B91C1C]">
          <WifiOff className="h-6 w-6" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <h2 id="offline-title" className="type-section-title mt-4 text-[#7F1D1D]">
          لا يوجد اتصال بالإنترنت
        </h2>
        <p className="type-body mt-2 text-[#475569]">
          تحقق من الشبكة ثم أعد تحميل الصفحة للمتابعة.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#2876D2] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#174A9C] active:bg-[#123C82]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          إعادة تحميل
        </button>
      </div>
    </div>
  );
}
