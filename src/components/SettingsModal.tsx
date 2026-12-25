import React, { useEffect, useRef, useState } from 'react';
import { User, X } from 'lucide-react';
import { Switch } from './Switch';
import { StoragePanel } from './StoragePanel';
import { BackupPanel } from './BackupPanel';
import { OnlineAccountPanel } from './OnlineAccountPanel';
import { DocsPanel } from './DocsPanel';
import { useFirebase } from '../contexts/FirebaseContext';
import type { AppSettings, Character, UserProfile } from '../types';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  user: UserProfile;
  onUpdateUser: (patch: Partial<UserProfile>) => void;
  onSelectUserPfp: (file: File) => void;
  currentCharacter: Character | null;
  onToggleCreationMode: (creationMode: boolean) => void;
  onPreviewWelcome: () => void;
  onOpenAbout: () => void;
  canSplit: boolean;
  onClearMsgStorage?: () => void;
  onNotify?: (msg: string) => void;
  initialTab?: 'general' | 'online' | 'storage' | 'docs';
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
  user,
  onUpdateUser,
  onSelectUserPfp,
  currentCharacter,
  onToggleCreationMode,
  onPreviewWelcome,
  onOpenAbout,
  canSplit,
  onClearMsgStorage,
  onNotify,
  initialTab = 'general',
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<'general' | 'online' | 'storage' | 'docs'>(initialTab);
  const { unreadNotificationsCount, systemConfig } = useFirebase();

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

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
      aria-label="Configurações"
    >
      <div
        className={`w-full rounded-xl bg-[var(--bg-surface)] p-6 shadow-2xl max-h-[90dvh] overflow-y-auto overscroll-contain transition-[max-width] duration-150 ${
          tab === 'online' || tab === 'docs' ? 'max-w-3xl' : 'max-w-md'
        }`}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Configurações
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex gap-1 overflow-x-auto no-scrollbar rounded-xl bg-[var(--bg-subtle)] p-1 sm:grid sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`yuki-press shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:px-1 ${
              tab === 'general'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Geral
          </button>
          <button
            type="button"
            onClick={() => setTab('online')}
            className={`yuki-press inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:px-1 ${
              tab === 'online'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span>Online</span>
            {unreadNotificationsCount > 0 && (
              <span className="font-mono-num rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--accent-fg)]">
                {unreadNotificationsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('storage')}
            className={`yuki-press shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:px-1 ${
              tab === 'storage'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="sm:hidden">Dados</span>
            <span className="hidden sm:inline">Armazenamento</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('docs')}
            className={`yuki-press shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:px-1 ${
              tab === 'docs'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Guia
          </button>
        </div>

        {tab === 'online' ? (
          <div key="online" className="yuki-reveal mt-5">
            <OnlineAccountPanel onNotify={onNotify} onOpenDocs={() => setTab('docs')} />
          </div>
        ) : tab === 'docs' ? (
          <div key="docs" className="yuki-reveal mt-5">
            <DocsPanel systemConfig={systemConfig} />
          </div>
        ) : tab === 'storage' ? (
          <div key="storage" className="yuki-reveal mt-5 space-y-5">
            <BackupPanel onNotify={onNotify} />
            <hr className="border-[var(--divider)]" />
            <StoragePanel onMsgCleared={onClearMsgStorage} onNotify={onNotify} />
          </div>
        ) : (
        <div key="general" className="yuki-reveal mt-5 space-y-6">
          {/* Perfil do Usuário */}
          <section>
            <h3 className="text-xs font-medium text-[var(--text-secondary)]">
              Perfil local
            </h3>
            <div className="mt-2.5 flex items-center gap-4 rounded-xl bg-[var(--bg-subtle)] p-3.5">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--bg-surface)] text-[var(--text-muted)]">
                {user.pfp ? (
                  <img
                    src={user.pfp}
                    alt="Foto do usuário"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <User className="h-7 w-7" />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:opacity-80 transition-opacity"
                >
                  {user.pfp ? 'Trocar foto' : 'Adicionar foto'}
                </button>
                {user.pfp && (
                  <button
                    type="button"
                    onClick={() => onUpdateUser({ pfp: '' })}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                  >
                    Remover
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onSelectUserPfp(file);
                }}
              />
            </div>
            <div className="mt-2.5">
              <label
                htmlFor="settings-username"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Nome de usuário
              </label>
              <input
                id="settings-username"
                type="text"
                maxLength={40}
                value={user.username}
                onChange={(e) => onUpdateUser({ username: e.target.value })}
                placeholder="Como quer ser chamado?"
                className="mt-1.5 w-full rounded-lg px-3 py-2 text-sm"
              />
            </div>
          </section>

          <hr className="border-[var(--divider)]" />

          {/* Aparência */}
          <section>
            <h3 className="text-xs font-medium text-[var(--text-secondary)]">
              Aparência
            </h3>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'light' })}
                className={`rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                  settings.theme === 'light'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                Claro
                <span
                  className={`block mt-0.5 text-[11px] font-normal ${
                    settings.theme === 'light' ? 'opacity-80' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Superfície clara neutra
                </span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'dark' })}
                className={`rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                  settings.theme === 'dark'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                Escuro
                <span
                  className={`block mt-0.5 text-[11px] font-normal ${
                    settings.theme === 'dark' ? 'opacity-80' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Superfície escura suave
                </span>
              </button>
            </div>
          </section>

          {/* Layout da Ficha (apenas desktop) */}
          <section className="hidden md:block">
            <h3 className="text-xs font-medium text-[var(--text-secondary)]">
              Modo de visualização da ficha
            </h3>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ template: 'single' })}
                className={`rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                  settings.template === 'single'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                Única
                <span
                  className={`block mt-0.5 text-[11px] font-normal ${
                    settings.template === 'single' ? 'opacity-80' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Uma coluna em tela cheia
                </span>
              </button>
              <button
                type="button"
                disabled={!canSplit}
                onClick={() => {
                  if (canSplit) onUpdateSettings({ template: 'split' });
                }}
                className={`rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                  settings.template === 'split'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                Dividida
                <span
                  className={`block mt-0.5 text-[11px] font-normal ${
                    settings.template === 'split' ? 'opacity-80' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {canSplit ? 'Ficha + Livro lado a lado' : 'Indisponível nesta largura'}
                </span>
              </button>
            </div>
          </section>

          {/* Navegação inferior mobile (apenas mobile) */}
          <section className="md:hidden">
            <h3 className="text-xs font-medium text-[var(--text-secondary)]">
              Posição do botão mobile
            </h3>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Segure e arraste o botão inferior no celular para navegar.
            </p>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
              {(
                [
                  { id: 'left', label: 'Esquerda' },
                  { id: 'center', label: 'Centro' },
                  { id: 'right', label: 'Direita' },
                ] as const
              ).map((opt) => {
                const active = (settings.mobileFabPosition || 'right') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ mobileFabPosition: opt.id })}
                    className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Boas-vindas */}
          <section className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-xs font-medium text-[var(--text-primary)]">
                Tela de boas-vindas ao abrir
              </h3>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPreviewWelcome();
                }}
                className="mt-0.5 text-xs text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--text-primary)]"
              >
                Visualizar agora
              </button>
            </div>
            <Switch
              checked={settings.showWelcome}
              onChange={(checked) => onUpdateSettings({ showWelcome: checked })}
              label="Tela de boas-vindas ao abrir"
            />
          </section>

          {/* Modo de criação do personagem atual */}
          {currentCharacter && (
            <>
              <hr className="border-[var(--divider)]" />
              <section className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="truncate text-xs font-medium text-[var(--text-primary)]">
                    Modo de criação · {currentCharacter.name || 'Sem nome'}
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {currentCharacter.creationMode
                      ? 'Regras de distribuição ativas.'
                      : 'Edição livre (criação concluída).'}
                  </p>
                </div>
                <Switch
                  checked={currentCharacter.creationMode}
                  onChange={(checked) => onToggleCreationMode(checked)}
                  label="Modo de criação do personagem"
                />
              </section>
            </>
          )}
        </div>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-[var(--divider)] pt-4">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAbout();
            }}
            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            Sobre e Changelog
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
