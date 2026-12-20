import {AlertTriangle} from 'lucide-react';
import {Button, Modal} from '@/design-system';

interface ConfirmDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly busy?: boolean;
  readonly tone?: 'default' | 'critical';
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/** Fiori message box: compact confirmation dialog with a critical or default action. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  busy = false,
  tone = 'default',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <Modal
      open={open}
      size="sm"
      title={
        <span className="inline-flex items-center gap-2">
          <AlertTriangle
            className={`h-[18px] w-[18px] ${
              tone === 'critical'
                ? 'text-[var(--fiori-color-text-critical)]'
                : 'text-[var(--fiori-color-icon-warning)]'
            }`}
            aria-hidden="true"
          />
          {title}
        </span>
      }
      onClose={busy ? () => undefined : onCancel}
      footer={
        <>
          <Button variant="default" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'critical' ? 'negative' : 'emphasized'}
            onClick={onConfirm}
            disabled={busy}
            aria-busy={busy}
          >
            {busy ? 'جاري التنفيذ...' : confirmLabel}
          </Button>
        </>
      }
    >
      <p className="ds-text ds-text--secondary">{description}</p>
    </Modal>
  );
}
