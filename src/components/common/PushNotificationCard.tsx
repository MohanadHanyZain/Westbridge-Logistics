import {useEffect, useState} from 'react';
import {BellOff, BellRing} from 'lucide-react';
import {disablePush, enablePush, getPushState, pushSupported, type PushState} from '@/lib/pwa/push';

interface PushNotificationCardProps {
  readonly tenantId: string;
}

/**
 * A single settings row that turns device notifications on or off.
 * Hidden when the browser has no Web Push support.
 */
export function PushNotificationCard({tenantId}: PushNotificationCardProps) {
  const [state, setState] = useState<PushState>('unsupported');
  const [busy, setBusy] = useState(false);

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

  const isOn = state === 'on';

  const handleClick = async () => {
    setBusy(true);
    try {
      const next = isOn ? await disablePush() : await enablePush(tenantId);
      setState(next);
    } catch {
      setState('error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <span className="flex items-center gap-2.5">
        <span
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            isOn ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
          }`}
        >
          {isOn ? <BellRing className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
        </span>
        <span>
          <span className="block text-xs font-bold text-slate-800">إشعارات هذا الجهاز</span>
          <span className={`block text-[11px] font-semibold ${isOn ? 'text-emerald-700' : 'text-slate-500'}`}>
            {isOn ? 'مفعّلة' : state === 'blocked' ? 'محظورة من المتصفح' : 'متوقفة'}
          </span>
        </span>
      </span>

      <button
        type="button"
        role="switch"
        aria-checked={isOn}
        aria-label="إشعارات هذا الجهاز"
        disabled={busy}
        onClick={() => void handleClick()}
        className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-60 ${
          isOn ? 'justify-start bg-emerald-600' : 'justify-end bg-slate-300'
        }`}
      >
        <span className="block h-5 w-5 rounded-full bg-white shadow-sm" />
      </button>
    </div>
  );
}
