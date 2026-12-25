import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import {
  clearLocalMsgStorage,
  clearRelayQueue,
  formatBytes,
  inspectStorageSnapshot,
  type StorageSnapshot,
} from '../utils/storageMetrics';

interface StoragePanelProps {
  onMsgCleared?: () => void;
  onNotify?: (msg: string) => void;
}

export const StoragePanel: React.FC<StoragePanelProps> = ({
  onMsgCleared,
  onNotify,
}) => {
  const [snapshot, setSnapshot] = useState<StorageSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmClearMsg, setConfirmClearMsg] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const data = await inspectStorageSnapshot();
    setSnapshot(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const localPct = snapshot
    ? Math.min(100, Math.round((snapshot.localTotalBytes / snapshot.localQuotaBytes) * 100))
    : 0;

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-[var(--text-secondary)]">
          Acompanhe o uso local, em trânsito e na nuvem.
        </p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
          aria-label="Atualizar medições"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {/* Local (Navegador) */}
      <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Local (Navegador)
          </h3>
          <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
            {snapshot
              ? `${formatBytes(snapshot.localTotalBytes)} / ${formatBytes(snapshot.localQuotaBytes)}`
              : '—'}
          </span>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              localPct >= 85
                ? 'bg-[var(--danger)]'
                : localPct >= 65
                ? 'bg-[var(--warn)]'
                : 'bg-[var(--accent)]'
            }`}
            style={{ width: `${Math.max(localPct, snapshot && snapshot.localTotalBytes > 0 ? 2 : 0)}%` }}
          />
        </div>

        <div className="divide-y divide-[var(--divider)]">
          {(snapshot?.localCategories || []).map((cat) => (
            <div
              key={cat.id}
              className="flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-0"
            >
              <span className="text-xs text-[var(--text-secondary)]">{cat.label}</span>
              <div className="flex items-center gap-2">
                <span className="font-mono-num text-xs text-[var(--text-primary)]">
                  {formatBytes(cat.bytes)}
                </span>
                {cat.id === 'msg' && cat.bytes > 0 && !confirmClearMsg && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearMsg(true)}
                    className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
                    title="Limpar conversas MSG salvas"
                    aria-label="Limpar conversas MSG salvas"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}

          {confirmClearMsg && (
            <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span className="text-[11px] text-[var(--danger)]">
                Apagar todas as conversas MSG locais?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmClearMsg(false)}
                  className="rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearLocalMsgStorage();
                    setConfirmClearMsg(false);
                    onMsgCleared?.();
                    onNotify?.('Conversas MSG locais removidas.');
                    void refresh();
                  }}
                  className="rounded-md bg-[var(--danger)] px-2.5 py-1 text-[11px] font-medium text-white"
                >
                  Apagar
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 py-2">
            <span className="text-xs text-[var(--text-secondary)]">
              Livros PDF (IndexedDB · {snapshot?.booksCount ?? 0})
            </span>
            <span className="font-mono-num text-xs text-[var(--text-primary)]">
              {snapshot ? formatBytes(snapshot.booksBytes) : '—'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 py-2">
            <span className="text-xs text-[var(--text-secondary)]">
              Mídias do MSG (GIFs/Áudios · {snapshot?.msgMediaCount ?? 0})
            </span>
            <span className="font-mono-num text-xs text-[var(--text-primary)]">
              {snapshot ? formatBytes(snapshot.msgMediaBytes) : '—'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 py-2 last:pb-0">
            <span className="text-xs text-[var(--text-secondary)]">
              Musga (Áudios · {snapshot?.musgaCount ?? 0})
            </span>
            <span className="font-mono-num text-xs text-[var(--text-primary)]">
              {snapshot ? formatBytes(snapshot.musgaBytes) : '—'}
            </span>
          </div>
        </div>
      </section>

      {/* Em trânsito (Ponte / Relay) */}
      <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Em trânsito (Ponte / Relay)
          </h3>
          <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
            {snapshot
              ? `${snapshot.relayPendingCount} pendente${snapshot.relayPendingCount === 1 ? '' : 's'}`
              : '—'}
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
          Fila temporária de envios aguardando entrega em sessões online. No modo
          local-first, nada fica retido aqui.
        </p>
        {snapshot && snapshot.relayPendingCount > 0 && (
          <div className="flex items-center justify-between pt-1">
            <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
              {formatBytes(snapshot.relayPendingBytes)}
            </span>
            <button
              type="button"
              onClick={() => {
                clearRelayQueue();
                onNotify?.('Fila temporária limpa.');
                void refresh();
              }}
              className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--danger)] hover:opacity-85 transition-opacity"
            >
              Limpar fila
            </button>
          </div>
        )}
      </section>

      {/* Nuvem (Firebase) */}
      <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
            Nuvem (Firebase)
          </h3>
          <span
            className={`text-[11px] font-medium ${
              snapshot?.cloudConfigured
                ? 'text-[var(--ok)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {snapshot?.cloudConfigured ? 'Conectado' : 'Não conectado'}
          </span>
        </div>
        {snapshot?.cloudConfigured ? (
          <div className="space-y-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <p>
              Serviço online ativo apenas para login, convites e ponte leve da Mesa.
              Suas fichas e arquivos continuam salvos localmente.
            </p>
            <div>
              Limite diário por usuário:{' '}
              <span className="font-mono-num text-[var(--text-primary)]">
                {snapshot.cloudDailyLimit} pacotes
              </span>
            </div>
          </div>
        ) : (
          <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Operando 100% local-first. Nenhum dado sai deste dispositivo até que um
            projeto Firebase próprio seja configurado nas variáveis do ambiente.
          </p>
        )}
      </section>

      {/* Aviso de Privacidade Beta */}
      <section className="rounded-xl bg-[var(--warn-bg)] p-3.5">
        <h3 className="text-[11px] font-semibold text-[var(--warn)]">
          Aviso de privacidade (Beta)
        </h3>
        <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          O Yuki está em fase Beta. Não compartilhe dados pessoais sensíveis, senhas
          ou documentos pelos chats ou fichas. Mantenha seus próprios backups locais.
        </p>
      </section>
    </div>
  );
};
