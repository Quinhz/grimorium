import React, { useEffect, useRef, useState } from 'react';
import { Send, Trash2 } from 'lucide-react';
import { MAX_AUDIO_BYTES, estimateDataUrlBytes } from '../utils/msgMediaDb';
import { formatAudioTime } from './AudioMessagePlayer';
import { formatBytes } from '../utils/storageMetrics';

const MAX_RECORD_SECONDS = 180; // 3 minutos

export interface RecordedAudioPayload {
  dataUrl: string;
  duration: number;
}

function pickSupportedAudioMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore
    }
  }
  return undefined;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler áudio.'));
    reader.readAsDataURL(blob);
  });
}

function measureAudioDuration(dataUrl: string): Promise<number | undefined> {
  return new Promise((resolve) => {
    try {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      const done = (val?: number) => {
        audio.src = '';
        resolve(val);
      };
      const timer = window.setTimeout(() => done(undefined), 1500);
      audio.onloadedmetadata = () => {
        window.clearTimeout(timer);
        const d = audio.duration;
        if (Number.isFinite(d) && d > 0 && d < 36000) {
          done(Math.round(d * 10) / 10);
        } else {
          done(undefined);
        }
      };
      audio.onerror = () => {
        window.clearTimeout(timer);
        done(undefined);
      };
      audio.src = dataUrl;
    } catch {
      resolve(undefined);
    }
  });
}

export async function readAudioFileForMsg(file: File): Promise<RecordedAudioPayload> {
  if (!file.type.startsWith('audio/')) {
    throw new Error('Selecione um arquivo de áudio válido.');
  }
  if (file.size > MAX_AUDIO_BYTES) {
    throw new Error(
      `Áudio muito grande (${formatBytes(file.size)}). Limite máximo: 4 MB.`
    );
  }
  const dataUrl = await blobToDataUrl(file);
  if (!dataUrl.startsWith('data:audio/')) {
    throw new Error('Formato de áudio não suportado.');
  }
  const estBytes = estimateDataUrlBytes(dataUrl);
  if (estBytes > MAX_AUDIO_BYTES) {
    throw new Error(`Áudio acima de 4 MB (${formatBytes(estBytes)}).`);
  }
  const duration = (await measureAudioDuration(dataUrl)) ?? 0;
  return { dataUrl, duration };
}

export async function startMicrophoneCapture(): Promise<MediaStream> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  ) {
    throw new Error('Gravação de áudio não suportada neste navegador.');
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    const name = err instanceof DOMException ? err.name : '';
    const msg = err instanceof DOMException ? err.message.toLowerCase() : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      if (msg.includes('system')) {
        throw new Error(
          'Microfone bloqueado pelo sistema. Libere nas configurações de privacidade do dispositivo.'
        );
      }
      throw new Error(
        'Permissão de microfone bloqueada. Libere o acesso no navegador (ou recarregue a página) — você também pode enviar um arquivo de áudio pelo anexo.'
      );
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      throw new Error('Nenhum microfone encontrado neste dispositivo.');
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      throw new Error('Microfone ocupado por outro aplicativo.');
    }
    throw new Error('Não foi possível acessar o microfone.');
  }
}

interface VoiceRecordBarProps {
  initialStream?: MediaStream | null;
  onSend: (payload: RecordedAudioPayload) => void;
  onCancel: () => void;
  onError: (msg: string) => void;
}

export const VoiceRecordBar: React.FC<VoiceRecordBarProps> = ({
  initialStream,
  onSend,
  onCancel,
  onError,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(16).fill(0.25));
  const [finalizing, setFinalizing] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(Date.now());
  const actionRef = useRef<'send' | 'cancel'>('cancel');
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const cleanupMedia = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;

    const start = async () => {
      try {
        const stream = initialStream ?? (await startMicrophoneCapture());
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const mimeType = pickSupportedAudioMime();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 48000 })
          : new MediaRecorder(stream);
        recorderRef.current = recorder;
        chunksRef.current = [];
        startedAtRef.current = Date.now();

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          const action = actionRef.current;
          const elapsed = Math.max(0.4, (Date.now() - startedAtRef.current) / 1000);
          cleanupMedia();

          if (action !== 'send') {
            onCancel();
            return;
          }

          try {
            const finalMime = recorder.mimeType || mimeType || 'audio/webm';
            const rawBlob = new Blob(chunksRef.current, { type: finalMime });
            if (rawBlob.size === 0) {
              onError('Nenhum áudio foi captado.');
              onCancel();
              return;
            }
            if (rawBlob.size > MAX_AUDIO_BYTES) {
              onError(
                `Áudio gravado excedeu 4 MB (${formatBytes(rawBlob.size)}). Grave um trecho mais curto.`
              );
              onCancel();
              return;
            }
            const dataUrl = await blobToDataUrl(rawBlob);
            const normalizedUrl = dataUrl.startsWith('data:audio/')
              ? dataUrl
              : `data:audio/webm;base64,${dataUrl.split(',')[1] || ''}`;
            const probed = await measureAudioDuration(normalizedUrl);
            onSend({
              dataUrl: normalizedUrl,
              duration: probed && probed > 0 ? probed : Math.round(elapsed * 10) / 10,
            });
          } catch {
            onError('Não foi possível processar o áudio gravado.');
            onCancel();
          }
        };

        // Optional Web Audio live meter
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          if (AudioCtx) {
            const actx = new AudioCtx();
            audioCtxRef.current = actx;
            const src = actx.createMediaStreamSource(stream);
            const analyser = actx.createAnalyser();
            analyser.fftSize = 64;
            src.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);
            let lastPush = 0;
            const loop = (now: number) => {
              if (cancelled) return;
              if (now - lastPush >= 85) {
                lastPush = now;
                analyser.getByteFrequencyData(data);
                const avg =
                  data.reduce((sum, v) => sum + v, 0) / Math.max(1, data.length);
                const amp = Math.max(0.18, Math.min(1, avg / 140));
                setLevels((prev) => [...prev.slice(1), amp]);
              }
              rafRef.current = window.requestAnimationFrame(loop);
            };
            rafRef.current = window.requestAnimationFrame(loop);
          }
        } catch {
          // Graceful visual fallback without analyser
        }

        recorder.start(250);
        timerRef.current = window.setInterval(() => {
          const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
          setElapsedSec(secs);
          if (secs >= MAX_RECORD_SECONDS) {
            actionRef.current = 'send';
            setFinalizing(true);
            try {
              recorder.stop();
            } catch {
              cleanupMedia();
              onCancel();
            }
          }
        }, 250);
      } catch (err) {
        cleanupMedia();
        onError(
          err instanceof Error
            ? err.message
            : 'Não foi possível iniciar a gravação de áudio.'
        );
        onCancel();
      }
    };

    void start();

    return () => {
      cancelled = true;
      actionRef.current = 'cancel';
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.onstop = null;
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopAndFinish = (action: 'send' | 'cancel') => {
    if (finalizing) return;
    actionRef.current = action;
    setFinalizing(true);
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
        return;
      } catch {
        // fallback below
      }
    }
    cleanupMedia();
    onCancel();
  };

  return (
    <div className="flex w-full items-center gap-2 rounded-2xl bg-[var(--bg-subtle)] px-2.5 py-1.5">
      <button
        type="button"
        onClick={() => stopAndFinish('cancel')}
        disabled={finalizing}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[var(--danger)] hover:bg-[var(--danger-bg)] disabled:opacity-50 transition-colors"
        title="Cancelar gravação"
        aria-label="Cancelar gravação"
      >
        <Trash2 className="h-4 w-4" />
      </button>

      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[var(--danger)]" />
        <span className="font-mono-num shrink-0 text-xs font-semibold text-[var(--text-primary)]">
          {formatAudioTime(elapsedSec)}
        </span>
        <div className="flex h-5 flex-1 items-center gap-[2px] overflow-hidden">
          {levels.map((lv, i) => (
            <span
              key={i}
              className="block flex-1 rounded-full bg-[var(--text-secondary)]/55 transition-all duration-100"
              style={{ height: `${Math.round(lv * 100)}%` }}
            />
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => stopAndFinish('send')}
        disabled={finalizing}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-45 transition-opacity"
        title="Enviar áudio"
        aria-label="Enviar áudio"
      >
        <Send className="h-4 w-4" />
      </button>
    </div>
  );
};
