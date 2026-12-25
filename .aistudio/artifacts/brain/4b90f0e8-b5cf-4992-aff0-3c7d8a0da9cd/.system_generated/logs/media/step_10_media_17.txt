import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Maximize2,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { booksDBGet } from '../utils/storage';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfReaderProps {
  bookId: string | null;
  embedded?: boolean;
  canSplit?: boolean;
  hasActiveCharacter?: boolean;
  onBack: () => void;
  onToggleSplit?: () => void;
  onError?: (msg: string) => void;
}

export const PdfReader: React.FC<PdfReaderProps> = ({
  bookId,
  embedded = false,
  canSplit = false,
  hasActiveCharacter = false,
  onBack,
  onToggleSplit,
  onError,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const renderTokenRef = useRef(0);
  const scaleRef = useRef<number | null>(null);
  const fitRef = useRef(true);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const onBackRef = useRef(onBack);
  const onErrorRef = useRef(onError);
  onBackRef.current = onBack;
  onErrorRef.current = onError;

  const [bookName, setBookName] = useState('');
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [loading, setLoading] = useState(true);

  const renderPage = useCallback(async (targetPage: number) => {
    const pdf = pdfDocRef.current;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !container || !canvas) return;

    const myToken = ++renderTokenRef.current;
    const page = await pdf.getPage(targetPage);
    if (myToken !== renderTokenRef.current) return;

    let scale: number;
    if (fitRef.current || scaleRef.current === null) {
      const base = page.getViewport({ scale: 1 });
      const cw = Math.max(120, container.clientWidth - 24);
      const ch = Math.max(120, container.clientHeight - 24);
      scale = Math.min(cw / base.width, ch / base.height);
      scaleRef.current = scale;
    } else {
      scale = scaleRef.current;
    }

    const dpr = window.devicePixelRatio || 1;
    const viewport = page.getViewport({ scale });

    const off = document.createElement('canvas');
    off.width = Math.round(viewport.width * dpr);
    off.height = Math.round(viewport.height * dpr);
    const offCtx = off.getContext('2d');
    if (!offCtx) return;
    offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    try {
      await page.render({ canvas: off, canvasContext: offCtx, viewport }).promise;
    } catch {
      return;
    }
    if (myToken !== renderTokenRef.current) return;

    canvas.width = off.width;
    canvas.height = off.height;
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.drawImage(off, 0, 0);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    setLoading(true);
    setNumPages(0);
    setPageNum(1);
    fitRef.current = true;
    scaleRef.current = null;

    if (pdfDocRef.current) {
      try {
        pdfDocRef.current.cleanup();
      } catch {
        // ignore
      }
      pdfDocRef.current = null;
    }

    if (!bookId) {
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const book = await booksDBGet(bookId);
        if (cancelled) return;
        if (!book) {
          onErrorRef.current?.('Livro não encontrado.');
          onBackRef.current();
          return;
        }
        const buf = await book.blob.arrayBuffer();
        if (cancelled) return;
        activeTask = pdfjsLib.getDocument({ data: buf });
        const doc = await activeTask.promise;
        if (cancelled) {
          try {
            await activeTask.destroy();
          } catch {
            // ignore
          }
          return;
        }
        pdfDocRef.current = doc;
        setBookName(book.name || 'Livro');
        setNumPages(doc.numPages);
        setPageNum(1);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Erro desconhecido';
        onErrorRef.current?.(`Erro ao abrir PDF: ${msg}`);
        onBackRef.current();
      }
    })();

    return () => {
      cancelled = true;
      if (activeTask) {
        activeTask.destroy().catch(() => {});
      }
      if (pdfDocRef.current) {
        try {
          pdfDocRef.current.cleanup();
        } catch {
          // ignore
        }
        pdfDocRef.current = null;
      }
    };
  }, [bookId]);

  useEffect(() => {
    if (loading || !pdfDocRef.current || numPages === 0) return;
    const raf = requestAnimationFrame(() => {
      renderPage(pageNum).catch(() => {});
    });
    return () => cancelAnimationFrame(raf);
  }, [loading, numPages, pageNum, renderPage]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new ResizeObserver(() => {
      if (!fitRef.current || !pdfDocRef.current) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (fitRef.current && pdfDocRef.current) {
          renderPage(pageNum).catch(() => {});
        }
      }, 150);
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [pageNum, renderPage]);

  const goTo = useCallback(
    (delta: number) => {
      setPageNum((prev) => {
        const next = prev + delta;
        if (next < 1 || next > numPages) return prev;
        if (containerRef.current) {
          containerRef.current.scrollTop = 0;
          containerRef.current.scrollLeft = 0;
        }
        return next;
      });
    },
    [numPages]
  );

  useEffect(() => {
    if (embedded || loading || numPages === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [embedded, loading, numPages, goTo]);

  const handleZoom = (factor: number) => {
    if (!pdfDocRef.current) return;
    fitRef.current = false;
    scaleRef.current = Math.max(0.15, Math.min(5, (scaleRef.current || 1) * factor));
    renderPage(pageNum).catch(() => {});
  };

  const handleFit = () => {
    if (!pdfDocRef.current) return;
    fitRef.current = true;
    scaleRef.current = null;
    renderPage(pageNum).catch(() => {});
  };

  return (
    <div
      className={
        embedded
          ? 'relative flex h-full w-full flex-col bg-[var(--bg-canvas)]'
          : 'fixed inset-0 z-40 flex flex-col bg-[var(--bg-canvas)]'
      }
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--divider)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap shrink-0"
          >
            {embedded ? <X className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
            <span>{embedded ? 'Fechar' : 'Livros'}</span>
          </button>
          <span
            className="truncate px-1.5 text-xs font-medium text-[var(--text-primary)]"
            title={bookName}
          >
            {bookName || 'Carregando...'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={pageNum <= 1 || loading}
            onClick={() => goTo(-1)}
            className="rounded-lg p-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 transition-colors"
            aria-label="Página anterior"
            title="Página anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-mono-num min-w-[64px] text-center text-xs text-[var(--text-secondary)]">
            {numPages > 0 ? `${pageNum} / ${numPages}` : '— / —'}
          </span>
          <button
            type="button"
            disabled={pageNum >= numPages || loading}
            onClick={() => goTo(1)}
            className="rounded-lg p-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 transition-colors"
            aria-label="Próxima página"
            title="Próxima página"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <div className="mx-1 h-4 w-px bg-[var(--divider)]" />

          <button
            type="button"
            disabled={loading}
            onClick={() => handleZoom(0.82)}
            className="rounded-lg p-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 transition-colors"
            aria-label="Diminuir zoom"
            title="Diminuir zoom"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleFit}
            className="rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-30 transition-colors"
            title="Ajustar à tela"
          >
            <span className="hidden sm:inline">Ajustar</span>
            <Maximize2 className="h-3.5 w-3.5 sm:hidden" />
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleZoom(1.22)}
            className="rounded-lg p-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30 transition-colors"
            aria-label="Aumentar zoom"
            title="Aumentar zoom"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          {!embedded && hasActiveCharacter && canSplit && onToggleSplit && (
            <>
              <div className="mx-1 h-4 w-px bg-[var(--divider)]" />
              <button
                type="button"
                onClick={onToggleSplit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                title="Abrir em modo dividido"
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Dividir</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Canvas Container */}
      <div
        ref={containerRef}
        className="relative flex-1 overflow-auto bg-[var(--bg-canvas)]"
        onTouchStart={(e) => {
          if (e.touches.length !== 1) return;
          touchStartRef.current = {
            x: e.touches[0].clientX,
            y: e.touches[0].clientY,
            time: Date.now(),
          };
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          const container = containerRef.current;
          touchStartRef.current = null;
          if (!start || !container || !e.changedTouches.length) return;
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          const dt = Date.now() - start.time;
          if (dt > 500) return;
          if (Math.abs(dx) < 60) return;
          if (Math.abs(dx) < Math.abs(dy) * 1.5) return;
          if (container.scrollWidth > container.clientWidth + 4) return;
          if (dx < 0) goTo(1);
          else goTo(-1);
        }}
      >
        {loading ? (
          <div className="flex h-full items-center justify-center p-6 text-sm text-[var(--text-secondary)]">
            Carregando PDF...
          </div>
        ) : (
          <div className="flex min-h-full min-w-full items-center justify-center p-3">
            <canvas
              ref={canvasRef}
              className="block rounded-sm bg-white shadow-md"
            />
          </div>
        )}

        {!embedded && !loading && numPages > 1 && (
          <>
            <button
              type="button"
              disabled={pageNum <= 1}
              onClick={() => goTo(-1)}
              aria-label="Página anterior"
              className="fixed left-3 top-1/2 hidden -translate-y-1/2 rounded-xl bg-[var(--bg-surface)]/85 p-3 text-[var(--text-primary)] shadow-md backdrop-blur-sm transition-opacity hover:bg-[var(--bg-surface)] disabled:pointer-events-none disabled:opacity-20 md:flex"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={pageNum >= numPages}
              onClick={() => goTo(1)}
              aria-label="Próxima página"
              className="fixed right-3 top-1/2 hidden -translate-y-1/2 rounded-xl bg-[var(--bg-surface)]/85 p-3 text-[var(--text-primary)] shadow-md backdrop-blur-sm transition-opacity hover:bg-[var(--bg-surface)] disabled:pointer-events-none disabled:opacity-20 md:flex"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
