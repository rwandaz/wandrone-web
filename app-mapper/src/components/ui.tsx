import { useEffect, useId, useRef, type ReactNode } from "react";
import { Loader2, X } from "lucide-react";
import { useApp } from "../store/AppContext";

export function Spinner({ size = 15 }: { size?: number }) {
  return <Loader2 size={size} className="animate-spin text-[var(--accent)]" />;
}

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  size?: "sm" | "md" | "wide";
  closedBy?: "any" | "closerequest" | "none";
  hideHeader?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Accessible native `<dialog>` modal following modern-web-guidance:
 * - Uses `showModal()` (top-layer, inert background, Esc & focus return).
 * - No redundant `role="dialog"` / `aria-modal` / manual focus traps.
 * - Includes progressive light-dismiss fallback when `closedBy` is absent.
 */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = "md",
  closedBy = "any",
  hideHeader = false,
  footer,
  children,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);
  const closingProgrammaticallyRef = useRef(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      closingProgrammaticallyRef.current = false;
      dlg.showModal();
    } else if (!open && dlg.open) {
      closingProgrammaticallyRef.current = true;
      dlg.close();
    }
  }, [open]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    const handleClose = () => {
      dlg.returnValue = "";
      if (closingProgrammaticallyRef.current) {
        closingProgrammaticallyRef.current = false;
        return;
      }
      onClose();
    };

    const handleCancel = (e: Event) => {
      if (closedBy === "none") {
        e.preventDefault();
      }
    };

    dlg.addEventListener("close", handleClose);
    dlg.addEventListener("cancel", handleCancel);

    let cleanupLightDismiss: (() => void) | undefined;
    if (closedBy === "any" && !("closedBy" in HTMLDialogElement.prototype)) {
      const isOutside = (ev: PointerEvent) => {
        const r = dlg.getBoundingClientRect();
        return (
          ev.clientX < r.left ||
          ev.clientX > r.right ||
          ev.clientY < r.top ||
          ev.clientY > r.bottom
        );
      };
      const onDown = (ev: PointerEvent) => {
        pressedOutsideRef.current = isOutside(ev);
      };
      const onUp = (ev: PointerEvent) => {
        if (pressedOutsideRef.current && isOutside(ev)) {
          dlg.close();
        }
        pressedOutsideRef.current = false;
      };
      dlg.addEventListener("pointerdown", onDown);
      dlg.addEventListener("pointerup", onUp);
      cleanupLightDismiss = () => {
        dlg.removeEventListener("pointerdown", onDown);
        dlg.removeEventListener("pointerup", onUp);
      };
    }

    return () => {
      dlg.removeEventListener("close", handleClose);
      dlg.removeEventListener("cancel", handleCancel);
      cleanupLightDismiss?.();
    };
  }, [onClose, closedBy]);

  const sizeClass =
    size === "wide"
      ? "tw-dialog-wide"
      : size === "sm"
        ? "tw-dialog-sm"
        : "";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={hideHeader ? undefined : titleId}
      aria-label={hideHeader ? title : undefined}
      className={`tw-dialog ${sizeClass} ${hideHeader ? "!border-0 !rounded-[10px]" : ""}`}
      {...({ closedby: closedBy } as Record<string, string>)}
    >
      {!hideHeader ? (
        <header className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[var(--border)] bg-[var(--panel-solid)]">
          <div className="min-w-0">
            <h1
              id={titleId}
              className="font-display text-lg font-bold tracking-wide text-[var(--text)] truncate m-0"
            >
              {title}
            </h1>
            {subtitle ? (
              <p className="text-xs text-[var(--text-muted)] m-0 mt-0.5">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Tutup dialog"
            className="tw-btn tw-btn-ghost p-1.5 text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <X size={16} />
          </button>
        </header>
      ) : null}
      <div className={hideHeader ? "flex-1 overflow-y-auto scroller" : "flex-1 overflow-y-auto scroller p-5"}>
        {children}
      </div>
      {footer ? (
        <footer className="flex items-center justify-end gap-2.5 px-5 py-3 border-t border-[var(--border)] bg-[var(--panel-solid)]">
          {footer}
        </footer>
      ) : null}
    </dialog>
  );
}

export function ToastHost() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  const badgeColors: Record<string, string> = {
    info: "border-[var(--accent-border)] bg-[#0F172A]/95 text-[#E8EEF4]",
    success: "border-[var(--success-border)] bg-[#06281E]/95 text-[#D1FAE5]",
    warning: "border-[var(--warning-border)] bg-[#2C1B05]/95 text-[#FEF3C7]",
    error: "border-[var(--danger-border)] bg-[#2E0F14]/95 text-[#FEE2E2]",
  };

  return (
    <div
      className="fixed top-[78px] left-1/2 -translate-x-1/2 z-[9999] flex flex-col items-center gap-2 max-w-sm pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center justify-between gap-3 px-3.5 py-2 rounded-[8px] border text-xs font-medium shadow-xl backdrop-blur-md ${badgeColors[t.type] ?? badgeColors.info}`}
        >
          <span>{t.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Tutup notifikasi"
            className="opacity-70 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
