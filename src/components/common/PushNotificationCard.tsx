import {useEffect, useState} from 'react';
import {BellRing, BellOff, Loader2} from 'lucide-react';
import {
  disablePush,
  enablePush,
  getPushState,
  pushSupported,
  sendTestPush,
  type PushState,
} from '@/lib/pwa/push';

interface PushNotificationCardProps {
  readonly tenantId: string;
}

/**
 * Turns device notifications on or off. The card is hidden when the browser
 * has no Web Push support, so no dead button is shown.
 */
export function PushNotificationCard({tenantId}: PushNotificationCardProps) {
  const [state, setState] = useState<PushState>('unsupported');
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!pushSupported()) {
      setState('unsupported');
      return;
    }
    void getPushState()
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === 'unsupported') return null;

  const handleClick = async () => {
    setBusy(true);
    setMessage(null);
    try {
      if (state === 'on') {
        const next = await disablePush();
        setState(next);
        setMessage('تم إيقاف إشعارات هذا الجهاز.');
      } else {
        const next = await enablePush(tenantId);
        setState(next);
        setMessage(
          next === 'on'
            ? 'الإشعارات مفعّلة على هذا الجهاز.'
            : next === 'blocked'
              ? 'المتصفح يمنع الإشعارات. اسمح بها من إعدادات الموقع ثم أعد المحاولة.'
              : 'لم يتم تشغيل الإشعارات.',
        );
      }
    } catch {
      setState('error');
      setMessage('تعذر تغيير إعدادات الإشعارات. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setMessage(null);
    try {
      const result = await sendTestPush(tenantId);
      setMessage(result.detail);
    } catch {
      setMessage('تعذر إرسال الإشعار التجريبي.');
    } finally {
      setTesting(false);
    }
  };

  const isOn = state === 'on';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
      <div className="flex items-start gap-3">
        <span
          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            isOn ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {isOn ? <BellRing className="h-4.5 w-4.5" /> : <BellOff className="h-4.5 w-4.5" />}
        </span>
        <div className="space-y-0.5">
          <p className="text-xs font-bold text-slate-900">إشعارات التطبيق</p>
          <p className="text-[11px] leading-5 text-slate-500">
            {isOn
              ? 'تصلك تحديثات الشحنات والرسائل على هذا الجهاز حتى والتطبيق مغلق.'
              : 'شغّل الإشعارات لتصلك تحديثات الشحنات والرسائل على هذا الجهاز.'}
          </p>
          {state === 'blocked' ? (
            <p className="text-[11px] font-semibold text-amber-700">الإشعارات محظورة من إعدادات المتصفح.</p>
          ) : null}
          {message ? <p className="text-[11px] text-slate-600">{message}</p> : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
      {isOn ? (
        <button
          type="button"
          onClick={() => void handleTest()}
          disabled={testing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          إشعار تجريبي
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={busy}
        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition disabled:opacity-60 ${
          isOn
            ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            : 'bg-[var(--tenant-brand)] text-white hover:brightness-95'
        }`}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
        <span>{isOn ? 'إيقاف' : 'تشغيل الإشعارات'}</span>
      </button>
      </div>
    </div>
  );
}
