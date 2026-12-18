import type {HTMLAttributes, ReactNode} from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  readonly children: ReactNode;
}

/** Polaris card: white surface, 1px border, 8px radius, shadow-100. */
export function Card({children, className = '', ...rest}: CardProps) {
  return (
    <div className={`ds-card ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  actions,
  children,
}: {
  readonly title: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <div className="ds-card__header">
      <div className="min-w-0">
        <h2 className="ds-card__title">{title}</h2>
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
