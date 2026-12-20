import type {HTMLAttributes, ReactNode} from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  readonly children: ReactNode;
}

/** Fiori card: base surface, 1px list border, 12px radius, Horizon shadow0. */
export function Card({children, className = '', ...rest}: CardProps) {
  return (
    <div className={`ds-card ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  actions,
  children,
}: {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <div className="ds-card__header">
      <div className="min-w-0">
        <h2 className="ds-card__title">{title}</h2>
        {subtitle ? <p className="ds-card__subtitle">{subtitle}</p> : null}
        {children}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function CardSection({
  children,
  className = '',
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <div className={`ds-card__section ${className}`}>{children}</div>;
}

/** Fiori card footer: end-aligned actions under a thin separator. */
export function CardFooter({
  children,
  className = '',
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <div className={`ds-card__footer ${className}`}>{children}</div>;
}
