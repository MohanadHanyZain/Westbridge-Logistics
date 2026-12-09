/**
 * PWA support.
 *
 * The manifest must be a real file on the same origin. A blob: manifest makes
 * the browser show a fake install and leave a plain web shortcut, so we always
 * point at /manifest.webmanifest and keep the old icon definitions there.
 */

export interface TenantManifestInput {
  readonly name: string;
  readonly shortName: string;
  readonly logoUrl: string | null;
  readonly startUrl: string;
  readonly themeColor: string;
  readonly backgroundColor: string;
  readonly slug?: string;
}

const MANIFEST_PATH = '/manifest.webmanifest';

/** Real per-tenant manifest served by the /api/manifest function. */
function tenantManifestUrl(input: TenantManifestInput): string | null {
  if (!input.slug) return null;
  const params = new URLSearchParams({
    slug: input.slug,
    name: input.name,
    short: input.shortName,
    color: input.themeColor,
  });
  return `/api/manifest?${params.toString()}`;
}

function ensureMeta(name: string, content: string): void {
  let meta = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = name;
    document.head.appendChild(meta);
  }
  meta.content = content;
}

export function buildTenantManifest(input: TenantManifestInput): Record<string, unknown> {
  return {
    name: input.name,
    short_name: input.shortName,
    start_url: input.startUrl,
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: input.backgroundColor,
    theme_color: input.themeColor,
    lang: 'ar',
    dir: 'rtl',
    icons: [
      {src: '/assets/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any'},
      {src: '/assets/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any'},
      {src: '/assets/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
    ],
  };
}

/** Apply tenant branding and register the service worker. */
export function applyTenantPwa(input: TenantManifestInput): void {
  if (typeof document === 'undefined') return;

  let manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!manifestLink) {
    manifestLink = document.createElement('link');
    manifestLink.rel = 'manifest';
    document.head.appendChild(manifestLink);
  }
  // Prefer the real per-tenant manifest. If the endpoint is missing (plain
  // static hosting) fall back to the generic static file so install still works.
  const apiUrl = tenantManifestUrl(input);
  manifestLink.href = apiUrl ?? MANIFEST_PATH;
  if (apiUrl) {
    void fetch(apiUrl, {headers: {accept: 'application/manifest+json'}})
      .then((response) => {
        if (!response.ok && manifestLink) manifestLink.href = MANIFEST_PATH;
      })
      .catch(() => {
        if (manifestLink) manifestLink.href = MANIFEST_PATH;
      });
  }

  ensureMeta('theme-color', input.themeColor);
  ensureMeta('apple-mobile-web-app-capable', 'yes');
  ensureMeta('apple-mobile-web-app-title', input.name);
  ensureMeta('application-name', input.name);

  let appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (!appleIcon) {
    appleIcon = document.createElement('link');
    appleIcon.rel = 'apple-touch-icon';
    document.head.appendChild(appleIcon);
  }
  appleIcon.href = '/assets/icon-192.png';

  document.title = input.name;

  if ('serviceWorker' in navigator) {
    const register = () => {
      void navigator.serviceWorker.register('/sw.js', {scope: '/'}).catch(() => undefined);
    };
    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, {once: true});
    }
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
  const prompt = deferredPrompt;
  await prompt.prompt();
  const choice = await prompt.userChoice;
  if (choice.outcome === 'accepted') {
    deferredPrompt = null;
    listeners.forEach((listener) => listener(false));
  }
  return choice.outcome;
}
