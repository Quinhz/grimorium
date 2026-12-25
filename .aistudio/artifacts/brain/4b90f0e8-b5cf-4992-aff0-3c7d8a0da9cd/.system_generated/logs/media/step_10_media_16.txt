import React, { useEffect, useState } from 'react';
import { Disc3, Music2, Zap } from 'lucide-react';
import type { MusgaTrackKind } from '../types';

interface MusgaCoverArtProps {
  coverDataUrl?: string;
  title: string;
  kind?: MusgaTrackKind;
  playing?: boolean;
  sizeClass?: string;
  iconClass?: string;
}

export const MusgaCoverArt: React.FC<MusgaCoverArtProps> = ({
  coverDataUrl,
  title,
  kind = 'music',
  playing = false,
  sizeClass = 'h-12 w-12',
  iconClass = 'h-5 w-5',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [coverDataUrl]);

  if (coverDataUrl && !imgError) {
    return (
      <div
        className={`relative overflow-hidden bg-[var(--bg-subtle)] shrink-0 ${sizeClass}`}
      >
        <img
          src={coverDataUrl}
          alt={`Capa de ${title}`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-[var(--bg-subtle)] text-[var(--text-secondary)] shrink-0 ${sizeClass}`}
      aria-label={`Sem capa para ${title}`}
    >
      {kind === 'sfx' ? (
        <Zap className={iconClass} />
      ) : playing ? (
        <Disc3 className={`${iconClass} animate-spin`} style={{ animationDuration: '5s' }} />
      ) : (
        <Music2 className={iconClass} />
      )}
    </div>
  );
};
