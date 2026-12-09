/**
 * PWA support.
 *
 * The manifest must be a real file on the same origin. A blob: manifest makes
 * the browser show a fake install and leave a plain web shortcut, so we point
 * at /api/manifest, which returns the company name, the company start URL and
 * the company logo. The static /manifest.webmanifest stays as a fallback for
 * hosts that do not run the api folder.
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

const STATIC_ICONS = [
  {src: '/assets/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any'},
  {src: '/assets/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any'},
  {src: '/assets/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
];

/**
 * Square PNG icon of the company logo, built by the /api/icon function.
 * Chrome rejects non-square icons, so the logo is always drawn on a tile.
 */
export function tenantIconUrl(
  slug: string | undefined,
  logoUrl: string | null,
  size: 180 | 192 | 512,
  maskable = false,
): string {
  if (!slug) {
    if (size === 192) return '/assets/icon-192.png';
    return maskable ? '/assets/icon-maskable-512.png' : '/assets/icon-512.png';
  }
  const params = new URLSearchParams({slug, size: String(size)});
  if (logoUrl) params.set('u', logoUrl);
  if (maskable) params.set('pad', '1');
  return `/api/icon?${params.toString()}`;
}

/** Real per-tenant manifest served by the /api/manifest function. */
function tenantManifestUrl(input: TenantManifestInput): string | null {
  if (!input.slug) return null;
  const params = new URLSearchParams({
    slug: input.slug,
    name: input.name,
    short: input.shortName,
    color: input.themeColor,
  });
  if (input.logoUrl) params.set('logo', input.logoUrl);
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
    icons: input.slug
      ? [
          {src: tenantIconUrl(input.slug, input.logoUrl, 192), sizes: '192x192', type: 'image/png', purpose: 'any'},
          {src: tenantIconUrl(input.slug, input.logoUrl, 512), sizes: '512x512', type: 'image/png', purpose: 'any'},
          {
            src: tenantIconUrl(input.slug, input.logoUrl, 512, true),
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ]
      : STATIC_ICONS,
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
  appleIcon.href = tenantIconUrl(input.slug, input.logoUrl, 180);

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

/**
 * In-app browsers (Instagram, Facebook, WhatsApp…) show the install dialog but
 * cannot put an app on the device home screen. Detect them and ask the user to
 * open the page in Chrome or Safari instead.
 */
export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|Twitter|Snapchat|Pinterest/i.test(ua);
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedFlag = false;
const listeners = new Set<(available: boolean) => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    listeners.forEach((listener) => listener(true));
  });
  window.addEventListener('appinstalled', () => {
    installedFlag = true;
    deferredPrompt = null;
    listeners.forEach((listener) => listener(false));
  });
}

/** True after the browser confirmed that the app was installed. */
export function wasAppInstalled(): boolean {
  return installedFlag || isStandaloneApp();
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

/**
 * The browser fires appinstalled a few seconds after the user accepts, and on
 * some devices it never fires at all. Wait for the event instead of guessing.
 */
export async function waitForInstall(timeoutMs = 20000): Promise<boolean> {
  if (wasAppInstalled()) return true;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (wasAppInstalled()) return true;
  }
  return wasAppInstalled();
}
