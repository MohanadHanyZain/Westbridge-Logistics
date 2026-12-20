import {useMemo, useState, type ReactNode} from 'react';
import {ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight} from 'lucide-react';
import {Banner} from './Banner';
import {Skeleton} from '@/components/ui/Skeleton';

export interface AnalyticalTableColumn<T> {
  readonly key: string;
  readonly header: string;
  readonly className?: string;
  readonly render: (row: T) => ReactNode;
  /** Column can be sorted from its header. */
  readonly sortable?: boolean;
  /** Value used for sorting; defaults to text content when omitted. */
  readonly sortValue?: (row: T) => string | number | null | undefined;
  /** Numeric columns are end-aligned with tabular figures. */
  readonly numeric?: boolean;
}

export interface AnalyticalTableProps<T> {
  readonly columns: readonly AnalyticalTableColumn<T>[];
  readonly rows: readonly T[];
  readonly rowKey: (row: T) => string;
  readonly loading?: boolean;
  readonly error?: string | null;
  readonly emptyMessage?: string;
  readonly emptyDescription?: string;
  /** Rows per page. Use 0 to show every row without pagination. */
  readonly pageSize?: number;
  /** Fiori table density: cozy (44px rows) or compact (32px rows). */
  readonly density?: 'cozy' | 'compact';
  readonly title?: ReactNode;
  readonly subtitle?: ReactNode;
  readonly toolbar?: ReactNode;
  readonly caption?: string;
  readonly selectable?: boolean;
  readonly selectedKeys?: readonly string[];
  readonly onSelectionChange?: (keys: string[]) => void;
  readonly className?: string;
  readonly minWidth?: string;
}

type SortDir = 'asc' | 'desc';

function defaultSortText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(defaultSortText).join(' ');
  if (typeof node === 'object' && 'props' in node) {
    const props = (node as {props?: {children?: ReactNode}}).props;
    return defaultSortText(props?.children);
  }
  return '';
}

/**
 * SAP Fiori analytical/table report: sticky header row, sortable columns,
 * optional row selection, cozy/compact density and a pagination footer.
 */
export function AnalyticalTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  error = null,
  emptyMessage = 'لا توجد سجلات مطابقة.',
  emptyDescription,
  pageSize = 10,
  density = 'cozy',
  title,
  subtitle,
  toolbar,
  caption,
  selectable = false,
  selectedKeys = [],
  onSelectionChange,
  className = '',
  minWidth,
}: AnalyticalTableProps<T>) {
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const column = columns.find((col) => col.key === sortKey);
    if (!column) return rows;
    const factor = sortDir === 'asc' ? 1 : -1;
    const valueOf = (row: T): string | number => {
      if (column.sortValue) {
        const value = column.sortValue(row);
        return value ?? '';
      }
      return defaultSortText(column.render(row));
    };
    return [...rows].sort((a, b) => {
      const av = valueOf(a);
      const bv = valueOf(b);
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor;
      return String(av).localeCompare(String(bv), 'ar', {numeric: true}) * factor;
    });
  }, [rows, columns, sortKey, sortDir]);

  const paginated = pageSize > 0;
  const totalPages = paginated ? Math.max(1, Math.ceil(sortedRows.length / pageSize)) : 1;
  const safePage = Math.min(page, totalPages);

  const visibleRows = useMemo(() => {
    if (!paginated) return sortedRows;
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, safePage, pageSize, paginated]);

  const toggleSort = (column: AnalyticalTableColumn<T>) => {
    if (!column.sortable) return;
    if (sortKey === column.key) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(column.key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const pageKeys = visibleRows.map(rowKey);
  const allSelected = pageKeys.length > 0 && pageKeys.every((key) => selectedKeys.includes(key));

  const toggleAll = () => {
    if (!onSelectionChange) return;
    if (allSelected) {
      onSelectionChange(selectedKeys.filter((key) => !pageKeys.includes(key)));
    } else {
      onSelectionChange([...new Set([...selectedKeys, ...pageKeys])]);
    }
  };

  const toggleRow = (key: string) => {
    if (!onSelectionChange) return;
    onSelectionChange(
      selectedKeys.includes(key) ? selectedKeys.filter((item) => item !== key) : [...selectedKeys, key],
    );
  };

  if (error) {
    return <Banner tone="critical">{error}</Banner>;
  }

  const hasToolbar = Boolean(title || toolbar);

  return (
    <div className={`ds-card overflow-hidden ${className}`}>
      {hasToolbar ? (
        <div className="fiori-table__toolbar">
          <div className="min-w-0">
            {title ? <h2 className="fiori-table__toolbar-title">{title}</h2> : null}
            {subtitle ? <p className="ds-caption mt-0.5">{subtitle}</p> : null}
          </div>
          {toolbar ? <div className="flex flex-wrap items-center gap-2">{toolbar}</div> : null}
        </div>
      ) : null}

      <div className="fiori-table-wrap safe-mobile-table">
        <table
          data-responsive-table="true"
          style={minWidth ? {minWidth} : undefined}
          className={`fiori-table ${density === 'compact' ? 'fiori-table--compact' : ''} w-full`}
        >
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead>
            <tr>
              {selectable ? (
                <th className="w-10" scope="col">
                  <input
                    type="checkbox"
                    className="fiori-checkbox"
                    aria-label="تحديد الكل"
                    checked={allSelected}
                    onChange={toggleAll}
                  />
                </th>
              ) : null}
              {columns.map((col) => {
                const active = sortKey === col.key;
                const ariaSort = active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={col.sortable ? ariaSort : undefined}
                    className={`${col.className ?? ''} ${col.numeric ? 'fiori-table__numeric' : ''}`}
                  >
                    {col.sortable ? (
                      <button type="button" className="fiori-table__sort" onClick={() => toggleSort(col)}>
                        {col.header}
                        {active ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3 w-3" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 opacity-50" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({length: 5}, (_, row) => (
                <tr key={`skeleton-${row}`}>
                  {selectable ? (
                    <td>
                      <Skeleton className="h-4 w-4" />
                    </td>
                  ) : null}
                  {columns.map((col) => (
                    <td key={col.key}>
                      <Skeleton className="h-4 w-full max-w-40" />
                    </td>
                  ))}
                </tr>
              ))
            ) : visibleRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + (selectable ? 1 : 0)}>
                  <div className="fiori-empty">
                    <p className="fiori-empty__title">{emptyMessage}</p>
                    {emptyDescription ? <p className="ds-caption max-w-sm">{emptyDescription}</p> : null}
                  </div>
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => {
                const key = rowKey(row);
                const selected = selectable && selectedKeys.includes(key);
                return (
                  <tr key={key} aria-selected={selectable ? selected : undefined}>
                    {selectable ? (
                      <td>
                        <input
                          type="checkbox"
                          className="fiori-checkbox"
                          aria-label={`تحديد ${key}`}
                          checked={selected}
                          onChange={() => toggleRow(key)}
                        />
                      </td>
                    ) : null}
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        data-label={col.header}
                        className={`${col.className ?? ''} ${col.numeric ? 'fiori-table__numeric' : ''}`}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {!loading && paginated && sortedRows.length > pageSize ? (
        <div className="fiori-table__footer">
          <span className="font-mono-tabular">
            صفحة {safePage} من {totalPages} · إجمالي {sortedRows.length} سجل
          </span>
          <div className="fiori-pagination">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="ds-btn ds-btn--slim ds-btn--default"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              السابق
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="ds-btn ds-btn--slim ds-btn--default"
            >
              التالي
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

