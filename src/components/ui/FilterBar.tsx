import type {ReactNode} from 'react';
import {Search} from 'lucide-react';

interface FilterBarProps {
  readonly searchValue: string;
  readonly onSearchChange: (value: string) => void;
  readonly searchPlaceholder?: string;
  readonly statusFilter?: 'all' | 'active' | 'inactive';
  readonly onStatusFilterChange?: (status: 'all' | 'active' | 'inactive') => void;
  readonly extraControls?: ReactNode;
  readonly primaryAction?: ReactNode;
}

/** Fiori list-report filter bar: search field, segmented status filter and actions. */
export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'ابحث بالكود أو الاسم...',
  statusFilter,
  onStatusFilterChange,
  extraControls,
  primaryAction,
}: FilterBarProps) {
  return (
    <div className="fiori-filterbar">
      <div className="fiori-filterbar__group">
        <div className="fiori-search">
          <Search className="fiori-search__icon" aria-hidden="true" />
          <input
            type="search"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="fiori-search__input"
          />
        </div>

        {statusFilter && onStatusFilterChange && (
          <div className="fiori-segmented" role="group" aria-label="تصفية الحالة">
            {(['all', 'active', 'inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                aria-pressed={statusFilter === st}
                onClick={() => onStatusFilterChange(st)}
                className="fiori-segmented__btn"
              >
                {st === 'all' ? 'الكل' : st === 'active' ? 'فعال' : 'غير فعال'}
              </button>
            ))}
          </div>
        )}

        {extraControls}
      </div>

      {primaryAction && <div className="shrink-0">{primaryAction}</div>}
    </div>
  );
}
