import {useEffect} from 'react';
import {AlertTriangle} from 'lucide-react';
import {BrandSpinner} from '@/components/ui/LoadingState';

interface ConfirmDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly busy?: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 px-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-[10px] border border-[#E2E8F0] bg-white p-6 shadow-[0_24px_60px_-24px_rgba(15,23,42,.45)]">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFFBEB] text-[#B45309]">
            <AlertTriangle className="h-4.5 w-4.5" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h2 id="confirm-dialog-title" className="type-card-title text-[#0F172A]">
              {title}
            </h2>
            <p className="type-meta mt-1.5 text-[#475569]">{description}</p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-9 rounded-md border border-[#CBD5E1] bg-white px-4 text-[13px] font-medium text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-[#2876D2] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#174A9C] active:bg-[#123C82] disabled:opacity-60"
          >
            {busy ? <BrandSpinner size="sm" className="app-spinner-on-brand" /> : null}
            {busy ? 'جارٍ التنفيذ...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
