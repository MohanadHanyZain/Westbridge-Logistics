import {useEffect, useId, useMemo, useState, type ReactNode} from 'react';
import {Search, X} from 'lucide-react';
import {Tile, TileGrid} from './Tile';

export interface LaunchpadItem {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly icon?: ReactNode;
  readonly to?: string;
}

export interface LaunchpadSection {
  readonly id: string;
  readonly title: string;
  readonly items: readonly LaunchpadItem[];
}

export interface LaunchpadProps {
  readonly open: boolean;
  readonly title?: string;
  readonly subtitle?: string;
  readonly sections: readonly LaunchpadSection[];
  readonly onClose: () => void;
  readonly onNavigate?: () => void;
}

/**
 * Fiori Launchpad-inspired application finder. Opens above the app shell and
 * shows every page the signed-in user can reach as generic tiles, grouped by
 * space (الشحنات، العملاء، الحسابات…) with instant search.
 */
export function Launchpad({
  open,
  title = 'مركز التطبيقات',
  subtitle = 'كل شاشات النظام في مكان واحد',
  sections,
  onClose,
  onNavigate,
}: LaunchpadProps) {
  const [query, setQuery] = useState('');
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return sections;
    return sections
      .map((section) => ({
        ...section,
        items: section.items.filter(
          (item) =>
            item.label.toLowerCase().includes(term) ||
            (item.description ?? '').toLowerCase().includes(term) ||
            section.title.toLowerCase().includes(term),
        ),
      }))
      .filter((section) => section.items.length > 0);
  }, [sections, query]);

  if (!open) return null;

  return (
    <div
      className="fiori-launchpad"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div className="fiori-launchpad__panel" onClick={(event) => event.stopPropagation()}>
        <div className="fiori-launchpad__header">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="fiori-launchpad__title">
              {title}
            </h2>
            <p className="ds-caption">{subtitle}</p>
          </div>
          <div className="fiori-launchpad__search fiori-search">
            <Search className="fiori-search__icon" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ابحث عن شاشة..."
              aria-label="ابحث عن شاشة"
              className="fiori-search__input w-full"
              autoFocus
            />
          </div>
          <button type="button" className="fiori-shellbar__action" aria-label="إغلاق مركز التطبيقات" onClick={onClose}>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="fiori-launchpad__body">
          {filtered.length === 0 ? (
            <div className="fiori-empty">
              <p className="fiori-empty__title">لا توجد شاشات مطابقة</p>
              <p className="ds-caption">جرّب كلمة بحث أخرى.</p>
            </div>
          ) : (
            filtered.map((section) => (
              <section key={section.id} aria-label={section.title}>
                <h3 className="fiori-launchpad__section-title">{section.title}</h3>
                <TileGrid>
                  {section.items.map((item) => (
                    <Tile
                      key={item.id}
                      title={item.label}
                      subtitle={item.description}
                      icon={item.icon}
                      to={item.to}
                      onClick={item.to ? undefined : onNavigate}
                      tone="info"
                    />
                  ))}
                </TileGrid>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
