import {AnalyticalTable, type AnalyticalTableColumn} from '@/design-system';

export interface DataTableColumn<T> extends AnalyticalTableColumn<T> {}

interface DataTableProps<T> {
  readonly columns: readonly DataTableColumn<T>[];
  readonly rows: readonly T[];
  readonly rowKey: (row: T) => string;
  readonly loading?: boolean;
  readonly error?: string | null;
  readonly emptyMessage?: string;
  readonly emptyDescription?: string;
  readonly pageSize?: number;
  readonly title?: React.ReactNode;
  readonly subtitle?: React.ReactNode;
  readonly toolbar?: React.ReactNode;
  readonly density?: 'cozy' | 'compact';
  readonly selectable?: boolean;
  readonly selectedKeys?: readonly string[];
  readonly onSelectionChange?: (keys: string[]) => void;
}

/**
 * Shared ERP data table, now built on the Fiori analytical table: sortable
 * headers, optional selection, cozy/compact density and pagination footer.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  error = null,
  emptyMessage = 'لا توجد سجلات مطابقة.',
  emptyDescription,
  pageSize = 10,
  title,
  subtitle,
  toolbar,
  density = 'cozy',
  selectable = false,
  selectedKeys,
  onSelectionChange,
}: DataTableProps<T>) {
  return (
    <AnalyticalTable
      columns={columns}
      rows={rows}
      rowKey={rowKey}
      loading={loading}
      error={error}
      emptyMessage={emptyMessage}
      emptyDescription={emptyDescription}
      pageSize={pageSize}
      density={density}
      title={title}
      subtitle={subtitle}
      toolbar={toolbar}
      selectable={selectable}
      selectedKeys={selectedKeys}
      onSelectionChange={onSelectionChange}
    />
  );
}
