/**
 * Web Push helpers for the browser.
 *
 * The app asks the browser for permission, creates a PushSubscription with the
 * server VAPID key, and stores the device keys in public.push_subscriptions.
 * The server then sends each new notification to that device.
 */

import {getSupabaseClient} from '@/lib/supabase/client';

export type PushState = 'unsupported' | 'blocked' | 'off' | 'on' | 'error';

interface PushConfigResponse {
  readonly configured?: boolean;
  readonly publicKey?: string;
}

let cachedKey = '';

export function pushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function loadPublicKey(): Promise<string> {
  if (cachedKey) return cachedKey;
  const response = await fetch('/api/push-config', {headers: {Accept: 'application/json'}});
  if (!response.ok) throw new Error('push_not_configured');
  const data = (await response.json()) as PushConfigResponse;
  const key = String(data.publicKey || '').trim();
  if (!key) throw new Error('push_not_configured');
  cachedKey = key;
  return key;
}

function base64UrlToBytes(value: string): Uint8Array {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function bytesToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let raw = '';
  for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function readyRegistration(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) throw new Error('service_worker_missing');
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) {
    await navigator.serviceWorker.ready.catch(() => undefined);
    return existing;
  }
  const registration = await navigator.serviceWorker.register('/sw.js', {scope: '/'});
  await navigator.serviceWorker.ready.catch(() => undefined);
  return registration;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    if (!registration) return null;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const subscription = await currentSubscription();
  if (Notification.permission === 'granted' && subscription) return 'on';
  return 'off';
}

export async function enablePush(tenantId: string): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';

  const supabase = getSupabaseClient();
  if (!supabase) return 'error';

  const publicKey = await loadPublicKey();
  const registration = await readyRegistration();

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToBytes(publicKey).buffer as ArrayBuffer,
    });
  }

  const {error} = await supabase.rpc('register_push_subscription', {
    p_tenant_id: tenantId,
    p_endpoint: subscription.endpoint,
    p_p256dh: bytesToBase64Url(subscription.getKey('p256dh')),
    p_auth: bytesToBase64Url(subscription.getKey('auth')),
    p_user_agent: navigator.userAgent.slice(0, 300),
  });

  if (error) throw error;
  return 'on';
}

async function accessToken(): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const {data} = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * Ask the server to send the queued Web Push messages now. The app calls this
 * when it opens and every minute, so a new notification reaches the device
 * even when no cron job runs.
 */
export async function flushPushQueue(): Promise<void> {
  try {
    const token = await accessToken();
    if (!token) return;
    await fetch('/api/push-dispatch', {
      headers: {Authorization: `Bearer ${token}`},
      cache: 'no-store',
    });
  } catch {
    // Offline: the next call sends the queue.
  }
}

interface TestPushResult {
  readonly ok: boolean;
  readonly detail: string;
}

/** Send one test push to the devices of the signed-in user. */
export async function sendTestPush(tenantId: string): Promise<TestPushResult> {
  const token = await accessToken();
  if (!token) return {ok: false, detail: 'سجّل الدخول أولًا.'};
  const response = await fetch(
    `/api/push-dispatch?test=1&tenant=${encodeURIComponent(tenantId)}`,
    {headers: {Authorization: `Bearer ${token}`}, cache: 'no-store'},
  );
  const data = (await response.json().catch(() => null)) as
    | {
        sent?: number;
        failed?: number;
        skipped?: number;
        devices?: number;
        reason?: string;
        error?: string;
        message?: string;
      }
    | null;
  if (!response.ok) {
    const reason = data?.message ?? data?.error ?? response.status;
    return {ok: false, detail: `فشل الإرسال: ${reason}`};
  }
  const sent = Number(data?.sent ?? 0);
  const reason = String(data?.reason ?? '');
  if (sent > 0) return {ok: true, detail: 'تم إرسال الإشعار التجريبي إلى هذا الجهاز.'};
  if (reason === 'no_device') {
    return {ok: false, detail: 'لم يُرسل: لا يوجد جهاز مسجل لهذا الحساب. اضغط «تشغيل الإشعارات» أولًا.'};
  }
  if (reason === 'device_belongs_to_other_tenant') {
    return {ok: false, detail: 'لم يُرسل: الجهاز مسجل باسم شركة أخرى. أوقف الإشعارات ثم شغّلها من داخل الشركة.'};
  }
  if (reason) return {ok: false, detail: `لم يُرسل: ${reason}`};
  return {ok: false, detail: 'لم يُرسل: لم يصل الإشعار إلى الجهاز. تحقق من إعدادات الخادم.'};
}

export async function disablePush(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';

  const subscription = await currentSubscription();
  if (!subscription) return 'off';

  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase.rpc('remove_push_subscription', {p_endpoint: subscription.endpoint}).then(
      () => undefined,
      () => undefined,
    );
  }

  await subscription.unsubscribe().catch(() => undefined);
  return 'off';
}
