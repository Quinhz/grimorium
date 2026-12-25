import React, { useRef, useState } from 'react';
import {
  Copy,
  Download,
  Pencil,
  Plus,
  Puzzle,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CORE_GRIMORIO_PLUGIN_ID,
  CORE_MSG_PLUGIN_ID,
  CORE_MUSGA_PLUGIN_ID,
  CORE_ZAI_PLUGIN_ID,
} from '../data/constants';
import { createEmptyCustomPlugin, exportPluginJSON, normalizePlugin } from '../data/plugins';
import { Switch } from './Switch';
import { SystemStudio } from './SystemStudio';
import { ZaiLogo } from './ZaiLogo';
import type {
  PluginDefinition,
} from '../types';

interface PluginsViewProps {
  plugins: PluginDefinition[];
  onSavePlugin: (plugin: PluginDefinition) => void;
  onTogglePlugin: (id: string, enabled: boolean) => void;
  onUpdateCoreSetting: (pluginId: string, key: string, value: boolean) => void;
  onDeletePlugin: (plugin: PluginDefinition) => void;
  onNotify: (msg: string) => void;
}

function makeId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export const PluginsView: React.FC<PluginsViewProps> = ({
  plugins,
  onSavePlugin,
  onTogglePlugin,
  onUpdateCoreSetting,
  onDeletePlugin,
  onNotify,
}) => {
  const [tab, setTab] = useState<'core' | 'user'>('core');
  const [editing, setEditing] = useState<PluginDefinition | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  const corePlugins = plugins.filter((p) => p.origin === 'core');
  const userPlugins = plugins.filter((p) => p.origin === 'user');

  const handleImportPlugin = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const normalized = normalizePlugin({
          ...parsed,
          id:
            parsed.id && parsed.id !== CORE_GRIMORIO_PLUGIN_ID
              ? String(parsed.id)
              : `user:${makeId()}`,
          origin: 'user',
          builtin: false,
          updatedAt: Date.now(),
        });
        if (!normalized) {
          onNotify('Arquivo de plugin inválido.');
          return;
        }
        onSavePlugin(normalized);
        setTab('user');
        onNotify(`Plugin "${normalized.name}" importado.`);
      } catch {
        onNotify('Não foi possível ler o JSON do plugin.');
      }
    };
    reader.readAsText(file);
  };

  if (editing) {
    return (
      <SystemStudio
        draft={editing}
        onCancel={() => setEditing(null)}
        onSave={(saved) => {
          onSavePlugin(saved);
          setEditing(null);
          setTab('user');
          onNotify(`Sistema "${saved.name}" salvo.`);
        }}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Plugins
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Core Plugins nativos e Meus Plugins para cadastrar ou importar outros sistemas de RPG.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Importar JSON
          </button>
          <button
            type="button"
            onClick={() => setEditing(createEmptyCustomPlugin())}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo Sistema
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) handleImportPlugin(file);
            }}
          />
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="inline-flex max-w-full overflow-x-auto no-scrollbar rounded-xl bg-[var(--bg-subtle)] p-1">
        <button
          type="button"
          onClick={() => setTab('core')}
          className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'core'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Core Plugins ({corePlugins.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('user')}
          className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'user'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Meus Plugins ({userPlugins.length})
        </button>
      </div>

      {tab === 'core' ? (
        <div className="space-y-4">
          {corePlugins.map((p) => {
            const isGrimorio = p.id === CORE_GRIMORIO_PLUGIN_ID;
            const isMsg = p.id === CORE_MSG_PLUGIN_ID;
            const isMusga = p.id === CORE_MUSGA_PLUGIN_ID;
            const isZai = p.id === CORE_ZAI_PLUGIN_ID;
            const useCatalog = p.coreSettings?.useNativeSpellCatalog ?? true;
            const strictHints = p.coreSettings?.strictCreationHints ?? true;
            const notifyIncoming = p.coreSettings?.notifyOnIncoming ?? true;
            const allowImages = p.coreSettings?.allowImages ?? true;
            const syncWithMesa = p.coreSettings?.syncWithMesa ?? true;
            const notifyOnTrackChange = p.coreSettings?.notifyOnTrackChange ?? true;
            const zaiDefaultInJournal = p.coreSettings?.defaultInJournal ?? false;
            const zaiShowConnections = p.coreSettings?.showConnectionsPanel ?? true;
            const zaiEnableSpellcheck = p.coreSettings?.enableSpellcheck ?? false;

            return (
              <article
                key={p.id}
                className="rounded-2xl bg-[var(--bg-surface)] p-6 space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isZai && (
                        <ZaiLogo className="h-5 w-5 shrink-0 text-[var(--text-primary)]" />
                      )}
                      <h2 className="text-base font-semibold text-[var(--text-primary)]">
                        {p.name}
                      </h2>
                      {isZai && (
                        <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none tracking-wider text-[var(--accent-fg)]">
                          BETA
                        </span>
                      )}
                      <span className="font-mono-num rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                        v{p.version}
                      </span>
                      <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                        {p.kind === 'module' ? 'Core · Módulo' : 'Core · Sistema'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                      {p.description}
                    </p>
                  </div>

                  <Switch
                    checked={p.enabled}
                    onChange={(checked) => onTogglePlugin(p.id, checked)}
                    label={`Ativar ${p.name}`}
                  />
                </div>

                {isGrimorio && (
                  <div className="border-t border-[var(--divider)] pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          Catálogo nativo de magias
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          Exibe as magias oficiais do livro base (Parte IX) ao adicionar magias na ficha.
                        </div>
                      </div>
                      <Switch
                        checked={useCatalog}
                        onChange={(checked) =>
                          onUpdateCoreSetting(p.id, 'useNativeSpellCatalog', checked)
                        }
                        label="Catálogo nativo de magias"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          Referência rápida de regras V4.19
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          Inclui atalhos de rolagem (Iniciativa, Acerto, Esquiva, Arriscar d4/d6, Crítico, Porta da Morte) e tabela de XP/Tiers Sociais.
                        </div>
                      </div>
                      <Switch
                        checked={strictHints}
                        onChange={(checked) =>
                          onUpdateCoreSetting(p.id, 'strictCreationHints', checked)
                        }
                        label="Referência rápida de regras V4.19"
                      />
                    </div>
                  </div>
                )}

                {isMsg && (
                  <div className="border-t border-[var(--divider)] pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          Notificar novas mensagens
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          Mostra aviso discreto quando chegar mensagem enquanto você estiver em outra aba.
                        </div>
                      </div>
                      <Switch
                        checked={notifyIncoming}
                        onChange={(checked) =>
                          onUpdateCoreSetting(p.id, 'notifyOnIncoming', checked)
                        }
                        label="Notificar novas mensagens"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          Permitir envio de imagens
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          Habilita anexo de fotos compactadas nos chats P2P (pistas, retratos ou capturas).
                        </div>
                      </div>
                      <Switch
                        checked={allowImages}
                        onChange={(checked) =>
                          onUpdateCoreSetting(p.id, 'allowImages', checked)
                        }
                        label="Permitir envio de imagens"
                      />
                    </div>
                  </div>
                )}

                {isMusga && (
                  <div className="border-t border-[var(--divider)] pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          Sincronizar áudio com a Mesa
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          Recebe automaticamente as músicas ambiente e efeitos disparados pelo Mestre na sessão P2P.
                        </div>
                      </div>
                      <Switch
                        checked={syncWithMesa}
                        onChange={(checked) =>
                          onUpdateCoreSetting(p.id, 'syncWithMesa', checked)
                        }
                        label="Sincronizar áudio com a Mesa"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          Avisar quando a trilha mudar
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          Exibe um aviso discreto quando o Mestre iniciar uma nova música enquanto você estiver em outra aba.
                        </div>
                      </div>
                      <Switch
                        checked={notifyOnTrackChange}
                        onChange={(checked) =>
                          onUpdateCoreSetting(p.id, 'notifyOnTrackChange', checked)
                        }
                        label="Avisar quando a trilha mudar"
                      />
                    </div>
                  </div>
                )}

                {isZai && (
                  <div className="border-t border-[var(--divider)] pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          Abrir Diário direto no modo Zai
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          Inicia a aba Diário diretamente no editor Zai em vez das sessões estruturadas (alternável a qualquer momento).
                        </div>
                      </div>
                      <Switch
                        checked={zaiDefaultInJournal}
                        onChange={(checked) =>
                          onUpdateCoreSetting(p.id, 'defaultInJournal', checked)
                        }
                        label="Abrir Diário direto no modo Zai"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          Exibir painel de Conexões
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          Mantém aberta a barra direita com menções recebidas, links da nota e estrutura de títulos.
                        </div>
                      </div>
                      <Switch
                        checked={zaiShowConnections}
                        onChange={(checked) =>
                          onUpdateCoreSetting(p.id, 'showConnectionsPanel', checked)
                        }
                        label="Exibir painel de Conexões"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-[var(--text-primary)]">
                          Corretor ortográfico no editor
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">
                          Ativa verificação ortográfica nativa do navegador ao digitar notas no Zai.
                        </div>
                      </div>
                      <Switch
                        checked={zaiEnableSpellcheck}
                        onChange={(checked) =>
                          onUpdateCoreSetting(p.id, 'enableSpellcheck', checked)
                        }
                        label="Corretor ortográfico no editor"
                      />
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : userPlugins.length === 0 ? (
        <div className="rounded-2xl bg-[var(--bg-surface)] px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
            <Puzzle className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
            Nenhum plugin criado ainda
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">
            Crie seu próprio sistema de RPG com atributos, fórmulas de recursos, perícias, listas e atalhos de dados — ou importe um arquivo JSON.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setEditing(createEmptyCustomPlugin())}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <Plus className="h-4 w-4" />
              Criar novo sistema
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--bg-subtle)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            >
              <Upload className="h-4 w-4" />
              Importar JSON
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {userPlugins.map((p) => {
            const sc = p.systemSchema;
            return (
              <article
                key={p.id}
                className="flex flex-col justify-between rounded-2xl bg-[var(--bg-surface)] p-5 space-y-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-base font-semibold text-[var(--text-primary)]">
                          {p.name}
                        </h2>
                        <span className="font-mono-num rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                          v{p.version}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Por {p.author || 'Você'} · Sistema de RPG
                      </p>
                    </div>

                    <Switch
                      checked={p.enabled}
                      onChange={(checked) => onTogglePlugin(p.id, checked)}
                      label={`Ativar ${p.name}`}
                    />
                  </div>

                  {p.description && (
                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {p.description}
                    </p>
                  )}

                  {sc && (
                    <p className="font-mono-num mt-3 text-[11px] text-[var(--text-muted)]">
                      {sc.tabs && sc.tabs.length > 0 ? `${sc.tabs.length} abas · ` : ''}
                      {sc.attributes.length} atrib. · {sc.resources.length} recursos ·{' '}
                      {sc.skills.length} perícias · {sc.lists.length} listas
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider)] pt-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditing(JSON.parse(JSON.stringify(p)) as PluginDefinition)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const copy: PluginDefinition = {
                          ...(JSON.parse(JSON.stringify(p)) as PluginDefinition),
                          id: `user:${makeId()}`,
                          name: `${p.name} (Cópia)`,
                          updatedAt: Date.now(),
                        };
                        onSavePlugin(copy);
                        onNotify(`Cópia de "${p.name}" criada.`);
                      }}
                      className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                      title="Duplicar plugin"
                      aria-label="Duplicar plugin"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => exportPluginJSON(p)}
                      className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                      title="Exportar plugin em JSON"
                      aria-label="Exportar plugin"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePlugin(p)}
                      className="rounded-lg p-1.5 text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                      title="Excluir plugin"
                      aria-label="Excluir plugin"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
