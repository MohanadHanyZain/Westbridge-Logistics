// Per-tenant PWA manifest. Vercel serves this from /api/manifest.
// A real same-origin file is required: blob: manifests cannot be installed.
//
// Icons come from /api/icon, which draws the company logo on a square tile, so
// the installed app carries the shipping company logo and not the platform one.

const STATIC_ICONS = [
  {src: '/assets/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any'},
  {src: '/assets/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any'},
  {src: '/assets/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
];

function cleanSlug(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 48);
}

function cleanColor(value) {
  const raw = String(value || '');
  return /^#[0-9a-f]{6}$/i.test(raw) ? raw : '#2876D2';
}

function originOf(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  if (!host) return '';
  return `${proto === 'http' ? 'http' : 'https'}://${host}`;
}

/**
 * Accept both absolute and root-relative logo paths. A relative path such as
 * /storage/logo.png is resolved against the request host, so the manifest can
 * always point at the company logo instead of the platform fallback icon.
 */
function cleanLogo(value, req) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const origin = originOf(req);
  try {
    if (raw.startsWith('/')) return origin ? `${origin}${raw}` : '';
    const url = new URL(raw, origin || undefined);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.toString();
  } catch {
    return '';
  }
}

function iconUrl(slug, logo, size, maskable) {
  const params = new URLSearchParams({slug, size: String(size)});
  if (logo) params.set('u', logo);
  if (maskable) params.set('pad', '1');
  return `/api/icon?${params.toString()}`;
}

export default function handler(req, res) {
  const slug = cleanSlug(req.query.slug);
  const rawName = String(req.query.name || '').trim();
  const name = (rawName || 'شركة الشحن').slice(0, 60);
  const shortName = (String(req.query.short || '').trim() || name).slice(0, 12);
  const color = cleanColor(req.query.color);
  const logo = cleanLogo(req.query.logo, req);

  const base = slug ? `/c/${slug}` : '';

  const icons = logo
    ? [
        {src: iconUrl(slug, logo, 192, false), sizes: '192x192', type: 'image/png', purpose: 'any'},
        {src: iconUrl(slug, logo, 512, false), sizes: '512x512', type: 'image/png', purpose: 'any'},
        {src: iconUrl(slug, logo, 512, true), sizes: '512x512', type: 'image/png', purpose: 'maskable'},
      ]
    : STATIC_ICONS;

  const manifest = {
    id: `${base}/login`,
    name,
    short_name: shortName,
    description: `${name} — تطبيق العمليات والتتبع`,
    start_url: `${base}/login`,
    scope: `${base}/`,
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: color,
    lang: 'ar',
    dir: 'rtl',
    icons,
  };

  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
  res.status(200).send(JSON.stringify(manifest));
}
