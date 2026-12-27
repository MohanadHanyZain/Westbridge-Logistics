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
    const height = Math.min(400, items.length * 32 + 8);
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
          'inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-800'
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
              className="overflow-hidden rounded-[4px] border border-[#E2E8F0] bg-white py-0.5 shadow-[0_8px_20px_-10px_rgba(15,23,42,.35)]"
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
                  className={`flex w-full items-center gap-2 px-2.5 py-1.5 text-right text-xs font-medium transition-colors disabled:opacity-40 ${
                    item.tone === 'danger'
                      ? 'text-[#7F1D1D] hover:bg-[#FEF2F2]'
                      : 'text-[#334155] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>,
            document.querySelector('.tenant-app-shell') ?? document.body,
          )
        : null}
    </>
  );
}
