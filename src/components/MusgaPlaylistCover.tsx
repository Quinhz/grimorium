import React, { useEffect, useMemo, useState } from 'react';
import { ListMusic, Music2 } from 'lucide-react';
import type { MusgaTrack } from '../types';

interface MusgaPlaylistCoverProps {
  name: string;
  coverDataUrl?: string;
  tracks: MusgaTrack[];
  sizeClass?: string;
  iconClass?: string;
}

export const MusgaPlaylistCover: React.FC<MusgaPlaylistCoverProps> = ({
  name,
  coverDataUrl,
  tracks,
  sizeClass = 'h-12 w-12 rounded-lg',
  iconClass = 'h-5 w-5',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [coverDataUrl]);

  const collageCovers = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const t of tracks) {
      if (t.coverDataUrl && !seen.has(t.coverDataUrl)) {
        seen.add(t.coverDataUrl);
        out.push(t.coverDataUrl);
        if (out.length === 4) break;
      }
    }
    return out;
  }, [tracks]);

  if (coverDataUrl && !imgError) {
    return (
      <div className={`relative shrink-0 overflow-hidden bg-[var(--bg-subtle)] ${sizeClass}`}>
        <img
          src={coverDataUrl}
          alt={`Capa da playlist ${name}`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  if (collageCovers.length >= 2) {
    const slots = [0, 1, 2, 3].map((idx) => collageCovers[idx] || null);
    return (
      <div
        className={`relative grid shrink-0 grid-cols-2 grid-rows-2 gap-[1px] overflow-hidden bg-[var(--divider)] ${sizeClass}`}
        aria-label={`Playlist ${name}`}
      >
        {slots.map((src, idx) =>
          src ? (
            <img
              key={idx}
              src={src}
              alt=""
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              key={idx}
              className="flex items-center justify-center bg-[var(--bg-subtle)] text-[var(--text-muted)]"
            >
              <Music2 className="h-1/3 w-1/3 opacity-60" />
            </div>
          )
        )}
      </div>
    );
  }

  if (collageCovers.length === 1) {
    return (
      <div className={`relative shrink-0 overflow-hidden bg-[var(--bg-subtle)] ${sizeClass}`}>
        <img
          src={collageCovers[0]}
          alt={`Playlist ${name}`}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-[var(--bg-subtle)] text-[var(--text-secondary)] ${sizeClass}`}
      aria-label={`Playlist ${name}`}
    >
      <ListMusic className={iconClass} />
    </div>
  );
};
