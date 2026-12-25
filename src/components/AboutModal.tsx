import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { APP_VERSION, CHANGELOG } from '../data/constants';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
  onOpenDocs?: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ open, onClose, onOpenDocs }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Sobre o aplicativo"
    >
      <div className="w-full max-w-lg rounded-xl bg-[var(--bg-surface)] p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="inline-flex items-center gap-2 text-lg font-semibold text-[var(--text-primary)]">
              <span>Yuki</span>
              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none tracking-wider text-zinc-950 ring-1 ring-black/10 dark:ring-0">
                BETA
              </span>
            </h2>
            <p className="font-mono-num mt-0.5 text-xs text-[var(--text-secondary)]">
              Versão {APP_VERSION} · Grimório do Coração
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h3 className="mt-5 text-xs font-medium text-[var(--text-secondary)]">
          Histórico de atualizações
        </h3>

        <div className="mt-2 max-h-80 overflow-y-auto overscroll-contain rounded-lg bg-[var(--bg-subtle)] p-4 space-y-4">
          {CHANGELOG.map((log) => (
            <div key={log.version}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                  {log.version}
                </span>
                <span className="text-xs text-[var(--text-muted)]">{log.date}</span>
              </div>
              <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {log.changes.map((chg, idx) => (
                  <li key={idx}>• {chg}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <p className="mt-4 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          Versão Beta: não compartilhe informações pessoais sensíveis, senhas ou
          documentos pelo aplicativo. Mantenha seus próprios backups locais.
        </p>

        <div className="mt-4 flex items-center justify-between gap-2">
          {onOpenDocs ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDocs();
              }}
              className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              Abrir documentação
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="yuki-press rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
