import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface CropModalProps {
  file: File | null;
  onCancel: () => void;
  onConfirm: (dataUrl: string) => void;
  onError: (msg: string) => void;
}

export const CropModal: React.FC<CropModalProps> = ({
  file,
  onCancel,
  onConfirm,
  onError,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [cropSize, setCropSize] = useState(140);
  const [minSlider, setMinSlider] = useState(40);
  const [maxSlider, setMaxSlider] = useState(200);
  const [cropPos, setCropPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const dragState = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  useEffect(() => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        imgRef.current = img;
        const maxW = Math.min(480, window.innerWidth - 72);
        const maxH = Math.min(360, window.innerHeight - 240);
        let dispW = img.width;
        let dispH = img.height;
        if (dispW > maxW || dispH > maxH) {
          const r = Math.min(maxW / dispW, maxH / dispH);
          dispW = Math.round(dispW * r);
          dispH = Math.round(dispH * r);
        }
        const minDisp = Math.min(dispW, dispH);
        const sMin = Math.max(24, Math.round(minDisp * 0.25));
        const sMax = Math.max(sMin + 10, Math.round(minDisp));
        const initSize = Math.round(minDisp * 0.72);
        setStageSize({ w: dispW, h: dispH });
        setMinSlider(sMin);
        setMaxSlider(sMax);
        setCropSize(initSize);
        setCropPos({
          x: Math.round((dispW - initSize) / 2),
          y: Math.round((dispH - initSize) / 2),
        });
      };
      img.onerror = () => {
        onError('Arquivo de imagem inválido.');
        onCancel();
      };
      img.src = String(reader.result);
    };
    reader.onerror = () => {
      onError('Erro ao ler o arquivo.');
      onCancel();
    };
    reader.readAsDataURL(file);
  }, [file, onCancel, onError]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || stageSize.w === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, stageSize.w, stageSize.h);
    ctx.drawImage(img, 0, 0, stageSize.w, stageSize.h);
  }, [stageSize]);

  useEffect(() => {
    if (!file) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [file, onCancel]);

  if (!file || stageSize.w === 0) return null;

  const clampPos = (x: number, y: number, size: number) => ({
    x: Math.max(0, Math.min(x, stageSize.w - size)),
    y: Math.max(0, Math.min(y, stageSize.h - size)),
  });

  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img) return;
    const scale = img.width / stageSize.w;
    const sx = Math.round(cropPos.x * scale);
    const sy = Math.round(cropPos.y * scale);
    const sSize = Math.round(cropSize * scale);
    const outSize = Math.min(400, sSize);
    const out = document.createElement('canvas');
    out.width = outSize;
    out.height = outSize;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, sx, sy, sSize, sSize, 0, 0, outSize, outSize);
    try {
      const dataUrl = out.toDataURL('image/jpeg', 0.85);
      onConfirm(dataUrl);
    } catch {
      onError('Erro ao gerar a imagem recortada.');
      onCancel();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Recortar imagem"
    >
      <div className="w-full max-w-lg rounded-xl bg-[var(--bg-surface)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Recortar imagem
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Arraste o quadrado para enquadrar e ajuste o tamanho abaixo.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex justify-center">
          <div
            className="relative overflow-hidden rounded-lg bg-zinc-900 select-none"
            style={{ width: stageSize.w, height: stageSize.h }}
          >
            <canvas
              ref={canvasRef}
              width={stageSize.w}
              height={stageSize.h}
              className="block"
            />
            <div
              className="absolute cursor-move touch-none box-border border border-white/80"
              style={{
                left: cropPos.x,
                top: cropPos.y,
                width: cropSize,
                height: cropSize,
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)',
              }}
              onPointerDown={(e) => {
                e.preventDefault();
                dragState.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  originX: cropPos.x,
                  originY: cropPos.y,
                };
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }}
              onPointerMove={(e) => {
                if (!dragState.current.active) return;
                const nx = dragState.current.originX + (e.clientX - dragState.current.startX);
                const ny = dragState.current.originY + (e.clientY - dragState.current.startY);
                setCropPos(clampPos(nx, ny, cropSize));
              }}
              onPointerUp={(e) => {
                dragState.current.active = false;
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }}
              onPointerCancel={() => {
                dragState.current.active = false;
              }}
            />
          </div>
        </div>

        <div className="mt-5">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <label htmlFor="crop-size-range">Tamanho da área</label>
            <span className="font-mono-num">{cropSize}px</span>
          </div>
          <input
            id="crop-size-range"
            type="range"
            min={minSlider}
            max={maxSlider}
            value={cropSize}
            onChange={(e) => {
              const nextSize = Number(e.target.value);
              setCropSize(nextSize);
              setCropPos((prev) => clampPos(prev.x, prev.y, nextSize));
            }}
            className="mt-2 w-full accent-[var(--accent)]"
          />
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            Aplicar recorte
          </button>
        </div>
      </div>
    </div>
  );
};
