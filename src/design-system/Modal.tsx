import {useEffect, type ReactNode} from 'react';
import {X} from 'lucide-react';

export interface ModalProps {
  readonly open: boolean;
  readonly title: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly onClose: () => void;
  readonly closeLabel?: string;
  readonly className?: string;
}

/** Polaris-style modal dialog with backdrop, header, body and footer. */
export function Modal({
  open,
  title,
  children,
  footer,
  onClose,
  closeLabel = 'إغلاق',
  className = '',
}: ModalProps) {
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
    <div className="ds-modal-backdrop" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(event) => event.stopPropagation()}
        className={`ds-modal ${className}`}
      >
        <div className="ds-modal__header">
          <h2 className="ds-modal__title">{title}</h2>
          <button type="button" aria-label={closeLabel} onClick={onClose} className="ds-modal__close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="ds-modal__body">{children}</div>
        {footer ? <div className="ds-modal__footer">{footer}</div> : null}
      </div>
    </div>
  );
}
