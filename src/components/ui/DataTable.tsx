import {useMemo, useState, type ReactNode} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {EmptyState} from '@/components/ui/EmptyState';
import {Skeleton} from '@/components/ui/Skeleton';

export interface DataTableColumn<T> {
  readonly key: string;
  readonly header: string;
  readonly className?: string;
  readonly render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  readonly columns: readonly DataTableColumn<T>[];
  readonly rows: readonly T[];
  readonly rowKey: (row: T) => string;
  readonly loading?: boolean;
  readonly error?: string | null;
  readonly emptyMessage?: string;
  readonly pageSize?: number;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  error = null,
  emptyMessage = 'لا توجد سجلات مطابقة.',
  pageSize = 10,
}: DataTableProps<T>) {
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, safePage, pageSize]);

  if (error) {
    return (
      <div
        role="alert"
        className="ds-banner ds-banner--critical"
      >
        {error}
      </div>
    );
  }

  return (
    <div className="ds-card overflow-hidden">
      <div className="safe-mobile-table overflow-x-auto">
        <table data-responsive-table="true" className="w-full border-collapse text-right text-[13px]">
          <thead>
            <tr className="border-b border-[var(--p-color-border)] bg-[var(--p-color-bg-surface-secondary)] text-xs font-semibold text-[var(--p-color-text-secondary)]">
              {columns.map((col) => (
                <th key={col.key} className={`px-3 py-2.5 font-semibold ${col.className ?? ''}`}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--p-color-border-secondary)]">
            {loading ? (
              <>
                {[0, 1, 2, 3, 4].map((row) => (
                  <tr key={row}>
                    {columns.map((col) => (
                      <td key={col.key} className="px-3 py-3.5">
                        <Skeleton className="h-4 w-full max-w-40" />
                      </td>
                    ))}
                  </tr>
                ))}
              </>
            ) : pagedRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length}>
                  <EmptyState title={emptyMessage} />
                </td>
              </tr>
            ) : (
              pagedRows.map((row) => (
                <tr key={rowKey(row)} className="hover:bg-[var(--p-color-bg-surface-hover)]">
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      data-label={col.header}
                      className={`px-3 py-2.5 align-middle text-[var(--p-color-text)] ${col.className ?? ''}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {!loading && rows.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--p-color-border)] bg-[var(--p-color-bg-surface-secondary)] px-3 py-2 text-xs text-[var(--p-color-text-secondary)]">
          <span className="font-mono-tabular">
            صفحة {safePage} من {totalPages} · إجمالي {rows.length} سجل
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="ds-btn ds-btn--secondary ds-btn--slim"
            >
              <ChevronRight className="h-3.5 w-3.5" />
              السابق
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="ds-btn ds-btn--secondary ds-btn--slim"
            >
              التالي
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
