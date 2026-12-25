import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Download,
  FileJson,
  Loader2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  ALL_BACKUP_CATEGORY_IDS,
  BACKUP_CATEGORIES,
  exportBackup,
  inspectBackupFile,
  inspectCurrentBackupStats,
  restoreBackup,
  triggerBlobDownload,
  type BackupCategoryId,
  type BackupEstimate,
  type BackupPreview,
} from '../utils/backup';
import { formatBytes } from '../utils/storageMetrics';

interface BackupPanelProps {
  onNotify?: (msg: string) => void;
}

function formatBackupDate(iso: string): string {
  if (!iso) return 'Data desconhecida';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Data desconhecida';
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function categorySummaryLine(
  catId: BackupCategoryId,
  counts: BackupPreview['counts']
): string {
  switch (catId) {
    case 'characters': {
      const c = counts.characters ?? 0;
      const s = counts.spells ?? 0;
      const parts: string[] = [];
      if (c > 0) parts.push(`${c} ficha${c === 1 ? '' : 's'}`);
      if (s > 0) parts.push(`${s} magia${s === 1 ? '' : 's'}`);
      return parts.join(' · ') || 'Sem itens';
    }
    case 'journal':
      return 'Sessões, NPCs e locais';
    case 'plugins': {
      const p = counts.plugins ?? 0;
      return p > 0 ? `${p} plugin${p === 1 ? '' : 's'}` : 'Sem itens';
    }
    case 'profile':
      return 'Perfil e preferências';
    case 'msg': {
      const parts: string[] = [];
      const m = counts.msgLocal ?? 0;
      const med = counts.msgMedia ?? 0;
      const wp = counts.wallpapers ?? 0;
      if (m > 0) parts.push(`${m} conversa${m === 1 ? '' : 's'}`);
      if (med > 0) parts.push(`${med} mídia${med === 1 ? '' : 's'}`);
      if (wp > 0) parts.push(`${wp} fundo${wp === 1 ? '' : 's'}`);
      return parts.join(' · ') || 'Sem itens';
    }
    case 'musga': {
      const parts: string[] = [];
      const t = counts.musgaTracks ?? 0;
      const pl = counts.musgaPlaylists ?? 0;
      if (t > 0) parts.push(`${t} faixa${t === 1 ? '' : 's'}`);
      if (pl > 0) parts.push(`${pl} playlist${pl === 1 ? '' : 's'}`);
      return parts.join(' · ') || 'Sem itens';
    }
    case 'books': {
      const b = counts.books ?? 0;
      return b > 0 ? `${b} livro${b === 1 ? '' : 's'} PDF` : 'Sem itens';
    }
  }
}

export const BackupPanel: React.FC<BackupPanelProps> = ({ onNotify }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Export state
  const [mode, setMode] = useState<'full' | 'custom'>('full');
  const [exportSelected, setExportSelected] = useState<BackupCategoryId[]>(
    () => [...ALL_BACKUP_CATEGORY_IDS]
  );
  const [estimate, setEstimate] = useState<BackupEstimate | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportProgress, setExportProgress] = useState('');
  const [exportError, setExportError] = useState('');

  // Import state
  const [importFile, setImportFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [importSelected, setImportSelected] = useState<BackupCategoryId[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const [importProgress, setImportProgress] = useState('');
  const [importError, setImportError] = useState('');
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [restoredDone, setRestoredDone] = useState(false);

  const effectiveExportCats =
    mode === 'full' ? ALL_BACKUP_CATEGORY_IDS : exportSelected;

  const refreshStats = useCallback(async (cats: BackupCategoryId[]) => {
    setLoadingStats(true);
    try {
      const data = await inspectCurrentBackupStats(cats);
      setEstimate(data);
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    void refreshStats(effectiveExportCats);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, exportSelected]);

  const toggleExportCategory = (id: BackupCategoryId) => {
    setExportError('');
    setExportSelected((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleExport = async () => {
    if (effectiveExportCats.length === 0) {
      setExportError('Selecione pelo menos uma categoria.');
      return;
    }
    setExportBusy(true);
    setExportError('');
    setExportProgress('Preparando...');
    try {
      const result = await exportBackup(effectiveExportCats, (label) =>
        setExportProgress(label)
      );
      triggerBlobDownload(result.blob, result.fileName);
      onNotify?.(
        result.format === 'zip'
          ? `Backup ZIP gerado (${formatBytes(result.bytes)}).`
          : `Backup JSON gerado (${formatBytes(result.bytes)}).`
      );
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Não foi possível gerar o backup.'
      );
    } finally {
      setExportBusy(false);
      setExportProgress('');
    }
  };

  const handlePickImportFile = async (file: File) => {
    setImportError('');
    setConfirmRestore(false);
    setRestoredDone(false);
    setImportBusy(true);
    setImportProgress('Lendo arquivo...');
    try {
      const info = await inspectBackupFile(file);
      setImportFile(file);
      setPreview(info);
      setImportSelected([...info.categories]);
    } catch (err) {
      setImportFile(null);
      setPreview(null);
      setImportSelected([]);
      setImportError(
        err instanceof Error ? err.message : 'Arquivo de backup inválido.'
      );
    } finally {
      setImportBusy(false);
      setImportProgress('');
    }
  };

  const toggleImportCategory = (id: BackupCategoryId) => {
    setConfirmRestore(false);
    setImportError('');
    setImportSelected((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleClearImport = () => {
    setImportFile(null);
    setPreview(null);
    setImportSelected([]);
    setImportError('');
    setConfirmRestore(false);
  };

  const handleRestore = async () => {
    if (!importFile || importSelected.length === 0) return;
    setImportBusy(true);
    setImportError('');
    setImportProgress('Restaurando...');
    try {
      const res = await restoreBackup(importFile, importSelected, (label) =>
        setImportProgress(label)
      );
      setConfirmRestore(false);
      setRestoredDone(true);
      if (res.warnings.length > 0) {
        onNotify?.(res.warnings[0]);
      } else {
        onNotify?.('Backup restaurado! Recarregando...');
      }
      window.setTimeout(() => {
        window.location.reload();
      }, 1200);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Falha ao restaurar backup.'
      );
      setConfirmRestore(false);
    } finally {
      setImportBusy(false);
      setImportProgress('');
    }
  };

  const outputFormat = estimate?.recommendedFormat ?? 'json';
  const totalBytes = estimate?.totalBytes ?? 0;

  return (
    <div className="space-y-4">
      {/* Export section */}
      <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              Backup local
            </h3>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Salve uma cópia no seu dispositivo. Usa <strong>.zip</strong> quando
              há imagens, áudios ou PDFs, e <strong>.json</strong> quando é só texto.
            </p>
          </div>
        </div>

        {/* Completo | Personalizado */}
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--bg-surface)] p-1">
          <button
            type="button"
            disabled={exportBusy}
            onClick={() => {
              setMode('full');
              setExportError('');
            }}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
              mode === 'full'
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Completo
          </button>
          <button
            type="button"
            disabled={exportBusy}
            onClick={() => {
              setMode('custom');
              setExportError('');
            }}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
              mode === 'custom'
                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Personalizado
          </button>
        </div>

        {/* Checklist (shown when Personalizado is active) */}
        {mode === 'custom' && (
          <div className="divide-y divide-[var(--divider)] rounded-lg bg-[var(--bg-surface)] px-3 py-1">
            {BACKUP_CATEGORIES.map((cat) => {
              const checked = exportSelected.includes(cat.id);
              const stat = estimate?.byCategory[cat.id];
              return (
                <button
                  key={cat.id}
                  type="button"
                  disabled={exportBusy}
                  onClick={() => toggleExportCategory(cat.id)}
                  className="flex w-full items-center justify-between gap-3 py-2 text-left transition-opacity hover:opacity-85 disabled:opacity-50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded transition-colors ${
                        checked
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-subtle)] text-transparent'
                      }`}
                    >
                      <Check className="h-3 w-3" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {cat.label}
                      </div>
                      <div className="truncate text-[10px] text-[var(--text-muted)]">
                        {cat.description}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono-num text-[11px] text-[var(--text-secondary)]">
                    {stat ? (stat.empty ? 'Vazio' : formatBytes(stat.bytes)) : '—'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Format preview + Export CTA */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            {outputFormat === 'zip' ? (
              <Archive className="h-3.5 w-3.5 text-[var(--text-primary)]" />
            ) : (
              <FileJson className="h-3.5 w-3.5 text-[var(--text-primary)]" />
            )}
            <span>
              {loadingStats
                ? 'Calculando...'
                : outputFormat === 'zip'
                ? `Formato .zip · ~${formatBytes(totalBytes)}`
                : `Formato .json · ~${formatBytes(totalBytes)}`}
            </span>
          </div>

          <button
            type="button"
            disabled={exportBusy || loadingStats || effectiveExportCats.length === 0}
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {exportBusy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {exportProgress || 'Gerando...'}
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                Baixar backup
              </>
            )}
          </button>
        </div>

        {exportError && (
          <p className="text-[11px] text-[var(--danger)]">{exportError}</p>
        )}
      </section>

      {/* Restore section */}
      <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
        <div>
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Restaurar backup
          </h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Importe um arquivo <strong>.zip</strong> ou <strong>.json</strong> gerado
            pelo Yuki e escolha o que deseja restaurar.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,.json,application/zip,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void handlePickImportFile(file);
          }}
        />

        {restoredDone ? (
          <div className="rounded-lg bg-[var(--bg-surface)] p-3 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--ok)]">
              Backup restaurado com sucesso!
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--accent-fg)]"
            >
              <RotateCcw className="h-3 w-3" />
              Recarregar
            </button>
          </div>
        ) : !preview ? (
          <button
            type="button"
            disabled={importBusy}
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-medium text-[var(--text-primary)] hover:opacity-85 transition-opacity disabled:opacity-50"
          >
            {importBusy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {importProgress || 'Lendo...'}
              </>
            ) : (
              <>
                <Upload className="h-3.5 w-3.5" />
                Selecionar arquivo (.zip ou .json)
              </>
            )}
          </button>
        ) : (
          <div className="space-y-3 rounded-lg bg-[var(--bg-surface)] p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                  {preview.fileName}
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                  {formatBackupDate(preview.createdAt)} · {preview.format.toUpperCase()} ·{' '}
                  {formatBytes(preview.fileSize)}
                </div>
              </div>
              <button
                type="button"
                disabled={importBusy}
                onClick={handleClearImport}
                className="shrink-0 rounded-md px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
              >
                Trocar
              </button>
            </div>

            <div className="divide-y divide-[var(--divider)]">
              {preview.categories.map((catId) => {
                const meta = BACKUP_CATEGORIES.find((c) => c.id === catId);
                if (!meta) return null;
                const checked = importSelected.includes(catId);
                return (
                  <button
                    key={catId}
                    type="button"
                    disabled={importBusy}
                    onClick={() => toggleImportCategory(catId)}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left transition-opacity hover:opacity-85 disabled:opacity-50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded transition-colors ${
                          checked
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                            : 'bg-[var(--bg-subtle)] text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3" />
                      </span>
                      <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {meta.label}
                      </span>
                    </div>
                    <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
                      {categorySummaryLine(catId, preview.counts)}
                    </span>
                  </button>
                );
              })}
            </div>

            {confirmRestore ? (
              <div className="rounded-lg bg-[var(--warn-bg)] p-2.5 space-y-2">
                <p className="text-[11px] leading-relaxed text-[var(--warn)]">
                  As categorias marcadas vão substituir os dados locais atuais deste
                  dispositivo.
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={importBusy}
                    onClick={() => setConfirmRestore(false)}
                    className="rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={importBusy}
                    onClick={() => void handleRestore()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1 text-[11px] font-medium text-[var(--accent-fg)] disabled:opacity-50"
                  >
                    {importBusy ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" />
                        {importProgress || 'Restaurando...'}
                      </>
                    ) : (
                      'Confirmar restauração'
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-end gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={handleClearImport}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={importBusy || importSelected.length === 0}
                  onClick={() => setConfirmRestore(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Restaurar selecionados
                </button>
              </div>
            )}
          </div>
        )}

        {importError && (
          <p className="text-[11px] text-[var(--danger)]">{importError}</p>
        )}
      </section>
    </div>
  );
};
