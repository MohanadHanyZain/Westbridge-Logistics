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
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" strokeWidth={1.8} />
          <input
            type="search"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-9 w-64 rounded-md border border-[#CBD5E1] bg-white pe-3 ps-9 text-[13px] text-[#0F172A] placeholder:text-[#64748B]"
          />
        </div>

        {statusFilter && onStatusFilterChange && (
          <div className="flex items-center gap-1 rounded-md bg-[#F1F5F9] p-1" role="group" aria-label="تصفية الحالة">
            {(['all', 'active', 'inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => onStatusFilterChange(st)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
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
