import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

interface AppleSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  wide?: boolean;
  children: React.ReactNode;
}

/**
 * Native <dialog> Apple Modal Sheet following Modern Web Guidance:
 * - Opened via showModal() (top-layer, focus trap, Esc handled natively)
 * - Declarative closedby="any" + Safari pointerdown/pointerup fallback
 * - Never sets role="dialog", aria-modal, or body overflow:hidden
 */
export const AppleSheet: React.FC<AppleSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  wide = false,
  children,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      // Place focus cleanly on the sheet container so iOS Safari does not draw a blue ring on the X button
      panelRef.current?.focus({ preventScroll: true });
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    // Light-dismiss fallback for Safari where closedBy isn't natively supported yet
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const panel = dialog.querySelector('.apple-dialog-panel');
      if (!panel) return false;
      const r = panel.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const handlePointerDown = (e: PointerEvent) => {
      if ('closedBy' in HTMLDialogElement.prototype) return;
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if ('closedBy' in HTMLDialogElement.prototype) return;
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      className={`apple-dialog${wide ? ' apple-dialog--wide' : ''}`}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div ref={panelRef} tabIndex={-1} className="apple-dialog-panel">
        <div className="apple-grabber sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h1 id={titleId} className="text-[1.25rem] font-semibold tracking-tight leading-snug m-0">
              {title}
            </h1>
            {subtitle ? (
              <p className="text-[0.875rem] mt-0.5 m-0" style={{ color: 'var(--label-2)' }}>
                {subtitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Tutup"
            className="flex items-center justify-center w-9 h-9 rounded-full border-0 cursor-pointer shrink-0"
            style={{ background: 'var(--fill-2)', color: 'var(--label-2)' }}
          >
            <X size={18} strokeWidth={2.2} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
};
