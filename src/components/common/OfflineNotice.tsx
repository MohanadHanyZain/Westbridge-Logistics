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
      className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <WifiOff className="h-7 w-7" aria-hidden="true" />
        </span>
        <h2 id="offline-title" className="mt-4 text-base font-extrabold text-slate-900">
          لا يوجد اتصال بالإنترنت
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          تحقق من الشبكة ثم أعد تحميل الصفحة للمتابعة.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--tenant-brand,#2876D2)] px-4 py-3 text-sm font-bold text-white hover:brightness-95"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          إعادة تحميل
        </button>
      </div>
    </div>
  );
}
