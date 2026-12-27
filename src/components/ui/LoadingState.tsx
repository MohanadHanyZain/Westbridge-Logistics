import type {ReactNode} from 'react';

type LoaderSize = 'sm' | 'md' | 'lg';

const SPINNER_SIZE: Record<LoaderSize, string> = {
  sm: 'h-4 w-4 border-2',
  md: 'h-7 w-7 border-[3px]',
  lg: 'h-10 w-10 border-4',
};

interface BrandSpinnerProps {
  readonly size?: LoaderSize;
  readonly className?: string;
}

/** The single loading mark used across the product: the tenant accent colour on a soft track. */
export function BrandSpinner({size = 'md', className = ''}: BrandSpinnerProps) {
  return <span aria-hidden="true" className={`app-spinner ${SPINNER_SIZE[size]} ${className}`} />;
}

/** Three bouncing brand dots — the platform's signature loading effect. */
export function BrandDots({className = ''}: {readonly className?: string}) {
  return (
    <span aria-hidden="true" className={`app-loader-dots ${className}`}>
      <span />
      <span />
      <span />
    </span>
  );
}

interface LoadingStateProps {
  readonly label?: string;
  readonly size?: LoaderSize;
  readonly className?: string;
  readonly children?: ReactNode;
}

/** Inline loading mark with an optional caption, for cards and table bodies. */
export function LoadingState({label = 'جارٍ التحميل', size = 'md', className = '', children}: LoadingStateProps) {
  return (
    <span role="status" aria-live="polite" className={`flex items-center justify-center gap-2.5 ${className}`}>
      <BrandSpinner size={size} />
      <span className="text-xs font-semibold text-slate-500">{children ?? label}</span>
    </span>
  );
}

/** Full-page loading surface used while an account or a portal is being resolved.
 *  It shows rectangular skeleton blocks only, with no caption text. */
export function PageLoader({
  label = 'جارٍ التحميل',
  className = '',
}: {
  readonly label?: string;
  readonly className?: string;
}) {
  return (
    <div className={`flex min-h-screen items-center justify-center bg-[#F3F6FA] px-6 ${className}`}>
      <span role="status" aria-live="polite" aria-label={label} className="w-full max-w-md space-y-3">
        <span className="app-skeleton block h-9 w-40" />
        <span className="app-skeleton block h-3 w-full" />
        <span className="app-skeleton block h-3 w-5/6" />
        <span className="app-skeleton block h-3 w-2/3" />
      </span>
    </div>
  );
}

/** Skeleton-safe loading row for bordered panels. */
export function PanelLoader({label, className = ''}: {readonly label?: string; readonly className?: string}) {
  return (
    <div className={`rounded-[4px] border border-slate-200 bg-white p-6 ${className}`}>
      <LoadingState label={label} />
    </div>
  );
}

/** Modal-style loading overlay used while a save/execute action is in flight. */
export function LoadingOverlay({
  label = 'جارٍ التنفيذ',
  className = '',
}: {
  readonly label?: string;
  readonly className?: string;
}) {
  return (
    <div role="status" aria-live="polite" className={`app-loading-overlay ${className}`}>
      <div className="app-loading-panel">
        <BrandDots />
        <p>{label}</p>
      </div>
    </div>
  );
}
