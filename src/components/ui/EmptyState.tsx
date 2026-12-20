import type {ReactNode} from 'react';
import {Inbox} from 'lucide-react';

interface EmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly icon?: ReactNode;
  readonly action?: ReactNode;
  readonly compact?: boolean;
}

/** Fiori empty state: quiet icon disc, short title and optional next action. */
export function EmptyState({
  title,
  description,
  icon,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div className={`fiori-empty ${compact ? '!py-6' : ''}`}>
      <span className="fiori-empty__icon">{icon ?? <Inbox className="h-4 w-4" aria-hidden="true" />}</span>
      <p className="fiori-empty__title">{title}</p>
      {description && <p className="ds-caption max-w-sm">{description}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
