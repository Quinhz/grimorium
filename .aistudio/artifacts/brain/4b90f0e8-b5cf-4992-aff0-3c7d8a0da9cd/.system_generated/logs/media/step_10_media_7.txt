import React, { useEffect } from 'react';

export interface DialogState {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  alertOnly?: boolean;
  onConfirm?: () => void;
}

interface ConfirmDialogProps {
  dialog: DialogState | null;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ dialog, onClose }) => {
  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, onClose]);

  if (!dialog) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-sm rounded-xl bg-[var(--bg-surface)] p-6 shadow-2xl">
        <h3 id="confirm-dialog-title" className="text-base font-semibold text-[var(--text-primary)]">
          {dialog.title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          {dialog.message}
        </p>
        <div className="mt-6 flex items-center justify-end gap-2">
          {!dialog.alertOnly && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap"
            >
              {dialog.cancelLabel || 'Cancelar'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              dialog.onConfirm?.();
              onClose();
            }}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              dialog.danger
                ? 'bg-[var(--danger)] text-white hover:opacity-90'
                : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
            }`}
          >
            {dialog.confirmLabel || (dialog.alertOnly ? 'Entendi' : 'Confirmar')}
          </button>
        </div>
      </div>
    </div>
  );
};
