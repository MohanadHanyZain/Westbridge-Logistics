import type {ReactNode} from 'react';

/** Polaris page container: consistent vertical rhythm and max width. */
export function Page({
  children,
  className = '',
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <div className={`ds-page ${className}`}>{children}</div>;
}

/** Polaris page header: title, optional subtitle and right-aligned actions. */
export function PageHeader({
  title,
  subtitle,
  actions,
  breadcrumbs,
}: {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  readonly breadcrumbs?: ReactNode;
}) {
  return (
    <div className="ds-page__header">
      <div className="min-w-0">
        {breadcrumbs ? <div className="mb-1">{breadcrumbs}</div> : null}
        <h1 className="ds-page__title">{title}</h1>
        {subtitle ? <p className="ds-page__subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
