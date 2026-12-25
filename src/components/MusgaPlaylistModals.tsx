import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ImagePlus,
  ListMusic,
  ListPlus,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { MusgaPlaylist, MusgaTrack, MusgaTrackKind } from '../types';
import { compressMusgaCover } from '../utils/musgaDb';
import { MusgaCoverArt } from './MusgaCoverArt';
import { MusgaPlaylistCover } from './MusgaPlaylistCover';

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/* ---------- 1. Create / Edit Playlist Modal ---------- */

interface MusgaPlaylistEditorModalProps {
  open: boolean;
  editingPlaylist: MusgaPlaylist | null;
  allTracks: MusgaTrack[];
  initialTrackIds?: string[];
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    name: string;
    description: string;
    coverDataUrl?: string;
    trackIds: string[];
  }) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const MusgaPlaylistEditorModal: React.FC<MusgaPlaylistEditorModalProps> = ({
  open,
  editingPlaylist,
  allTracks,
  initialTrackIds,
  onClose,
  onSave,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverDataUrl, setCoverDataUrl] = useState<string | undefined>(undefined);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(editingPlaylist?.name || '');
    setDescription(editingPlaylist?.description || '');
    setCoverDataUrl(editingPlaylist?.coverDataUrl);
    setSelectedIds(
      new Set(editingPlaylist ? editingPlaylist.trackIds : initialTrackIds || [])
    );
    setSearch('');
  }, [open, editingPlaylist, initialTrackIds]);

  const previewTracks = useMemo(() => {
    const map = new Map(allTracks.map((t) => [t.id, t]));
    const list: MusgaTrack[] = [];
    selectedIds.forEach((id) => {
      const found = map.get(id);
      if (found) list.push(found);
    });
    return list;
  }, [allTracks, selectedIds]);

  const filteredTracks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allTracks;
    return allTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
    );
  }, [allTracks, search]);

  if (!open) return null;

  const handleCoverChange = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const compressed = await compressMusgaCover(String(reader.result));
      if (!compressed) {
        onNotify('Não foi possível processar a imagem de capa.');
        return;
      }
      setCoverDataUrl(compressed);
    };
    reader.onerror = () => onNotify('Erro ao ler imagem de capa.');
    reader.readAsDataURL(file);
  };

  const toggleTrack = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      onNotify('Dê um nome para a playlist.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: editingPlaylist?.id,
        name: cleanedName.slice(0, 80),
        description: description.trim().slice(0, 180),
        coverDataUrl,
        trackIds: Array.from(selectedIds),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[76] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={editingPlaylist ? 'Editar playlist' : 'Nova playlist'}
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--divider)] px-5 py-3.5">
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {editingPlaylist ? 'Editar playlist' : 'Nova playlist'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Cover + Name */}
          <div className="flex items-center gap-4">
            <MusgaPlaylistCover
              name={name || 'Nova playlist'}
              coverDataUrl={coverDataUrl}
              tracks={previewTracks}
              sizeClass="h-20 w-20 rounded-xl"
              iconClass="h-7 w-7"
            />
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {coverDataUrl ? 'Trocar capa' : 'Capa personalizada'}
              </button>
              {coverDataUrl && (
                <button
                  type="button"
                  onClick={() => setCoverDataUrl(undefined)}
                  className="rounded-lg px-3 py-1 text-left text-xs text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                >
                  Usar capa automática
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
                  if (file) handleCoverChange(file);
                }}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Nome da playlist
              </label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Combate, Taverna, Exploração..."
                className="w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Descrição (opcional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex.: Trilhas para cenas de tensão e chefes"
                className="w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Initial track selector when creating */}
          {!editingPlaylist && allTracks.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">
                  Adicionar áudios agora (opcional)
                </span>
                <span className="font-mono-num text-[var(--text-muted)]">
                  {selectedIds.size} selecionados
                </span>
              </div>

              {allTracks.length > 4 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filtrar áudios..."
                    className="w-full rounded-xl py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
              )}

              <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl bg-[var(--bg-subtle)] p-2">
                {filteredTracks.length === 0 ? (
                  <div className="py-4 text-center text-xs text-[var(--text-muted)]">
                    Nenhum áudio encontrado.
                  </div>
                ) : (
                  filteredTracks.map((track) => {
                    const checked = selectedIds.has(track.id);
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => toggleTrack(track.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
                          checked
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                            : 'hover:bg-[var(--bg-surface)]/60 text-[var(--text-primary)]'
                        }`}
                      >
                        <div
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors ${
                            checked
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                              : 'bg-[var(--bg-surface)] text-transparent'
                          }`}
                        >
                          <Check className="h-3 w-3" />
                        </div>
                        <MusgaCoverArt
                          coverDataUrl={track.coverDataUrl}
                          title={track.title}
                          kind={track.kind}
                          sizeClass="h-8 w-8 rounded-md"
                          iconClass="h-3.5 w-3.5"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium">{track.title}</div>
                          <div className="truncate text-[10px] text-[var(--text-secondary)]">
                            {track.kind === 'sfx' ? 'Efeito' : track.category} ·{' '}
                            <span className="font-mono-num">{formatDuration(track.duration)}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--divider)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {saving
              ? 'Salvando...'
              : editingPlaylist
              ? 'Salvar alterações'
              : 'Criar playlist'}
          </button>
        </div>
      </form>
    </div>
  );
};

/* ---------- 2. Add Existing Tracks to Open Playlist Modal ---------- */

interface MusgaAddTracksToPlaylistModalProps {
  playlist: MusgaPlaylist | null;
  allTracks: MusgaTrack[];
  onClose: () => void;
  onAddTracks: (playlistId: string, trackIds: string[]) => Promise<void>;
  onUploadNew: (playlistId: string) => void;
}

export const MusgaAddTracksToPlaylistModal: React.FC<
  MusgaAddTracksToPlaylistModalProps
> = ({ playlist, allTracks, onClose, onAddTracks, onUploadNew }) => {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | MusgaTrackKind>('all');
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!playlist) return;
    setSearch('');
    setKindFilter('all');
    setPicked(new Set());
  }, [playlist]);

  const existingSet = useMemo(
    () => new Set(playlist?.trackIds || []),
    [playlist]
  );

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allTracks.filter((t) => {
      if (kindFilter !== 'all' && t.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [allTracks, kindFilter, search]);

  if (!playlist) return null;

  const toggle = (id: string) => {
    if (existingSet.has(id)) return;
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirm = async () => {
    if (picked.size === 0) return;
    setSaving(true);
    try {
      await onAddTracks(playlist.id, Array.from(picked));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[76] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Adicionar áudios à playlist"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--divider)] px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Adicionar áudios
            </h3>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">
              Playlist: {playlist.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 border-b border-[var(--divider)] px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar na biblioteca..."
              className="w-full rounded-xl py-2 pl-9 pr-3 text-xs"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5">
              {(['all', 'music', 'sfx'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    kindFilter === k
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {k === 'all' ? 'Todas' : k === 'music' ? 'Músicas' : 'Efeitos'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onUploadNew(playlist.id);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap"
            >
              <Upload className="h-3 w-3" />
              Enviar novo
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto p-3">
          {allTracks.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[var(--text-secondary)]">
              Sua biblioteca ainda não tem áudios. Clique em &ldquo;Enviar novo&rdquo; para importar direto nesta playlist.
            </div>
          ) : candidates.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
              Nenhum áudio encontrado para este filtro.
            </div>
          ) : (
            candidates.map((track) => {
              const alreadyIn = existingSet.has(track.id);
              const isPicked = picked.has(track.id);
              return (
                <button
                  key={track.id}
                  type="button"
                  disabled={alreadyIn}
                  onClick={() => toggle(track.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    alreadyIn
                      ? 'cursor-default opacity-55'
                      : isPicked
                      ? 'bg-[var(--bg-subtle-hover)]'
                      : 'hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors ${
                      alreadyIn || isPicked
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'bg-[var(--bg-subtle)] text-transparent'
                    }`}
                  >
                    <Check className="h-3 w-3" />
                  </div>
                  <MusgaCoverArt
                    coverDataUrl={track.coverDataUrl}
                    title={track.title}
                    kind={track.kind}
                    sizeClass="h-9 w-9 rounded-lg"
                    iconClass="h-4 w-4"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {track.title}
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-secondary)]">
                      {track.artist ? `${track.artist} · ` : ''}
                      {track.kind === 'sfx' ? 'Efeito' : track.category} ·{' '}
                      <span className="font-mono-num">{formatDuration(track.duration)}</span>
                    </div>
                  </div>
                  {alreadyIn && (
                    <span className="shrink-0 text-[10px] font-medium text-[var(--text-muted)]">
                      Na playlist
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--divider)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
          >
            Fechar
          </button>
          <button
            type="button"
            disabled={saving || picked.size === 0}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar ({picked.size})
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------- 3. Assign Track(s) to Existing or New Playlist ---------- */

interface MusgaAssignToPlaylistModalProps {
  tracks: MusgaTrack[] | null;
  playlists: MusgaPlaylist[];
  allTracks: MusgaTrack[];
  onClose: () => void;
  onAddTracksToPlaylist: (playlistId: string, trackIds: string[]) => Promise<void>;
  onCreateNewWithTracks: (trackIds: string[]) => void;
}

export const MusgaAssignToPlaylistModal: React.FC<MusgaAssignToPlaylistModalProps> = ({
  tracks,
  playlists,
  allTracks,
  onClose,
  onAddTracksToPlaylist,
  onCreateNewWithTracks,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  const trackById = useMemo(
    () => new Map(allTracks.map((t) => [t.id, t])),
    [allTracks]
  );

  if (!tracks || tracks.length === 0) return null;

  const trackIds = tracks.map((t) => t.id);
  const label =
    tracks.length === 1
      ? `"${tracks[0].title}"`
      : `${tracks.length} áudios selecionados`;

  return (
    <div
      className="fixed inset-0 z-[76] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Adicionar à playlist"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82dvh] w-full max-w-sm flex-col overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--divider)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-primary)]">
              <ListPlus className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Adicionar à playlist
              </h3>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                {label}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onCreateNewWithTracks(trackIds);
            }}
            className="flex w-full items-center gap-3 rounded-xl bg-[var(--bg-subtle)] px-3 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)]">
              <Plus className="h-4 w-4" />
            </div>
            <span>Criar nova playlist com {tracks.length === 1 ? 'este áudio' : 'estes áudios'}</span>
          </button>

          {playlists.length === 0 ? (
            <div className="px-3 py-5 text-center text-xs text-[var(--text-muted)]">
              <ListMusic className="mx-auto mb-1.5 h-5 w-5 opacity-60" />
              Você ainda não criou nenhuma playlist.
            </div>
          ) : (
            playlists.map((pl) => {
              const memberSet = new Set(pl.trackIds);
              const allAlreadyIn = trackIds.every((id) => memberSet.has(id));
              const plTracks = pl.trackIds
                .map((id) => trackById.get(id))
                .filter((t): t is MusgaTrack => Boolean(t));
              return (
                <button
                  key={pl.id}
                  type="button"
                  disabled={allAlreadyIn || busyId === pl.id}
                  onClick={async () => {
                    setBusyId(pl.id);
                    try {
                      await onAddTracksToPlaylist(pl.id, trackIds);
                      onClose();
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-55"
                >
                  <MusgaPlaylistCover
                    name={pl.name}
                    coverDataUrl={pl.coverDataUrl}
                    tracks={plTracks}
                    sizeClass="h-9 w-9 rounded-lg"
                    iconClass="h-4 w-4"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {pl.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] font-mono-num">
                      {plTracks.length} {plTracks.length === 1 ? 'áudio' : 'áudios'}
                    </div>
                  </div>
                  {allAlreadyIn && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-[var(--ok)]">
                      <Check className="h-3 w-3" />
                      Já contém
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
