// Drains the Web Push queue.
//
// Every new row in public.notifications queues one 'webpush' delivery when the
// recipient has an active device. This endpoint sends those pending deliveries
// with VAPID and marks each one sent, failed or skipped.
//
// Call it from a scheduler (Vercel Cron, Supabase pg_cron, or any cron job):
//   GET /api/push-dispatch   with header  x-push-secret: <PUSH_DISPATCH_SECRET>
//
// Query flags:
//   ?test=1&tenant=<uuid>  send one test push to the devices of the caller
//   ?diag=1                report which env vars and tables are ready
//
// Env vars: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY,
//           VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_DISPATCH_SECRET.

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const BATCH_SIZE = 50;

function supabaseBase() {
  return String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
}

function serviceKey() {
  return String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || '').trim();
}

function anonKey() {
  return String(
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '',
  ).trim();
}

function vapidKeys() {
  return {
    publicKey: String(process.env.VAPID_PUBLIC_KEY || '').trim(),
    privateKey: String(process.env.VAPID_PRIVATE_KEY || '').trim(),
    subject: String(process.env.VAPID_SUBJECT || 'mailto:admin@example.com').trim(),
  };
}

async function rest(path, options = {}) {
  const key = serviceKey();
  const response = await fetch(`${supabaseBase()}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Supabase ${response.status}: ${text.slice(0, 300)}`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

function authorized(req) {
  const secret = String(process.env.PUSH_DISPATCH_SECRET || '').trim();
  const cronSecret = String(process.env.CRON_SECRET || '').trim();
  const header = String(req.headers['x-push-secret'] || '').trim();
  const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (secret && (header === secret || bearer === secret)) return true;
  if (cronSecret && bearer === cronSecret) return true;
  return false;
}

/** Check a Supabase access token and return its user. */
async function userFromToken(token) {
  const base = supabaseBase();
  if (!base || !token) return null;
  const key = anonKey() || serviceKey();
  if (!key) return null;
  try {
    const response = await fetch(`${base}/auth/v1/user`, {
      headers: {apikey: key, Authorization: `Bearer ${token}`},
    });
    if (!response.ok) return null;
    const user = await response.json();
    return user && user.id ? user : null;
  } catch {
    return null;
  }
}

/** The company logo and name, so each push looks like the company brand. */
async function loadTenantBrands(tenantIds) {
  const ids = [...new Set((tenantIds || []).filter(Boolean))];
  const brands = new Map();
  if (ids.length === 0) return brands;

  try {
    const rows = await rest(
      `tenants?select=id,name,brand_logo_path&id=in.(${ids.join(',')})`,
    );
    for (const row of rows || []) brands.set(row.id, {name: row.name, logo: row.brand_logo_path});
  } catch {
    // Branding is optional; the default icon is used without it.
  }

  try {
    const rows = await rest(
      `tenant_branding?select=tenant_id,logo_path&tenant_id=in.(${ids.join(',')})`,
    );
    for (const row of rows || []) {
      if (!row.logo_path) continue;
      const current = brands.get(row.tenant_id) || {};
      brands.set(row.tenant_id, {...current, logo: row.logo_path});
    }
  } catch {
    // Ignore a missing branding table.
  }

  return brands;
}

function absoluteUrl(value, base) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    return new URL(raw, base).toString();
  } catch {
    return '';
  }
}

function deliveryPayload(note, brand, base) {
  const logo = absoluteUrl(brand?.logo, base);
  return JSON.stringify({
    title: note.title || 'إشعار جديد',
    body: note.body || '',
    url: note.action_path || '/',
    ...(logo ? {icon: logo, badge: logo} : {}),
  });
}

/**
 * web-push is loaded here, not at the top of the file, so a load problem
 * returns a JSON error instead of an empty 500.
 */
async function loadWebPush() {
  const module = await import('web-push');
  const api = module?.default ?? module;
  if (!api || typeof api.sendNotification !== 'function') {
    throw new Error('web_push_module_unavailable');
  }
  return api;
}

/** Send one payload to a list of device rows and report the result. */
async function sendToDevices(webpush, subscriptions, payload) {
  let sent = 0;
  const errors = [];
  const attemptedAt = new Date().toISOString();

  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        {endpoint: sub.endpoint, keys: {p256dh: sub.p256dh, auth: sub.auth}},
        payload,
        {TTL: 86400, urgency: 'high'},
      );
      sent += 1;
      await rest(`push_subscriptions?id=eq.${sub.id}`, {
        method: 'PATCH',
        body: JSON.stringify({last_success_at: attemptedAt, failure_count: 0}),
      }).catch(() => undefined);
    } catch (error) {
      const statusCode = Number(error?.statusCode || 0);
      errors.push(`${statusCode || 'error'}`);
      if (statusCode === 404 || statusCode === 410) {
        await rest(`push_subscriptions?id=eq.${sub.id}`, {method: 'DELETE'}).catch(() => undefined);
      } else {
        await rest(`push_subscriptions?id=eq.${sub.id}`, {
          method: 'PATCH',
          body: JSON.stringify({failure_count: Number(sub.failure_count || 0) + 1}),
        }).catch(() => undefined);
      }
    }
  }

  return {sent, errors};
}

/** Send one test push straight to the devices of the caller. */
async function sendTestPush(req, res, caller, tenantId) {
  const devices = await rest(
    'push_subscriptions?select=id,endpoint,p256dh,auth,failure_count' +
      `&is_active=eq.true&user_id=eq.${caller.id}` +
      (tenantId ? `&tenant_id=eq.${tenantId}` : ''),
  );

  if (!Array.isArray(devices) || devices.length === 0) {
    const allDevices = await rest(
      `push_subscriptions?select=id&is_active=eq.true&user_id=eq.${caller.id}`,
    ).catch(() => []);
    const total = Array.isArray(allDevices) ? allDevices.length : 0;
    res.status(200).json({
      processed: 0,
      sent: 0,
      failed: 0,
      skipped: 1,
      reason: total > 0 ? 'device_belongs_to_other_tenant' : 'no_device',
      devices: total,
    });
    return;
  }

  const webpush = await loadWebPush();
  const {publicKey, privateKey, subject} = vapidKeys();
  webpush.setVapidDetails(subject, publicKey, privateKey);

  const brands = await loadTenantBrands([tenantId]);
  const payload = deliveryPayload(
    {title: 'إشعار تجريبي', body: 'الإشعارات تعمل على هذا الجهاز.', action_path: '/'},
    tenantId ? brands.get(tenantId) : null,
    supabaseBase(),
  );

  const result = await sendToDevices(webpush, devices, payload);
  res.status(200).json({
    processed: devices.length,
    sent: result.sent,
    failed: devices.length - result.sent,
    skipped: 0,
    devices: devices.length,
    reason: result.errors.length > 0 ? result.errors.join(',') : undefined,
  });
}

/** Report configuration and table readiness without sending anything. */
async function diagnostics(req, res, caller) {
  const {publicKey, privateKey, subject} = vapidKeys();
  const report = {
    supabase_url: Boolean(supabaseBase()),
    service_role_key: Boolean(serviceKey()),
    anon_key: Boolean(anonKey()),
    vapid_public_key: Boolean(publicKey),
    vapid_private_key: Boolean(privateKey),
    vapid_subject: Boolean(subject),
    caller: caller ? 'signed_in' : 'anonymous',
    subscriptions_table: false,
    deliveries_table: false,
    devices_for_caller: 0,
    error: null,
  };

  try {
    await rest('push_subscriptions?select=id&limit=1');
    report.subscriptions_table = true;
  } catch (error) {
    report.error = String(error.message || error);
  }

  try {
    await rest('notification_deliveries?select=id&limit=1');
    report.deliveries_table = true;
  } catch (error) {
    report.error = report.error || String(error.message || error);
  }

  if (caller) {
    try {
      const own = await rest(
        `push_subscriptions?select=id&is_active=eq.true&user_id=eq.${caller.id}`,
      );
      report.devices_for_caller = Array.isArray(own) ? own.length : 0;
    } catch {
      // Reported above.
    }
  }

  res.status(200).json(report);
}

async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({error: 'method_not_allowed'});
    return;
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const isDiag = url.searchParams.get('diag') === '1';
  const secretOk = authorized(req);

  // A signed-in user may also drain the queue. The app calls this when it
  // opens, so a push goes out even when no cron job runs.
  let caller = null;
  if (!secretOk) {
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    caller = bearer ? await userFromToken(bearer) : null;
    if (!caller && !isDiag) {
      res.status(401).json({error: 'unauthorized'});
      return;
    }
  }

  const {publicKey, privateKey} = vapidKeys();

  if (isDiag) {
    await diagnostics(req, res, caller);
    return;
  }

  if (!supabaseBase() || !serviceKey() || !publicKey || !privateKey) {
    res.status(503).json({error: 'push_not_configured'});
    return;
  }

  const tenantId = String(url.searchParams.get('tenant') || '').trim();

  // ?test=1 sends one test notification to the devices of the signed-in user.
  if (url.searchParams.get('test') === '1') {
    if (!caller) {
      res.status(400).json({error: 'login_required'});
      return;
    }
    await sendTestPush(req, res, caller, tenantId);
    return;
  }

  const webpush = await loadWebPush();
  const {subject} = vapidKeys();
  webpush.setVapidDetails(subject, publicKey, privateKey);

  let deliveries;
  try {
    deliveries = await rest(
      'notification_deliveries?select=id,tenant_id,notification_id&channel=eq.webpush&status=eq.pending&order=created_at.asc&limit=' +
        BATCH_SIZE,
    );
  } catch (error) {
    res.status(500).json({error: 'queue_read_failed', message: String(error.message || error)});
    return;
  }

  if (!Array.isArray(deliveries) || deliveries.length === 0) {
    res.status(200).json({processed: 0, sent: 0, failed: 0, skipped: 0, pending: 0});
    return;
  }

  const notificationIds = [...new Set(deliveries.map((row) => row.notification_id))];
  let notifications;
  try {
    notifications = await rest(
      `notifications?select=id,tenant_id,recipient_user_id,title,body,action_path,created_at&id=in.(${notificationIds.join(',')})`,
    );
  } catch (error) {
    res.status(500).json({error: 'notification_read_failed', message: String(error.message || error)});
    return;
  }

  const notes = new Map((notifications || []).map((row) => [row.id, row]));
  const userIds = [...new Set([...notes.values()].map((row) => row.recipient_user_id).filter(Boolean))];

  let subscriptions = [];
  if (userIds.length > 0) {
    try {
      subscriptions = await rest(
        `push_subscriptions?select=id,tenant_id,user_id,endpoint,p256dh,auth,failure_count&is_active=eq.true&user_id=in.(${userIds.join(',')})`,
      );
    } catch (error) {
      res.status(500).json({error: 'subscription_read_failed', message: String(error.message || error)});
      return;
    }
  }

  const brands = await loadTenantBrands([...notes.values()].map((row) => row.tenant_id));
  const base = String(process.env.PUBLIC_APP_URL || process.env.VITE_PUBLIC_APP_URL || 'https://rakeez-lg.vercel.app').replace(/\/+$/, '');

  const byUser = new Map();
  for (const sub of subscriptions || []) {
    const list = byUser.get(sub.user_id) || [];
    list.push(sub);
    byUser.set(sub.user_id, list);
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const delivery of deliveries) {
    const note = notes.get(delivery.notification_id);
    const subs = note ? byUser.get(note.recipient_user_id) || [] : [];
    const attemptedAt = new Date().toISOString();

    if (!note) {
      await rest(`notification_deliveries?id=eq.${delivery.id}`, {
        method: 'PATCH',
        body: JSON.stringify({status: 'skipped', attempted_at: attemptedAt, error_message: 'notification missing'}),
      }).catch(() => undefined);
      skipped += 1;
      continue;
    }

    const age = Date.now() - new Date(note.created_at || attemptedAt).getTime();
    if (age > MAX_AGE_MS || subs.length === 0) {
      await rest(`notification_deliveries?id=eq.${delivery.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'skipped',
          attempted_at: attemptedAt,
          error_message: subs.length === 0 ? 'no active device' : 'expired',
        }),
      }).catch(() => undefined);
      skipped += 1;
      continue;
    }

    const result = await sendToDevices(
      webpush,
      subs,
      deliveryPayload(note, brands.get(note.tenant_id), base),
    );

    await rest(`notification_deliveries?id=eq.${delivery.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: result.sent > 0 ? 'sent' : 'failed',
        attempted_at: attemptedAt,
        provider_ref: result.sent > 0 ? `webpush:${result.sent}` : null,
        error_message: result.errors.length > 0 ? result.errors.join(',').slice(0, 300) : null,
      }),
    }).catch(() => undefined);

    if (result.sent > 0) sent += 1;
    else failed += 1;
  }

  res.status(200).json({processed: deliveries.length, sent, failed, skipped});
}

/** Any error becomes JSON, so the app shows the reason and not an empty 500. */
export default async function handlerWithErrors(req, res) {
  try {
    await handler(req, res);
  } catch (error) {
    if (!res.headersSent) {
      res.status(500).json({
        error: 'server_error',
        message: String(error?.message || error).slice(0, 500),
      });
    }
  }
}
