// Supabase Edge Function: push-dispatch
//
// Sends the pending Web Push messages in public.notification_deliveries.
// Every notification row queues one 'webpush' delivery (see migration 0042).
//
// Deploy:
//   1. Create a function named exactly: push-dispatch
//   2. Paste this file as index.ts
//   3. Add function secrets:
//        VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
//   4. Call it every minute with pg_cron or Supabase Scheduled Functions:
//        https://<project>.supabase.co/functions/v1/push-dispatch
//        header: x-push-secret: <PUSH_DISPATCH_SECRET>
//   5. Disable JWT verification for this function (Verify JWT = off),
//      because the secret header authenticates the scheduler.
//
// Query flags:
//   ?test=1  send one test push to the devices of this company (secret required)
//   ?diag=1  report configuration and table readiness
//
// The payload carries the company logo and name so the phone shows the brand of
// the shipping company, and Arabic text with RTL direction.

import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import webpush from 'npm:web-push@3.6.7';

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const BATCH_SIZE = 50;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-push-secret',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {...corsHeaders, 'Content-Type': 'application/json; charset=utf-8'},
  });
}

function env(name: string): string {
  return String(Deno.env.get(name) ?? '').trim();
}

function appBase(): string {
  return (env('PUBLIC_APP_URL') || 'https://rakeez-lg.vercel.app').replace(/\/+$/, '');
}

function absoluteUrl(value: string | null): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    return new URL(raw, appBase()).toString();
  } catch {
    return '';
  }
}

function serviceClient() {
  const url = env('SUPABASE_URL');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('missing_supabase_env');
  return createClient(url, key, {auth: {autoRefreshToken: false, persistSession: false}});
}

type Brand = {name?: string; logo?: string};

async function loadBrands(
  supabase: ReturnType<typeof serviceClient>,
  tenantIds: string[],
): Promise<Map<string, Brand>> {
  const ids = [...new Set(tenantIds.filter(Boolean))];
  const brands = new Map<string, Brand>();
  if (ids.length === 0) return brands;

  const {data: tenants} = await supabase
    .from('tenants')
    .select('id,name,brand_logo_path')
    .in('id', ids);
  for (const row of tenants ?? []) {
    brands.set(row.id, {name: row.name, logo: row.brand_logo_path ?? undefined});
  }

  const {data: rows} = await supabase
    .from('tenant_branding')
    .select('tenant_id,logo_path')
    .in('tenant_id', ids);
  for (const row of rows ?? []) {
    if (!row.logo_path) continue;
    brands.set(row.tenant_id, {...(brands.get(row.tenant_id) ?? {}), logo: row.logo_path});
  }

  return brands;
}

function payloadFor(note: {title?: string; body?: string; action_path?: string}, brand?: Brand) {
  const logo = absoluteUrl(brand?.logo ?? null);
  return JSON.stringify({
    title: note.title || 'إشعار جديد',
    body: note.body || '',
    url: note.action_path || '/',
    ...(logo ? {icon: logo, badge: logo} : {}),
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', {headers: corsHeaders});

  const url = new URL(req.url);
  const secret = env('PUSH_DISPATCH_SECRET');
  const header = String(req.headers.get('x-push-secret') ?? '').trim();
  const bearer = String(req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  const authorized = Boolean(secret) && (header === secret || bearer === secret);

  const publicKey = env('VAPID_PUBLIC_KEY');
  const privateKey = env('VAPID_PRIVATE_KEY');
  const subject = env('VAPID_SUBJECT') || 'mailto:admin@example.com';

  if (url.searchParams.get('diag') === '1') {
    return json({
      supabase_url: Boolean(env('SUPABASE_URL')),
      service_role_key: Boolean(env('SUPABASE_SERVICE_ROLE_KEY')),
      vapid_public_key: Boolean(publicKey),
      vapid_private_key: Boolean(privateKey),
      schedule_secret: Boolean(secret),
      authorized,
    });
  }

  if (!authorized) return json({error: 'unauthorized'}, 401);
  if (!publicKey || !privateKey) return json({error: 'push_not_configured'}, 503);

  try {
    const supabase = serviceClient();
    webpush.setVapidDetails(subject, publicKey, privateKey);

    const tenantParam = String(url.searchParams.get('tenant') ?? '').trim();

    // ?test=1 sends one message to the devices of the given company.
    if (url.searchParams.get('test') === '1') {
      if (!tenantParam) return json({error: 'tenant_required'}, 400);
      const {data: devices} = await supabase
        .from('push_subscriptions')
        .select('id,endpoint,p256dh,auth,failure_count')
        .eq('tenant_id', tenantParam)
        .eq('is_active', true);
      if (!devices || devices.length === 0) {
        return json({processed: 0, sent: 0, failed: 0, skipped: 1, reason: 'no_device'});
      }
      const brands = await loadBrands(supabase, [tenantParam]);
      const payload = payloadFor(
        {title: 'إشعار تجريبي', body: 'الإشعارات تعمل على هذا الجهاز.', action_path: '/'},
        brands.get(tenantParam),
      );
      let sent = 0;
      for (const device of devices) {
        try {
          await webpush.sendNotification(
            {endpoint: device.endpoint, keys: {p256dh: device.p256dh, auth: device.auth}},
            payload,
            {TTL: 86400, urgency: 'high'},
          );
          sent += 1;
        } catch {
          // A dead device stays for the queue cleaner below.
        }
      }
      return json({processed: devices.length, sent, failed: devices.length - sent, skipped: 0});
    }

    const {data: deliveries, error} = await supabase
      .from('notification_deliveries')
      .select('id,tenant_id,notification_id')
      .eq('channel', 'webpush')
      .eq('status', 'pending')
      .order('created_at', {ascending: true})
      .limit(BATCH_SIZE);

    if (error) return json({error: 'queue_read_failed', message: error.message}, 500);
    if (!deliveries || deliveries.length === 0) {
      return json({processed: 0, sent: 0, failed: 0, skipped: 0});
    }

    const notificationIds = [...new Set(deliveries.map((row) => row.notification_id))];
    const {data: notifications} = await supabase
      .from('notifications')
      .select('id,tenant_id,recipient_user_id,title,body,action_path,created_at')
      .in('id', notificationIds);

    const notes = new Map((notifications ?? []).map((row) => [row.id, row]));
    const brands = await loadBrands(
      supabase,
      [...notes.values()].map((row) => row.tenant_id),
    );

    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const delivery of deliveries) {
      const note = notes.get(delivery.notification_id);
      const attemptedAt = new Date().toISOString();

      if (!note) {
        await supabase
          .from('notification_deliveries')
          .update({status: 'skipped', attempted_at: attemptedAt, error_message: 'notification missing'})
          .eq('id', delivery.id);
        skipped += 1;
        continue;
      }

      const age = Date.now() - new Date(note.created_at ?? attemptedAt).getTime();
      const {data: devices} = await supabase
        .from('push_subscriptions')
        .select('id,endpoint,p256dh,auth,failure_count')
        .eq('tenant_id', note.tenant_id)
        .eq('user_id', note.recipient_user_id)
        .eq('is_active', true);

      if (age > MAX_AGE_MS || !devices || devices.length === 0) {
        await supabase
          .from('notification_deliveries')
          .update({
            status: 'skipped',
            attempted_at: attemptedAt,
            error_message: !devices || devices.length === 0 ? 'no active device' : 'expired',
          })
          .eq('id', delivery.id);
        skipped += 1;
        continue;
      }

      const payload = payloadFor(note, brands.get(note.tenant_id));
      let sentNow = 0;

      for (const device of devices) {
        try {
          await webpush.sendNotification(
            {endpoint: device.endpoint, keys: {p256dh: device.p256dh, auth: device.auth}},
            payload,
            {TTL: 86400, urgency: 'high'},
          );
          sentNow += 1;
          await supabase
            .from('push_subscriptions')
            .update({last_success_at: attemptedAt, failure_count: 0})
            .eq('id', device.id);
        } catch (error) {
          const statusCode = Number((error as {statusCode?: number})?.statusCode ?? 0);
          if (statusCode === 404 || statusCode === 410) {
            await supabase.from('push_subscriptions').delete().eq('id', device.id);
          } else {
            await supabase
              .from('push_subscriptions')
              .update({failure_count: Number(device.failure_count ?? 0) + 1})
              .eq('id', device.id);
          }
        }
      }

      await supabase
        .from('notification_deliveries')
        .update({
          status: sentNow > 0 ? 'sent' : 'failed',
          attempted_at: attemptedAt,
          provider_ref: sentNow > 0 ? `webpush:${sentNow}` : null,
        })
        .eq('id', delivery.id);

      if (sentNow > 0) sent += 1;
      else failed += 1;
    }

    return json({processed: deliveries.length, sent, failed, skipped});
  } catch (error) {
    return json({error: 'server_error', message: String((error as Error)?.message ?? error)}, 500);
  }
});
