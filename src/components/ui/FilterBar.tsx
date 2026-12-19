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
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex w-full min-w-0 flex-wrap items-center gap-3 sm:w-auto">
        <div className="relative w-full min-w-0 sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--p-color-icon-secondary)]" />
          <input
            type="search"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full pr-9 pl-3 text-[13px] sm:w-64"
          />
        </div>

        {statusFilter && onStatusFilterChange && (
          <div
            className="flex items-center gap-1 rounded-[var(--p-border-radius-200)] bg-[var(--p-color-bg-fill-secondary)] p-1"
            role="group"
            aria-label="تصفية الحالة"
          >
            {(['all', 'active', 'inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                aria-pressed={statusFilter === st}
                onClick={() => onStatusFilterChange(st)}
                className={`whitespace-nowrap rounded-[var(--p-border-radius-150)] px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === st
                    ? 'bg-[var(--p-color-bg-surface)] text-[var(--p-color-text)] shadow-[var(--p-shadow-button)]'
                    : 'text-[var(--p-color-text-secondary)] hover:text-[var(--p-color-text)]'
                }`}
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
