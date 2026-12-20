import type {ReactNode} from 'react';
import {NavLink} from 'react-router-dom';
import {ChevronDown, type LucideIcon} from 'lucide-react';

export interface SideNavItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: LucideIcon;
  readonly to?: string;
  readonly end?: boolean;
  readonly children?: readonly SideNavItem[];
}

export interface SideNavigationProps {
  readonly items: readonly SideNavItem[];
  readonly ariaLabel: string;
  readonly header?: ReactNode;
  readonly footer?: ReactNode;
  /** The one group that is currently expanded. */
  readonly openGroupId?: string | null;
  readonly onToggleGroup?: (groupId: string) => void;
  readonly onNavigate?: () => void;
  readonly collapsed?: boolean;
  readonly className?: string;
}

/**
 * SAP Fiori side navigation: flat list items plus one expandable level of
 * child items. The active item gets the Horizon selection background, brand
 * text and a 3px indicator bar. `collapsed` reduces it to an icon rail.
 */
export function SideNavigation({
  items,
  ariaLabel,
  header,
  footer,
  openGroupId = null,
  onToggleGroup,
  onNavigate,
  collapsed = false,
  className = '',
}: SideNavigationProps) {
  return (
    <div className={`fiori-sidenav ${collapsed ? 'fiori-sidenav--collapsed' : ''} ${className}`}>
      {header ? <div className="fiori-sidenav__header">{header}</div> : null}

      <nav aria-label={ariaLabel} className="fiori-sidenav__nav app-sidebar-nav app-sidebar-scroll">
        {items.map((item) => {
          const Icon = item.icon;

          if (item.children && item.children.length > 0) {
            const isOpen = openGroupId === item.id;
            return (
              <div key={item.id} className="fiori-sidenav__group">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-label={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  onClick={() => onToggleGroup?.(item.id)}
                  className="fiori-sidenav__group-toggle"
                >
                  {Icon ? <Icon strokeWidth={1.75} className="fiori-sidenav__item-icon" aria-hidden="true" /> : null}
                  <span className="fiori-sidenav__item-label">{item.label}</span>
                  <ChevronDown className="fiori-sidenav__chevron" aria-hidden="true" />
                </button>

                {isOpen && !collapsed ? (
                  <div className="fiori-sidenav__children">
                    {item.children.map((child) => (
                      <NavLink
                        key={child.id}
                        to={child.to ?? '#'}
                        end={child.end}
                        onClick={onNavigate}
                        className={({isActive}) =>
                          `fiori-sidenav__item fiori-sidenav__item--child ${isActive ? 'fiori-sidenav__item--active' : ''}`
                        }
                      >
                        <span className="fiori-sidenav__item-label">{child.label}</span>
                      </NavLink>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          }

          return (
            <NavLink
              key={item.id}
              to={item.to ?? '#'}
              end={item.end}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              aria-label={collapsed ? item.label : undefined}
              className={({isActive}) =>
                `fiori-sidenav__item ${isActive ? 'fiori-sidenav__item--active' : ''}`
              }
            >
              {Icon ? <Icon strokeWidth={1.75} className="fiori-sidenav__item-icon" aria-hidden="true" /> : null}
              <span className="fiori-sidenav__item-label">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {footer ? <div className="fiori-sidenav__footer">{footer}</div> : null}
    </div>
  );
}
