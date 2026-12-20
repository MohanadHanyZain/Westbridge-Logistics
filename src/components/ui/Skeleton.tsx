import type {CSSProperties} from 'react';

interface SkeletonProps {
  readonly className?: string;
  readonly style?: CSSProperties;
}

/** Base shimmer block kept for the existing tables and cards. */
export function Skeleton({className = '', style}: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      style={style}
      className={`block animate-pulse rounded-[var(--fiori-radius-100)] bg-[var(--fiori-color-bg-fill-tertiary)] ${className}`}
    />
  );
}

/** Rectangular skeleton placeholders that keep the page layout steady while data loads. */

export function SkeletonBar({className = ''}: {readonly className?: string}) {
  return <span aria-hidden="true" className={`app-skeleton block ${className}`} />;
}

export function SkeletonText({
  lines = 3,
  className = '',
}: {
  readonly lines?: number;
  readonly className?: string;
}) {
  return (
    <span className={`block space-y-1.5 ${className}`}>
      {Array.from({length: lines}, (_, index) => (
        <SkeletonBar key={index} className={index === lines - 1 ? 'h-2.5 w-2/3' : 'h-2.5 w-full'} />
      ))}
    </span>
  );
}

export function SkeletonCard({className = ''}: {readonly className?: string}) {
  return (
    <div className={`ds-card p-4 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <SkeletonBar className="h-3 w-24" />
        <SkeletonBar className="h-3 w-10" />
      </div>
      <SkeletonBar className="mt-3 h-5 w-2/3" />
      <SkeletonBar className="mt-2 h-2.5 w-1/2" />
    </div>
  );
}

export function SkeletonCards({
  count = 4,
  className = '',
}: {
  readonly count?: number;
  readonly className?: string;
}) {
  return (
    <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 ${className}`}>
      {Array.from({length: count}, (_, index) => (
        <SkeletonCard key={index} />
      ))}
    </div>
  );
}

export function SkeletonTable({
  rows = 6,
  columns = 5,
  className = '',
}: {
  readonly rows?: number;
  readonly columns?: number;
  readonly className?: string;
}) {
  return (
    <div className={`ds-card overflow-hidden ${className}`}>
      <div className="flex items-center gap-4 border-b border-[var(--fiori-color-border)] bg-[var(--fiori-color-bg-surface-secondary)] px-4 py-3">
        {Array.from({length: columns}, (_, index) => (
          <SkeletonBar key={index} className="h-2.5 flex-1" />
        ))}
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({length: rows}, (_, rowIndex) => (
          <div key={rowIndex} className="flex items-center gap-4 px-4 py-3.5">
            {Array.from({length: columns}, (_, columnIndex) => (
              <SkeletonBar
                key={columnIndex}
                className={`h-3 flex-1 ${columnIndex === 0 ? 'max-w-28' : ''}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Full page placeholder: title bar, metric cards, then a data table. */
export function PageSkeleton({
  cards = 4,
  rows = 6,
  columns = 5,
  className = '',
}: {
  readonly cards?: number;
  readonly rows?: number;
  readonly columns?: number;
  readonly className?: string;
}) {
  return (
    <div role="status" aria-live="polite" aria-label="جارٍ التحميل" className={`space-y-6 ${className}`}>
      <div className="space-y-2">
        <SkeletonBar className="h-2.5 w-28" />
        <SkeletonBar className="h-5 w-64" />
      </div>
      {cards > 0 && <SkeletonCards count={cards} />}
      <SkeletonTable rows={rows} columns={columns} />
    </div>
  );
}

/** Plain full-screen placeholder used by public pages and portals, with no text. */
export function ScreenSkeleton({className = ''}: {readonly className?: string}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="جارٍ التحميل"
      className={`min-h-screen bg-slate-50 px-4 py-10 sm:px-6 ${className}`}
    >
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex items-center justify-between gap-4">
          <SkeletonBar className="h-9 w-40" />
          <SkeletonBar className="h-9 w-28" />
        </div>
        <SkeletonBar className="h-40 w-full" />
        <SkeletonCards count={3} />
        <SkeletonTable rows={4} columns={4} />
      </div>
    </div>
  );
}
