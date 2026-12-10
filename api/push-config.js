// Public VAPID key for Web Push. The private key stays on the server.
// The browser needs this key to create its PushSubscription.

export default function handler(req, res) {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');

  if (!publicKey) {
    res.status(503).json({configured: false, publicKey: ''});
    return;
  }

  res.status(200).json({configured: true, publicKey});
}
