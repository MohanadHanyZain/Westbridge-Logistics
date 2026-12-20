import type {ReactNode} from 'react';
import {AlertCircle, AlertTriangle, CheckCircle2, Info} from 'lucide-react';

export type BannerTone = 'info' | 'success' | 'warning' | 'critical';

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  critical: AlertCircle,
} as const;

/** Fiori MessageStrip: inline message with a status icon and semantic surface. */
export function Banner({
  tone = 'info',
  title,
  children,
  action,
  role = tone === 'critical' ? 'alert' : 'status',
}: {
  readonly tone?: BannerTone;
  readonly title?: ReactNode;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
  readonly role?: 'alert' | 'status';
}) {
  const Icon = ICONS[tone];
  return (
    <div role={role} className={`ds-banner ds-banner--${tone}`}>
      <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
      <div className="min-w-0 flex-1">
        {title ? <p className="ds-banner__title">{title}</p> : null}
        {children ? <div className={title ? 'mt-0.5' : ''}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/** Alias with the official SAP Fiori component name. */
export const MessageStrip = Banner;
