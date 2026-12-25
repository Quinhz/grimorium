import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Moon, RotateCcw, Sun, Trash2, X } from 'lucide-react';
import type { ThemeMode } from '../types';
import {
  GRADIENT_WALLPAPER_PRESETS,
  SOLID_WALLPAPER_PRESETS,
  buildWallpaperKey,
  prepareWallpaperFile,
  type MsgWallpaperConfig,
} from '../utils/msgAppearance';

interface MsgAppearanceModalProps {
  open: boolean;
  mode: 'settings' | 'chat';
  chatTitle?: string;
  appTheme: ThemeMode;
  onChangeTheme?: (theme: ThemeMode) => void;
  /** Custom wallpaper explicitly set for this scope (undefined = inherit default in chat mode) */
  currentConfig: MsgWallpaperConfig | undefined;
  /** Effective fallback wallpaper used when previewing "usar padrão" in chat mode */
  defaultConfig: MsgWallpaperConfig | undefined;
  imageCache: Record<string, string>;
  onSaveWallpaper: (
    next: MsgWallpaperConfig | undefined,
    uploadedImage?: { id: string; dataUrl: string }
  ) => void;
  onResetAllChatsToDefault?: () => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const MsgAppearanceModal: React.FC<MsgAppearanceModalProps> = ({
  open,
  mode,
  chatTitle,
  appTheme,
  onChangeTheme,
  currentConfig,
  defaultConfig,
  imageCache,
  onSaveWallpaper,
  onResetAllChatsToDefault,
  onClose,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<MsgWallpaperConfig | undefined>(currentConfig);
  const [pendingUpload, setPendingUpload] = useState<{ id: string; dataUrl: string } | null>(
    null
  );
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(currentConfig);
    setPendingUpload(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, currentConfig, onClose]);

  if (!open) return null;

  const effectivePreview =
    draft !== undefined ? (draft.kind === 'none' ? null : draft) : mode === 'chat' ? (defaultConfig && defaultConfig.kind !== 'none' ? defaultConfig : null) : null;

  const resolvedPreviewImg =
    effectivePreview?.kind === 'image'
      ? pendingUpload && pendingUpload.id === effectivePreview.value
        ? pendingUpload.dataUrl
        : imageCache[effectivePreview.value] ||
          (effectivePreview.value.startsWith('data:image/') ? effectivePreview.value : '')
      : '';

  const previewDim = Math.max(0, Math.min(70, effectivePreview?.dim ?? (effectivePreview?.kind === 'image' ? 28 : 0)));
  const previewBlur = Math.max(0, Math.min(12, effectivePreview?.blur ?? 0));

  const handleFile = async (file: File) => {
    setUploading(true);
    try {
      const dataUrl = await prepareWallpaperFile(file);
      const id = buildWallpaperKey(mode === 'settings' ? 'default' : chatTitle || 'chat');
      setPendingUpload({ id, dataUrl });
      setDraft({
        kind: 'image',
        value: id,
        dim: draft?.dim ?? 25,
        blur: draft?.blur ?? 0,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Não foi possível carregar a imagem.');
    } finally {
      setUploading(false);
    }
  };

  const isSelected = (kind: MsgWallpaperConfig['kind'], value: string) =>
    draft?.kind === kind && draft?.value === value;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'settings' ? 'Configurações do MSG' : 'Papel de parede da conversa'}
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-[var(--bg-surface)] p-5 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {mode === 'settings' ? 'Aparência do MSG' : 'Papel de parede'}
            </h2>
            <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
              {mode === 'settings'
                ? 'Tema do aplicativo e fundo padrão das conversas.'
                : chatTitle
                ? `Personalizar fundo de ${chatTitle}`
                : 'Personalizar fundo desta conversa'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Theme Switcher inside MSG settings (WhatsApp-style) */}
        {mode === 'settings' && onChangeTheme && (
          <section className="space-y-2">
            <h3 className="text-xs font-medium text-[var(--text-secondary)]">
              Tema do app
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeTheme('light')}
                className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                  appTheme === 'light'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                <Sun className="h-4 w-4 shrink-0" />
                <span>Claro</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('dark')}
                className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors ${
                  appTheme === 'dark'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                }`}
              >
                <Moon className="h-4 w-4 shrink-0" />
                <span>Escuro</span>
              </button>
            </div>
          </section>
        )}

        {/* Live Preview */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-[var(--text-secondary)]">
              {mode === 'settings' ? 'Papel de parede padrão' : 'Pré-visualização'}
            </h3>
            {draft === undefined && mode === 'chat' && (
              <span className="text-[11px] text-[var(--text-muted)]">Usando padrão</span>
            )}
          </div>
          <div className="relative h-36 w-full overflow-hidden rounded-xl bg-[var(--bg-canvas)]">
            {effectivePreview?.kind === 'solid' && (
              <div
                className="absolute inset-0"
                style={{ backgroundColor: effectivePreview.value }}
              />
            )}
            {effectivePreview?.kind === 'gradient' && (
              <div
                className="absolute inset-0"
                style={{ backgroundImage: effectivePreview.value }}
              />
            )}
            {effectivePreview?.kind === 'image' && resolvedPreviewImg && (
              <div
                className="absolute -inset-2 bg-cover bg-center"
                style={{
                  backgroundImage: `url("${resolvedPreviewImg}")`,
                  filter: previewBlur > 0 ? `blur(${previewBlur}px)` : undefined,
                }}
              />
            )}
            {effectivePreview && previewDim > 0 && (
              <div
                className="absolute inset-0"
                style={{ backgroundColor: `rgba(0, 0, 0, ${previewDim / 100})` }}
              />
            )}
            <div className="relative z-10 flex h-full flex-col justify-center gap-2 p-3.5">
              <div className="max-w-[72%] self-start rounded-2xl rounded-bl-sm bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] text-[var(--text-primary)] shadow-sm">
                Chegamos na torre antiga.
              </div>
              <div className="max-w-[72%] self-end rounded-2xl rounded-br-sm bg-[var(--accent)] px-3 py-1.5 text-[11px] text-[var(--accent-fg)] shadow-sm">
                Perfeito, estou entrando!
              </div>
            </div>
          </div>
        </section>

        {/* Controls */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {mode === 'chat' && (
              <button
                type="button"
                onClick={() => {
                  setPendingUpload(null);
                  setDraft(undefined);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  draft === undefined
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Usar padrão
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setPendingUpload(null);
                setDraft({ kind: 'none', value: '' });
              }}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                draft?.kind === 'none' || (mode === 'settings' && draft === undefined)
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Nenhum
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50 transition-colors"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              {uploading ? 'Carregando...' : 'Enviar foto'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleFile(file);
              }}
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Cores suaves</div>
            <div className="grid grid-cols-6 gap-2">
              {SOLID_WALLPAPER_PRESETS.map((preset) => {
                const active = isSelected('solid', preset.value);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.label}
                    aria-label={preset.label}
                    onClick={() => {
                      setPendingUpload(null);
                      setDraft({
                        kind: 'solid',
                        value: preset.value,
                        dim: 0,
                        blur: 0,
                      });
                    }}
                    className={`h-9 rounded-lg transition-transform hover:scale-105 ${
                      active ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-surface)]' : ''
                    }`}
                    style={{ backgroundColor: preset.value }}
                  />
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">Gradientes</div>
            <div className="grid grid-cols-6 gap-2">
              {GRADIENT_WALLPAPER_PRESETS.map((preset) => {
                const active = isSelected('gradient', preset.value);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.label}
                    aria-label={preset.label}
                    onClick={() => {
                      setPendingUpload(null);
                      setDraft({
                        kind: 'gradient',
                        value: preset.value,
                        dim: 0,
                        blur: 0,
                      });
                    }}
                    className={`h-9 rounded-lg transition-transform hover:scale-105 ${
                      active ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-surface)]' : ''
                    }`}
                    style={{ backgroundImage: preset.value }}
                  />
                );
              })}
            </div>
          </div>

          {draft && draft.kind !== 'none' && (
            <div className="rounded-xl bg-[var(--bg-subtle)] p-3 space-y-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">Escurecimento (contraste)</span>
                  <span className="font-mono-num text-[var(--text-primary)]">
                    {draft.dim ?? 0}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={70}
                  step={5}
                  value={draft.dim ?? 0}
                  onChange={(e) =>
                    setDraft({ ...draft, dim: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent)]"
                />
              </div>

              {draft.kind === 'image' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--text-secondary)]">Desfoque</span>
                    <span className="font-mono-num text-[var(--text-primary)]">
                      {draft.blur ?? 0} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={1}
                    value={draft.blur ?? 0}
                    onChange={(e) =>
                      setDraft({ ...draft, blur: Number(e.target.value) })
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
              )}
            </div>
          )}

          {mode === 'settings' && onResetAllChatsToDefault && (
            <button
              type="button"
              onClick={onResetAllChatsToDefault}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Limpar papéis personalizados e usar padrão em todos os chats
            </button>
          )}
        </section>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--divider)] pt-4">
          {mode === 'chat' && draft !== undefined ? (
            <button
              type="button"
              onClick={() => {
                setPendingUpload(null);
                onSaveWallpaper(undefined);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Restaurar padrão
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveWallpaper(draft, pendingUpload || undefined);
                onClose();
              }}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              Salvar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
