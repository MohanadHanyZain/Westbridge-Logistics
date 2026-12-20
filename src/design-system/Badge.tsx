import type {ReactNode} from 'react';

export type BadgeTone = 'subdued' | 'info' | 'success' | 'warning' | 'critical';

/** Fiori InfoLabel: compact label with a semantic surface tone. */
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

/**
 * Fiori ObjectStatus: a colored dot with the status text, used in tables and
 * object headers to show the business state of a record at a glance.
 */
export function ObjectStatus({
  children,
  tone = 'subdued',
  dot = true,
  className = '',
}: {
  readonly children: ReactNode;
  readonly tone?: BadgeTone;
  readonly dot?: boolean;
  readonly className?: string;
}) {
  return (
    <span className={`fiori-object-status fiori-object-status--${tone} ${className}`}>
      {dot ? <span aria-hidden="true" className="fiori-object-status__dot" /> : null}
      {children}
    </span>
  );
}
