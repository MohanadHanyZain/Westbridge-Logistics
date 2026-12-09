import {useEffect, useState} from 'react';
import {
  isIosDevice,
  isStandaloneApp,
  promptInstall,
  subscribeToInstallAvailability,
} from '@/lib/pwa/tenantPwa';
import {CheckCircle2, Download, Share2, Smartphone} from 'lucide-react';

interface InstallAppSectionProps {
  readonly appName: string;
  readonly logoUrl?: string | null;
  readonly primaryColor?: string;
  readonly compact?: boolean;
}

/**
 * PWA install block. Generated for every tenant automatically.
 * Android shows the native install prompt; iPhone shows the share steps.
 */
export function InstallAppSection({appName, logoUrl, primaryColor = '#2876D2', compact = false}: InstallAppSectionProps) {
  const [installable, setInstallable] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const ios = isIosDevice();

  useEffect(() => {
    setInstalled(isStandaloneApp());
    const onInstalled = () => {
      setInstalled(true);
      setMessage('تم تثبيت التطبيق على جهازك.');
    };
    window.addEventListener('appinstalled', onInstalled);
    const unsubscribe = subscribeToInstallAvailability(setInstallable);
    return () => {
      window.removeEventListener('appinstalled', onInstalled);
      unsubscribe();
    };
  }, []);

  const handleInstall = async () => {
    setBusy(true);
    setMessage(null);
    try {
      // Do not claim success before the browser fires appinstalled.
      let installedNow = false;
      const onInstalled = () => {
        installedNow = true;
      };
      window.addEventListener('appinstalled', onInstalled, {once: true});
      const result = await promptInstall();
      window.removeEventListener('appinstalled', onInstalled);

      if (result === 'accepted') {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        if (installedNow || isStandaloneApp()) {
          setInstalled(true);
          setMessage('تم تثبيت التطبيق. افتحه من شاشة الهاتف أو قائمة التطبيقات.');
        } else {
          setInstalled(false);
          setMessage(
            'لم يكتمل التثبيت. استخدم قائمة المتصفح (⋮) ثم «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».',
          );
        }
      } else if (result === 'unavailable') {
        setMessage(
          ios
            ? 'افتح الصفحة في Safari ثم اضغط زر المشاركة واختر «إضافة إلى الشاشة الرئيسية».'
            : 'افتح الصفحة في Chrome أو Edge ثم اختر «تثبيت التطبيق» من قائمة المتصفح.',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      id="install-app"
      className={`mx-auto w-full max-w-7xl px-4 sm:px-6 ${compact ? 'py-4' : 'py-10'}`}
    >
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_16px_40px_-30px_rgba(15,23,42,.55)]">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex min-w-0 items-center gap-4">
            <span
              className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50"
              style={{boxShadow: `0 8px 18px -12px ${primaryColor}`}}
            >
              {logoUrl ? (
                <img src={logoUrl} alt={appName} className="h-12 w-12 object-contain" />
              ) : (
                <Smartphone className="h-6 w-6" style={{color: primaryColor}} />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900">حمّل تطبيق {appName}</h2>
              <p className="mt-1 text-xs leading-6 text-slate-600">
                تطبيق سريع على شاشة الهاتف، بنفس اسم الشركة وشعارها، ويفتح مباشرة على صفحة تسجيل الدخول.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:items-end">
            <button
              type="button"
              disabled={busy || installed}
              onClick={() => void handleInstall()}
              className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-95 disabled:opacity-70"
              style={{backgroundColor: primaryColor}}
            >
              {installed ? <CheckCircle2 className="h-4 w-4" /> : <Download className="h-4 w-4" />}
              {installed ? 'التطبيق مثبت على جهازك' : busy ? 'جارٍ التجهيز...' : 'تحميل التطبيق'}
            </button>
            {ios && !installed ? (
              <p className="max-w-xs text-[11px] leading-5 text-slate-500">
                <Share2 className="me-1 inline h-3.5 w-3.5" />
                على iPhone: اضغط «مشاركة» في Safari ثم «إضافة إلى الشاشة الرئيسية».
              </p>
            ) : !installable && !installed ? (
              <p className="max-w-xs text-[11px] leading-5 text-slate-500">
                على أندرويد: من قائمة المتصفح اختر «تثبيت التطبيق». على الكمبيوتر: أيقونة التثبيت في شريط العنوان.
              </p>
            ) : null}
          </div>
        </div>
        {message ? (
          <p className="border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-xs font-medium text-slate-700">{message}</p>
        ) : null}
      </div>
    </section>
  );
}
