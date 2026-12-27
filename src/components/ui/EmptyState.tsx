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
    <div className={`flex flex-col items-center justify-center text-center ${compact ? 'py-6' : 'py-9'}`}>
      <div className="flex h-9 w-9 items-center justify-center text-[#94A3B8] [&_svg]:h-9 [&_svg]:w-9 [&_svg]:stroke-[1.25]">
        {icon ?? <Inbox />}
      </div>
      <p className="type-card-title mt-2 text-[#0F172A]">{title}</p>
      {description && (
        <p className="type-meta mt-1 max-w-sm text-[#64748B]">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
