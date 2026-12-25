import React, { useState } from 'react';
import { APP_VERSION } from '../data/constants';

interface WelcomeScreenProps {
  showWelcomeSetting: boolean;
  onEnter: (dontShowAgain: boolean) => void;
  onOpenSettings: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  showWelcomeSetting,
  onEnter,
  onOpenSettings,
}) => {
  const [dontShow, setDontShow] = useState(!showWelcomeSetting);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] p-6">
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] p-8 text-center shadow-sm">
        <img
          src="/android-chrome-192x192.png"
          alt="Logo Yuki"
          className="mx-auto mb-4 h-16 w-16 rounded-full object-cover"
        />
        <h1 className="inline-flex items-center justify-center gap-2.5 text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          <span>Yuki</span>
          <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-bold uppercase leading-none tracking-wider text-zinc-950 ring-1 ring-black/10 dark:ring-0">
            BETA
          </span>
        </h1>
        <p className="font-mono-num mt-1 text-xs text-[var(--text-secondary)]">
          v{APP_VERSION} · Beta
        </p>

        <p className="mt-6 text-sm leading-relaxed text-[var(--text-secondary)]">
          Centro digital para criar personagens, gerenciar fichas e consultar seus livros de referência offline.
        </p>

        <label className="mt-6 inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={dontShow}
            onChange={(e) => setDontShow(e.target.checked)}
            className="h-4 w-4 rounded accent-[var(--accent)]"
          />
          <span>Não mostrar esta tela ao iniciar</span>
        </label>

        <div className="mt-6 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onEnter(dontShow)}
            className="w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full rounded-lg py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            Configurações
          </button>
        </div>
      </div>
    </div>
  );
};
