import type {ReactNode} from 'react';
import {ChevronLeft} from 'lucide-react';
import {Link} from 'react-router-dom';

/** Dynamic page container: consistent Fiori vertical rhythm. */
export function Page({
  children,
  className = '',
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <div className={`ds-page ${className}`}>{children}</div>;
}

/** Dynamic page header: title, optional subtitle, breadcrumbs and global actions. */
export function PageHeader({
  title,
  subtitle,
  actions,
  breadcrumbs,
  className = '',
}: {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  readonly breadcrumbs?: ReactNode;
  readonly className?: string;
}) {
  return (
    <div className={`ds-page__header ${className}`}>
      <div className="min-w-0">
        {breadcrumbs ? <div className="mb-1">{breadcrumbs}</div> : null}
        <h1 className="ds-page__title">{title}</h1>
        {subtitle ? <p className="ds-page__subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export interface BreadcrumbItem {
  readonly label: string;
  readonly to?: string;
}

/** Fiori breadcrumbs shown above the object or list title. */
export function Breadcrumbs({items}: {readonly items: readonly BreadcrumbItem[]}) {
  if (items.length === 0) return null;
  return (
    <nav aria-label="مسار التنقل">
      <ol className="fiori-breadcrumbs">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="fiori-breadcrumbs__item">
              {item.to && !isLast ? (
                <Link to={item.to} className="fiori-breadcrumbs__link">
                  {item.label}
                </Link>
              ) : (
                <span aria-current={isLast ? 'page' : undefined}>{item.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Fiori toolbar: title, content, spacer and end-aligned actions. */
export function Toolbar({
  children,
  title,
  actions,
  ariaLabel,
  className = '',
}: {
  readonly children?: ReactNode;
  readonly title?: ReactNode;
  readonly actions?: ReactNode;
  readonly ariaLabel?: string;
  readonly className?: string;
}) {
  return (
    <div role="toolbar" aria-label={ariaLabel} className={`fiori-toolbar ${className}`}>
      {title ? <h2 className="fiori-toolbar__title">{title}</h2> : null}
      {children}
      <span className="fiori-toolbar__spacer" />
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function ToolbarSpacer() {
  return <span className="fiori-toolbar__spacer" />;
}

/** Fiori page title used inside object page header content. */
export function Title({
  children,
  level = 2,
  className = '',
}: {
  readonly children: ReactNode;
  readonly level?: 1 | 2 | 3 | 4 | 5 | 6;
  readonly className?: string;
}) {
  const Tag = `h${level}` as const;
  return <Tag className={`ds-heading ${className}`}>{children}</Tag>;
}

/** Fiori text: primary body or secondary label tone. */
export function Text({
  children,
  tone = 'primary',
  className = '',
}: {
  readonly children: ReactNode;
  readonly tone?: 'primary' | 'secondary';
  readonly className?: string;
}) {
  return (
    <p className={`ds-text ${tone === 'secondary' ? 'ds-text--secondary' : ''} ${className}`}>{children}</p>
  );
}

/** Fiori form grid with grouped sections and labelled items. */
export function Form({
  children,
  className = '',
  onSubmit,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly onSubmit?: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form className={`fiori-form ${className}`} onSubmit={onSubmit}>
      {children}
    </form>
  );
}

export function FormGroup({
  title,
  children,
  className = '',
}: {
  readonly title?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <fieldset className={`fiori-form__group ${className}`}>
      {title ? <legend className="fiori-form__legend">{title}</legend> : null}
      {children}
    </fieldset>
  );
}

export function FormItem({
  children,
  className = '',
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <div className={`fiori-form__item ${className}`}>{children}</div>;
}

/** Object page section: anchorable block with a section title and actions. */
export function ObjectPageSection({
  id,
  title,
  actions,
  children,
  className = '',
}: {
  readonly id?: string;
  readonly title?: ReactNode;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <section id={id} className={className}>
      {title ? (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="ds-heading" style={{fontSize: 'var(--fiori-font-size-lg)'}}>
            {title}
          </h2>
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Back link used in object page headers. */
export function BackLink({to, children}: {readonly to: string; readonly children: ReactNode}) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fiori-color-text-link)] hover:underline"
    >
      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
      {children}
    </Link>
  );
}
