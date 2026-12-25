import React, { useMemo, useRef, useState } from 'react';
import { Download, Plus, Search, Trash2, Upload, User } from 'lucide-react';
import { CORE_GRIMORIO_PLUGIN_ID } from '../data/constants';
import { ensureV2Schema } from '../data/plugins';
import { buildSystemContext, collectAllBlocks } from '../utils/systemEngine';
import type { Character, PluginDefinition } from '../types';

interface CharacterListProps {
  characters: Character[];
  plugins: PluginDefinition[];
  onCreate: () => void;
  onOpen: (id: string) => void;
  onExport: (c: Character) => void;
  onDelete: (c: Character) => void;
  onImport: (file: File) => void;
}

export const CharacterList: React.FC<CharacterListProps> = ({
  characters,
  plugins,
  onCreate,
  onOpen,
  onExport,
  onDelete,
  onImport,
}) => {
  const importRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');

  const pluginMap = useMemo(() => {
    const map = new Map<string, PluginDefinition>();
    plugins.forEach((p) => map.set(p.id, p));
    return map;
  }, [plugins]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = characters
      .slice()
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!q) return list;
    return list.filter((c) => {
      const sysName = pluginMap.get(c.systemId || CORE_GRIMORIO_PLUGIN_ID)?.name || '';
      return `${c.name} ${c.class} ${c.arcana} ${c.player} ${sysName}`
        .toLowerCase()
        .includes(q);
    });
  }, [characters, query, pluginMap]);

  return (
    <div className="mx-auto w-full max-w-5xl">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Personagens
          </h1>
          <p className="font-mono-num mt-1 text-xs text-[var(--text-secondary)]">
            {characters.length}{' '}
            {characters.length === 1 ? 'ficha salva' : 'fichas salvas'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4" />
            <span>Importar JSON</span>
          </button>
          <button
            type="button"
            onClick={onCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Novo Personagem</span>
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) onImport(file);
            }}
          />
        </div>
      </div>

      {characters.length === 0 ? (
        <div className="mt-10 rounded-2xl bg-[var(--bg-surface)] px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
            <User className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
            Nenhum personagem criado
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-[var(--text-secondary)]">
            Crie sua primeira ficha usando o sistema Grimório do Coração ou qualquer sistema ativado em Plugins.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <Plus className="h-4 w-4" />
              Criar primeiro personagem
            </button>
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--bg-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            >
              <Upload className="h-4 w-4" />
              Importar JSON
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {characters.length > 3 && (
            <div className="relative max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por nome, sistema, classe..."
                className="w-full rounded-lg py-2 pl-9 pr-3 text-sm"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((c) => {
              const sysId = c.systemId || CORE_GRIMORIO_PLUGIN_ID;
              const plugin = pluginMap.get(sysId);
              const isCustom = sysId !== CORE_GRIMORIO_PLUGIN_ID && Boolean(plugin?.systemSchema);

              const metaParts = [
                isCustom ? c.customData?.archetype || c.class || plugin?.name : c.class || 'Sem classe',
                `Nv. ${c.level}`,
                !isCustom ? c.arcana || null : null,
              ].filter(Boolean);

              let statusLine = `PV ${c.pv.current}/${c.pv.max} · EN ${c.energia.current}/${c.energia.max}`;
              if (isCustom && plugin?.systemSchema && c.customData) {
                const v2 = ensureV2Schema(plugin.systemSchema);
                const ctx = buildSystemContext(v2, c.customData, c);
                const blocks = collectAllBlocks(v2);
                const highlighted = blocks.filter(
                  (b) => b.highlightOnCard || v2.cardMetrics?.includes(b.key)
                );
                const candidates =
                  highlighted.length > 0
                    ? highlighted
                    : blocks.filter((b) => b.kind === 'resource').slice(0, 2);

                const parts = candidates
                  .slice(0, 3)
                  .map((b) => {
                    if (b.kind === 'resource') {
                      const st = c.customData!.resources[b.key] || {
                        current: b.defaultMax ?? 10,
                        maxBonus: 0,
                      };
                      const maxVal =
                        (ctx.resourceMaxes[b.key] ?? Number(b.defaultMax || 10)) +
                        Number(st.maxBonus || 0);
                      return `${b.label} ${st.current}/${maxVal}`;
                    }
                    if (b.kind === 'derived') {
                      const val = ctx.derived[b.key]?.value ?? 0;
                      return `${b.label} ${val}`;
                    }
                    if (b.kind === 'tracker') {
                      const max = ctx.trackerMaxes[b.key] ?? b.max ?? 6;
                      const cur = ctx.vars.get(b.key.toLowerCase()) ?? 0;
                      return `${b.label} ${cur}/${max}`;
                    }
                    return null;
                  })
                  .filter(Boolean);

                if (parts.length > 0) statusLine = parts.join(' · ');
              }

              return (
                <article
                  key={c.id}
                  className="group flex flex-col justify-between rounded-xl bg-[var(--bg-surface)] p-4 transition-transform duration-150"
                >
                  <button
                    type="button"
                    onClick={() => onOpen(c.id)}
                    className="flex w-full items-center gap-3.5 text-left"
                  >
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                      {c.portraitImage ? (
                        <img
                          src={c.portraitImage}
                          alt={c.name || 'Retrato'}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <User className="h-6 w-6" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-base font-semibold text-[var(--text-primary)] group-hover:opacity-80 transition-opacity">
                        {c.name || 'Sem nome'}
                      </h2>
                      <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                        {metaParts.join(' · ')}
                      </p>
                      <p className="font-mono-num mt-1.5 truncate text-[11px] text-[var(--text-muted)]">
                        {statusLine}
                      </p>
                    </div>
                  </button>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--divider)] pt-3">
                    <button
                      type="button"
                      onClick={() => onOpen(c.id)}
                      className="flex-1 rounded-lg bg-[var(--bg-subtle)] py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                    >
                      Abrir ficha
                    </button>
                    <button
                      type="button"
                      onClick={() => onExport(c)}
                      className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                      aria-label={`Exportar ${c.name || 'personagem'} em JSON`}
                      title="Exportar JSON"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(c)}
                      className="rounded-lg p-1.5 text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                      aria-label={`Excluir ${c.name || 'personagem'}`}
                      title="Excluir"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {filtered.length === 0 && (
            <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
              Nenhum personagem encontrado para &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
