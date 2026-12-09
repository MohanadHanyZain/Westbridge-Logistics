import {useEffect, useState} from 'react';
import {
  isInAppBrowser,
  isIosDevice,
  isStandaloneApp,
  promptInstall,
  subscribeToInstallAvailability,
  waitForInstall,
} from '@/lib/pwa/tenantPwa';
import {Download, Smartphone} from 'lucide-react';

interface InstallAppSectionProps {
  readonly appName: string;
  readonly logoUrl?: string | null;
  readonly primaryColor?: string;
  /** Position inside the storefront flex column. */
  readonly order?: number;
}

/**
 * Slim install band for the tenant website: one line, one button, no marketing
 * prose. It disappears while the page runs as the installed app.
 */
export function InstallAppSection({appName, logoUrl, primaryColor = '#2876D2', order}: InstallAppSectionProps) {
  const [installable, setInstallable] = useState(false);
  const [runningAsApp, setRunningAsApp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const ios = isIosDevice();
  const inAppBrowser = isInAppBrowser();

  useEffect(() => {
    setRunningAsApp(isStandaloneApp());
    const onInstalled = () => {
      setMessage(`أنشأ المتصفح التطبيق. ابحث عن «${appName}» في قائمة تطبيقات الهاتف.`);
    };
    window.addEventListener('appinstalled', onInstalled);
    const unsubscribe = subscribeToInstallAvailability(setInstallable);
    return () => {
      window.removeEventListener('appinstalled', onInstalled);
      unsubscribe();
    };
  }, [appName]);

  const handleInstall = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await promptInstall();

      if (result === 'accepted') {
        const done = await waitForInstall();
        setMessage(
          done
            ? `أنشأ المتصفح التطبيق. ابحث عن «${appName}» في قائمة تطبيقات الهاتف.`
            : 'التثبيت قيد التنفيذ في المتصفح. انتظر دقيقة ثم ابحث عن أيقونة التطبيق.',
        );
        return;
      }

      if (result === 'dismissed') {
        setMessage('لم يتم التثبيت.');
        return;
      }

      setMessage(
        ios
          ? 'من Safari اضغط «مشاركة» ثم «إضافة إلى الشاشة الرئيسية».'
          : 'من قائمة المتصفح (⋮) اختر «تثبيت التطبيق».',
      );
    } finally {
      setBusy(false);
    }
  };

  if (runningAsApp) return null;

  return (
    <section
      id="install-app"
      style={order === undefined ? undefined : {order}}
      className="border-b border-slate-200 bg-white"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            {logoUrl ? (
              <img src={logoUrl} alt={appName} className="h-9 w-9 object-contain" />
            ) : (
              <Smartphone className="h-5 w-5" style={{color: primaryColor}} />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">تطبيق {appName}</p>
            {!installable && !ios ? (
              <p className="text-[11px] text-slate-500">من قائمة المتصفح اختر «تثبيت التطبيق».</p>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleInstall()}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold text-white disabled:opacity-70"
          style={{backgroundColor: primaryColor}}
        >
          <Download className="h-3.5 w-3.5" />
          {busy ? 'جارٍ التثبيت...' : 'تحميل التطبيق'}
        </button>
      </div>

      {message || inAppBrowser ? (
        <div className="mx-auto max-w-7xl px-4 pb-3 sm:px-6">
          {inAppBrowser ? (
            <p className="text-[11px] font-semibold text-amber-700">
              افتح الصفحة في Chrome أو Safari حتى تُضاف أيقونة التطبيق إلى الهاتف.
            </p>
          ) : null}
          {message ? (
            <p role="status" className="mt-1 text-[11.5px] font-medium text-slate-600">
              {message}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
