// Per-tenant PWA manifest. Vercel serves this from /api/manifest.
// A real same-origin file is required: blob: manifests cannot be installed.

const ICONS = [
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

export default function handler(req, res) {
  const slug = cleanSlug(req.query.slug);
  const rawName = String(req.query.name || '').trim();
  const name = (rawName || 'شركة الشحن').slice(0, 60);
  const shortName = (String(req.query.short || '').trim() || name).slice(0, 12);
  const color = cleanColor(req.query.color);

  const base = slug ? `/c/${slug}` : '';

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
    icons: ICONS,
  };

  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
  res.status(200).send(JSON.stringify(manifest));
}
