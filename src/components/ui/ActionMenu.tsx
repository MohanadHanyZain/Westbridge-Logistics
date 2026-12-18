import {useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {MoreVertical} from 'lucide-react';

export interface ActionMenuItem {
  readonly key: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly tone?: 'default' | 'danger';
  readonly disabled?: boolean;
  readonly onSelect: () => void;
}

interface ActionMenuProps {
  readonly items: readonly ActionMenuItem[];
  readonly label?: string;
  readonly triggerContent?: ReactNode;
  readonly triggerClassName?: string;
  readonly align?: 'start' | 'end';
  readonly menuWidth?: number;
}

/**
 * Row action menu rendered in a document-level portal.
 * This keeps the menu above sticky headers, tables and cards even when an
 * ancestor has overflow hidden or a transform.
 */
export function ActionMenu({
  items,
  label = 'خيارات إضافية',
  triggerContent,
  triggerClassName,
  align = 'end',
  menuWidth = 184,
}: ActionMenuProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{top: number; left: number} | null>(null);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const margin = 8;
    const height = Math.min(400, items.length * 38 + 12);
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const top =
      spaceBelow < height && rect.top > height + margin
        ? rect.top - height - gap
        : Math.min(rect.bottom + gap, window.innerHeight - height - margin);
    const left =
      align === 'end'
        ? Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - margin)
        : Math.max(margin, Math.min(rect.left, window.innerWidth - menuWidth - margin));
    setPosition({top: Math.max(margin, top), left});
  }, [align, items.length, menuWidth]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onScroll = () => place();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open, place]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={
          triggerClassName ??
          'inline-flex h-8 w-8 items-center justify-center rounded-[var(--p-border-radius-200)] border border-[var(--p-color-border)] bg-[var(--p-color-bg-surface)] text-[var(--p-color-icon)] shadow-[var(--p-shadow-button)] hover:bg-[var(--p-color-bg-surface-hover)]'
        }
      >
        {triggerContent ?? <MoreVertical className="h-4 w-4" />}
      </button>

      {open && position
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              dir="rtl"
              style={{position: 'fixed', top: position.top, left: position.left, width: menuWidth, zIndex: 200}}
              className="overflow-hidden rounded-[var(--p-border-radius-300)] border border-[var(--p-color-border)] bg-[var(--p-color-bg-surface)] py-1 shadow-[var(--p-shadow-400)]"
            >
              {items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-right text-[13px] font-medium transition-colors disabled:opacity-40 ${
                    item.tone === 'danger'
                      ? 'text-[var(--p-color-text-critical)] hover:bg-[var(--p-color-bg-surface-critical)]'
                      : 'text-[var(--p-color-text)] hover:bg-[var(--p-color-bg-surface-hover)]'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
