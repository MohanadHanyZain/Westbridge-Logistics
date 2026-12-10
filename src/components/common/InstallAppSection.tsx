import {useEffect, useState} from 'react';
import {
  promptInstall,
  subscribeToInstallAvailability,
  wasAppInstalled,
} from '@/lib/pwa/tenantPwa';
import {Check, Download, Smartphone} from 'lucide-react';

interface InstallAppSectionProps {
  readonly appName: string;
  readonly logoUrl?: string | null;
  readonly primaryColor?: string;
  /** Position inside the storefront flex column. */
  readonly order?: number;
}

/**
 * Install band for the company website. The band stays on the page after the
 * app is installed; then the button shows that the app is on the device.
 */
export function InstallAppSection({appName, logoUrl, primaryColor = '#2876D2', order}: InstallAppSectionProps) {
  const [installable, setInstallable] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setInstalled(wasAppInstalled());
    const unsubscribe = subscribeToInstallAvailability((available) => {
      setInstallable(available);
      setInstalled((previous) => previous || wasAppInstalled());
    });
    return () => unsubscribe();
  }, []);

  const handleInstall = async () => {
    setMessage(null);
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      setInstalled(true);
      return;
    }
    if (outcome === 'unavailable') {
      setMessage('افتح الموقع في Chrome أو Safari ثم اختر «إضافة إلى الشاشة الرئيسية».');
    }
  };

  return (
    <section
      id="install-app"
      style={order === undefined ? undefined : {order}}
      className="bg-slate-950"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10">
            {logoUrl ? (
              <img src={logoUrl} alt={appName} className="h-9 w-9 object-contain" />
            ) : (
              <Smartphone className="h-5 w-5 text-white/80" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">{appName}</p>
            {installed ? (
              <p className="text-[11px] font-semibold text-emerald-300">التطبيق مثبّت على هذا الجهاز.</p>
            ) : message ? (
              <p className="text-[11px] font-semibold text-white/70">{message}</p>
            ) : null}
          </div>
        </div>

        {installed ? (
          <span className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-400/10 px-4 py-2.5 text-xs font-bold text-emerald-200">
            <Check className="h-3.5 w-3.5" />
            التطبيق مثبّت
          </span>
        ) : (
          <button
            type="button"
            onClick={() => void handleInstall()}
            disabled={!installable}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-slate-900 transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{boxShadow: `0 0 0 1px ${primaryColor}`}}
          >
            <Download className="h-3.5 w-3.5" />
            تحميل التطبيق
          </button>
        )}
      </div>
    </section>
  );
}
