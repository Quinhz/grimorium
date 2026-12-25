import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ExternalLink,
  Home,
  Info,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from 'lucide-react';
import { APP_VERSION } from '../data/constants';
import {
  FREE_DAILY_READS,
  FREE_DAILY_WRITES,
  WEEKDAY_LABELS_PT,
  type SystemGovernanceConfig,
} from '../utils/quotaGovernance';

type DocsPageId =
  | 'overview'
  | 'privacy'
  | 'references'
  | 'mesas-compare'
  | 'mesas-reconnect'
  | 'mesas-moderation'
  | 'mesas-local-qr'
  | 'systems-blocks'
  | 'systems-formulas'
  | 'systems-compat'
  | 'quota-best-practices'
  | 'quota-glossary'
  | 'quota-passes';

interface DocsPageMeta {
  id: DocsPageId;
  groupId: string;
  groupLabel: string;
  title: string;
  keywords: string;
}

interface DocsGroupMeta {
  id: string;
  label: string;
  defaultOpen?: boolean;
  pages: DocsPageMeta[];
}

const DOCS_GROUPS: DocsGroupMeta[] = [
  {
    id: 'sobre',
    label: 'SOBRE',
    defaultOpen: true,
    pages: [
      {
        id: 'overview',
        groupId: 'sobre',
        groupLabel: 'SOBRE',
        title: 'Visão geral',
        keywords: 'introdução inicio guia yuki ajuda documentação',
      },
      {
        id: 'privacy',
        groupId: 'sobre',
        groupLabel: 'SOBRE',
        title: 'Privacidade e dados',
        keywords: 'anonimo conta offline calibração local lgpd segurança',
      },
      {
        id: 'references',
        groupId: 'sobre',
        groupLabel: 'SOBRE',
        title: 'Fontes oficiais',
        keywords: 'firebase firestore cotas webrtc links documentação externa',
      },
    ],
  },
  {
    id: 'mesas',
    label: 'MESAS',
    defaultOpen: false,
    pages: [
      {
        id: 'mesas-compare',
        groupId: 'mesas',
        groupLabel: 'MESAS',
        title: 'Local vs. Online',
        keywords: 'p2p webrtc nuvem servidor comparação diferença wifi 4g',
      },
      {
        id: 'mesas-reconnect',
        groupId: 'mesas',
        groupLabel: 'MESAS',
        title: 'Reconexão e duplicatas',
        keywords: 'mestre reload recarregar retomar sessão salva sair entrar duplicar',
      },
      {
        id: 'mesas-moderation',
        groupId: 'mesas',
        groupLabel: 'MESAS',
        title: 'Vagas e moderação',
        keywords: '1 vaga jogador silenciar mute expulsar kick ban 1h',
      },
      {
        id: 'mesas-local-qr',
        groupId: 'mesas',
        groupLabel: 'MESAS',
        title: 'QR YK3 e salas locais',
        keywords: 'qr code compacto camera scanner broadcast abas lan minecraft',
      },
    ],
  },
  {
    id: 'sistemas',
    label: 'ESTÚDIO DE SISTEMAS',
    defaultOpen: false,
    pages: [
      {
        id: 'systems-blocks',
        groupId: 'sistemas',
        groupLabel: 'ESTÚDIO DE SISTEMAS',
        title: 'Blocos e campos',
        keywords: 'atributo derivado recurso pericia marcador relogio lista tabela notas chave variavel json',
      },
      {
        id: 'systems-formulas',
        groupId: 'sistemas',
        groupLabel: 'ESTÚDIO DE SISTEMAS',
        title: 'Fórmulas e dados',
        keywords: 'parenteses 1d6+6 vida rolagem if condicional floor ceil sum count vantagem',
      },
      {
        id: 'systems-compat',
        groupId: 'sistemas',
        groupLabel: 'ESTÚDIO DE SISTEMAS',
        title: 'Compatibilidade',
        keywords: 'antigo migração converter schema ficha sistema',
      },
    ],
  },
  {
    id: 'cotas',
    label: 'COTA E CONTA ONLINE',
    defaultOpen: false,
    pages: [
      {
        id: 'quota-best-practices',
        groupId: 'cotas',
        groupLabel: 'COTA E CONTA ONLINE',
        title: 'Boas práticas',
        keywords: 'economizar cota manutenção semanal backup local audio gif',
      },
      {
        id: 'quota-glossary',
        groupId: 'cotas',
        groupLabel: 'COTA E CONTA ONLINE',
        title: 'Glossário técnico',
        keywords: 'leitura read escrita write exclusao delete pacote cache cota',
      },
      {
        id: 'quota-passes',
        groupId: 'cotas',
        groupLabel: 'COTA E CONTA ONLINE',
        title: 'Passes e economia',
        keywords: 'potencia maxima impulso cortesia qa financeiro bloqueio porcentagem',
      },
    ],
  },
];

const ALL_PAGES: DocsPageMeta[] = DOCS_GROUPS.flatMap((g) => g.pages);

const OFFICIAL_LINKS = [
  {
    title: 'Cotas e limites do Cloud Firestore',
    description:
      'Quantas leituras, escritas e exclusões existem por dia no plano gratuito (Spark) e como o limite é redefinido.',
    url: 'https://firebase.google.com/docs/firestore/quotas',
    source: 'firebase.google.com',
  },
  {
    title: 'Tabela de preços do Firebase',
    description:
      'Valores oficiais por operação e diferença entre o plano gratuito e a cobrança sob demanda (Blaze).',
    url: 'https://firebase.google.com/pricing#cloud-firestore',
    source: 'firebase.google.com',
  },
  {
    title: 'Regras de segurança do Firestore',
    description:
      'Como funciona o controle de acesso no servidor que impede alterações indevidas pelo navegador.',
    url: 'https://firebase.google.com/docs/firestore/security/get-started',
    source: 'firebase.google.com',
  },
  {
    title: 'Boas práticas no Cloud Firestore',
    description:
      'Recomendações oficiais para reduzir leituras, organizar coleções e manter consultas leves.',
    url: 'https://firebase.google.com/docs/firestore/best-practices',
    source: 'firebase.google.com',
  },
  {
    title: 'Visão geral do WebRTC (P2P)',
    description:
      'Como funciona a conexão direta entre aparelhos usada na Mesa Local sem passar por banco de dados.',
    url: 'https://webrtc.org/getting-started/overview',
    source: 'webrtc.org',
  },
  {
    title: 'Faturamento e alertas no Google Cloud',
    description:
      'Documentação sobre orçamentos, créditos promocionais e controle de gastos em projetos conectados à nuvem.',
    url: 'https://cloud.google.com/billing/docs',
    source: 'cloud.google.com',
  },
];

interface DocsPanelProps {
  systemConfig: SystemGovernanceConfig;
  /** When true, omits outer border/rounding so the sidebar sits flush inside its parent card. */
  flush?: boolean;
}

const CalloutNote: React.FC<{
  title?: string;
  children: React.ReactNode;
}> = ({ title = 'Nota', children }) => (
  <div className="overflow-hidden rounded-xl bg-[var(--bg-subtle)]/70">
    <div className="flex items-center gap-1.5 bg-[var(--bg-subtle)] px-3.5 py-2 text-[11px] font-semibold text-[var(--text-primary)]">
      <Info className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
      <span>{title}</span>
    </div>
    <div className="px-3.5 py-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
      {children}
    </div>
  </div>
);

export const DocsPanel: React.FC<DocsPanelProps> = ({
  systemConfig,
  flush = false,
}) => {
  const [pageId, setPageId] = useState<DocsPageId>('overview');
  const [search, setSearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const maintDay = WEEKDAY_LABELS_PT[systemConfig.maintenanceWeekday] ?? 'Quarta-feira';

  const normalizedQuery = search.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return DOCS_GROUPS;
    return DOCS_GROUPS.map((group) => {
      const groupMatches = group.label.toLowerCase().includes(normalizedQuery);
      const matchingPages = groupMatches
        ? group.pages
        : group.pages.filter(
            (p) =>
              p.title.toLowerCase().includes(normalizedQuery) ||
              p.keywords.toLowerCase().includes(normalizedQuery)
          );
      return { ...group, pages: matchingPages };
    }).filter((g) => g.pages.length > 0);
  }, [normalizedQuery]);

  const currentIdx = ALL_PAGES.findIndex((p) => p.id === pageId);
  const currentPage = ALL_PAGES[currentIdx] ?? ALL_PAGES[0];
  const prevPage = currentIdx > 0 ? ALL_PAGES[currentIdx - 1] : null;
  const nextPage = currentIdx >= 0 && currentIdx < ALL_PAGES.length - 1 ? ALL_PAGES[currentIdx + 1] : null;

  const selectPage = (id: DocsPageId) => {
    setPageId(id);
    setMobileMenuOpen(false);
  };

  const renderSidebarNav = () => (
    <div className="flex h-full flex-col">
      {/* Sidebar Brand + Search */}
      <div className="space-y-3 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold tracking-tight text-[var(--text-primary)]">
              Documentação Yuki
            </div>
            <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
              Referência rápida
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu da documentação"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar na doc..."
            className="w-full rounded-lg py-1.5 pr-3 pl-8 text-[11px]"
          />
        </div>
      </div>

      {/* Native <details> dropdown groups */}
      <nav
        aria-label="Índice da documentação"
        className="flex-1 overflow-y-auto px-2 py-2.5 space-y-1"
      >
        {filteredGroups.length === 0 ? (
          <p className="px-2.5 py-4 text-[11px] text-[var(--text-muted)]">
            Nenhum tópico encontrado.
          </p>
        ) : (
          filteredGroups.map((group) => {
            const hasActivePage = group.pages.some((p) => p.id === pageId);
            const shouldOpen = Boolean(normalizedQuery) || hasActivePage || group.defaultOpen;
            return (
              <details
                key={`${group.id}-${normalizedQuery ? 'q' : hasActivePage ? 'a' : 'd'}`}
                open={shouldOpen}
                className="group/docs rounded-lg"
              >
                <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] font-semibold tracking-wider text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/70 hover:text-[var(--text-primary)] transition-colors [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="h-3 w-3 shrink-0 transition-transform duration-150 group-open/docs:rotate-90" />
                  <span className="truncate">{group.label}</span>
                </summary>
                <div className="mt-0.5 space-y-0.5 pl-4 pb-1">
                  {group.pages.map((p) => {
                    const active = p.id === pageId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => selectPage(p.id)}
                        className={`block w-full truncate rounded-md px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                          active
                            ? 'bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] shadow-sm'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/60 hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {p.title}
                      </button>
                    );
                  })}
                </div>
              </details>
            );
          })
        )}
      </nav>

      {/* Bottom version strip (Godot/ReadTheDocs style) */}
      <div className="flex items-center justify-between bg-[var(--bg-subtle)] px-3.5 py-2 text-[10px] text-[var(--text-muted)]">
        <span className="font-medium">Yuki Docs</span>
        <span className="font-mono-num">v{APP_VERSION}</span>
      </div>
    </div>
  );

  return (
    <div
      className={`flex min-h-[480px] flex-col md:flex-row overflow-hidden ${
        flush ? '' : 'rounded-xl bg-[var(--bg-surface)]'
      }`}
    >
      {/* Mobile collapsible menu bar */}
      <div className="bg-[var(--bg-subtle)]/60 md:hidden">
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-xs font-medium text-[var(--text-primary)]"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Menu className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
            <span className="truncate">
              {currentPage.groupLabel} · {currentPage.title}
            </span>
          </span>
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform ${
              mobileMenuOpen ? 'rotate-90' : ''
            }`}
          />
        </button>
        {mobileMenuOpen && (
          <div className="max-h-72 overflow-y-auto bg-[var(--bg-subtle)]">
            {renderSidebarNav()}
          </div>
        )}
      </div>

      {/* Desktop collapsible left sidebar */}
      {sidebarOpen && (
        <aside className="hidden w-56 shrink-0 bg-[var(--bg-subtle)]/60 md:block lg:w-60">
          {renderSidebarNav()}
        </aside>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top breadcrumb & sidebar collapse bar */}
        <div className="flex items-center justify-between gap-2 bg-[var(--bg-subtle)]/35 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 text-[11px] text-[var(--text-muted)]">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'Recolher barra lateral' : 'Expandir barra lateral'}
              aria-label={sidebarOpen ? 'Recolher barra lateral' : 'Expandir barra lateral'}
              className="hidden shrink-0 rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors md:inline-flex"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-3.5 w-3.5" />
              ) : (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => selectPage('overview')}
              aria-label="Início da documentação"
              className="shrink-0 hover:text-[var(--text-primary)] transition-colors"
            >
              <Home className="h-3.5 w-3.5" />
            </button>
            <span aria-hidden="true">/</span>
            <span className="hidden truncate sm:inline">{currentPage.groupLabel}</span>
            <span className="hidden sm:inline" aria-hidden="true">
              /
            </span>
            <span className="truncate font-medium text-[var(--text-primary)]">
              {currentPage.title}
            </span>
          </div>

          <span className="font-mono-num shrink-0 text-[10px] text-[var(--text-muted)]">
            v{APP_VERSION}
          </span>
        </div>

        {/* Page body */}
        <div
          key={currentPage.id}
          className="yuki-reveal flex-1 space-y-5 p-5 sm:p-6 text-xs leading-relaxed text-[var(--text-secondary)]"
        >
          <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            {currentPage.title}
          </h2>

          {currentPage.id === 'overview' && (
            <>
              <CalloutNote>
                Esta é a documentação rápida do Yuki. Use a barra lateral à esquerda (ou a busca) para abrir os temas em menus expansíveis, no estilo de manuais técnicos como a Godot.
              </CalloutNote>

              <p>
                O Yuki foi feito para manter a interface limpa durante a sessão e concentrar explicações detalhadas aqui — assim Mestres e jogadores encontram respostas sem poluir a tela de jogo.
              </p>

              <div className="space-y-2.5">
                <p className="text-[11px] font-medium text-[var(--text-primary)]">
                  Escolha o tema que combina com o que você precisa agora:
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => selectPage('quota-best-practices')}
                    className="yuki-press rounded-xl bg-[var(--bg-subtle)] p-4 text-left transition-colors hover:bg-[var(--bg-subtle-hover)]"
                  >
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Primeiros passos no app
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                      Boas práticas e backup
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPage('mesas-compare')}
                    className="yuki-press rounded-xl bg-[var(--bg-subtle)] p-4 text-left transition-colors hover:bg-[var(--bg-subtle-hover)]"
                  >
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Vou mestrar ou jogar
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                      Mesas Local vs. Online
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPage('systems-blocks')}
                    className="yuki-press rounded-xl bg-[var(--bg-subtle)] p-4 text-left transition-colors hover:bg-[var(--bg-subtle-hover)]"
                  >
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Quero criar meu sistema
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                      Blocos, fórmulas e 1d6+6
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPage('quota-passes')}
                    className="yuki-press rounded-xl bg-[var(--bg-subtle)] p-4 text-left transition-colors hover:bg-[var(--bg-subtle-hover)]"
                  >
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Dúvidas sobre nuvem e limites
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                      Passes, cotas e economia
                    </div>
                  </button>
                </div>
              </div>
            </>
          )}

          {currentPage.id === 'privacy' && (
            <div className="space-y-3">
              <p>
                O Yuki separa claramente registros anônimos e registros vinculados à conta para não prometer anonimato onde ele não existe.
              </p>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-1">
                <div className="font-semibold text-[var(--text-primary)]">
                  Anônimo (média global de calibração)
                </div>
                <p className="text-[11px]">
                  Opcional e válido apenas na Mesa Online. Envia somente números técnicos ao final da sessão: duração, quantidade de jogadores, pacotes, escritas, leituras, bytes e perfil de mídia. <strong className="text-[var(--text-primary)]">Não</strong> envia e-mail, UID, nome de Mesa nem conteúdo de mensagens.
                </p>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-1">
                <div className="font-semibold text-[var(--text-primary)]">
                  Vinculado à conta (Financeiro, passes e acesso)
                </div>
                <p className="text-[11px]">
                  Registros de passe pago, cortesia/QA, saldo em R$ e nível de acesso ficam vinculados à conta para permitir consulta do histórico e validação de permissões no servidor.
                </p>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-1">
                <div className="font-semibold text-[var(--text-primary)]">
                  Offline e modo local automático
                </div>
                <p className="text-[11px]">
                  Nenhum resumo de calibração é enviado durante o jogo. Se você encerrar sem internet, ele fica salvo no dispositivo e tenta enviar discretamente depois. Após cerca de 6 sessões estáveis, o cálculo roda somente local.
                </p>
              </div>
              <CalloutNote title="Onde gerenciar">
                Consulte ou apague seus dados locais de calibração em <strong className="text-[var(--text-primary)]">Configurações → Online → Calibração</strong>.
              </CalloutNote>
            </div>
          )}

          {currentPage.id === 'references' && (
            <div className="space-y-3">
              <p>
                Links oficiais externos para consultar limites, preços, regras de segurança e tecnologias usadas no Yuki:
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {OFFICIAL_LINKS.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="yuki-press flex flex-col justify-between gap-2 rounded-xl bg-[var(--bg-subtle)] p-3.5 transition-colors hover:bg-[var(--bg-subtle-hover)]"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-[var(--text-primary)]">
                          {link.title}
                        </span>
                        <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      </div>
                      <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {link.description}
                      </p>
                    </div>
                    <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                      {link.source}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {currentPage.id === 'mesas-compare' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2 text-[11px]">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Mesa Local (P2P)
                </h3>
                <p>
                  Conexão direta entre aparelhos sem passar mensagens pelo banco na nuvem.
                </p>
                <ul className="space-y-1 list-disc pl-4">
                  <li>Custo zero de servidor.</li>
                  <li>Não entra no limite de economia nem bloqueia mídia.</li>
                  <li>Ideal para jogar na mesma rede sem bloqueio de firewall.</li>
                  <li>Pode falhar em redes móveis restritas (4G ou Wi-Fi isolado).</li>
                </ul>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2 text-[11px]">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Mesa Online
                </h3>
                <p>
                  Usa uma ponte temporária na nuvem com código curto e QR Code leve.
                </p>
                <ul className="space-y-1 list-disc pl-4">
                  <li>Funciona entre 4G e Wi-Fi diferentes com reconexão rápida.</li>
                  <li>Exige conta aprovada e segue regras de segurança no servidor.</li>
                  <li>Mídias são temporárias; fichas e histórico ficam nos navegadores.</li>
                  <li>Consome a cota diária compartilhada do plano gratuito.</li>
                </ul>
              </div>
            </div>
          )}

          {currentPage.id === 'mesas-reconnect' && (
            <div className="space-y-3 text-[11px]">
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Reconexão do Mestre após reload
                </h3>
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    <strong className="text-[var(--text-primary)]">Mesa Local:</strong> se você recarregar ou fechar a aba sem clicar em <em>Encerrar mesa</em>, a sessão fica salva no navegador. Volte em <strong className="text-[var(--text-primary)]">Mesa → Mesa Local → Retomar como Mestre</strong> para restaurar jogadores e feed. Clique em <em>Reconectar</em> nos jogadores cujo túnel direto caiu no reload.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Mesa Online:</strong> sessões abertas pelo Mestre aparecem em <em>Sessões salvas</em> e retomam automaticamente o papel de Mestre.
                  </li>
                </ul>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Sair e entrar de novo sem duplicar
                </h3>
                <p>
                  Na Mesa Online, sair ou ser expulso remove o cartão imediatamente da tela do Mestre; ao retornar, o jogador ocupa um único cartão vinculado à conta. Na Mesa Local, reconectar a mesma ficha reaproveita o cartão desconectado existente.
                </p>
              </div>
            </div>
          )}

          {currentPage.id === 'mesas-moderation' && (
            <div className="space-y-3 text-[11px]">
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-1.5">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Vagas de jogadores (inclui sessão com 1 jogador)
                </h3>
                <p>
                  O campo <strong className="text-[var(--text-primary)]">Jogadores</strong> conta apenas convidados — o Mestre não ocupa uma vaga. Para jogar Mestre + 1 jogador, selecione <span className="font-mono-num text-[var(--text-primary)]">1</span>.
                </p>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Ações de moderação
                </h3>
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    <strong className="text-[var(--text-primary)]">Silenciar / Reativar:</strong> funciona na Mesa Online e na Mesa Local. O jogador continua editando a ficha e rolando dados, mas mensagens (diretas, grupos e canal geral) ficam bloqueadas.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Expulsar:</strong> remove o jogador imediatamente na tela do Mestre e encerra a sessão dele com aviso explícito de que foi uma ação do Mestre.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Ban 1h (Online):</strong> expulsa e bloqueia o retorno por 1 hora, salvo se o Mestre clicar em <em>Permitir volta</em>.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {currentPage.id === 'mesas-local-qr' && (
            <div className="space-y-3 text-[11px]">
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-1.5">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  QR Code compacto (YK3)
                </h3>
                <p>
                  Versão comprimida criada para leitura muito mais rápida entre celular e computador, sem depender de servidor intermediário.
                </p>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-1.5">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Sala local aberta
                </h3>
                <p>
                  Permite entrar com 1 clique entre abas ou janelas do mesmo navegador. Por segurança dos navegadores, a varredura automática de outros aparelhos na mesma rede Wi-Fi é bloqueada — entre aparelhos diferentes, use o QR Code YK3 ou a Mesa Online.
                </p>
              </div>
            </div>
          )}

          {currentPage.id === 'systems-blocks' && (
            <div className="space-y-3 text-[11px]">
              <p>
                Em <strong className="text-[var(--text-primary)]">Plugins → Novo Sistema</strong>, você monta livremente <strong className="text-[var(--text-primary)]">Abas</strong>, <strong className="text-[var(--text-primary)]">Seções</strong> e <strong className="text-[var(--text-primary)]">Blocos</strong>, com prévia ao vivo e opção de alternar para <strong className="text-[var(--text-primary)]">JSON Avançado</strong>:
              </p>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4">
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    <strong className="text-[var(--text-primary)]">Chave (@variável):</strong> apelido curto sem espaços usado nas fórmulas (ex.: <code className="font-mono-num text-[var(--text-primary)]">FOR</code>, <code className="font-mono-num text-[var(--text-primary)]">CON</code>, <code className="font-mono-num text-[var(--text-primary)]">pv</code>). O jogador vê o nome exibido; o motor usa a chave.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Atributo:</strong> número editável principal com botão opcional de rolagem direta.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Derivado (Fórmula):</strong> valor calculado automaticamente (ex.: <code className="font-mono-num text-[var(--text-primary)]">floor((FOR - 10) / 2)</code>). Pode usar outros derivados.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Recurso / Barra:</strong> contadores <em>Atual / Máximo</em> com botões +/- e bônus máximo (PV, Mana, Sanidade, Energia).
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Perícia:</strong> soma atributo/derivado vinculado + graduação, com rolagem em 1 clique.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Marcador / Relógio:</strong> bolinhas clicáveis (Pips), relógios radiais (4 a 12 fatias) ou caixas de marcação.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Campo de Dados:</strong> texto, número, lista de opções (Select), interruptor Sim/Não ou etiquetas.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Lista / Tabela & Notas:</strong> inventário ou magias com colunas somáveis via <code className="font-mono-num text-[var(--text-primary)]">sum(inventario.peso)</code>.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {currentPage.id === 'systems-formulas' && (
            <div className="space-y-3 text-[11px]">
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4">
                <ul className="space-y-2 list-disc pl-4">
                  <li>
                    <strong className="text-[var(--text-primary)]">Parênteses e precedência:</strong> qualquer nível é aceito, ex.: <code className="font-mono-num text-[var(--text-primary)]">10 + (CON * 2) + ((NIVEL - 1) * 5)</code>.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Dados como &ldquo;1d6+6&rdquo; na vida:</strong> em atalhos de dados, <code className="font-mono-num text-[var(--text-primary)]">1d6 + 6</code> ou <code className="font-mono-num text-[var(--text-primary)]">2d20kh1 + @FOR_MOD</code> rolam normalmente. No máximo de um <strong>Recurso</strong> (como PV), a ficha exibe um botão <strong className="text-[var(--text-primary)]">Rolar (1d6+6)</strong> e mostra a média até você sortear.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Condicionais e visibilidade:</strong> use <code className="font-mono-num text-[var(--text-primary)]">if(condição, sim, não)</code> em fórmulas e regras em <em>Exibir somente se</em> (ex.: <code className="font-mono-num text-[var(--text-primary)]">NIVEL &gt;= 3 &amp;&amp; CLASSE == &quot;Arcanista&quot;</code>).
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Funções úteis:</strong> <code className="font-mono-num">floor()</code>, <code className="font-mono-num">ceil()</code>, <code className="font-mono-num">round()</code>, <code className="font-mono-num">min()</code>, <code className="font-mono-num">max()</code>, <code className="font-mono-num">clamp(v, min, max)</code>, <code className="font-mono-num">sum(lista.col)</code> e <code className="font-mono-num">count(lista)</code>.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {currentPage.id === 'systems-compat' && (
            <div className="space-y-3 text-[11px]">
              <CalloutNote title="Migração automática">
                Sistemas e personagens criados na versão anterior são convertidos automaticamente em abas compatíveis sem apagar atributos, recursos, perícias ou listas já preenchidas.
              </CalloutNote>
              <p>
                Se quiser editar a estrutura de um sistema legado no Estúdio Dinâmico, basta abri-lo em <strong className="text-[var(--text-primary)]">Plugins → Editar</strong> — ele será apresentado já no novo formato de blocos e JSON Avançado.
              </p>
            </div>
          )}

          {currentPage.id === 'quota-best-practices' && (
            <div className="space-y-3 text-[11px]">
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4">
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    Sempre que o grupo estiver no mesmo Wi-Fi sem bloqueios, prefira a <strong className="text-[var(--text-primary)]">Mesa Local (P2P)</strong>: ela não consome cota do servidor.
                  </li>
                  <li>
                    Na Mesa Online gratuita, evite enviar vários áudios longos, GIFs ou músicas pesadas em sequência.
                  </li>
                  <li>
                    Se uma Mesa Online apresentar ping alto, confira primeiro a internet local antes de recriar a Mesa.
                  </li>
                  <li>
                    Encerre a Mesa Online ao terminar a sessão para limpar mídias temporárias da nuvem.
                  </li>
                  <li>
                    Faça backups periódicos em <strong className="text-[var(--text-primary)]">Armazenamento</strong>: fichas, anotações e histórico pertencem ao seu dispositivo.
                  </li>
                </ul>
              </div>
              <CalloutNote title={`Manutenção semanal (${maintDay})`}>
                Toda <strong className="text-[var(--text-primary)]">{maintDay}</strong> é reservada para limpeza programada de Mesas inativas e arquivos temporários. Você pode jogar normalmente nesse dia, apenas ciente do aviso.
              </CalloutNote>
            </div>
          )}

          {currentPage.id === 'quota-glossary' && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-[11px]">
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                <div className="font-semibold text-[var(--text-primary)]">Leitura (read)</div>
                <p className="mt-1">
                  Busca de dados na nuvem (listar Mesas, conferir conta ou receber mensagens). Referência gratuita:{' '}
                  <span className="font-mono-num text-[var(--text-primary)]">
                    {FREE_DAILY_READS.toLocaleString('pt-BR')}
                  </span>{' '}
                  por dia.
                </p>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                <div className="font-semibold text-[var(--text-primary)]">Escrita (write)</div>
                <p className="mt-1">
                  Salvar ou alterar dados na nuvem (criar Mesa, enviar mensagem ou fragmentos de mídia). Referência gratuita:{' '}
                  <span className="font-mono-num text-[var(--text-primary)]">
                    {FREE_DAILY_WRITES.toLocaleString('pt-BR')}
                  </span>{' '}
                  por dia.
                </p>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                <div className="font-semibold text-[var(--text-primary)]">Exclusão (delete)</div>
                <p className="mt-1">
                  Apagar arquivos ou registros temporários (como ao encerrar uma Mesa Online). Também entra na contagem diária.
                </p>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                <div className="font-semibold text-[var(--text-primary)]">Pacote</div>
                <p className="mt-1">
                  Evento enviado na Mesa (chat, rolagem, ficha ou Musga). Arquivos grandes são fragmentados e consomem mais operações.
                </p>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                <div className="font-semibold text-[var(--text-primary)]">Cache local</div>
                <p className="mt-1">
                  Permissões e dados já recebidos ficam em memória local para evitar consultas repetidas enquanto o app está parado.
                </p>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                <div className="font-semibold text-[var(--text-primary)]">Cota compartilhada</div>
                <p className="mt-1">
                  No plano gratuito, o limite diário é único para todas as pessoas que usarem a Mesa Online naquele dia.
                </p>
              </div>
            </div>
          )}

          {currentPage.id === 'quota-passes' && (
            <div className="space-y-3 text-[11px]">
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Faixas automáticas de economia (somente Mesa Online)
                </h3>
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    <span className="font-mono-num font-medium text-[var(--text-primary)]">
                      {systemConfig.warnThresholdPct}%
                    </span>
                    : aviso leve recomendando moderar arquivos pesados ou usar Mesa Local.
                  </li>
                  <li>
                    <span className="font-mono-num font-medium text-[var(--text-primary)]">
                      {systemConfig.audioBlockPct}%
                    </span>
                    : bloqueia envio/gravação de áudio e downloads novos de mídia pesada.
                  </li>
                  <li>
                    <span className="font-mono-num font-medium text-[var(--text-primary)]">
                      {systemConfig.strictBlockPct}%
                    </span>
                    : impede áudio, imagens e GIFs. Texto, rolagens e fichas continuam normais.
                  </li>
                </ul>
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                  Impulso de Mesa e Cortesia / QA
                </h3>
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    <strong className="text-[var(--text-primary)]">Impulso de Mesa:</strong> liberação temporária para uma sessão específica, com validade e teto de jogadores.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Cortesia / QA:</strong> passe temporário gratuito para medir consumo real em testes.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Financeiro em R$:</strong> separa cota gratuita (R$ 0,00), custo equivalente estimado, valor pago e saldo.
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Prev / Next footer navigation */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-6">
          {prevPage ? (
            <button
              type="button"
              onClick={() => selectPage(prevPage.id)}
              className="yuki-press inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{prevPage.title}</span>
            </button>
          ) : (
            <span />
          )}
          {nextPage ? (
            <button
              type="button"
              onClick={() => selectPage(nextPage.id)}
              className="yuki-press inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            >
              <span className="truncate">{nextPage.title}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          ) : (
            <span />
          )}
        </div>
      </div>
    </div>
  );
};
