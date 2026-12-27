import type {ReactNode} from 'react';

interface PageHeaderProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly meta?: ReactNode;
}

/** Standard page title block used by every module screen. */
export function PageHeader({title, description, actions, meta}: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--color-border,#E2E8F0)] pb-2.5">
      <div className="min-w-0">
        <h1 className="type-page-title text-[var(--color-text-primary,#0F172A)]">{title}</h1>
        {description ? (
          <p className="type-meta mt-0.5 max-w-3xl text-[var(--color-text-secondary,#475569)]">{description}</p>
        ) : null}
        {meta ? <div className="type-caption mt-1 text-[var(--color-text-muted,#64748B)]">{meta}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
    </div>
  );
}
