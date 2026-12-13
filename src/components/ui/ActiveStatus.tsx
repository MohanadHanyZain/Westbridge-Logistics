import {CheckCircle2, XCircle} from 'lucide-react';

/**
 * Read-only active state mark: a green check for active records and a red cross
 * for inactive ones. The word is kept as an accessible label and tooltip only.
 */
export function ActiveStatus({
  active,
  activeLabel = 'فعال',
  inactiveLabel = 'غير فعال',
  size = 'sm',
  className = '',
}: {
  readonly active: boolean;
  readonly activeLabel?: string;
  readonly inactiveLabel?: string;
  readonly size?: 'sm' | 'md';
  readonly className?: string;
}) {
  const label = active ? activeLabel : inactiveLabel;
  const iconClass = size === 'md' ? 'h-4.5 w-4.5' : 'h-4 w-4';
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center ${
        active ? 'text-emerald-600' : 'text-red-600'
      } ${className}`}
    >
      {active ? (
        <CheckCircle2 aria-hidden="true" strokeWidth={2.2} className={iconClass} />
      ) : (
        <XCircle aria-hidden="true" strokeWidth={2.2} className={iconClass} />
      )}
    </span>
  );
}
