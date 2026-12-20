import type {ReactNode} from 'react';
import {Link} from 'react-router-dom';
import {Menu, PanelLeftClose, PanelLeftOpen} from 'lucide-react';

export interface ShellBarProps {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly logo?: ReactNode;
  /** When set, the brand area becomes a link (usually the app home). */
  readonly brandTo?: string;
  readonly onMenuClick?: () => void;
  readonly menuLabel?: string;
  readonly menuExpanded?: boolean;
  readonly menuCollapsed?: boolean;
  readonly center?: ReactNode;
  readonly actions?: ReactNode;
  readonly profile?: ReactNode;
  readonly className?: string;
}

/**
 * SAP Fiori shell bar (Horizon): 44px white bar with a bottom shadow.
 * It holds the menu toggle, product/tenant brand, optional search, actions
 * (notifications, messages, app finder) and the user profile button.
 */
export function ShellBar({
  title,
  subtitle,
  logo,
  brandTo,
  onMenuClick,
  menuLabel = 'فتح القائمة الجانبية',
  menuExpanded,
  menuCollapsed = false,
  center,
  actions,
  profile,
  className = '',
}: ShellBarProps) {
  const brand = (
    <>
      {logo ? <span className="fiori-shellbar__logo">{logo}</span> : null}
      <span className="min-w-0">
        <span className="fiori-shellbar__title">{title}</span>
        {subtitle ? <span className="fiori-shellbar__subtitle">{subtitle}</span> : null}
      </span>
    </>
  );

  return (
    <header className={`fiori-shellbar ${className}`}>
      {onMenuClick ? (
        <button
          type="button"
          aria-label={menuLabel}
          aria-expanded={menuExpanded}
          onClick={onMenuClick}
          className="fiori-shellbar__menu"
        >
          {menuCollapsed ? (
            <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
          ) : (
            <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
        </button>
      ) : null}

      {brandTo ? (
        <Link to={brandTo} className="fiori-shellbar__brand">
          {brand}
        </Link>
      ) : (
        <div className="fiori-shellbar__brand">{brand}</div>
      )}

      <span className="fiori-shellbar__spacer" />
      {center ? <div className="min-w-0 flex-1">{center}</div> : null}
      {actions ? <div className="fiori-shellbar__actions">{actions}</div> : null}
      {profile}
    </header>
  );
}

export {PanelLeftClose};
