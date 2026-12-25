import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Headphones,
  ImagePlus,
  LayoutGrid,
  List,
  ListMinus,
  ListMusic,
  ListPlus,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  Repeat,
  Search,
  Share2,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type {
  AppView,
  Character,
  MesaMsgState,
  MesaRole,
  MsgChat,
  MusgaPlaylist,
  MusgaTrack,
  MusgaTrackKind,
  MusgaTrackMeta,
  SessionJournalEntry,
} from '../types';
import type { JournalTextTarget } from '../utils/journalStorage';
import { MUSGA_CATEGORIES, compressMusgaCover } from '../utils/musgaDb';
import { formatBytes } from '../utils/storageMetrics';
import { MusgaCoverArt } from './MusgaCoverArt';
import { TonalSelect } from './TonalSelect';
import {
  MusgaEcosystemShareModal,
  type MusgaMsgMetaPayload,
} from './MusgaEcosystemShareModal';
import { MusgaPlaylistCover } from './MusgaPlaylistCover';
import {
  MusgaAddTracksToPlaylistModal,
  MusgaAssignToPlaylistModal,
  MusgaPlaylistEditorModal,
} from './MusgaPlaylistModals';

const EMPTY_MESA_MSG_STATE: MesaMsgState = { accounts: [], threads: [], groups: [] };
const EMPTY_ONLINE_CHAT_IDS: string[] = [];
const EMPTY_PLAYLISTS: MusgaPlaylist[] = [];

interface MusgaViewProps {
  tracks: MusgaTrack[];
  loading: boolean;
  mesaRole: MesaRole;
  mesaHostName: string;
  mesaClientConnected: boolean;
  syncWithMesa: boolean;
  activeTrackMeta: MusgaTrackMeta | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  loop: boolean;
  masterVolume: number;
  localVolume: number;
  muted: boolean;
  autoplayBlocked: boolean;
  isRemoteControlled: boolean;
  onAddFiles: (files: FileList | File[], targetPlaylistId?: string) => Promise<void>;
  onUpdateTrack: (track: MusgaTrack) => Promise<void>;
  onDeleteTrack: (track: MusgaTrack) => Promise<void>;
  onPlayTrack: (track: MusgaTrack) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onSeek: (sec: number) => void;
  onToggleLoop: () => void;
  onChangeMasterVolume: (vol: number) => void;
  onChangeLocalVolume: (vol: number) => void;
  onToggleMute: () => void;
  onStepTrack: (dir: -1 | 1, scopeTrackIds?: string[]) => void;
  onTriggerSfx: (track: MusgaTrack) => void;
  onUnlockAutoplay: () => void;
  onOpenMesa: () => void;
  playlists?: MusgaPlaylist[];
  onSavePlaylist?: (payload: {
    id?: string;
    name: string;
    description: string;
    coverDataUrl?: string;
    trackIds: string[];
  }) => Promise<void>;
  onDeletePlaylist?: (playlist: MusgaPlaylist) => Promise<void> | void;
  onAddTracksToPlaylist?: (playlistId: string, trackIds: string[]) => Promise<void>;
  onRemoveTracksFromPlaylist?: (playlistId: string, trackIds: string[]) => Promise<void>;
  msgEnabled?: boolean;
  characters?: Character[];
  msgChats?: MsgChat[];
  msgOnlineChatIds?: string[];
  mesaMsgState?: MesaMsgState;
  onShareToMsgChat?: (
    chatId: string,
    text: string,
    meta?: MusgaMsgMetaPayload
  ) => Promise<void> | void;
  onShareToMesaThread?: (
    threadKey: string,
    fromAccountId: string,
    text: string,
    meta?: MusgaMsgMetaPayload
  ) => Promise<void> | void;
  onShareToMesaGroup?: (
    groupId: string,
    senderAccountId: string,
    text: string,
    meta?: MusgaMsgMetaPayload
  ) => Promise<void> | void;
  onShareToChannel?: (
    text: string,
    meta?: MusgaMsgMetaPayload
  ) => Promise<void> | void;
  onShareTextToCharacter?: (
    characterId: string,
    text: string,
    senderName: string,
    target: 'notes' | 'events' | 'item'
  ) => Promise<void> | void;
  onShareTextToMesaFeed?: (
    text: string,
    senderName: string
  ) => Promise<void> | void;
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

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MusgaView: React.FC<MusgaViewProps> = ({
  tracks,
  loading,
  mesaRole,
  mesaHostName,
  mesaClientConnected,
  syncWithMesa,
  activeTrackMeta,
  isPlaying,
  currentTime,
  duration,
  loop,
  masterVolume,
  localVolume,
  muted,
  autoplayBlocked,
  isRemoteControlled,
  onAddFiles,
  onUpdateTrack,
  onDeleteTrack,
  onPlayTrack,
  onTogglePlay,
  onStop,
  onSeek,
  onToggleLoop,
  onChangeMasterVolume,
  onChangeLocalVolume,
  onToggleMute,
  onStepTrack,
  onTriggerSfx,
  onUnlockAutoplay,
  onOpenMesa,
  playlists = EMPTY_PLAYLISTS,
  onSavePlaylist,
  onDeletePlaylist,
  onAddTracksToPlaylist,
  onRemoveTracksFromPlaylist,
  msgEnabled = false,
  characters = [],
  msgChats = [],
  msgOnlineChatIds = EMPTY_ONLINE_CHAT_IDS,
  mesaMsgState = EMPTY_MESA_MSG_STATE,
  onShareToMsgChat,
  onShareToMesaThread,
  onShareToMesaGroup,
  onShareToChannel,
  onShareTextToCharacter,
  onShareTextToMesaFeed,
  journalEntries = [],
  onShareTextToJournal,
  onOpenView,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'music' | 'sfx'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [layoutMode, setLayoutMode] = useState<'grid' | 'list'>('grid');
  const [uploading, setUploading] = useState(false);
  const [editingTrack, setEditingTrack] = useState<MusgaTrack | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editCategory, setEditCategory] = useState('Ambiente');
  const [editKind, setEditKind] = useState<MusgaTrackKind>('music');
  const [editCover, setEditCover] = useState<string | undefined>(undefined);
  const [savingEdit, setSavingEdit] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [shareTracks, setShareTracks] = useState<MusgaTrack[] | null>(null);

  // Playlists UI state
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [playlistEditorOpen, setPlaylistEditorOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<MusgaPlaylist | null>(null);
  const [editorInitialTrackIds, setEditorInitialTrackIds] = useState<string[]>([]);
  const [addTracksPlaylist, setAddTracksPlaylist] = useState<MusgaPlaylist | null>(null);
  const [assignTracks, setAssignTracks] = useState<MusgaTrack[] | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetPlaylistRef = useRef<string | null>(null);

  const tracksById = useMemo(() => {
    const map = new Map<string, MusgaTrack>();
    for (const t of tracks) map.set(t.id, t);
    return map;
  }, [tracks]);

  const activePlaylist = useMemo(
    () => (activePlaylistId ? playlists.find((p) => p.id === activePlaylistId) || null : null),
    [activePlaylistId, playlists]
  );

  useEffect(() => {
    if (activePlaylistId && !playlists.some((p) => p.id === activePlaylistId)) {
      setActivePlaylistId(null);
      setSearch('');
      setKindFilter('all');
      setCategoryFilter('all');
      setSelectMode(false);
      setSelectedIds(new Set());
    }
  }, [activePlaylistId, playlists]);

  const getPlaylistTracks = (playlist: MusgaPlaylist): MusgaTrack[] => {
    const list: MusgaTrack[] = [];
    for (const id of playlist.trackIds) {
      const found = tracksById.get(id);
      if (found) list.push(found);
    }
    return list;
  };

  const scopedTracks = useMemo(() => {
    if (!activePlaylist) return tracks;
    const list: MusgaTrack[] = [];
    for (const id of activePlaylist.trackIds) {
      const found = tracksById.get(id);
      if (found) list.push(found);
    }
    return list;
  }, [activePlaylist, tracks, tracksById]);

  const musicTracks = useMemo(
    () => scopedTracks.filter((t) => t.kind === 'music'),
    [scopedTracks]
  );
  const sfxTracks = useMemo(
    () => scopedTracks.filter((t) => t.kind === 'sfx'),
    [scopedTracks]
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    scopedTracks.forEach((t) => {
      if (t.category) set.add(t.category);
    });
    return Array.from(set);
  }, [scopedTracks]);

  const filteredTracks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedTracks.filter((t) => {
      if (kindFilter !== 'all' && t.kind !== kindFilter) return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [scopedTracks, kindFilter, categoryFilter, search]);

  const totalStorageBytes = useMemo(
    () => scopedTracks.reduce((sum, t) => sum + (t.size || 0), 0),
    [scopedTracks]
  );

  const activePlaylistTotalDuration = useMemo(
    () => scopedTracks.reduce((sum, t) => sum + (t.duration || 0), 0),
    [scopedTracks]
  );

  const effectiveDuration = duration > 0 ? duration : activeTrackMeta?.duration || 0;
  const clampedTime =
    effectiveDuration > 0 ? Math.min(effectiveDuration, Math.max(0, currentTime)) : 0;
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, (clampedTime / effectiveDuration) * 100) : 0;

  const activeTrackFull = useMemo(
    () => (activeTrackMeta ? tracksById.get(activeTrackMeta.id) || null : null),
    [activeTrackMeta, tracksById]
  );

  const selectedTrackObjects = useMemo(
    () => scopedTracks.filter((t) => selectedIds.has(t.id)),
    [scopedTracks, selectedIds]
  );

  const resetFiltersAndSelection = () => {
    setSearch('');
    setKindFilter('all');
    setCategoryFilter('all');
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const openPlaylist = (playlistId: string) => {
    resetFiltersAndSelection();
    setActivePlaylistId(playlistId);
  };

  const closePlaylist = () => {
    resetFiltersAndSelection();
    setActivePlaylistId(null);
  };

  const openCreatePlaylistModal = (initialIds: string[] = []) => {
    setEditingPlaylist(null);
    setEditorInitialTrackIds(initialIds);
    setPlaylistEditorOpen(true);
  };

  const openEditPlaylistModal = (playlist: MusgaPlaylist) => {
    setEditingPlaylist(playlist);
    setEditorInitialTrackIds([]);
    setPlaylistEditorOpen(true);
  };

  const triggerFileUpload = (targetPlaylistId?: string | null) => {
    uploadTargetPlaylistRef.current = targetPlaylistId ?? activePlaylist?.id ?? null;
    fileInputRef.current?.click();
  };

  const toggleSelectTrack = (trackId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  };

  const toggleSelectMode = () => {
    setSelectMode((prev) => {
      if (prev) setSelectedIds(new Set());
      return !prev;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const t of filteredTracks) next.add(t.id);
      return next;
    });
  };

  const isHost = mesaRole === 'host';
  const isClientOnline = mesaRole === 'client' && mesaClientConnected;
  const canControlPlayback = !isRemoteControlled;

  const handlePlayPlaylist = (playlist: MusgaPlaylist) => {
    const plTracks = getPlaylistTracks(playlist);
    if (plTracks.length === 0) {
      openPlaylist(playlist.id);
      return;
    }
    const music = plTracks.filter((t) => t.kind === 'music');
    if (music.length > 0) {
      const playingInThis =
        activeTrackMeta && music.some((t) => t.id === activeTrackMeta.id);
      if (playingInThis) {
        onTogglePlay();
      } else if (!isRemoteControlled) {
        onPlayTrack(music[0]);
      }
      return;
    }
    onTriggerSfx(plTracks[0]);
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const targetPl = uploadTargetPlaylistRef.current || undefined;
    uploadTargetPlaylistRef.current = null;
    setUploading(true);
    try {
      await onAddFiles(files, targetPl);
    } finally {
      setUploading(false);
    }
  };

  const openEditor = (track: MusgaTrack) => {
    setEditingTrack(track);
    setEditTitle(track.title);
    setEditArtist(track.artist);
    setEditCategory(track.category || (track.kind === 'sfx' ? 'Efeito' : 'Ambiente'));
    setEditKind(track.kind);
    setEditCover(track.coverDataUrl);
  };

  const handleCoverFileChange = async (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const compressed = await compressMusgaCover(String(reader.result));
      if (!compressed) {
        onNotify('Não foi possível processar a imagem de capa.');
        return;
      }
      setEditCover(compressed);
    };
    reader.onerror = () => onNotify('Erro ao ler imagem de capa.');
    reader.readAsDataURL(file);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrack) return;
    setSavingEdit(true);
    try {
      const updated: MusgaTrack = {
        ...editingTrack,
        title: editTitle.trim().slice(0, 120) || editingTrack.title,
        artist: editArtist.trim().slice(0, 80),
        category: editCategory,
        kind: editKind,
        coverDataUrl: editCover,
        updatedAt: Date.now(),
      };
      await onUpdateTrack(updated);
      setEditingTrack(null);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      {/* Header */}
      {activePlaylist ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={closePlaylist}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Todas as playlists
          </button>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <MusgaPlaylistCover
                name={activePlaylist.name}
                coverDataUrl={activePlaylist.coverDataUrl}
                tracks={scopedTracks}
                sizeClass="h-14 w-14 sm:h-16 sm:w-16 rounded-xl"
                iconClass="h-6 w-6"
              />
              <div className="min-w-0">
                <h1 className="truncate text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                  {activePlaylist.name}
                </h1>
                <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                  {activePlaylist.description ? `${activePlaylist.description} · ` : ''}
                  <span className="font-mono-num">
                    {scopedTracks.length} {scopedTracks.length === 1 ? 'áudio' : 'áudios'}
                  </span>
                  {activePlaylistTotalDuration > 0 && (
                    <>
                      {' · '}
                      <span className="font-mono-num">
                        {formatDuration(activePlaylistTotalDuration)}
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {scopedTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShareTracks(scopedTracks)}
                  title="Compartilhar áudios desta playlist no Yuki"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Compartilhar</span>
                </button>
              )}
              {onSavePlaylist && (
                <button
                  type="button"
                  onClick={() => openEditPlaylistModal(activePlaylist)}
                  aria-label="Editar playlist"
                  title="Editar playlist"
                  className="inline-flex items-center justify-center rounded-lg bg-[var(--bg-subtle)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors shrink-0"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
              {onDeletePlaylist && (
                <button
                  type="button"
                  onClick={() => void onDeletePlaylist(activePlaylist)}
                  aria-label="Excluir playlist"
                  title="Excluir playlist (mantém os áudios na biblioteca)"
                  className="inline-flex items-center justify-center rounded-lg bg-[var(--bg-subtle)] p-2 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                disabled={uploading}
                onClick={() => setAddTracksPlaylist(activePlaylist)}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                {uploading ? 'Importando...' : 'Adicionar áudios'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              Musga
            </h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {isHost
                ? 'Gerencie músicas ambiente e efeitos. O que você tocar aqui sincroniza ao vivo na Mesa.'
                : isClientOnline
                ? `Sincronizando trilha sonora ao vivo com ${mesaHostName}. Ajuste seu volume individual abaixo.`
                : 'Organize suas faixas em playlists, com capa, categorias e efeitos para as sessões da Mesa.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenMesa()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              <Radio
                className={`h-3.5 w-3.5 ${
                  isHost || isClientOnline ? 'text-[var(--ok)]' : ''
                }`}
              />
              {isHost
                ? 'Transmitindo na Mesa'
                : isClientOnline
                ? `Mesa · ${mesaHostName}`
                : 'Conectar Mesa'}
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={() => triggerFileUpload(null)}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {uploading ? 'Importando...' : 'Adicionar áudios'}
            </button>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.ogg,.wav,.m4a,.aac,.flac,.opus,.webm"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Autoplay permission prompt when Mesa client receives music before interaction */}
      {autoplayBlocked && activeTrackMeta && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--warn-bg)] px-5 py-3.5">
          <div className="text-xs text-[var(--text-primary)]">
            <span className="font-semibold text-[var(--warn)]">
              Navegador pausou o áudio automático da Mesa.
            </span>{' '}
            Clique para liberar a trilha de {mesaHostName}.
          </div>
          <button
            type="button"
            onClick={onUnlockAutoplay}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Ativar som da Mesa
          </button>
        </div>
      )}

      {isClientOnline && !syncWithMesa && (
        <div className="rounded-2xl bg-[var(--bg-surface)] px-5 py-3 text-xs text-[var(--text-secondary)]">
          A sincronização automática com a Mesa está desativada nas configurações do plugin Musga.
        </div>
      )}

      {/* Now Playing Stage */}
      <section className="rounded-2xl bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <MusgaCoverArt
            coverDataUrl={activeTrackMeta?.coverDataUrl}
            title={activeTrackMeta?.title || 'Nenhuma faixa'}
            kind={activeTrackMeta?.kind || 'music'}
            playing={isPlaying}
            sizeClass="h-28 w-28 sm:h-36 sm:w-36 rounded-xl self-start"
            iconClass="h-10 w-10"
          />

          <div className="min-w-0 flex-1 space-y-3.5">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span className={isPlaying ? 'font-medium text-[var(--ok)]' : ''}>
                  {activeTrackMeta
                    ? isPlaying
                      ? isRemoteControlled
                        ? `Tocando ao vivo · ${mesaHostName}`
                        : isHost
                        ? 'Tocando e transmitindo para a Mesa'
                        : 'Tocando agora'
                      : 'Pausado'
                    : 'Nenhuma trilha tocando'}
                </span>
                {activeTrackMeta && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{activeTrackMeta.category || 'Ambiente'}</span>
                    {activeTrackMeta.artist && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{activeTrackMeta.artist}</span>
                      </>
                    )}
                  </>
                )}
              </div>

              <h2 className="truncate text-lg sm:text-xl font-semibold text-[var(--text-primary)]">
                {activeTrackMeta?.title || 'Selecione uma música na biblioteca abaixo'}
              </h2>
            </div>

            {/* Progress / Scrub bar */}
            <div className="space-y-1.5">
              {canControlPlayback && activeTrackMeta ? (
                <input
                  type="range"
                  min={0}
                  max={effectiveDuration > 0 ? effectiveDuration : 100}
                  step={0.5}
                  value={clampedTime}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Progresso da faixa"
                  className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
                />
              ) : (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] font-mono-num text-[var(--text-muted)]">
                <span>{formatDuration(clampedTime)}</span>
                <span>{formatDuration(effectiveDuration)}</span>
              </div>
            </div>

            {/* Controls row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
              <div className="flex items-center gap-1.5">
                {canControlPlayback ? (
                  <>
                    <button
                      type="button"
                      disabled={musicTracks.length === 0}
                      onClick={() => onStepTrack(-1, activePlaylist?.trackIds)}
                      aria-label="Faixa anterior"
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40 transition-colors"
                    >
                      <SkipBack className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={!activeTrackMeta && musicTracks.length === 0}
                      onClick={() => {
                        if (activeTrackMeta) onTogglePlay();
                        else if (musicTracks[0]) onPlayTrack(musicTracks[0]);
                      }}
                      aria-label={isPlaying ? 'Pausar' : 'Tocar'}
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors"
                    >
                      {isPlaying ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4 ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={musicTracks.length === 0}
                      onClick={() => onStepTrack(1, activePlaylist?.trackIds)}
                      aria-label="Próxima faixa"
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40 transition-colors"
                    >
                      <SkipForward className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={!activeTrackMeta}
                      onClick={onStop}
                      aria-label="Parar"
                      title="Parar reprodução"
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] disabled:opacity-40 transition-colors"
                    >
                      <Square className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={onToggleLoop}
                      aria-label="Repetir faixa"
                      title={loop ? 'Repetição contínua ativa' : 'Repetição desativada'}
                      className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        loop
                          ? 'bg-[var(--text-primary)] text-[var(--bg-surface)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Repeat className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Loop</span>
                    </button>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <Headphones className="h-4 w-4 text-[var(--ok)]" />
                    Controlado pelo Mestre
                  </span>
                )}
                {activeTrackFull && (
                  <button
                    type="button"
                    onClick={() => setShareTracks([activeTrackFull])}
                    aria-label="Compartilhar faixa atual no Yuki"
                    title="Compartilhar áudio no Yuki"
                    className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Compartilhar</span>
                  </button>
                )}
              </div>

              {/* Volume Controls */}
              <div className="flex flex-wrap items-center gap-3">
                {isHost && (
                  <label className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                    <span className="whitespace-nowrap">Mesa</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={masterVolume}
                      onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
                      aria-label="Volume da Mesa"
                      className="h-1.5 w-20 cursor-pointer accent-[var(--accent)]"
                    />
                    <span className="w-8 text-right font-mono-num">
                      {Math.round(masterVolume * 100)}%
                    </span>
                  </label>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    aria-label={muted ? 'Ativar áudio' : 'Silenciar áudio'}
                    title={muted ? 'Ativar áudio local' : 'Silenciar áudio local'}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    {muted || localVolume === 0 ? (
                      <VolumeX className="h-4 w-4 text-[var(--danger)]" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : localVolume}
                    onChange={(e) => onChangeLocalVolume(Number(e.target.value))}
                    aria-label="Meu volume"
                    className="h-1.5 w-24 cursor-pointer accent-[var(--accent)]"
                  />
                  <span className="w-8 text-right text-[11px] font-mono-num text-[var(--text-secondary)]">
                    {muted ? '0%' : `${Math.round(localVolume * 100)}%`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Soundboard (SFX) */}
      {sfxTracks.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Efeitos rápidos ({sfxTracks.length})
            </h2>
            <span className="text-[11px] text-[var(--text-muted)]">
              {isHost
                ? 'Dispara sobre a música atual para toda a Mesa'
                : 'Toca sobre a música atual sem interromper o loop'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
            {sfxTracks.map((sfx) => (
              <div
                key={sfx.id}
                className="group flex items-center gap-2.5 rounded-xl bg-[var(--bg-surface)] p-2 hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onTriggerSfx(sfx)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <MusgaCoverArt
                    coverDataUrl={sfx.coverDataUrl}
                    title={sfx.title}
                    kind="sfx"
                    sizeClass="h-10 w-10 rounded-lg"
                    iconClass="h-4 w-4"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {sfx.title}
                    </div>
                    <div className="text-[11px] font-mono-num text-[var(--text-muted)]">
                      {formatDuration(sfx.duration)}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShareTracks([sfx])}
                    aria-label={`Compartilhar ${sfx.title}`}
                    title="Compartilhar áudio no Yuki"
                    className="rounded-md p-1.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-all"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditor(sfx)}
                    aria-label={`Editar ${sfx.title}`}
                    className="rounded-md p-1.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-all"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Playlists Section (main view only, matching audio grid/list style) */}
      {!activePlaylist && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Playlists
              </h2>
              <p className="text-xs text-[var(--text-muted)] font-mono-num">
                {playlists.length} {playlists.length === 1 ? 'playlist' : 'playlists'} · separe trilhas por cena ou clima
              </p>
            </div>

            <div className="flex items-center gap-2">
              {onSavePlaylist && (
                <button
                  type="button"
                  onClick={() => openCreatePlaylistModal([])}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nova playlist
                </button>
              )}

              <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => setLayoutMode('grid')}
                  aria-label="Grade com capas"
                  className={`rounded-lg p-1.5 transition-colors ${
                    layoutMode === 'grid'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('list')}
                  aria-label="Lista compacta"
                  className={`rounded-lg p-1.5 transition-colors ${
                    layoutMode === 'list'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {playlists.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[var(--bg-surface)] px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                  <ListMusic className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Nenhuma playlist criada ainda
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    Agrupe músicas e efeitos em pastas como Combate, Taverna ou Mistério.
                  </div>
                </div>
              </div>
              {onSavePlaylist && (
                <button
                  type="button"
                  onClick={() => openCreatePlaylistModal([])}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Criar playlist
                </button>
              )}
            </div>
          ) : layoutMode === 'grid' ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {playlists.map((pl) => {
                const plTracks = getPlaylistTracks(pl);
                const plDuration = plTracks.reduce((sum, t) => sum + (t.duration || 0), 0);
                const plIsPlaying =
                  isPlaying &&
                  Boolean(activeTrackMeta) &&
                  plTracks.some(
                    (t) => t.kind === 'music' && t.id === activeTrackMeta?.id
                  );
                return (
                  <article
                    key={pl.id}
                    onClick={() => openPlaylist(pl.id)}
                    className="group flex cursor-pointer flex-col space-y-3 overflow-hidden rounded-2xl bg-[var(--bg-surface)] p-3 transition-colors hover:bg-[var(--bg-subtle)]/70"
                  >
                    <div className="relative overflow-hidden rounded-xl">
                      <MusgaPlaylistCover
                        name={pl.name}
                        coverDataUrl={pl.coverDataUrl}
                        tracks={plTracks}
                        sizeClass="aspect-square w-full rounded-xl"
                        iconClass="h-9 w-9"
                      />
                      {plTracks.length > 0 &&
                        (!isRemoteControlled ||
                          plTracks.every((t) => t.kind === 'sfx')) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlayPlaylist(pl);
                            }}
                            aria-label={
                              plIsPlaying
                                ? `Pausar playlist ${pl.name}`
                                : `Tocar playlist ${pl.name}`
                            }
                            className={`absolute bottom-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-md transition-all ${
                              plIsPlaying
                                ? 'opacity-100'
                                : 'opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100'
                            }`}
                          >
                            {plIsPlaying ? (
                              <Pause className="h-4 w-4" />
                            ) : (
                              <Play className="h-4 w-4 ml-0.5" />
                            )}
                          </button>
                        )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {pl.name}
                      </div>
                      <div className="truncate text-xs text-[var(--text-secondary)]">
                        <span className="font-mono-num">
                          {plTracks.length} {plTracks.length === 1 ? 'áudio' : 'áudios'}
                        </span>
                        {plDuration > 0 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono-num">{formatDuration(plDuration)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-[var(--divider)] pt-2 text-[11px] text-[var(--text-muted)]">
                      <span className="truncate">
                        {pl.description || 'Playlist'}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {plTracks.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShareTracks(plTracks);
                            }}
                            aria-label={`Compartilhar playlist ${pl.name}`}
                            title="Compartilhar áudios da playlist no Yuki"
                            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {onSavePlaylist && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditPlaylistModal(pl);
                            }}
                            aria-label={`Editar playlist ${pl.name}`}
                            title="Editar playlist"
                            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {onDeletePlaylist && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeletePlaylist(pl);
                            }}
                            aria-label={`Excluir playlist ${pl.name}`}
                            title="Excluir playlist"
                            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-[var(--divider)] overflow-hidden rounded-2xl bg-[var(--bg-surface)]">
              {playlists.map((pl) => {
                const plTracks = getPlaylistTracks(pl);
                const plDuration = plTracks.reduce((sum, t) => sum + (t.duration || 0), 0);
                const plIsPlaying =
                  isPlaying &&
                  Boolean(activeTrackMeta) &&
                  plTracks.some(
                    (t) => t.kind === 'music' && t.id === activeTrackMeta?.id
                  );
                return (
                  <div
                    key={pl.id}
                    onClick={() => openPlaylist(pl.id)}
                    className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--bg-subtle)]/60"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      {(() => {
                        const plPlayDisabled =
                          plTracks.length === 0 ||
                          (isRemoteControlled &&
                            !plTracks.every((t) => t.kind === 'sfx'));
                        return (
                          <button
                            type="button"
                            disabled={plPlayDisabled}
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlayPlaylist(pl);
                            }}
                            aria-label={
                              plPlayDisabled
                                ? `${pl.name} (controlado pelo Mestre)`
                                : `Tocar playlist ${pl.name}`
                            }
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                              plPlayDisabled
                                ? 'bg-[var(--bg-subtle)]/50 text-[var(--text-muted)] cursor-not-allowed'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                            }`}
                          >
                            {plIsPlaying ? (
                              <Pause className="h-4 w-4" />
                            ) : (
                              <Play className="h-4 w-4 ml-0.5" />
                            )}
                          </button>
                        );
                      })()}

                      <MusgaPlaylistCover
                        name={pl.name}
                        coverDataUrl={pl.coverDataUrl}
                        tracks={plTracks}
                        sizeClass="h-11 w-11 rounded-lg"
                        iconClass="h-4 w-4"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {pl.name}
                        </div>
                        <div className="truncate text-xs text-[var(--text-secondary)]">
                          {pl.description ? `${pl.description} · ` : ''}
                          <span className="font-mono-num">
                            {plTracks.length} {plTracks.length === 1 ? 'áudio' : 'áudios'}
                          </span>
                          {plDuration > 0 && (
                            <>
                              {' · '}
                              <span className="font-mono-num">
                                {formatDuration(plDuration)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {plTracks.length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShareTracks(plTracks);
                          }}
                          aria-label={`Compartilhar playlist ${pl.name}`}
                          title="Compartilhar áudios da playlist no Yuki"
                          className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          <Share2 className="h-4 w-4" />
                        </button>
                      )}
                      {onSavePlaylist && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditPlaylistModal(pl);
                          }}
                          aria-label={`Editar playlist ${pl.name}`}
                          className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {onDeletePlaylist && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onDeletePlaylist(pl);
                          }}
                          aria-label={`Excluir playlist ${pl.name}`}
                          className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Library Controls */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {activePlaylist ? 'Áudios da playlist' : 'Gerenciador de áudios'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] font-mono-num">
              {scopedTracks.length} {scopedTracks.length === 1 ? 'faixa' : 'faixas'} · {formatBytes(totalStorageBytes)} · máx. 6 MB por áudio
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {scopedTracks.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectMode}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectMode
                    ? 'bg-[var(--text-primary)] text-[var(--bg-surface)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <CheckSquare className="h-3.5 w-3.5" />
                {selectMode ? 'Concluir' : 'Selecionar'}
              </button>
            )}

            <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setKindFilter('all')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  kindFilter === 'all'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Todas ({scopedTracks.length})
              </button>
              <button
                type="button"
                onClick={() => setKindFilter('music')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  kindFilter === 'music'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Músicas ({musicTracks.length})
              </button>
              <button
                type="button"
                onClick={() => setKindFilter('sfx')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  kindFilter === 'sfx'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Efeitos ({sfxTracks.length})
              </button>
            </div>

            <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setLayoutMode('grid')}
                aria-label="Grade com capas"
                className={`rounded-lg p-1.5 transition-colors ${
                  layoutMode === 'grid'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('list')}
                aria-label="Lista compacta"
                className={`rounded-lg p-1.5 transition-colors ${
                  layoutMode === 'list'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Search + Category filter */}
        {scopedTracks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-0 w-full sm:min-w-[200px] sm:w-auto sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por título, artista ou clima..."
                className="w-full rounded-xl py-2 pl-9 pr-3 text-xs"
              />
            </div>
            <TonalSelect
              value={categoryFilter}
              onChange={(val) => setCategoryFilter(val)}
              ariaLabel="Filtrar por categoria"
              size="sm"
              align="right"
              className="min-w-[165px] rounded-xl font-medium"
              options={[
                { value: 'all', label: 'Todas as categorias' },
                ...availableCategories.map((cat) => ({ value: cat, label: cat })),
              ]}
            />
          </div>
        )}

        {/* Multi-select action bar */}
        {selectMode && scopedTracks.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[var(--bg-surface)] px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)]">
                {selectedTrackObjects.length === 0
                  ? 'Toque nos áudios para selecionar'
                  : `${selectedTrackObjects.length} ${
                      selectedTrackObjects.length === 1 ? 'áudio selecionado' : 'áudios selecionados'
                    }`}
              </span>
              {filteredTracks.length > 0 && (
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
                >
                  Selecionar filtrados ({filteredTracks.length})
                </button>
              )}
              {selectedTrackObjects.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
                >
                  Limpar
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activePlaylist && onRemoveTracksFromPlaylist ? (
                <button
                  type="button"
                  disabled={selectedTrackObjects.length === 0}
                  onClick={async () => {
                    const ids = selectedTrackObjects.map((t) => t.id);
                    await onRemoveTracksFromPlaylist(activePlaylist.id, ids);
                    setSelectedIds(new Set());
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-xs font-medium text-[var(--danger)] hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0"
                >
                  <ListMinus className="h-3.5 w-3.5" />
                  Remover ({selectedTrackObjects.length})
                </button>
              ) : (
                onAddTracksToPlaylist && (
                  <button
                    type="button"
                    disabled={selectedTrackObjects.length === 0}
                    onClick={() => setAssignTracks(selectedTrackObjects)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ListPlus className="h-3.5 w-3.5" />
                    Playlist
                  </button>
                )
              )}

              <button
                type="button"
                disabled={selectedTrackObjects.length === 0}
                onClick={() => setShareTracks(selectedTrackObjects)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
              >
                <Share2 className="h-3.5 w-3.5" />
                Compartilhar ({selectedTrackObjects.length})
              </button>
            </div>
          </div>
        )}

        {/* Loading / Empty / Track Items */}
        {loading ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] p-10 text-center text-xs text-[var(--text-muted)]">
            Carregando áudios...
          </div>
        ) : activePlaylist && scopedTracks.length === 0 ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] px-6 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
              <ListMusic className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
              Esta playlist ainda está vazia
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">
              Escolha áudios que já estão na sua biblioteca ou envie novos arquivos diretamente para cá.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setAddTracksPlaylist(activePlaylist)}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <ListPlus className="h-4 w-4" />
                Adicionar áudios existentes
              </button>
              <button
                type="button"
                onClick={() => triggerFileUpload(activePlaylist.id)}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--bg-subtle)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                <Plus className="h-4 w-4" />
                Enviar novos áudios
              </button>
            </div>
          </div>
        ) : tracks.length === 0 ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
              <Headphones className="h-5 w-5" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
              Nenhum áudio adicionado ainda
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">
              Envie músicas ambiente, temas de combate ou efeitos sonoros (MP3, OGG, WAV, M4A). Capas embutidas nos arquivos são detectadas automaticamente e você pode personalizar cada capa.
            </p>
            <button
              type="button"
              onClick={() => triggerFileUpload(null)}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <Plus className="h-4 w-4" />
              Adicionar primeiro áudio
            </button>
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--text-secondary)]">
            Nenhuma faixa encontrada para este filtro.
          </div>
        ) : layoutMode === 'grid' ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {filteredTracks.map((track) => {
              const isCurrent = activeTrackMeta?.id === track.id;
              const isSfx = track.kind === 'sfx';
              const isSelected = selectedIds.has(track.id);
              return (
                <article
                  key={track.id}
                  onClick={() => {
                    if (selectMode) toggleSelectTrack(track.id);
                  }}
                  className={`group flex flex-col overflow-hidden rounded-2xl p-3 space-y-3 transition-colors ${
                    selectMode ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'bg-[var(--bg-subtle-hover)]'
                      : 'bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="relative overflow-hidden rounded-xl">
                    <MusgaCoverArt
                      coverDataUrl={track.coverDataUrl}
                      title={track.title}
                      kind={track.kind}
                      playing={isCurrent && isPlaying}
                      sizeClass="aspect-square w-full rounded-xl"
                      iconClass="h-9 w-9"
                    />
                    {selectMode ? (
                      <div
                        className={`absolute left-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-lg shadow-sm transition-colors ${
                          isSelected
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                            : 'bg-[var(--bg-surface)]/90 text-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </div>
                    ) : !isRemoteControlled || isSfx ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (isSfx) {
                            onTriggerSfx(track);
                          } else if (isCurrent) {
                            onTogglePlay();
                          } else {
                            onPlayTrack(track);
                          }
                        }}
                        aria-label={
                          isSfx
                            ? `Disparar ${track.title}`
                            : isCurrent && isPlaying
                            ? `Pausar ${track.title}`
                            : `Tocar ${track.title}`
                        }
                        className={`absolute bottom-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] shadow-md transition-all ${
                          isCurrent || isSfx
                            ? 'opacity-100'
                            : 'opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100'
                        }`}
                      >
                        {isSfx ? (
                          <Zap className="h-4 w-4" />
                        ) : isCurrent && isPlaying ? (
                          <Pause className="h-4 w-4" />
                        ) : (
                          <Play className="h-4 w-4 ml-0.5" />
                        )}
                      </button>
                    ) : null}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {track.title}
                    </div>
                    <div className="truncate text-xs text-[var(--text-secondary)]">
                      {track.artist || track.category}
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono-num">{formatDuration(track.duration)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--divider)] pt-2 text-[11px] text-[var(--text-muted)]">
                    <span className="truncate">
                      {track.kind === 'sfx' ? 'Efeito' : track.category}
                      {' · '}
                      <span className="font-mono-num">{formatBytes(track.size)}</span>
                    </span>
                    {!selectMode && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        {!activePlaylist && onAddTracksToPlaylist && (
                          <button
                            type="button"
                            onClick={() => setAssignTracks([track])}
                            aria-label={`Adicionar ${track.title} a uma playlist`}
                            title="Adicionar à playlist"
                            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                          >
                            <ListPlus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShareTracks([track])}
                          aria-label={`Compartilhar ${track.title}`}
                          title="Compartilhar áudio no Yuki"
                          className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditor(track)}
                          aria-label={`Editar ${track.title}`}
                          title="Editar título e capa"
                          className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {activePlaylist && onRemoveTracksFromPlaylist ? (
                          <button
                            type="button"
                            onClick={() =>
                              void onRemoveTracksFromPlaylist(activePlaylist.id, [track.id])
                            }
                            aria-label={`Remover ${track.title} da playlist`}
                            title="Remover da playlist"
                            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
                          >
                            <ListMinus className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void onDeleteTrack(track)}
                            aria-label={`Remover ${track.title}`}
                            title="Remover áudio"
                            className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-[var(--divider)] overflow-hidden rounded-2xl bg-[var(--bg-surface)]">
            {filteredTracks.map((track) => {
              const isCurrent = activeTrackMeta?.id === track.id;
              const isSfx = track.kind === 'sfx';
              const isSelected = selectedIds.has(track.id);
              return (
                <div
                  key={track.id}
                  onClick={() => {
                    if (selectMode) toggleSelectTrack(track.id);
                  }}
                  className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                    selectMode ? 'cursor-pointer' : ''
                  } ${isSelected ? 'bg-[var(--bg-subtle-hover)]' : ''}`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {selectMode ? (
                      <div
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          isSelected
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                            : 'bg-[var(--bg-subtle)] text-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isRemoteControlled && !isSfx}
                        onClick={() => {
                          if (isSfx) onTriggerSfx(track);
                          else if (isCurrent) onTogglePlay();
                          else onPlayTrack(track);
                        }}
                        aria-label={
                          isRemoteControlled && !isSfx
                            ? `${track.title} (controlado pelo Mestre)`
                            : `Tocar ${track.title}`
                        }
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          isRemoteControlled && !isSfx
                            ? 'bg-[var(--bg-subtle)]/50 text-[var(--text-muted)] cursor-not-allowed'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                        }`}
                      >
                        {isSfx ? (
                          <Zap className="h-4 w-4" />
                        ) : isCurrent && isPlaying ? (
                          <Pause className="h-4 w-4" />
                        ) : (
                          <Play className="h-4 w-4 ml-0.5" />
                        )}
                      </button>
                    )}

                    <MusgaCoverArt
                      coverDataUrl={track.coverDataUrl}
                      title={track.title}
                      kind={track.kind}
                      playing={isCurrent && isPlaying}
                      sizeClass="h-11 w-11 rounded-lg"
                      iconClass="h-4 w-4"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {track.title}
                      </div>
                      <div className="truncate text-xs text-[var(--text-secondary)]">
                        {track.artist ? `${track.artist} · ` : ''}
                        {track.kind === 'sfx' ? 'Efeito' : track.category}
                        {' · '}
                        <span className="font-mono-num">{formatDuration(track.duration)}</span>
                        {' · '}
                        <span className="font-mono-num">{formatBytes(track.size)}</span>
                      </div>
                    </div>
                  </div>

                  {!selectMode && (
                    <div className="flex items-center gap-1 shrink-0">
                      {!activePlaylist && onAddTracksToPlaylist && (
                        <button
                          type="button"
                          onClick={() => setAssignTracks([track])}
                          aria-label={`Adicionar ${track.title} a uma playlist`}
                          title="Adicionar à playlist"
                          className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          <ListPlus className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShareTracks([track])}
                        aria-label={`Compartilhar ${track.title}`}
                        title="Compartilhar áudio no Yuki"
                        className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        <Share2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditor(track)}
                        aria-label={`Editar ${track.title}`}
                        className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {activePlaylist && onRemoveTracksFromPlaylist ? (
                        <button
                          type="button"
                          onClick={() =>
                            void onRemoveTracksFromPlaylist(activePlaylist.id, [track.id])
                          }
                          aria-label={`Remover ${track.title} da playlist`}
                          title="Remover da playlist"
                          className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
                        >
                          <ListMinus className="h-4 w-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void onDeleteTrack(track)}
                          aria-label={`Remover ${track.title}`}
                          className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit Track & Cover Modal */}
      {editingTrack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setEditingTrack(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-5 rounded-2xl bg-[var(--bg-surface)] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Editar áudio e capa
              </h3>
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                aria-label="Fechar editor"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <MusgaCoverArt
                coverDataUrl={editCover}
                title={editTitle || editingTrack.title}
                kind={editKind}
                sizeClass="h-24 w-24 rounded-xl"
                iconClass="h-8 w-8"
              />
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  {editCover ? 'Trocar capa' : 'Enviar capa'}
                </button>
                {editCover && (
                  <button
                    type="button"
                    onClick={() => setEditCover(undefined)}
                    className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors text-left"
                  >
                    Remover capa
                  </button>
                )}
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void handleCoverFileChange(file);
                  }}
                />
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Título
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Artista / Origem
                </label>
                <input
                  type="text"
                  value={editArtist}
                  onChange={(e) => setEditArtist(e.target.value)}
                  placeholder="Ex.: Trilha sonora, compositor..."
                  className="w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Categoria
                  </label>
                  <TonalSelect
                    value={editCategory}
                    onChange={(val) => setEditCategory(val)}
                    size="sm"
                    className="w-full rounded-xl font-medium"
                    options={MUSGA_CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Modo
                  </label>
                  <TonalSelect
                    value={editKind}
                    onChange={(val) => setEditKind(val as MusgaTrackKind)}
                    size="sm"
                    className="w-full rounded-xl font-medium"
                    options={[
                      { value: 'music', label: 'Música ambiente' },
                      { value: 'sfx', label: 'Efeito sonoro' },
                    ]}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                className="rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {savingEdit ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Playlist Create / Edit Modal */}
      {onSavePlaylist && (
        <MusgaPlaylistEditorModal
          open={playlistEditorOpen}
          editingPlaylist={editingPlaylist}
          allTracks={tracks}
          initialTrackIds={editorInitialTrackIds}
          onClose={() => setPlaylistEditorOpen(false)}
          onSave={onSavePlaylist}
          onNotify={onNotify}
        />
      )}

      {/* Add Existing Tracks to Playlist Modal */}
      {onAddTracksToPlaylist && (
        <MusgaAddTracksToPlaylistModal
          playlist={addTracksPlaylist}
          allTracks={tracks}
          onClose={() => setAddTracksPlaylist(null)}
          onAddTracks={onAddTracksToPlaylist}
          onUploadNew={(playlistId) => triggerFileUpload(playlistId)}
        />
      )}

      {/* Assign Track(s) to Existing or New Playlist Modal */}
      {onAddTracksToPlaylist && (
        <MusgaAssignToPlaylistModal
          tracks={assignTracks}
          playlists={playlists}
          allTracks={tracks}
          onClose={() => setAssignTracks(null)}
          onAddTracksToPlaylist={onAddTracksToPlaylist}
          onCreateNewWithTracks={(trackIds) => openCreatePlaylistModal(trackIds)}
        />
      )}

      {/* Ecosystem Share Modal (audio & attributes only, no covers) */}
      <MusgaEcosystemShareModal
        tracks={shareTracks}
        onClose={() => setShareTracks(null)}
        msgEnabled={msgEnabled}
        characters={characters}
        msgChats={msgChats}
        msgOnlineChatIds={msgOnlineChatIds}
        mesaRole={mesaRole}
        mesaClientConnected={isClientOnline}
        mesaMsgState={mesaMsgState}
        onShareToMsgChat={onShareToMsgChat}
        onShareToMesaThread={onShareToMesaThread}
        onShareToMesaGroup={onShareToMesaGroup}
        onShareToChannel={onShareToChannel}
        onShareTextToCharacter={onShareTextToCharacter}
        onShareTextToMesaFeed={onShareTextToMesaFeed}
        journalEntries={journalEntries}
        onShareTextToJournal={onShareTextToJournal}
        onOpenView={onOpenView}
        onNotify={onNotify}
      />
    </div>
  );
};
