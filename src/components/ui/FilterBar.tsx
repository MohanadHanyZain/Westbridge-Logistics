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
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" strokeWidth={1.8} />
          <input
            type="search"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-8 w-60 rounded-[3px] border border-[#CBD5E1] bg-white pe-2.5 ps-8 text-xs text-[#0F172A] placeholder:text-[#64748B]"
          />
        </div>

        {statusFilter && onStatusFilterChange && (
          <div className="inline-flex overflow-hidden rounded-[3px] border border-[#CBD5E1] bg-white" role="group" aria-label="تصفية الحالة">
            {(['all', 'active', 'inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => onStatusFilterChange(st)}
                className={`border-e border-[#CBD5E1] px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap last:border-e-0 ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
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
