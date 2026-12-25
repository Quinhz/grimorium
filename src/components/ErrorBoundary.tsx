import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Ocorreu um erro inesperado.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('App ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] p-6">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] p-6 shadow-xl space-y-3">
            <h1 className="text-base font-semibold text-[var(--text-primary)]">
              Algo deu errado
            </h1>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              O aplicativo encontrou um erro inesperado. Seus dados locais continuam salvos
              neste navegador.
            </p>
            <div className="rounded-xl bg-[var(--bg-subtle)] p-3 text-[11px] text-[var(--text-muted)]">
              {this.state.message.trim().startsWith('{') &&
              this.state.message.includes('"operationType"')
                ? 'Operação recusada ou erro de comunicação com o servidor.'
                : this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full rounded-lg bg-[var(--accent)] py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
