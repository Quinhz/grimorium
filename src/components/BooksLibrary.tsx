import React, { useRef, useState } from 'react';
import { BookOpen, Plus, Search, Trash2 } from 'lucide-react';
import type { BookRecord } from '../types';

interface BooksLibraryProps {
  books: BookRecord[];
  loading: boolean;
  error: string | null;
  onAddBook: (file: File) => void;
  onOpenBook: (id: string) => void;
  onDeleteBook: (book: BookRecord) => void;
}

export const BooksLibrary: React.FC<BooksLibraryProps> = ({
  books,
  loading,
  error,
  onAddBook,
  onOpenBook,
  onDeleteBook,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');

  const filtered = books
    .slice()
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
    .filter((b) => !query.trim() || b.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="mx-auto w-full max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Livros de Referência
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            PDFs armazenados localmente no navegador para leitura offline.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Adicionar PDF
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onAddBook(file);
          }}
        />
      </div>

      {error && (
        <div className="mt-6 rounded-xl bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-8 space-y-2">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-14 animate-pulse rounded-xl bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : books.length === 0 ? (
        <div className="mt-10 rounded-2xl bg-[var(--bg-surface)] px-6 py-12 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
            <BookOpen className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
            Nenhum livro adicionado
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--text-secondary)]">
            Envie o PDF de regras do Grimório do Coração para ler em tela cheia ou ao lado da ficha.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            <Plus className="h-4 w-4" />
            Adicionar primeiro PDF
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {books.length > 3 && (
            <div className="relative max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrar livros..."
                className="w-full rounded-lg py-2 pl-9 pr-3 text-sm"
              />
            </div>
          )}

          <div className="overflow-hidden rounded-xl bg-[var(--bg-surface)]">
            <div className="divide-y divide-[var(--divider)]">
              {filtered.map((b) => {
                const sizeMB = b.blob?.size
                  ? `${(b.blob.size / (1024 * 1024)).toFixed(1)} MB`
                  : '—';
                const dt = b.addedAt
                  ? new Date(b.addedAt).toLocaleDateString('pt-BR')
                  : '—';

                return (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-[var(--bg-subtle)]/50 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {b.name || 'Sem nome'}
                      </div>
                      <div className="font-mono-num mt-0.5 text-xs text-[var(--text-secondary)]">
                        {sizeMB} · {dt}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenBook(b.id)}
                        className="rounded-lg bg-[var(--bg-subtle)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                      >
                        Abrir
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBook(b)}
                        className="rounded-lg p-2 text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                        aria-label={`Excluir ${b.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {filtered.length === 0 && (
                <p className="px-4 py-6 text-center text-sm text-[var(--text-secondary)]">
                  Nenhum livro corresponde à busca.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
