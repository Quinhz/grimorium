import React, { useEffect, useState } from 'react';
import { Download, Minus, Plus, Share2, X } from 'lucide-react';

export interface ViewingImage {
  src: string;
  title?: string;
  subtitle?: string;
}

interface ImageViewerModalProps {
  image: ViewingImage | null;
  onClose: () => void;
  onShareInApp?: (image: ViewingImage) => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

export const ImageViewerModal: React.FC<ImageViewerModalProps> = ({
  image,
  onClose,
  onShareInApp,
}) => {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
  }, [image?.src]);

  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
      } else if (e.key === '-') {
        setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
      } else if (e.key === '0') {
        setZoom(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [image, onClose]);

  if (!image) return null;

  const handleDownload = () => {
    try {
      const link = document.createElement('a');
      link.href = image.src;
      const safeName = (image.title || 'imagem-msg')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      const isGif =
        image.src.startsWith('data:image/gif') ||
        /\.gif(\?|$)/i.test(image.src);
      link.download = `${safeName || (isGif ? 'gif-msg' : 'imagem-msg')}.${isGif ? 'gif' : 'jpg'}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      // ignore download errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-black/90 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Visualizar imagem"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top Toolbar */}
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 text-white/90">
        <div className="min-w-0">
          <div className="flex items-center gap-2 truncate text-sm font-medium">
            <span className="truncate">{image.title || 'Imagem'}</span>
            {image.src.startsWith('data:image/gif') && (
              <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-white/90">
                GIF
              </span>
            )}
          </div>
          {image.subtitle && (
            <div className="truncate font-mono-num text-[11px] text-white/60">
              {image.subtitle}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))
            }
            disabled={zoom <= MIN_ZOOM}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 disabled:opacity-35 transition-colors"
            aria-label="Diminuir zoom"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="font-mono-num h-8 min-w-[52px] rounded-lg px-2 text-xs text-white/85 hover:bg-white/10 transition-colors"
            title="Redefinir zoom"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))
            }
            disabled={zoom >= MAX_ZOOM}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 disabled:opacity-35 transition-colors"
            aria-label="Aumentar zoom"
          >
            <Plus className="h-4 w-4" />
          </button>
          {onShareInApp && (
            <button
              type="button"
              onClick={() => onShareInApp(image)}
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25 transition-colors shrink-0"
              aria-label="Compartilhar"
              title="Compartilhar"
            >
              <Share2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors"
            aria-label="Baixar imagem"
            title="Baixar imagem"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors"
            aria-label="Fechar visualizador"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Image Canvas */}
      <div
        className="flex flex-1 items-center justify-center overflow-auto p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        onWheel={(e) => {
          if (!e.ctrlKey && Math.abs(e.deltaY) < 4) return;
          e.preventDefault();
          setZoom((z) => {
            const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
            return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((z + delta).toFixed(2))));
          });
        }}
      >
        <img
          src={image.src}
          alt={image.title || 'Imagem ampliada'}
          onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'center center',
          }}
          className={`max-h-[82dvh] max-w-[92vw] rounded-lg object-contain shadow-2xl transition-transform duration-150 select-none ${
            zoom > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in'
          }`}
          draggable={false}
        />
      </div>
    </div>
  );
};
