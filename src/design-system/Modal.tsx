import {useEffect, useId, type ReactNode} from 'react';
import {X} from 'lucide-react';

export interface ModalProps {
  readonly open: boolean;
  readonly title: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly onClose: () => void;
  readonly closeLabel?: string;
  readonly className?: string;
  /** Fiori dialog width: compact (sm), standard (md) or large (lg). */
  readonly size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASS: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-[34rem]',
  lg: 'max-w-3xl',
};

/** Fiori dialog with backdrop, header, scrollable content and end-aligned footer. */
export function Modal({
  open,
  title,
  children,
  footer,
  onClose,
  closeLabel = 'إغلاق',
  className = '',
  size = 'md',
}: ModalProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ds-modal-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        className={`ds-modal ${SIZE_CLASS[size]} ${className}`}
      >
        <div className="ds-modal__header">
          <h2 id={titleId} className="ds-modal__title">
            {title}
          </h2>
          <button type="button" aria-label={closeLabel} onClick={onClose} className="ds-modal__close">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="ds-modal__body">{children}</div>
        {footer ? <div className="ds-modal__footer">{footer}</div> : null}
      </div>
    </div>
  );
}
