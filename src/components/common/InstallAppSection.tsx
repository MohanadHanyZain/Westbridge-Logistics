import {useEffect, useState} from 'react';
import {
  isStandaloneApp,
  promptInstall,
  subscribeToInstallAvailability,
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
 * Slim install band for the company website: the logo, the app name and one
 * button. The button opens the real browser install sheet at once. The band
 * shows no instructions and no status text, and it hides inside the app.
 */
export function InstallAppSection({appName, logoUrl, primaryColor = '#2876D2', order}: InstallAppSectionProps) {
  const [installable, setInstallable] = useState(false);
  const [runningAsApp, setRunningAsApp] = useState(false);

  useEffect(() => {
    setRunningAsApp(isStandaloneApp());
    const unsubscribe = subscribeToInstallAvailability(setInstallable);
    return () => unsubscribe();
  }, []);

  // The band shows only when the browser really offers an install prompt, so
  // the button always opens the native install sheet and never a dead end.
  if (runningAsApp || !installable) return null;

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
          <p className="truncate text-sm font-bold text-white">
            {appName}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void promptInstall()}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-slate-900 transition-opacity hover:opacity-90"
          style={{boxShadow: `0 0 0 1px ${primaryColor}`}}
        >
          <Download className="h-3.5 w-3.5" />
          تحميل التطبيق
        </button>
      </div>
    </section>
  );
}
