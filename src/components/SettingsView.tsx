import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Globe,
  HardDrive,
  Info,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { Switch } from './Switch';
import { StoragePanel } from './StoragePanel';
import { BackupPanel } from './BackupPanel';
import { OnlineAccountPanel } from './OnlineAccountPanel';
import { DocsPanel } from './DocsPanel';
import { useFirebase } from '../contexts/FirebaseContext';
import type { AppSettings, Character, UserProfile } from '../types';

export type SettingsTabId = 'general' | 'online' | 'storage' | 'docs';

interface SettingsViewProps {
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
  initialTab?: SettingsTabId;
  tabRequestId?: number;
}

const SECTION_META: Record<
  SettingsTabId,
  { label: string; shortLabel: string; description: string }
> = {
  general: {
    label: 'Geral',
    shortLabel: 'Geral',
    description: 'Perfil local, tema, organização da tela e comportamento inicial.',
  },
  online: {
    label: 'Online e Conta',
    shortLabel: 'Online',
    description: 'Acesso à Ponte Online, notificações, convites, calibração e financeiro.',
  },
  storage: {
    label: 'Armazenamento e Backup',
    shortLabel: 'Dados',
    description: 'Exporte cópias locais, acompanhe o espaço usado e limpe caches.',
  },
  docs: {
    label: 'Guia e Documentação',
    shortLabel: 'Guia',
    description: 'Boas práticas, glossário simples, privacidade, passes e fontes oficiais.',
  },
};

export const SettingsView: React.FC<SettingsViewProps> = ({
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
  tabRequestId = 0,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<SettingsTabId>(initialTab);
  const { unreadNotificationsCount, systemConfig } = useFirebase();

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, tabRequestId]);

  const navItems: { id: SettingsTabId; icon: React.ReactNode }[] = [
    { id: 'general', icon: <SlidersHorizontal className="h-4 w-4 shrink-0" /> },
    { id: 'online', icon: <Globe className="h-4 w-4 shrink-0" /> },
    { id: 'storage', icon: <HardDrive className="h-4 w-4 shrink-0" /> },
    { id: 'docs', icon: <BookOpen className="h-4 w-4 shrink-0" /> },
  ];

  const activeMeta = SECTION_META[tab];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      {/* Cabeçalho integrado da página */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Configurações
          </h1>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {activeMeta.description}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAbout}
          className="yuki-press inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
        >
          <Info className="h-3.5 w-3.5" />
          <span>Sobre e Changelog</span>
        </button>
      </header>

      {/* Estrutura em duas colunas no desktop; abas horizontais no mobile */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[224px_minmax(0,1fr)] lg:items-start">
        <nav
          aria-label="Seções de configurações"
          className="flex gap-1 overflow-x-auto no-scrollbar rounded-2xl bg-[var(--bg-surface)] p-1.5 lg:sticky lg:top-8 lg:flex-col lg:p-2"
        >
          {navItems.map((item) => {
            const meta = SECTION_META[item.id];
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`yuki-press flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium transition-colors lg:w-full ${
                  active
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/60 hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  {item.icon}
                  <span className="lg:hidden">{meta.shortLabel}</span>
                  <span className="hidden lg:inline">{meta.label}</span>
                </span>
                {item.id === 'online' && unreadNotificationsCount > 0 && (
                  <span className="font-mono-num rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--accent-fg)]">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Área principal de conteúdo da seção */}
        <div key={tab} className="yuki-reveal min-w-0">
          {tab === 'online' ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] p-5 sm:p-6">
              <OnlineAccountPanel
                onNotify={onNotify}
                onOpenDocs={() => setTab('docs')}
              />
            </div>
          ) : tab === 'docs' ? (
            <div className="overflow-hidden rounded-2xl bg-[var(--bg-surface)]">
              <DocsPanel systemConfig={systemConfig} flush />
            </div>
          ) : tab === 'storage' ? (
            <div className="space-y-5">
              <section className="rounded-2xl bg-[var(--bg-surface)] p-5 sm:p-6">
                <BackupPanel onNotify={onNotify} />
              </section>
              <section className="rounded-2xl bg-[var(--bg-surface)] p-5 sm:p-6">
                <StoragePanel onMsgCleared={onClearMsgStorage} onNotify={onNotify} />
              </section>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Perfil Local */}
              <section className="rounded-2xl bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Perfil local
                  </h2>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    Usado nas suas fichas, no MSG e como nome padrão ao iniciar ou entrar em uma Mesa.
                  </p>
                </div>

                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-4">
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-muted)]">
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
                    <div className="flex flex-col gap-2 sm:hidden">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="yuki-press rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                      >
                        {user.pfp ? 'Trocar foto' : 'Adicionar foto'}
                      </button>
                      {user.pfp && (
                        <button
                          type="button"
                          onClick={() => onUpdateUser({ pfp: '' })}
                          className="rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                        >
                          Remover foto
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 space-y-3">
                    <div>
                      <label
                        htmlFor="settings-page-username"
                        className="block text-xs font-medium text-[var(--text-secondary)]"
                      >
                        Nome de usuário
                      </label>
                      <input
                        id="settings-page-username"
                        type="text"
                        maxLength={40}
                        value={user.username}
                        onChange={(e) => onUpdateUser({ username: e.target.value })}
                        placeholder="Como quer ser chamado?"
                        className="mt-1.5 w-full max-w-sm rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="hidden sm:flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="yuki-press rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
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
              </section>

              {/* Aparência e Layout */}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <section className="rounded-2xl bg-[var(--bg-surface)] p-5 sm:p-6 space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      Aparência
                    </h2>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      Escolha a superfície mais confortável para jogar.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ theme: 'light' })}
                      className={`yuki-press rounded-xl px-3.5 py-3 text-left text-xs font-medium transition-colors ${
                        settings.theme === 'light'
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                      }`}
                    >
                      Claro
                      <span
                        className={`block mt-0.5 text-[11px] font-normal ${
                          settings.theme === 'light'
                            ? 'opacity-80'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Neutro suave
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ theme: 'dark' })}
                      className={`yuki-press rounded-xl px-3.5 py-3 text-left text-xs font-medium transition-colors ${
                        settings.theme === 'dark'
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                      }`}
                    >
                      Escuro
                      <span
                        className={`block mt-0.5 text-[11px] font-normal ${
                          settings.theme === 'dark'
                            ? 'opacity-80'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Escuro calmo
                      </span>
                    </button>
                  </div>
                </section>

                {/* Layout desktop */}
                <section className="hidden md:flex md:flex-col rounded-2xl bg-[var(--bg-surface)] p-5 sm:p-6 space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      Visualização da ficha
                    </h2>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      Alterne entre coluna única ou ficha e livro lado a lado.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ template: 'single' })}
                      className={`yuki-press rounded-xl px-3.5 py-3 text-left text-xs font-medium transition-colors ${
                        settings.template === 'single'
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                      }`}
                    >
                      Única
                      <span
                        className={`block mt-0.5 text-[11px] font-normal ${
                          settings.template === 'single'
                            ? 'opacity-80'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Tela cheia
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={!canSplit}
                      onClick={() => {
                        if (canSplit) onUpdateSettings({ template: 'split' });
                      }}
                      className={`yuki-press rounded-xl px-3.5 py-3 text-left text-xs font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                        settings.template === 'split'
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                      }`}
                    >
                      Dividida
                      <span
                        className={`block mt-0.5 text-[11px] font-normal ${
                          settings.template === 'split'
                            ? 'opacity-80'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {canSplit ? 'Ficha + Livro' : 'Tela estreita'}
                      </span>
                    </button>
                  </div>
                </section>

                {/* Navegação inferior mobile */}
                <section className="md:hidden rounded-2xl bg-[var(--bg-surface)] p-5 space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      Posição do botão mobile
                    </h2>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      Segure e arraste o botão inferior no celular para navegar.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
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
                          className={`yuki-press rounded-lg py-2 text-xs font-medium transition-colors ${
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
              </div>

              {/* Comportamento e Personagem Atual */}
              <section className="rounded-2xl bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Preferências do aplicativo
                </h2>

                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--text-primary)]">
                      Tela de boas-vindas ao abrir
                    </div>
                    <button
                      type="button"
                      onClick={onPreviewWelcome}
                      className="mt-0.5 text-[11px] text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--text-primary)]"
                    >
                      Visualizar agora
                    </button>
                  </div>
                  <Switch
                    checked={settings.showWelcome}
                    onChange={(checked) => onUpdateSettings({ showWelcome: checked })}
                    label="Tela de boas-vindas ao abrir"
                  />
                </div>

                {currentCharacter && (
                  <>
                    <hr className="border-[var(--divider)]" />
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                          Modo de criação · {currentCharacter.name || 'Sem nome'}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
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
                    </div>
                  </>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
