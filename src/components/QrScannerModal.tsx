import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Flashlight, ImageUp, RefreshCw, X, ZoomIn } from 'lucide-react';

interface QrScannerModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  onScan: (value: string) => void;
  onClose: () => void;
}

interface DetectedBarcodeLike {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<DetectedBarcodeLike[]>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

type ExtendedTrackCapabilities = MediaTrackCapabilities & {
  torch?: boolean;
  zoom?: { min?: number; max?: number; step?: number };
  focusMode?: string[];
};

async function createNativeQrDetector(): Promise<BarcodeDetectorLike | null> {
  if (typeof window === 'undefined') return null;
  const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    if (typeof Ctor.getSupportedFormats === 'function') {
      const formats = await Ctor.getSupportedFormats();
      if (!formats.includes('qr_code')) return null;
    }
    return new Ctor({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

function boostContrastGrayscale(src: ImageData): Uint8ClampedArray {
  const data = src.data;
  const out = new Uint8ClampedArray(data.length);
  const count = src.width * src.height;
  let minL = 255;
  let maxL = 0;

  // Sample stride to find dynamic range quickly
  const stride = Math.max(1, Math.floor(count / 2500));
  for (let p = 0; p < count; p += stride) {
    const i = p * 4;
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }

  const span = Math.max(24, maxL - minL);
  const threshold = minL + span * 0.48;

  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    // Soft high-contrast stretch toward pure black/white to tame screen glare
    const stretched = ((lum - minL) * 255) / span;
    const val = stretched < 85 ? 0 : stretched > 175 ? 255 : lum < threshold ? 0 : 255;
    out[i] = val;
    out[i + 1] = val;
    out[i + 2] = val;
    out[i + 3] = 255;
  }
  return out;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  title = 'Ler QR Code',
  subtitle = 'Aponte a câmera para o QR Code, tire uma foto ou envie uma imagem.',
  onScan,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const mountedOpenRef = useRef(false);
  const scannedRef = useRef(false);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const passCountRef = useRef(0);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  onScanRef.current = onScan;
  onCloseRef.current = onClose;

  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const [zoomValue, setZoomValue] = useState(1);
  const [usingNative, setUsingNative] = useState(false);

  const stopStream = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    videoTrackRef.current = null;
    setTorchSupported(false);
    setTorchOn(false);
    setZoomRange(null);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const decodeCanvasFrame = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    allowHighContrast: boolean
  ): string | null => {
    // 1) Centered square crop matching viewfinder (higher effective dot density)
    const side = Math.round(Math.min(w, h) * 0.78);
    if (side >= 180 && (side < w - 16 || side < h - 16)) {
      const sx = Math.floor((w - side) / 2);
      const sy = Math.floor((h - side) / 2);
      const center = ctx.getImageData(sx, sy, side, side);
      const decodedCenter = jsQR(center.data, side, side, {
        inversionAttempts: 'attemptBoth',
      });
      if (decodedCenter?.data) return decodedCenter.data.trim();

      if (allowHighContrast) {
        const boosted = boostContrastGrayscale(center);
        const decodedBoosted = jsQR(boosted, side, side, {
          inversionAttempts: 'attemptBoth',
        });
        if (decodedBoosted?.data) return decodedBoosted.data.trim();
      }
    }

    // 2) Full frame fallback
    const full = ctx.getImageData(0, 0, w, h);
    const decodedFull = jsQR(full.data, w, h, {
      inversionAttempts: 'attemptBoth',
    });
    if (decodedFull?.data) return decodedFull.data.trim();

    if (allowHighContrast) {
      const boostedFull = boostContrastGrayscale(full);
      const decodedBoostedFull = jsQR(boostedFull, w, h, {
        inversionAttempts: 'attemptBoth',
      });
      if (decodedBoostedFull?.data) return decodedBoostedFull.data.trim();
    }

    return null;
  };

  const applyTorch = useCallback(async (nextOn: boolean) => {
    const track = videoTrackRef.current;
    if (!track || typeof track.applyConstraints !== 'function') return;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextOn } as unknown as MediaTrackConstraintSet],
      });
      setTorchOn(nextOn);
    } catch {
      // ignore unsupported torch errors
    }
  }, []);

  const applyZoom = useCallback(async (nextZoom: number) => {
    setZoomValue(nextZoom);
    const track = videoTrackRef.current;
    if (!track || typeof track.applyConstraints !== 'function') return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: nextZoom } as unknown as MediaTrackConstraintSet],
      });
    } catch {
      // ignore unsupported zoom errors
    }
  }, []);

  const handleRefocus = useCallback(async () => {
    const track = videoTrackRef.current;
    if (!track || typeof track.applyConstraints !== 'function') return;
    try {
      await track.applyConstraints({
        advanced: [{ focusMode: 'single-shot' } as unknown as MediaTrackConstraintSet],
      });
      window.setTimeout(() => {
        if (!mountedOpenRef.current || videoTrackRef.current !== track) return;
        void track
          .applyConstraints({
            advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet],
          })
          .catch(() => {});
      }, 350);
    } catch {
      // ignore unsupported focusMode
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
    scannedRef.current = false;
    passCountRef.current = 0;
    setCameraError(null);
    setCameraState('starting');

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setCameraState('error');
      setCameraError(
        'A câmera exige HTTPS para funcionar no celular. Use "Tirar foto do QR", "Ler da galeria" ou cole o código abaixo.'
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraState('error');
      setCameraError(
        'Câmera ao vivo indisponível neste navegador/PWA. Use "Tirar foto do QR" ou cole o código abaixo.'
      );
      return;
    }

    try {
      const detector = await createNativeQrDetector();
      detectorRef.current = detector;
      if (mountedOpenRef.current) {
        setUsingNative(Boolean(detector));
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: { ideal: 'environment' } },
              audio: false,
            });
          } catch {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          }
        }
      }

      if (!mountedOpenRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;

      const videoTrack = stream.getVideoTracks()[0] || null;
      videoTrackRef.current = videoTrack;
      if (videoTrack) {
        try {
          const caps =
            typeof videoTrack.getCapabilities === 'function'
              ? (videoTrack.getCapabilities() as ExtendedTrackCapabilities)
              : null;
          if (caps?.torch) {
            setTorchSupported(true);
          }
          if (caps?.zoom && typeof caps.zoom.max === 'number' && caps.zoom.max > (caps.zoom.min ?? 1)) {
            const min = Math.max(1, caps.zoom.min ?? 1);
            const max = Math.min(4, caps.zoom.max);
            const step = caps.zoom.step && caps.zoom.step > 0 ? caps.zoom.step : 0.1;
            setZoomRange({ min, max, step });
            setZoomValue(min);
          }
          if (typeof videoTrack.applyConstraints === 'function') {
            await videoTrack.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet],
            });
          }
        } catch {
          // ignore unsupported capabilities
        }
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        video.muted = true;
        await video.play().catch(() => {});
      }

      setCameraState('active');

      // Non-overlapping adaptive scan loop
      const runScanPass = async () => {
        if (scannedRef.current || !mountedOpenRef.current) return;
        const v = videoRef.current;
        const canvas = canvasRef.current;
        let nextDelay = 95;

        if (v && v.readyState >= 2 && v.videoWidth && v.videoHeight) {
          passCountRef.current += 1;
          let found: string | null = null;

          // 1) Hardware-accelerated native BarcodeDetector first
          if (detectorRef.current) {
            try {
              const results = await detectorRef.current.detect(v);
              const raw = results.find((r) => r.rawValue && r.rawValue.trim())?.rawValue;
              if (raw) found = raw.trim();
            } catch {
              // ignore transient detect errors
            }
          }

          // 2) jsQR fallback (always when no native detector, or every 3rd pass with native to handle glare)
          if (!found && canvas && (!detectorRef.current || passCountRef.current % 3 === 0)) {
            const vw = v.videoWidth;
            const vh = v.videoHeight;
            const scale = Math.min(1, 1280 / Math.max(vw, vh));
            const w = Math.max(1, Math.round(vw * scale));
            const h = Math.max(1, Math.round(vh * scale));
            if (canvas.width !== w) canvas.width = w;
            if (canvas.height !== h) canvas.height = h;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(v, 0, 0, w, h);
              const allowContrast = passCountRef.current % 2 === 0;
              found = decodeCanvasFrame(ctx, w, h, allowContrast);
            }
            nextDelay = detectorRef.current ? 110 : 120;
          }

          if (found && !scannedRef.current && mountedOpenRef.current) {
            scannedRef.current = true;
            stopStream();
            onScanRef.current(found);
            return;
          }
        }

        if (!scannedRef.current && mountedOpenRef.current) {
          scanTimerRef.current = window.setTimeout(() => {
            void runScanPass();
          }, nextDelay);
        }
      };

      scanTimerRef.current = window.setTimeout(() => {
        void runScanPass();
      }, 120);
    } catch (err) {
      if (!mountedOpenRef.current) return;
      setCameraState('error');
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: string }).name || '')
          : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraError(
          'Permissão da câmera bloqueada ou não solicitada no PWA. Toque em "Ativar câmera", libere nas permissões do site ou use "Tirar foto do QR".'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setCameraError(
          'Nenhuma câmera encontrada neste aparelho. Envie uma imagem ou cole o código abaixo.'
        );
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        setCameraError(
          'A câmera está em uso por outro app. Feche o outro app e toque em "Ativar câmera", ou use "Tirar foto do QR".'
        );
      } else {
        setCameraError(
          'Não foi possível abrir a câmera ao vivo. Toque em "Ativar câmera", use "Tirar foto do QR" ou cole o código abaixo.'
        );
      }
    }
  }, [stopStream]);

  useEffect(() => {
    if (!open) {
      mountedOpenRef.current = false;
      stopStream();
      return;
    }
    mountedOpenRef.current = true;
    scannedRef.current = false;
    setImageError(null);
    setManualCode('');

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);

    void startCamera();

    return () => {
      mountedOpenRef.current = false;
      window.removeEventListener('keydown', onKey);
      stopStream();
    };
  }, [open, startCamera, stopStream]);

  const handleDecodeImageFile = (file: File) => {
    setImageError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const detector = detectorRef.current || (await createNativeQrDetector());
        if (detector) {
          try {
            const results = await detector.detect(img);
            const raw = results.find((r) => r.rawValue && r.rawValue.trim())?.rawValue;
            if (raw) {
              onScan(raw.trim());
              return;
            }
          } catch {
            // fall through to jsQR
          }
        }

        const trySizes = [Math.min(1800, Math.max(img.width, img.height)), 1280, 900, 640];
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setImageError('Não foi possível ler a imagem.');
          return;
        }
        ctx.imageSmoothingEnabled = false;
        for (const maxSide of trySizes) {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(img, 0, 0, w, h);
          const found = decodeCanvasFrame(ctx, w, h, true);
          if (found) {
            onScan(found);
            return;
          }
        }
        setImageError('Nenhum QR Code reconhecido nessa foto/imagem.');
      };
      img.onerror = () => setImageError('Arquivo de imagem inválido.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            aria-label="Fechar leitor"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          onClick={() => {
            if (cameraState === 'active') void handleRefocus();
          }}
          className={`relative aspect-square w-full overflow-hidden rounded-xl bg-black ${
            cameraState === 'error' ? 'hidden' : 'cursor-crosshair'
          }`}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={() => {
              void videoRef.current?.play().catch(() => {});
            }}
            onCanPlay={() => {
              void videoRef.current?.play().catch(() => {});
            }}
            className="h-full w-full object-cover"
          />

          {/* Crisp corner guides */}
          <div className="pointer-events-none absolute inset-[14%]">
            <span className="absolute top-0 left-0 h-7 w-7 rounded-tl-xl border-t-[3px] border-l-[3px] border-white/95" />
            <span className="absolute top-0 right-0 h-7 w-7 rounded-tr-xl border-t-[3px] border-r-[3px] border-white/95" />
            <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-xl border-b-[3px] border-l-[3px] border-white/95" />
            <span className="absolute bottom-0 right-0 h-7 w-7 rounded-br-xl border-b-[3px] border-r-[3px] border-white/95" />
          </div>

          {torchSupported && cameraState === 'active' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void applyTorch(!torchOn);
              }}
              className={`absolute top-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                torchOn
                  ? 'bg-amber-400 text-black'
                  : 'bg-black/60 text-white hover:bg-black/80'
              }`}
              aria-label={torchOn ? 'Desligar lanterna' : 'Ligar lanterna'}
              title={torchOn ? 'Desligar lanterna' : 'Ligar lanterna'}
            >
              <Flashlight className="h-4 w-4" />
            </button>
          )}

          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-black/70 px-2.5 py-1 text-[11px] text-white">
            {cameraState === 'starting'
              ? 'Abrindo câmera...'
              : usingNative
              ? 'Toque para focar · leitura rápida'
              : 'Toque para focar · procurando QR'}
          </div>
        </div>

        {zoomRange && cameraState === 'active' && (
          <div className="flex items-center gap-2.5 px-1">
            <ZoomIn className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            <input
              type="range"
              min={zoomRange.min}
              max={zoomRange.max}
              step={zoomRange.step}
              value={zoomValue}
              onChange={(e) => void applyZoom(Number(e.target.value))}
              className="h-1.5 flex-1 accent-[var(--accent)]"
              aria-label="Zoom da câmera"
            />
            <span className="font-mono-num w-9 text-right text-[11px] text-[var(--text-secondary)]">
              {zoomValue.toFixed(1)}×
            </span>
          </div>
        )}

        {cameraState === 'error' && (
          <div className="flex flex-col items-center justify-center rounded-xl bg-[var(--bg-subtle)] px-5 py-6 text-center space-y-3">
            <Camera className="h-6 w-6 text-[var(--text-muted)]" />
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {cameraError}
            </p>
            <button
              type="button"
              onClick={() => void startCamera()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Ativar câmera
            </button>
          </div>
        )}

        <canvas ref={canvasRef} className="hidden" />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => captureInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
          >
            <Camera className="h-3.5 w-3.5" />
            Tirar foto do QR
          </button>
          <input
            ref={captureInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleDecodeImageFile(f);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
          >
            <ImageUp className="h-3.5 w-3.5" />
            Ler da galeria
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleDecodeImageFile(f);
              e.target.value = '';
            }}
          />
          {imageError && (
            <span className="w-full text-[11px] text-[var(--danger)]">{imageError}</span>
          )}
        </div>

        <div className="border-t border-[var(--divider)] pt-3">
          <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
            Ou cole o código manualmente
          </label>
          <div className="mt-1.5 flex flex-wrap gap-2 sm:flex-nowrap">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="YK3:... / YK2:... / MK-..."
              className="font-mono-num min-w-[140px] flex-1 rounded-lg px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={!manualCode.trim()}
              onClick={() => onScan(manualCode.trim())}
              className="shrink-0 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40"
            >
              Usar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
