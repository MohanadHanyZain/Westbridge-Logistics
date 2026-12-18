import type {ReactNode} from 'react';

export type BadgeTone = 'subdued' | 'info' | 'success' | 'warning' | 'critical';

/** Polaris badge: compact label with a semantic surface tone. */
export function Badge({
  children,
  tone = 'subdued',
  className = '',
}: {
  readonly children: ReactNode;
  readonly tone?: BadgeTone;
  readonly className?: string;
}) {
  return <span className={`ds-badge ds-badge--${tone} ${className}`}>{children}</span>;
}
