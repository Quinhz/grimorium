import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Maximize2, RefreshCw, X } from 'lucide-react';

interface QrCodeBoxProps {
  value: string;
  size?: number;
  allowZoom?: boolean;
  /** Optional callback to regenerate the underlying invite/code when reloading the QR. */
  onReload?: () => void;
  reloadLabel?: string;
  /** Show reload button under the QR code (defaults to true). */
  showReload?: boolean;
}

export const QrCodeBox: React.FC<QrCodeBoxProps> = ({
  value,
  size = 192,
  allowZoom = true,
  onReload,
  reloadLabel = 'Recarregar QR',
  showReload = true,
}) => {
  const [dataUri, setDataUri] = useState<string>('');
  const [zoomDataUri, setZoomDataUri] = useState<string>('');
  const [renderFailed, setRenderFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const canvasFallbackRef = useRef<HTMLCanvasElement | null>(null);
  const useCanvasFallback = renderFailed && Boolean(value);

  const generateQr = useCallback(async (text: string, targetPx: number): Promise<string> => {
    const ecLevel = text.length > 160 ? 'L' : 'M';
    const width = Math.max(targetPx * 2, 320);
    return QRCode.toDataURL(text, {
      width,
      margin: 4,
      errorCorrectionLevel: ecLevel,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!value) {
      setDataUri('');
      setRenderFailed(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setRenderFailed(false);
    generateQr(value, size)
      .then((url) => {
        if (cancelled) return;
        setDataUri(url);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setDataUri('');
        setRenderFailed(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [value, size, reloadNonce, generateQr]);

  // Canvas fallback if dataURL rendering fails on a specific browser/WebView
  useEffect(() => {
    if (!useCanvasFallback || !canvasFallbackRef.current || !value) return;
    const ecLevel = value.length > 160 ? 'L' : 'M';
    void QRCode.toCanvas(canvasFallbackRef.current, value, {
      width: Math.max(size, 256),
      margin: 4,
      errorCorrectionLevel: ecLevel,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    }).catch(() => {});
  }, [useCanvasFallback, value, size, reloadNonce]);

  useEffect(() => {
    if (!zoomOpen || !value) {
      setZoomDataUri('');
      return;
    }
    let cancelled = false;
    generateQr(value, 380)
      .then((url) => {
        if (!cancelled) setZoomDataUri(url);
      })
      .catch(() => {
        if (!cancelled) setZoomDataUri('');
      });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [zoomOpen, value, reloadNonce, generateQr]);

  const handleReload = () => {
    setReloading(true);
    setRenderFailed(false);
    setDataUri('');
    setReloadNonce((n) => n + 1);
    onReload?.();
    window.setTimeout(() => setReloading(false), 450);
  };

  if (!value) return null;

  return (
    <>
      <div className="relative inline-flex max-w-full flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (allowZoom && (dataUri || useCanvasFallback)) setZoomOpen(true);
          }}
          disabled={!allowZoom}
          className={`group relative inline-flex aspect-square max-w-full items-center justify-center overflow-hidden rounded-2xl bg-white p-2 shadow-sm ${
            allowZoom ? 'cursor-zoom-in transition-transform active:scale-[0.99]' : 'cursor-default'
          }`}
          style={{ width: size + 16 }}
          aria-label="QR Code de conexão (clique para ampliar)"
          title={allowZoom ? 'Toque para ampliar o QR Code' : undefined}
        >
          {dataUri ? (
            <img
              src={dataUri}
              alt="QR Code de conexão"
              draggable={false}
              onError={() => {
                setDataUri('');
                setRenderFailed(true);
              }}
              className="block h-full w-full select-none object-contain [image-rendering:pixelated]"
            />
          ) : useCanvasFallback ? (
            <canvas
              ref={canvasFallbackRef}
              className="block h-full w-full select-none object-contain [image-rendering:pixelated]"
              aria-label="QR Code de conexão"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#555]">
              <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} />
              <span className="text-[10px] font-medium">
                {loading ? 'Gerando QR...' : 'Falha ao gerar QR'}
              </span>
            </div>
          )}

          {allowZoom && (dataUri || useCanvasFallback) && (
            <span className="pointer-events-none absolute right-2 bottom-2 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-black/75 text-white opacity-85 transition-opacity group-hover:opacity-100">
              <Maximize2 className="h-3 w-3" />
            </span>
          )}
        </button>

        {showReload && (
          <button
            type="button"
            onClick={handleReload}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            title={onReload ? 'Gerar novamente este QR Code e atualizar o convite' : 'Recarregar imagem do QR Code'}
          >
            <RefreshCw className={`h-3 w-3 ${reloading ? 'animate-spin' : ''}`} />
            {reloadLabel}
          </button>
        )}
      </div>

      {zoomOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setZoomOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4 text-center">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                QR Code ampliado
              </span>
              <div className="flex items-center gap-1.5">
                {showReload && (
                  <button
                    type="button"
                    onClick={handleReload}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    aria-label="Recarregar QR Code"
                  >
                    <RefreshCw className={`h-3 w-3 ${reloading ? 'animate-spin' : ''}`} />
                    Recarregar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setZoomOpen(false)}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  aria-label="Fechar ampliação"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="mx-auto flex aspect-square w-full max-w-[min(84vw,420px)] items-center justify-center rounded-2xl bg-white p-4 shadow-sm">
              {zoomDataUri ? (
                <img
                  src={zoomDataUri}
                  alt="QR Code ampliado"
                  draggable={false}
                  className="block h-full w-full select-none object-contain [image-rendering:pixelated]"
                />
              ) : (
                <RefreshCw className="h-6 w-6 animate-spin text-[#555]" />
              )}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Aumente o brilho desta tela e evite reflexos diretos ao apontar a câmera.
            </p>
          </div>
        </div>
      )}
    </>
  );
};
