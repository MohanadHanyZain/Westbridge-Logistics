import {useEffect, useState} from 'react';
import {
  isInAppBrowser,
  isIosDevice,
  isStandaloneApp,
  promptInstall,
  subscribeToInstallAvailability,
  waitForInstall,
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
 *
 * The browser owns the install. It fires appinstalled when it creates the app,
 * but the icon can land in the phone app list (not the home screen) and can
 * take a minute. So we never say "installed" until the page itself runs as the
 * app; we tell the user where to look for the icon instead.
 */
export function InstallAppSection({appName, logoUrl, primaryColor = '#2876D2', compact = false}: InstallAppSectionProps) {
  const [installable, setInstallable] = useState(false);
  const [runningAsApp, setRunningAsApp] = useState(false);
  const [created, setCreated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const ios = isIosDevice();
  const inAppBrowser = isInAppBrowser();

  const createdMessage = `أنشأ المتصفح التطبيق. ابحث عن «${appName}» في قائمة التطبيقات على جهازك أو في آخر صفحة من الشاشة الرئيسية. قد يستغرق ظهوره دقيقة.`;

  useEffect(() => {
    setRunningAsApp(isStandaloneApp());
    const onInstalled = () => {
      setCreated(true);
      setMessage(createdMessage);
    };
    window.addEventListener('appinstalled', onInstalled);
    const unsubscribe = subscribeToInstallAvailability(setInstallable);
    return () => {
      window.removeEventListener('appinstalled', onInstalled);
      unsubscribe();
    };
  }, [createdMessage]);

  const handleInstall = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await promptInstall();

      if (result === 'accepted') {
        const done = await waitForInstall();
        setCreated(done);
        setMessage(
          done
            ? createdMessage
            : 'التثبيت قيد التنفيذ في المتصفح. انتظر دقيقة ثم ابحث عن أيقونة التطبيق في قائمة التطبيقات.',
        );
        return;
      }

      if (result === 'dismissed') {
        setMessage('لم يتم الإنشاء. اضغط «تحميل التطبيق» مرة أخرى عندما تكون جاهزًا.');
        return;
      }

      setMessage(
        ios
          ? 'افتح الصفحة في Safari ثم اضغط زر المشاركة واختر «إضافة إلى الشاشة الرئيسية».'
          : 'المتصفح لا يعرض نافذة التثبيت الآن. من قائمة المتصفح (⋮) اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».',
      );
    } finally {
      setBusy(false);
    }
  };

  const steps = ios
    ? [
        'افتح الصفحة في Safari.',
        'اضغط زر المشاركة في أسفل الشاشة.',
        'اختر «إضافة إلى الشاشة الرئيسية» ثم «إضافة».',
      ]
    : [
        'افتح الصفحة في Chrome على أندرويد، أو في Chrome أو Edge على الكمبيوتر.',
        'اضغط «تحميل التطبيق» ثم «تثبيت» في نافذة المتصفح.',
        'ابحث عن أيقونة الشركة في قائمة التطبيقات، أو في آخر صفحة من الشاشة الرئيسية.',
      ];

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
              disabled={busy || runningAsApp}
              onClick={() => void handleInstall()}
              className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-95 disabled:opacity-70"
              style={{backgroundColor: primaryColor}}
            >
              {runningAsApp ? <CheckCircle2 className="h-4 w-4" /> : <Download className="h-4 w-4" />}
              {runningAsApp
                ? 'التطبيق يعمل الآن على جهازك'
                : busy
                  ? 'جارٍ التثبيت...'
                  : created
                    ? 'تحميل مرة أخرى'
                    : 'تحميل التطبيق'}
            </button>
            {inAppBrowser ? (
              <p className="max-w-xs text-[11px] leading-5 text-amber-700">
                أنت تفتح الصفحة داخل تطبيق آخر (مثل فيسبوك أو إنستجرام). افتحها في Chrome أو Safari أولًا، لأن
                هذه التطبيقات لا تضيف أيقونة على الهاتف.
              </p>
            ) : ios && !runningAsApp ? (
              <p className="max-w-xs text-[11px] leading-5 text-slate-500">
                <Share2 className="me-1 inline h-3.5 w-3.5" />
                على iPhone: اضغط «مشاركة» في Safari ثم «إضافة إلى الشاشة الرئيسية».
              </p>
            ) : !installable && !runningAsApp ? (
              <p className="max-w-xs text-[11px] leading-5 text-slate-500">
                على أندرويد: من قائمة المتصفح اختر «تثبيت التطبيق». على الكمبيوتر: أيقونة التثبيت في شريط العنوان.
              </p>
            ) : null}
          </div>
        </div>

        {!runningAsApp ? (
          <ol className="border-t border-slate-100 bg-white px-5 py-3 text-[11px] leading-6 text-slate-600 sm:px-6">
            {steps.map((step, index) => (
              <li key={step} className="flex gap-2">
                <span className="font-bold text-slate-400">{index + 1}.</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        ) : null}

        {message ? (
          <p className="border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-xs font-medium text-slate-700">{message}</p>
        ) : null}
      </div>
    </section>
  );
}
