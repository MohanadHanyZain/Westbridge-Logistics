// Per-tenant PWA icon. Vercel serves this from /api/icon.
//
// Chrome throws away icons that are not square or that do not match the size
// declared in the manifest, so every company logo is drawn on a square white
// tile at the exact size the manifest asks for. The logo is fetched on the
// server, so a cross-origin storage URL cannot block the install.

import sharp from 'sharp';

const ALLOWED_SIZES = new Set([180, 192, 512]);
const FALLBACK_ICON = '/assets/icon-512.png';

function cleanSize(value) {
  const size = Number.parseInt(String(value || ''), 10);
  return ALLOWED_SIZES.has(size) ? size : 512;
}

function cleanLogo(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

function sendFallback(res) {
  res.statusCode = 302;
  res.setHeader('Location', FALLBACK_ICON);
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.end();
}

export default async function handler(req, res) {
  const size = cleanSize(req.query.size);
  const logo = cleanLogo(req.query.u);
  const maskable = String(req.query.pad || '') === '1';

  if (!logo) {
    sendFallback(res);
    return;
  }

  try {
    const response = await fetch(logo, {headers: {accept: 'image/*'}});
    if (!response.ok) throw new Error('logo fetch failed');
    const source = Buffer.from(await response.arrayBuffer());

    // Keep the logo inside the safe zone so Android can crop the tile.
    const inner = Math.round(size * (maskable ? 0.6 : 0.74));
    const logoPng = await sharp(source, {density: 384})
      .resize(inner, inner, {
        fit: 'contain',
        background: {r: 255, g: 255, b: 255, alpha: 0},
      })
      .png()
      .toBuffer();

    const offset = Math.round((size - inner) / 2);
    const tile = await sharp({
      create: {
        width: size,
        height: size,
        channels: 4,
        background: {r: 255, g: 255, b: 255, alpha: 1},
      },
    })
      .composite([{input: logoPng, top: offset, left: offset}])
      .png()
      .toBuffer();

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
    res.status(200).send(tile);
  } catch {
    sendFallback(res);
  }
}
