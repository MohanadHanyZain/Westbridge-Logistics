import {BRAND_CONFIG} from '@/config/brand';

/**
 * Makes the browser tab and favicon belong to the shipping company the visitor
 * is inside, never to the platform brand.
 */
export function applyCompanyDocumentMeta(
  name?: string | null,
  iconPath?: string | null,
  description?: string | null,
): void {
  if (typeof document === 'undefined') return;
  const title = name?.trim() || BRAND_CONFIG.appName;
  document.title = title;

  const resolvedDescription = description?.trim() || title;
  const descriptionMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (descriptionMeta) descriptionMeta.content = resolvedDescription;
  const openGraphTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
  if (openGraphTitle) openGraphTitle.content = title;
  const openGraphDescription = document.querySelector<HTMLMetaElement>('meta[property="og:description"]');
  if (openGraphDescription) openGraphDescription.content = resolvedDescription;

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
