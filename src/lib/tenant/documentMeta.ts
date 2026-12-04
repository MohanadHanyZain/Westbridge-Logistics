import {BRAND_CONFIG} from '@/config/brand';

/**
 * Makes the browser tab and favicon belong to the shipping company the visitor
 * is inside, never to the platform brand.
 */
export function applyCompanyDocumentMeta(name?: string | null, iconPath?: string | null): void {
  if (typeof document === 'undefined') return;
  document.title = name?.trim() || BRAND_CONFIG.appName;
  const icon = iconPath?.trim();
  if (!icon) return;
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = icon;
}
