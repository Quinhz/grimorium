import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Headphones,
  Image as ImageIcon,
  NotebookPen,
  Play,
  Radio,
  Share2,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  AppView,
  Character,
  MesaMsgAccount,
  MesaMsgGroup,
  MesaRole,
  MusgaTrack,
  MusgaTrackKind,
  SessionJournalEntry,
} from '../types';
import {
  NEW_JOURNAL_ENTRY_ID,
  sortJournalEntries,
  type JournalTextTarget,
} from '../utils/journalStorage';
import { MUSGA_CATEGORIES } from '../utils/musgaDb';
import { isGifDataUrl } from '../utils/msgMediaDb';
import { MusgaCoverArt } from './MusgaCoverArt';
import { TonalSelect } from './TonalSelect';

function extractMimeFromDataUrl(dataUrl: string): string {
  const semiIdx = dataUrl.indexOf(';');
  const commaIdx = dataUrl.indexOf(',');
  const end = semiIdx !== -1 && semiIdx < commaIdx ? semiIdx : commaIdx;
  if (end <= 5) return 'application/octet-stream';
  return dataUrl.slice(5, end).trim().toLowerCase() || 'application/octet-stream';
}

function getExtensionForMime(mime: string, fallback: string): string {
  const clean = mime.split(';')[0].trim().toLowerCase();
  if (clean === 'image/png') return 'png';
  if (clean === 'image/jpeg' || clean === 'image/jpg') return 'jpg';
  if (clean === 'image/webp') return 'webp';
  if (clean === 'image/gif') return 'gif';
  if (clean === 'audio/mpeg' || clean === 'audio/mp3') return 'mp3';
  if (clean === 'audio/ogg' || clean === 'audio/opus') return 'ogg';
  if (clean === 'audio/wav' || clean === 'audio/x-wav') return 'wav';
  if (clean === 'audio/mp4' || clean === 'audio/m4a' || clean === 'audio/x-m4a') return 'm4a';
  if (clean === 'audio/webm') return 'webm';
  if (clean === 'audio/aac') return 'aac';
  if (clean === 'audio/flac') return 'flac';
  return fallback;
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; mime: string } {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Arquivo inválido.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mime = extractMimeFromDataUrl(dataUrl);
  const isBase64 = header.includes(';base64');
  if (!isBase64) {
    const decoded = decodeURIComponent(body);
    return { blob: new Blob([decoded], { type: mime }), mime };
  }
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: mime }), mime };
}

function buildShareFile(dataUrl: string, baseName: string, fallbackExt: string): File {
  const { blob, mime } = dataUrlToBlob(dataUrl);
  const ext = getExtensionForMime(mime, fallbackExt);
  return new File([blob], `${baseName}.${ext}`, { type: mime });
}

function triggerDownloadDataUrl(dataUrl: string, baseName: string, fallbackExt: string): void {
  const { blob, mime } = dataUrlToBlob(dataUrl);
  const ext = getExtensionForMime(mime, fallbackExt);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName}.${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function imageDataUrlToPngBlob(dataUrl: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 1;
        canvas.height = img.naturalHeight || img.height || 1;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível preparar a imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Não foi possível converter a imagem.'));
        }, 'image/png');
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Erro ao processar imagem.'));
      }
    };
    img.onerror = () => reject(new Error('Não foi possível carregar a imagem.'));
    img.src = dataUrl;
  });
}

export interface EcosystemShareItem {
  text: string;
  imageDataUrl?: string;
  audioDataUrl?: string;
  audioDuration?: number;
  senderName: string;
}

interface MsgEcosystemShareModalProps {
  item: EcosystemShareItem | null;
  onClose: () => void;
  characters: Character[];
  musgaEnabled: boolean;
  musgaTracks: MusgaTrack[];
  mesaRole: MesaRole;
  mesaAccounts: MesaMsgAccount[];
  mesaGroups: MesaMsgGroup[];
  onShareAudioToMusga?: (payload: {
    audioDataUrl: string;
    audioDuration?: number;
    title: string;
    artist: string;
    category: string;
    kind: MusgaTrackKind;
    playNow?: boolean;
  }) => Promise<void>;
  onShareImageToMusgaCover?: (trackId: string, imageDataUrl: string) => Promise<void>;
  onShareImageToCharacter?: (characterId: string, imageDataUrl: string) => Promise<void> | void;
  onShareImageToUserProfile?: (imageDataUrl: string) => Promise<void> | void;
  onShareImageToMsgIdentity?: (imageDataUrl: string) => Promise<void> | void;
  onShareImageToMesaAccount?: (accountId: string, imageDataUrl: string) => Promise<void>;
  onShareImageToMesaGroup?: (groupId: string, imageDataUrl: string) => Promise<void>;
  onShareTextToCharacter?: (
    characterId: string,
    text: string,
    senderName: string,
    target: 'notes' | 'events' | 'item'
  ) => Promise<void> | void;
  onShareTextToMesaFeed?: (text: string, senderName: string) => Promise<void> | void;
  journalEntries?: SessionJournalEntry[];
  onShareTextToJournal?: (
    entryIdOrNew: string,
    text: string,
    senderName: string,
    target: JournalTextTarget
  ) => Promise<void> | void;
  onOpenView?: (view: AppView) => void;
  onNotify: (msg: string) => void;
}

export const MsgEcosystemShareModal: React.FC<MsgEcosystemShareModalProps> = ({
  item,
  onClose,
  characters,
  musgaEnabled,
  musgaTracks,
  mesaRole,
  mesaAccounts,
  mesaGroups,
  onShareAudioToMusga,
  onShareImageToMusgaCover,
  onShareImageToCharacter,
  onShareImageToUserProfile,
  onShareImageToMsgIdentity,
  onShareImageToMesaAccount,
  onShareImageToMesaGroup,
  onShareTextToCharacter,
  onShareTextToMesaFeed,
  journalEntries = [],
  onShareTextToJournal,
  onOpenView,
  onNotify,
}) => {
  const hasAudio = Boolean(item?.audioDataUrl);
  const hasImage = Boolean(item?.imageDataUrl);
  const hasText = Boolean(item?.text?.trim());
  const isGif = isGifDataUrl(item?.imageDataUrl);

  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<'app' | 'external'>('app');

  // Audio -> Musga draft state
  const [musgaTitle, setMusgaTitle] = useState('');
  const [musgaArtist, setMusgaArtist] = useState('');
  const [musgaKind, setMusgaKind] = useState<MusgaTrackKind>('music');
  const [musgaCategory, setMusgaCategory] = useState<string>('Ambiente');

  // Target selectors
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [textTargetKind, setTextTargetKind] = useState<'notes' | 'events' | 'item'>('notes');
  const [selectedJournalId, setSelectedJournalId] = useState<string>(NEW_JOURNAL_ENTRY_ID);
  const [journalTarget, setJournalTarget] = useState<JournalTextTarget>('highlights');
  const [doneBanner, setDoneBanner] = useState<{ label: string; view?: AppView } | null>(null);

  const sortedJournalEntries = useMemo(
    () => sortJournalEntries(journalEntries),
    [journalEntries]
  );

  const editableMesaAccounts = useMemo(
    () => mesaAccounts.filter((a) => a.kind === 'npc' || a.isHostSelf),
    [mesaAccounts]
  );

  const hasWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const canCopyImage =
    hasImage &&
    !isGif &&
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    typeof ClipboardItem !== 'undefined';
  const audioIsWebm = useMemo(() => {
    if (!item?.audioDataUrl) return false;
    return extractMimeFromDataUrl(item.audioDataUrl).includes('webm');
  }, [item?.audioDataUrl]);

  useEffect(() => {
    if (!item) return;
    setScope('app');
    setDoneBanner(null);
    const cleanedText = item.text.trim();
    const defaultTitle = cleanedText
      ? cleanedText.slice(0, 48)
      : `Áudio de ${item.senderName || 'MSG'}`;
    const defaultKind: MusgaTrackKind =
      typeof item.audioDuration === 'number' &&
      item.audioDuration > 0 &&
      item.audioDuration <= 12
        ? 'sfx'
        : 'music';
    setMusgaTitle(defaultTitle);
    setMusgaArtist(item.senderName || '');
    setMusgaKind(defaultKind);
    setMusgaCategory(defaultKind === 'sfx' ? 'Efeito' : 'Ambiente');
    setSelectedCharId(characters[0]?.id ?? '');
    setSelectedTrackId(musgaTracks[0]?.id ?? '');
    setSelectedAccountId(editableMesaAccounts[0]?.id ?? '');
    setSelectedGroupId(mesaGroups[0]?.id ?? '');
    setTextTargetKind('notes');
    setSelectedJournalId(sortedJournalEntries[0]?.id ?? NEW_JOURNAL_ENTRY_ID);
    setJournalTarget('highlights');
  }, [item, characters, musgaTracks, editableMesaAccounts, mesaGroups, sortedJournalEntries]);

  if (!item) return null;

  const runAction = async (
    fn: () => Promise<void> | void,
    feedback: string,
    targetView?: AppView
  ) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      setDoneBanner({ label: feedback, view: targetView });
      onNotify(feedback);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Não foi possível concluir a ação.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[78] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Compartilhar no Yuki"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--divider)] px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-primary)]">
              <Share2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Compartilhar
              </h3>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                Envie para outros módulos do Yuki ou compartilhe fora do app
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content preview */}
        <div className="border-b border-[var(--divider)] bg-[var(--bg-subtle)]/50 px-5 py-3">
          <div className="flex items-center gap-3">
            {hasImage && (
              <img
                src={item.imageDataUrl}
                alt="Prévia da mídia"
                className="h-11 w-11 shrink-0 rounded-lg object-cover bg-[var(--bg-surface)]"
              />
            )}
            <div className="min-w-0 flex-1 text-xs">
              <div className="font-medium text-[var(--text-primary)] truncate">
                De {item.senderName}
                {hasAudio ? ' · Áudio' : isGif ? ' · GIF' : hasImage ? ' · Imagem' : ''}
              </div>
              {hasText && (
                <div className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                  {item.text}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Success inline shortcut banner */}
        {doneBanner && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--divider)] bg-[var(--ok-bg)] px-5 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-[var(--ok)] min-w-0 truncate">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{doneBanner.label}</span>
            </span>
            {doneBanner.view && onOpenView && (
              <button
                type="button"
                onClick={() => {
                  const target = doneBanner.view!;
                  onClose();
                  onOpenView(target);
                }}
                className="shrink-0 rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:opacity-85"
              >
                Abrir{' '}
                {doneBanner.view === 'musga'
                  ? 'Musga'
                  : doneBanner.view === 'mesa'
                  ? 'Mesa'
                  : doneBanner.view === 'journal'
                  ? 'Diário'
                  : 'Fichas'}
              </button>
            )}
          </div>
        )}

        {/* Scope toggle: No Yuki vs Fora do app */}
        <div className="border-b border-[var(--divider)] px-5 py-2.5">
          <div className="grid grid-cols-2 rounded-xl bg-[var(--bg-subtle)] p-1">
            <button
              type="button"
              onClick={() => {
                setScope('app');
                setDoneBanner(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                scope === 'app'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Share2 className="h-3.5 w-3.5" />
              No Yuki
            </button>
            <button
              type="button"
              onClick={() => {
                setScope('external');
                setDoneBanner(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                scope === 'external'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Fora do app
            </button>
          </div>
        </div>

        {/* Destinations */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {scope === 'external' ? (
            <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <ExternalLink className="h-4 w-4" />
                  <span>Compartilhar fora do Yuki</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {hasWebShare
                    ? 'Abra o menu nativo do aparelho para enviar para outros apps ou salve/copie diretamente abaixo.'
                    : 'Seu navegador não oferece menu nativo de compartilhamento aqui — use os botões de copiar ou baixar abaixo.'}
                </p>
              </div>

              {hasWebShare && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (busy) return;
                    setBusy(true);
                    try {
                      const files: File[] = [];
                      if (item.imageDataUrl) {
                        files.push(
                          buildShareFile(
                            item.imageDataUrl,
                            'yuki-msg-imagem',
                            isGif ? 'gif' : 'png'
                          )
                        );
                      }
                      if (item.audioDataUrl) {
                        files.push(
                          buildShareFile(item.audioDataUrl, 'yuki-msg-audio', 'ogg')
                        );
                      }

                      const canShareFiles =
                        files.length > 0 &&
                        typeof navigator.canShare === 'function' &&
                        navigator.canShare({ files });

                      if (canShareFiles) {
                        await navigator.share({
                          files,
                          text: hasText ? item.text.trim() : undefined,
                        });
                      } else if (hasText) {
                        await navigator.share({
                          text: item.text.trim(),
                        });
                        if (files.length > 0) {
                          onNotify(
                            'Texto compartilhado. Para enviar a mídia neste aparelho, use "Baixar".'
                          );
                        }
                      } else {
                        onNotify(
                          'Este navegador não permite compartilhar este arquivo direto. Use "Baixar".'
                        );
                      }
                    } catch (err) {
                      const name = (err as { name?: string })?.name;
                      if (name !== 'AbortError') {
                        onNotify(
                          'Não foi possível abrir o menu de compartilhamento. Use copiar ou baixar abaixo.'
                        );
                      }
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir menu de compartilhamento
                </button>
              )}

              <div className="flex flex-wrap gap-2">
                {hasText && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await navigator.clipboard.writeText(item.text.trim());
                      }, 'Texto copiado.')
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copiar texto
                  </button>
                )}

                {canCopyImage && item.imageDataUrl && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        const pngBlob = await imageDataUrlToPngBlob(item.imageDataUrl!);
                        await navigator.clipboard.write([
                          new ClipboardItem({ 'image/png': pngBlob }),
                        ]);
                      }, 'Imagem copiada.')
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    Copiar imagem
                  </button>
                )}

                {hasImage && item.imageDataUrl && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(() => {
                        triggerDownloadDataUrl(
                          item.imageDataUrl!,
                          'yuki-msg-imagem',
                          isGif ? 'gif' : 'png'
                        );
                      }, isGif ? 'GIF baixado.' : 'Imagem baixada.')
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {isGif ? 'Baixar GIF' : 'Baixar imagem'}
                  </button>
                )}

                {hasAudio && item.audioDataUrl && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(() => {
                        triggerDownloadDataUrl(
                          item.audioDataUrl!,
                          'yuki-msg-audio',
                          'ogg'
                        );
                      }, 'Áudio baixado.')
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Baixar áudio
                  </button>
                )}
              </div>

              {(audioIsWebm || (hasText && (hasImage || hasAudio))) && (
                <div className="space-y-1 pt-1 text-[11px] text-[var(--text-muted)]">
                  {hasText && (hasImage || hasAudio) && hasWebShare && (
                    <p>
                      Se o app externo ignorar a legenda ao enviar o arquivo junto, use &ldquo;Copiar texto&rdquo;.
                    </p>
                  )}
                  {audioIsWebm && (
                    <p>
                      Áudios gravados (.webm) podem não tocar direto em alguns apps no iPhone.
                    </p>
                  )}
                </div>
              )}
            </section>
          ) : (
          <>
          {/* 1. Audio -> Musga */}
          {hasAudio && (
            <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <Headphones className="h-4 w-4" />
                <span>Enviar áudio para o Musga</span>
              </div>

              {!musgaEnabled ? (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Ative o plugin Musga na aba Plugins para importar e tocar áudios na biblioteca.
                </p>
              ) : !onShareAudioToMusga ? null : (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                        Título da faixa
                      </label>
                      <input
                        type="text"
                        value={musgaTitle}
                        onChange={(e) => setMusgaTitle(e.target.value)}
                        placeholder="Nome do áudio"
                        className="w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                        Autor / Origem
                      </label>
                      <input
                        type="text"
                        value={musgaArtist}
                        onChange={(e) => setMusgaArtist(e.target.value)}
                        placeholder="Opcional"
                        className="w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                        Modo
                      </label>
                      <TonalSelect
                        value={musgaKind}
                        onChange={(val) => {
                          const k = val as MusgaTrackKind;
                          setMusgaKind(k);
                          if (k === 'sfx' && musgaCategory === 'Ambiente') {
                            setMusgaCategory('Efeito');
                          } else if (k === 'music' && musgaCategory === 'Efeito') {
                            setMusgaCategory('Ambiente');
                          }
                        }}
                        surface="surface"
                        size="xs"
                        className="w-full font-medium"
                        options={[
                          { value: 'music', label: 'Música ambiente' },
                          { value: 'sfx', label: 'Efeito sonoro' },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                        Categoria
                      </label>
                      <TonalSelect
                        value={musgaCategory}
                        onChange={(val) => setMusgaCategory(val)}
                        surface="surface"
                        size="xs"
                        className="w-full font-medium"
                        options={MUSGA_CATEGORIES.map((c) => ({ value: c, label: c }))}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          () =>
                            onShareAudioToMusga({
                              audioDataUrl: item.audioDataUrl!,
                              audioDuration: item.audioDuration,
                              title: musgaTitle.trim() || `Áudio de ${item.senderName}`,
                              artist: musgaArtist.trim(),
                              category: musgaCategory,
                              kind: musgaKind,
                              playNow: false,
                            }),
                          `Áudio salvo no Musga como "${musgaTitle.trim() || 'Nova faixa'}".`,
                          'musga'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                    >
                      <Headphones className="h-3.5 w-3.5" />
                      Salvar no Musga
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          () =>
                            onShareAudioToMusga({
                              audioDataUrl: item.audioDataUrl!,
                              audioDuration: item.audioDuration,
                              title: musgaTitle.trim() || `Áudio de ${item.senderName}`,
                              artist: musgaArtist.trim(),
                              category: musgaCategory,
                              kind: musgaKind,
                              playNow: true,
                            }),
                          `Áudio salvo e tocando no Musga.`,
                          'musga'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Salvar e tocar agora
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 2. Image / GIF -> Characters, Musga cover, Profile & Identities */}
          {hasImage && (
            <>
              <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <Users className="h-4 w-4" />
                  <span>Retrato de Personagem (Fichas)</span>
                </div>

                {characters.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Crie um personagem na aba Fichas para poder aplicar esta imagem como retrato.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <TonalSelect
                      value={selectedCharId}
                      onChange={(val) => setSelectedCharId(val)}
                      surface="surface"
                      size="sm"
                      className="min-w-[160px] flex-1 font-medium"
                      options={characters.map((c) => ({
                        value: c.id,
                        label: `${c.name || 'Sem nome'} · Nv ${c.level}`,
                      }))}
                    />
                    <button
                      type="button"
                      disabled={busy || !selectedCharId || !onShareImageToCharacter}
                      onClick={() => {
                        const target = characters.find((c) => c.id === selectedCharId);
                        void runAction(
                          () => onShareImageToCharacter?.(selectedCharId, item.imageDataUrl!),
                          `Retrato atualizado em ${target?.name || 'Personagem'}.`,
                          'list'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      Definir retrato
                    </button>
                  </div>
                )}
              </section>

              {musgaEnabled && musgaTracks.length > 0 && onShareImageToMusgaCover && (
                <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <Headphones className="h-4 w-4" />
                    <span>Capa de áudio no Musga</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(() => {
                      const track = musgaTracks.find((t) => t.id === selectedTrackId);
                      return track ? (
                        <MusgaCoverArt
                          coverDataUrl={track.coverDataUrl}
                          title={track.title}
                          kind={track.kind}
                          sizeClass="h-9 w-9 rounded-lg"
                          iconClass="h-4 w-4"
                        />
                      ) : null;
                    })()}
                    <TonalSelect
                      value={selectedTrackId}
                      onChange={(val) => setSelectedTrackId(val)}
                      surface="surface"
                      size="sm"
                      className="min-w-[150px] flex-1 font-medium"
                      options={musgaTracks.map((t) => ({
                        value: t.id,
                        label: `${t.title} (${t.kind === 'sfx' ? 'Efeito' : t.category})`,
                      }))}
                    />
                    <button
                      type="button"
                      disabled={busy || !selectedTrackId}
                      onClick={() => {
                        const track = musgaTracks.find((t) => t.id === selectedTrackId);
                        void runAction(
                          () =>
                            onShareImageToMusgaCover(selectedTrackId, item.imageDataUrl!),
                          `Capa aplicada em "${track?.title || 'faixa'}".`,
                          'musga'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      Aplicar capa
                    </button>
                  </div>
                </section>
              )}

              <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <User className="h-4 w-4" />
                  <span>Perfil e Identidades</span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {onShareImageToUserProfile && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          () => onShareImageToUserProfile(item.imageDataUrl!),
                          'Foto de perfil do Yuki atualizada.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                    >
                      Foto do Perfil Yuki
                    </button>
                  )}

                  {onShareImageToMsgIdentity && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          () => onShareImageToMsgIdentity(item.imageDataUrl!),
                          'Avatar da identidade do MSG atualizado.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                    >
                      Meu avatar no MSG
                    </button>
                  )}
                </div>

                {mesaRole === 'host' && editableMesaAccounts.length > 0 && onShareImageToMesaAccount && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <TonalSelect
                      value={selectedAccountId}
                      onChange={(val) => setSelectedAccountId(val)}
                      surface="surface"
                      size="sm"
                      className="min-w-[150px] flex-1 font-medium"
                      options={editableMesaAccounts.map((a) => ({
                        value: a.id,
                        label: `NPC/Conta: ${a.name}`,
                      }))}
                    />
                    <button
                      type="button"
                      disabled={busy || !selectedAccountId}
                      onClick={() => {
                        const acc = editableMesaAccounts.find((a) => a.id === selectedAccountId);
                        void runAction(
                          () =>
                            onShareImageToMesaAccount(
                              selectedAccountId,
                              item.imageDataUrl!
                            ),
                          `Avatar de "${acc?.name || 'conta'}" atualizado.`
                        );
                      }}
                      className="rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      Aplicar na conta
                    </button>
                  </div>
                )}

                {mesaRole === 'host' && mesaGroups.length > 0 && onShareImageToMesaGroup && (
                  <div className="flex flex-wrap items-center gap-2">
                    <TonalSelect
                      value={selectedGroupId}
                      onChange={(val) => setSelectedGroupId(val)}
                      surface="surface"
                      size="sm"
                      className="min-w-[150px] flex-1 font-medium"
                      options={mesaGroups.map((g) => ({
                        value: g.id,
                        label: `Grupo: ${g.name}`,
                      }))}
                    />
                    <button
                      type="button"
                      disabled={busy || !selectedGroupId}
                      onClick={() => {
                        const grp = mesaGroups.find((g) => g.id === selectedGroupId);
                        void runAction(
                          () => onShareImageToMesaGroup(selectedGroupId, item.imageDataUrl!),
                          `Avatar do grupo "${grp?.name || 'grupo'}" atualizado.`
                        );
                      }}
                      className="rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      Aplicar no grupo
                    </button>
                  </div>
                )}
              </section>
            </>
          )}

          {/* 3. Text / Clue -> Character notes, events, inventory, or Mesa feed */}
          {hasText && (
            <>
              <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <FileText className="h-4 w-4" />
                  <span>Salvar texto em Ficha de Personagem</span>
                </div>

                {characters.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Crie um personagem na aba Fichas para salvar anotações, pistas ou itens.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <TonalSelect
                        value={selectedCharId}
                        onChange={(val) => setSelectedCharId(val)}
                        surface="surface"
                        size="sm"
                        className="w-full font-medium"
                        options={characters.map((c) => ({
                          value: c.id,
                          label: c.name || 'Sem nome',
                        }))}
                      />

                      <TonalSelect
                        value={textTargetKind}
                        onChange={(val) =>
                          setTextTargetKind(val as 'notes' | 'events' | 'item')
                        }
                        surface="surface"
                        size="sm"
                        className="w-full font-medium"
                        options={[
                          { value: 'notes', label: 'Anotações / Pistas' },
                          { value: 'events', label: 'Eventos / Histórico' },
                          { value: 'item', label: 'Item de Inventário' },
                        ]}
                      />
                    </div>

                    <button
                      type="button"
                      disabled={busy || !selectedCharId || !onShareTextToCharacter}
                      onClick={() => {
                        const target = characters.find((c) => c.id === selectedCharId);
                        void runAction(
                          () =>
                            onShareTextToCharacter?.(
                              selectedCharId,
                              item.text.trim(),
                              item.senderName,
                              textTargetKind
                            ),
                          `Texto salvo em ${target?.name || 'Ficha'}.`,
                          'list'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Salvar na ficha
                    </button>
                  </div>
                )}
              </section>

              {mesaRole === 'host' && onShareTextToMesaFeed && (
                <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <Radio className="h-4 w-4 text-[var(--ok)]" />
                    <span>Diário da Mesa</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Publica este texto no feed ao vivo da aba Mesa para todos os jogadores conectados.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        () => onShareTextToMesaFeed(item.text.trim(), item.senderName),
                        'Publicado no Diário da Mesa.',
                        'mesa'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    Publicar no Diário da Mesa
                  </button>
                </section>
              )}

              {onShareTextToJournal && (
                <section className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <NotebookPen className="h-4 w-4" />
                    <span>Adicionar ao Diário de Sessão</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <TonalSelect
                      value={selectedJournalId}
                      onChange={(val) => setSelectedJournalId(val)}
                      surface="surface"
                      size="sm"
                      className="w-full font-medium"
                      options={[
                        ...sortedJournalEntries.map((entry) => ({
                          value: entry.id,
                          label: `${
                            entry.sessionNumber
                              ? `#${String(entry.sessionNumber).padStart(2, '0')} · `
                              : ''
                          }${entry.title.trim() || 'Sem título'}`,
                        })),
                        { value: NEW_JOURNAL_ENTRY_ID, label: '+ Criar nova sessão' },
                      ]}
                    />

                    <TonalSelect
                      value={journalTarget}
                      onChange={(val) => setJournalTarget(val as JournalTextTarget)}
                      surface="surface"
                      size="sm"
                      className="w-full font-medium"
                      options={[
                        { value: 'highlights', label: 'Acontecimentos e pistas' },
                        { value: 'summary', label: 'Resumo da sessão' },
                        { value: 'npcs', label: 'NPCs encontrados' },
                        { value: 'locations', label: 'Locais visitados' },
                        { value: 'loot', label: 'Recompensas / Loot' },
                        { value: 'nextSteps', label: 'Próxima sessão' },
                      ]}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const chosen = sortedJournalEntries.find((e) => e.id === selectedJournalId);
                      void runAction(
                        () =>
                          onShareTextToJournal(
                            selectedJournalId,
                            item.text.trim(),
                            item.senderName,
                            journalTarget
                          ),
                        selectedJournalId === NEW_JOURNAL_ENTRY_ID
                          ? 'Salvo em nova sessão no Diário.'
                          : `Adicionado em "${chosen?.title.trim() || 'Sessão'}".`,
                        'journal'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
                  >
                    <NotebookPen className="h-3.5 w-3.5" />
                    Adicionar ao Diário
                  </button>
                </section>
              )}
            </>
          )}
          </>
          )}
        </div>
      </div>
    </div>
  );
};
