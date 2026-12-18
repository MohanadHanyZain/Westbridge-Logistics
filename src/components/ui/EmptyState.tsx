import type {ReactNode} from 'react';
import {Inbox} from 'lucide-react';

interface EmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly icon?: ReactNode;
  readonly action?: ReactNode;
  readonly compact?: boolean;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? 'py-8' : 'py-12'}`}>
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--p-color-border)] bg-[var(--p-color-bg-surface-secondary)] text-[var(--p-color-icon-secondary)]">
        {icon ?? <Inbox className="h-4 w-4" />}
      </div>
      <p className="mt-3 text-[13px] font-semibold text-[var(--p-color-text)]">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--p-color-text-secondary)]">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
