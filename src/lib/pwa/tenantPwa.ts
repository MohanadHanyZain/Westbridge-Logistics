/**
 * Per-tenant PWA support.
 * Each tenant gets its own manifest: its name, icon and a login start URL.
 */

export interface TenantManifestInput {
  readonly name: string;
  readonly shortName: string;
  readonly logoUrl: string | null;
  readonly startUrl: string;
  readonly themeColor: string;
  readonly backgroundColor: string;
}

let manifestLink: HTMLLinkElement | null = null;
let manifestObjectUrl: string | null = null;

export function buildTenantManifest(input: TenantManifestInput): Record<string, unknown> {
  const icons = input.logoUrl
    ? [
        {src: input.logoUrl, sizes: '192x192', type: 'image/png', purpose: 'any'},
        {src: input.logoUrl, sizes: '512x512', type: 'image/png', purpose: 'any'},
        {src: input.logoUrl, sizes: '512x512', type: 'image/png', purpose: 'maskable'},
      ]
    : [{src: '/favicon.ico', sizes: '64x64', type: 'image/x-icon', purpose: 'any'}];

  return {
    name: input.name,
    short_name: input.shortName,
    description: `${input.name} — تطبيق التتبع والعمليات`,
    start_url: input.startUrl,
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: input.backgroundColor,
    theme_color: input.themeColor,
    lang: 'ar',
    dir: 'rtl',
    icons,
  };
}

/** Inject the tenant manifest and register the service worker. */
export function applyTenantPwa(input: TenantManifestInput): void {
  if (typeof document === 'undefined') return;

  if (!manifestLink) {
    manifestLink = document.createElement('link');
    manifestLink.rel = 'manifest';
    document.head.appendChild(manifestLink);
  }
  if (manifestObjectUrl) URL.revokeObjectURL(manifestObjectUrl);
  const blob = new Blob([JSON.stringify(buildTenantManifest(input))], {type: 'application/manifest+json'});
  manifestObjectUrl = URL.createObjectURL(blob);
  manifestLink.href = manifestObjectUrl;

  const themeMeta =
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]') ??
    document.head.appendChild(Object.assign(document.createElement('meta'), {name: 'theme-color'}));
  themeMeta.content = input.themeColor;

  document.title = input.name;

  if ('serviceWorker' in navigator && !window.location.pathname.startsWith('/platform')) {
    window.setTimeout(() => {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }, 1200);
  }
}

export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & {standalone?: boolean}).standalone === true
  );
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<(available: boolean) => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    listeners.forEach((listener) => listener(true));
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    listeners.forEach((listener) => listener(false));
  });
}

export function subscribeToInstallAvailability(listener: (available: boolean) => void): () => void {
  listeners.add(listener);
  listener(Boolean(deferredPrompt));
  return () => listeners.delete(listener);
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  await deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice;
  deferredPrompt = null;
  listeners.forEach((listener) => listener(false));
  return choice.outcome;
}
