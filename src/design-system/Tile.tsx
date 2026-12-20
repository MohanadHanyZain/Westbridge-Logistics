import type {ReactNode} from 'react';
import {Link} from 'react-router-dom';

export type TileTone = 'info' | 'success' | 'warning' | 'critical' | 'neutral';

export interface TileProps {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly value?: ReactNode;
  readonly icon?: ReactNode;
  readonly footer?: ReactNode;
  readonly tone?: TileTone;
  /** KPI layout: large numeric value with a compact icon. */
  readonly kpi?: boolean;
  /** Navigate to a route when clicked. */
  readonly to?: string;
  readonly onClick?: () => void;
  readonly className?: string;
}

/**
 * SAP Fiori generic tile. Used on dashboards for KPIs and in the launchpad
 * overlay for application navigation. Renders a link, a button or a static
 * container depending on `to` / `onClick`.
 */
export function Tile({
  title,
  subtitle,
  value,
  icon,
  footer,
  tone = 'neutral',
  kpi = false,
  to,
  onClick,
  className = '',
}: TileProps) {
  const toneClass = tone === 'neutral' ? '' : `fiori-tile--${tone}`;
  const interactive = Boolean(to || onClick);
  const classes = [
    'fiori-tile',
    kpi ? 'fiori-tile--kpi' : '',
    toneClass,
    interactive ? 'fiori-tile--interactive' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const body = (
    <>
      <span className="fiori-tile__header">
        <span className="fiori-tile__title">{title}</span>
        {icon ? <span className="fiori-tile__icon">{icon}</span> : null}
      </span>
      {value !== undefined && value !== null ? <span className="fiori-tile__value">{value}</span> : null}
      {subtitle ? <span className="fiori-tile__subtitle">{subtitle}</span> : null}
      {footer ? <span className="fiori-tile__footer">{footer}</span> : null}
    </>
  );

  if (to) {
    return (
      <Link to={to} className={classes}>
        {body}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={classes}>
        {body}
      </button>
    );
  }

  return <div className={classes}>{body}</div>;
}

/** Responsive grid that lays out Fiori tiles (KPI grids use 2 or 4 columns). */
export function TileGrid({
  children,
  className = '',
  variant = 'default',
  ariaLabel,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly variant?: 'default' | 'kpi';
  readonly ariaLabel?: string;
}) {
  return (
    <div
      aria-label={ariaLabel}
      className={`fiori-tile-grid ${variant === 'kpi' ? 'fiori-tile-grid--kpi' : ''} ${className}`}
    >
      {children}
    </div>
  );
}
