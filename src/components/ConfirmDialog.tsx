import { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useGamepadNavigation } from '../hooks/useGamepadNavigation';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  details,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useGamepadNavigation({
    enabled: open,
    scopeSelector: '#confirm-dialog-panel',
    onBack: () => {
      if (!busy) onCancel();
    },
  });

  useEffect(() => {
    if (open) {
      const id = setTimeout(() => {
        if (cancelRef.current) {
          cancelRef.current.setAttribute('data-gp-focus', 'true');
          cancelRef.current.focus();
        }
      }, 30);
      return () => clearTimeout(id);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      id="confirm-dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div
        id="confirm-dialog-panel"
        className="w-full max-w-lg rounded-xl border border-white/20 bg-[#171C24] p-6"
      >
        <div className="flex items-start gap-4">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${
              danger
                ? 'border-red-500/30 bg-red-500/10 text-red-400'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="confirm-dialog-title" className="text-lg font-semibold text-slate-100">
              {title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{description}</p>
            {details && details.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-white/10 pt-3 text-xs text-slate-400 font-mono-tabular">
                {details.map((line, i) => (
                  <li key={i} className="truncate">
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            ref={cancelRef}
            type="button"
            data-focusable="true"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[42px] rounded-lg border border-white/15 bg-[#1D232E] px-5 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-[#252D3B] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-focusable="true"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-[42px] rounded-lg px-5 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 ${
              danger ? 'bg-red-600 hover:bg-red-500' : 'bg-[#107C10] hover:bg-[#169C16]'
            }`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
