import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { isIdbMediaRef } from '../utils/msgMediaDb';

let activeGlobalAudio: HTMLAudioElement | null = null;
let activeGlobalPauseCb: (() => void) | null = null;

const SPEEDS = [1, 1.5, 2] as const;

export function formatAudioTime(seconds?: number): string {
  if (!Number.isFinite(seconds) || !seconds || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function buildWaveformBars(seedStr: string, count = 26): number[] {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    h ^= (h << 13) >>> 0;
    h ^= h >>> 17;
    h ^= (h << 5) >>> 0;
    const norm = ((h >>> 0) % 100) / 100;
    // Slight natural speech envelope (lower on edges, richer in middle)
    const env = 0.45 + 0.55 * Math.sin(((i + 0.5) / count) * Math.PI);
    bars.push(Math.max(0.22, Math.min(1, (0.28 + norm * 0.72) * env)));
  }
  return bars;
}

interface AudioMessagePlayerProps {
  id: string;
  src: string;
  duration?: number;
  inverted?: boolean;
  disableInteract?: boolean;
}

export const AudioMessagePlayer: React.FC<AudioMessagePlayerProps> = ({
  id,
  src,
  duration: initialDuration,
  inverted = false,
  disableInteract = false,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    initialDuration && initialDuration > 0 ? initialDuration : 0
  );
  const [speedIdx, setSpeedIdx] = useState(0);
  const [loadError, setLoadError] = useState(false);

  const isLoadingMedia = isIdbMediaRef(src);
  const bars = useMemo(() => buildWaveformBars(id || 'audio', 26), [id]);

  useEffect(() => {
    if (initialDuration && initialDuration > 0) {
      setDuration(initialDuration);
    }
  }, [initialDuration]);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setLoadError(false);
  }, [src]);

  useEffect(() => {
    return () => {
      const el = audioRef.current;
      if (el) {
        el.pause();
        if (activeGlobalAudio === el) {
          activeGlobalAudio = null;
          activeGlobalPauseCb = null;
        }
      }
    };
  }, []);

  if (isLoadingMedia) {
    return (
      <div
        className={`flex w-full min-w-[172px] max-w-[272px] items-center gap-2.5 rounded-xl px-2 py-1.5 text-[11px] opacity-80 sm:min-w-[196px] ${
          inverted ? 'bg-current/10 text-current' : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
        }`}
      >
        <div
          className={`h-8 w-8 shrink-0 rounded-full ${
            inverted ? 'bg-current/20' : 'bg-[var(--bg-subtle-hover)]'
          }`}
        />
        <span>Carregando áudio…</span>
      </div>
    );
  }

  const effectiveDuration =
    duration > 0 && Number.isFinite(duration)
      ? duration
      : initialDuration && initialDuration > 0
      ? initialDuration
      : 0;
  const progress =
    effectiveDuration > 0
      ? Math.max(0, Math.min(1, currentTime / effectiveDuration))
      : 0;
  const rate = SPEEDS[speedIdx];

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = audioRef.current;
    if (!el || loadError) return;

    if (playing) {
      el.pause();
      setPlaying(false);
      if (activeGlobalAudio === el) {
        activeGlobalAudio = null;
        activeGlobalPauseCb = null;
      }
      return;
    }

    if (activeGlobalAudio && activeGlobalAudio !== el) {
      try {
        activeGlobalAudio.pause();
      } catch {
        // ignore
      }
      activeGlobalPauseCb?.();
    }

    try {
      el.playbackRate = rate;
      await el.play();
      activeGlobalAudio = el;
      activeGlobalPauseCb = () => setPlaying(false);
      setPlaying(true);
    } catch {
      setPlaying(false);
      setLoadError(true);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = audioRef.current;
    if (!el || !effectiveDuration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetTime = ratio * effectiveDuration;
    el.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const cycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEEDS[nextIdx];
    }
  };

  return (
    <div
      className={`flex w-full min-w-[180px] max-w-[272px] items-center gap-2.5 py-0.5 sm:min-w-[216px] ${
        disableInteract ? 'pointer-events-none' : ''
      }`}
      onClick={(e) => {
        if (!disableInteract) e.stopPropagation();
      }}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0 && d < 36000) {
            setDuration(d);
          }
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
          if (activeGlobalAudio === audioRef.current) {
            activeGlobalAudio = null;
            activeGlobalPauseCb = null;
          }
        }}
        onError={() => {
          setPlaying(false);
          setLoadError(true);
        }}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-opacity hover:opacity-85 ${
          inverted
            ? 'bg-current/20 text-current'
            : 'bg-[var(--accent)] text-[var(--accent-fg)]'
        }`}
      >
        {playing ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="h-4 w-4 translate-x-[1px] fill-current" />
        )}
      </button>

      <div className="min-w-0 flex-1 space-y-1">
        <div
          role="slider"
          aria-label="Progresso do áudio"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={disableInteract ? -1 : 0}
          onClick={handleSeek}
          className="flex h-6 cursor-pointer items-center gap-[2px]"
        >
          {bars.map((amp, i) => {
            const filled = i / bars.length <= progress && (progress > 0 || playing);
            return (
              <span
                key={i}
                className={`block flex-1 rounded-full transition-colors ${
                  filled
                    ? inverted
                      ? 'bg-current opacity-95'
                      : 'bg-[var(--accent)]'
                    : inverted
                    ? 'bg-current opacity-30'
                    : 'bg-[var(--text-muted)]/45'
                }`}
                style={{ height: `${Math.round(amp * 100)}%` }}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-mono-num opacity-75">
            {loadError
              ? 'Áudio indisponível'
              : playing || currentTime > 0
              ? `${formatAudioTime(currentTime)} / ${formatAudioTime(effectiveDuration)}`
              : formatAudioTime(effectiveDuration)}
          </span>
          {!loadError && (
            <button
              type="button"
              onClick={cycleSpeed}
              className={`font-mono-num rounded px-1 py-0.5 text-[10px] font-semibold transition-opacity hover:opacity-100 ${
                inverted
                  ? 'bg-current/15 opacity-85'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] opacity-90'
              }`}
              aria-label="Alterar velocidade de reprodução"
            >
              {rate}×
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
