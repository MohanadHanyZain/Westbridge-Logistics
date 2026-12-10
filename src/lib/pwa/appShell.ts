/**
 * App-shell helpers.
 *
 * When the page runs as the installed app it must feel like a native app:
 * no zoom, no text selection on buttons, no pull-to-refresh, and a viewport
 * that fills the phone screen under the status bar. The same rules stay off
 * in the normal browser, where zoom and text selection must keep working.
 */

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & {standalone?: boolean}).standalone === true
  );
}

function lockViewport(): void {
  let viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!viewport) {
    viewport = document.createElement('meta');
    viewport.name = 'viewport';
    document.head.appendChild(viewport);
  }
  viewport.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
}

/** Apply the app-only CSS class and viewport lock. Safe to call more than once. */
export function applyAppShellMode(): void {
  if (typeof document === 'undefined') return;
  if (!isStandaloneDisplay()) return;
  document.documentElement.classList.add('app-standalone');
  lockViewport();
}

/** Register the service worker for offline start and push messages. */
export function registerAppServiceWorker(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const register = () => {
    void navigator.serviceWorker.register('/sw.js', {scope: '/'}).catch(() => undefined);
  };
  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, {once: true});
  }
}
