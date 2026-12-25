import type { SheetTabId, SocialSkillName } from '../types';

export const APP_VERSION = '27.0-beta';

export const STORAGE_KEY = 'yuki_v1';
export const USER_STORAGE_KEY = 'yuki_user_v1';
export const SETTINGS_STORAGE_KEY = 'grimorio_settings_v1';
export const CUSTOM_SPELLS_KEY = 'grimorio_custom_spells_v1';
export const WELCOME_SEEN_KEY = 'yuki_welcome_seen_v1';
export const PLUGINS_STORAGE_KEY = 'yuki_plugins_v1';
export const MSG_CHATS_STORAGE_KEY = 'yuki_msg_chats_v1';
export const MSG_IDENTITY_STORAGE_KEY = 'yuki_msg_identity_v1';
export const MESA_MSG_STORAGE_KEY = 'yuki_mesa_msg_v1';
export const MESA_CHANNEL_STORAGE_KEY = 'yuki_mesa_channel_v1';
export const MESA_META_GENERAL_STORAGE_KEY = 'yuki_mesa_meta_general_v1';
export const MSG_HIDDEN_IDS_STORAGE_KEY = 'yuki_msg_hidden_ids_v1';
export const JOURNAL_STORAGE_KEY = 'yuki_journal_v1';

export const CORE_GRIMORIO_PLUGIN_ID = 'core:grimorio-do-coracao';
export const CORE_MSG_PLUGIN_ID = 'core:msg';
export const CORE_MUSGA_PLUGIN_ID = 'core:musga';
export const CORE_ZAI_PLUGIN_ID = 'core:zai';
export const ZAI_STORAGE_KEY = 'yuki_zai_v1';
export const MUSGA_PREFS_STORAGE_KEY = 'yuki_musga_prefs_v1';
export const MUSGA_MAX_TRACK_BYTES = 6 * 1024 * 1024; // 6 MB por áudio (~8 MB JSON P2P)
export const MAX_PERSONA_SPELLS = 16;
export const DELETE_FOR_ALL_WINDOW_MS = 15 * 60 * 1000; // 15 min para jogadores; Mestre ignora limite

export const CLASSES = [
  'Emergentes',
  'Cartas-Coringa',
  'Sombras',
  'Supressores',
  'Tochas',
];

export const ARCANA_OPTIONS = [
  '',
  'O Tolo',
  'O Mago',
  'A Sacerdotisa',
  'A Imperatriz',
  'O Imperador',
  'O Hierofante',
  'Os Amantes',
  'A Carruagem',
  'A Justiça',
  'O Eremita',
  'A Fortuna',
  'A Força',
  'O Enforcado',
  'A Morte',
  'A Temperança',
  'O Demônio',
  'A Torre',
  'A Estrela',
  'A Lua',
  'O Sol',
  'O Julgamento',
  'O Mundo',
  'Aeon',
  'O Coringa',
  'A Fome',
  'O Universo',
];

export const PERSONA_TYPES = [
  'Físico',
  'Fogo',
  'Gelo',
  'Vento',
  'Raio',
  'Nuclear',
  'PSY',
  'Luz',
  'Trevas',
  'Buff',
  'Debuff',
  'Cura',
  'Status',
  'Intel',
  'Defesa',
  'Miscelânea',
  'Onipotente',
];

export const RESISTANCE_TYPES = [
  'Físico',
  'Fogo',
  'Gelo',
  'Vento',
  'Raio',
  'Nuclear',
  'PSY',
  'Luz',
  'Trevas',
  'Status',
  'Intel',
];

export const SOCIAL_SKILLS: SocialSkillName[] = [
  'Conhecimento',
  'Disciplina',
  'Empatia',
  'Charme',
  'Expressão',
  'Coragem',
];

export const SOCIAL_TIER_ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V'] as const;

export const SOCIAL_SKILL_TITLES: Record<
  SocialSkillName,
  readonly [string, string, string, string, string, string]
> = {
  Conhecimento: ['Preguiçoso', 'Ciente', 'Sabido', 'Estudado', 'Enciclopédico', 'Erudita'],
  Disciplina: ['Desatento', 'Decente', 'Persistente', 'Minucioso', 'Magistral', 'Transcendente'],
  Empatia: ['Indiferente', 'Inofensivo', 'Gentil', 'Generoso', 'Altruísta', 'Angelical'],
  Charme: ['Sem Graça', 'Existente', 'Confiante', 'Suave', 'Popular', 'Debonair'],
  Expressão: ['Monótono', 'Rudimentar', 'Eloquente', 'Inspirador', 'Tocante', 'Fascinante'],
  Coragem: ['Tímido', 'Comum', 'Determinado', 'Firme', 'Destemido', 'Fodão'],
};

/** Exact thresholds from Grimório do Coração V4.19 (p. 60): 0-4, 5-14, 15-29, 30-54, 55-79, 80+ */
export function getSocialSkillTier(points: number): number {
  const pts = Number(points) || 0;
  if (pts >= 80) return 5;
  if (pts >= 55) return 4;
  if (pts >= 30) return 3;
  if (pts >= 15) return 2;
  if (pts >= 5) return 1;
  return 0;
}

export function getSocialSkillDefaultTitle(skill: SocialSkillName, tier: number): string {
  const list = SOCIAL_SKILL_TITLES[skill];
  return list[Math.max(0, Math.min(5, tier))] ?? list[0];
}

export function isDefaultSocialTitle(skill: SocialSkillName, title: string): boolean {
  if (!title.trim()) return true;
  return SOCIAL_SKILL_TITLES[skill].includes(title.trim());
}

/** XP cumulative totals for Levels 1..20 (p. 48) */
export const XP_TABLE: readonly number[] = [
  0, 300, 900, 1800, 3000, 4500, 6300, 8400, 10800, 13500,
  16500, 19800, 23400, 27300, 31500, 36000, 40800, 45900, 51300, 57000,
];

export function getNextLevelXp(level: number): number | null {
  const lvl = Math.max(1, Math.floor(Number(level) || 1));
  if (lvl >= XP_TABLE.length) return null;
  return XP_TABLE[lvl];
}

/** Sombras Essência Cognitiva PM progression (p. 26): starts 3 at Lv1, +1 even, +2 odd */
export function calculateShadowEssenceBasePm(level: number): number {
  const lvl = Math.max(1, Math.floor(Number(level) || 1));
  let total = 3;
  for (let i = 2; i <= lvl; i++) {
    total += i % 2 === 0 ? 1 : 2;
  }
  return total;
}

export function getPersonaSlotHint(charClass: string): string {
  switch (charClass) {
    case 'Emergentes':
      return 'Emergente: 1 Persona inicial (tipos de magia irrestritos).';
    case 'Cartas-Coringa':
      return 'Carta-Coringa: até 8 Personas armazenadas.';
    case 'Sombras':
      return 'Sombra: usa Essência Cognitiva e pode cultivar Personas.';
    case 'Supressores':
      return 'Supressor: 1 Persona inicial focada em supressão e combate físico.';
    case 'Tochas':
      return 'Tocha: capacidade ilimitada de Personas armazenadas.';
    default:
      return 'PM = 5 + Nível + Bônus. Limite de 16 magias por Persona.';
  }
}

export const ATTR_INFO: ReadonlyArray<readonly [keyof import('../types').CharacterAttributes, string]> = [
  ['FOR', 'Força'],
  ['MAG', 'Magia'],
  ['TEC', 'Técnica'],
  ['AGI', 'Agilidade'],
  ['VIT', 'Vitalidade'],
  ['SOR', 'Sorte'],
];

export const SHEET_TABS: ReadonlyArray<{ id: SheetTabId; label: string }> = [
  { id: 'identidade', label: 'Identidade' },
  { id: 'atributos', label: 'Atributos' },
  { id: 'aspectos', label: 'Aspectos' },
  { id: 'sociais', label: 'Sociais' },
  { id: 'personas', label: 'Personas' },
  { id: 'equipamento', label: 'Equipamento' },
  { id: 'confidentes', label: 'Confidentes' },
  { id: 'extras', label: 'Extras' },
];

export const SPELL_HEADER_MAP: Record<string, keyof import('../types').Spell> = {
  nome: 'name',
  name: 'name',
  tipo: 'type',
  type: 'type',
  categoria: 'category',
  category: 'category',
  tier: 'tier',
  alcance: 'range',
  range: 'range',
  alvo: 'target',
  target: 'target',
  usos: 'uses',
  uses: 'uses',
  reprimir: 'repress',
  repress: 'repress',
  efeito: 'effect',
  effect: 'effect',
};

export const CHANGELOG: ReadonlyArray<{
  version: string;
  date: string;
  changes: string[];
}> = [
  {
    version: 'v27.0-beta',
    date: 'Atual · 25/12/2026',
    changes: [
      'Zai — compartilhar e exportar notas em Markdown (.md): notas abertas no Zai agora contam com o botão Compartilhar na barra superior, permitindo baixar ou enviar o arquivo .md direto pelo menu do aparelho, copiar em Markdown ou enviar para MSG, Fichas e Feed da Mesa.',
      'MSG — fila de envio, entrega confiável e fotos nativas no celular: mensagens enviadas sem conexão (ou quando o envio falha) agora ficam em espera com ícone de relógio e são reenviadas automaticamente ao reconectar; o Mestre não descarta mais mensagens de jogadores após reconexão; e o botão de anexar agora abre opções nativas de Galeria de fotos, Tirar foto (câmera) e GIF / Áudio / Arquivo.',
      'QR Code, imagens e confirmação de leitura: QR Codes agora são gerados em PNG (com fallback em canvas, sem risco de ficar branco) e incluem botão Recarregar QR na Mesa Online, Mesa Local e MSG P2P; imagens na Mesa Online usam limite e compressão próprios (com aviso correto, nova tentativa automática no carregamento e proteção contra sumir ao sincronizar); e mensagens visualizadas no MSG P2P agora exibem duplo check azul.',
      'Gráfico de consumo global (Admin) — detalhamento por conta no hover: ao passar o cursor ou tocar em um ponto em Todas as contas, o tooltip mostra também as contas que consumiram naquele momento e quanto cada uma gastou (até 4 principais + resumo das demais).',
      'Admin — listas compactas e telas de detalhes vinculadas: as abas Contas e passes e Mesas online agora mostram linhas compactas com botão Ver detalhes; dentro de cada conta ficam passes, vagas, datas, gráfico individual de consumo e mesas criadas, e cada mesa abre seus detalhes com link direto para a conta do mestre (com botão Voltar contextual).',
      'Gráficos financeiros de consumo (Dia / Mês / Ano): acompanhamento visual com curva suave ou barras, resolução de 15 em 15 minutos no Dia (00h até 23:45), continuidade limpa até o zero em dias/períodos já encerrados, marcadores apenas no hover (exceto no ponto final), tooltip detalhado, KPIs (total, média e pico) e exportação CSV — salvos automaticamente no navegador sem gastar cota do servidor, tanto na conta pessoal quanto no Painel Admin (todas as contas ou filtro por conta).',
      'Musga no miniplayer do celular (Mestre): pausar, retomar ou parar pela barra de notificações ou tela de bloqueio agora sincroniza imediatamente com todos os jogadores da Mesa (Media Session + verificação ao voltar para o app).',
      'Musga — títulos sem caracteres corrompidos: corrigida a leitura de tags ID3 (UTF-16 sem BOM / ASCII), evitando que nomes de músicas apareçam como caracteres asiáticos/estranhos.',
      'Musga — botões de play coerentes: o botão flutuante de Play não aparece nem destaca no hover para jogadores quando a trilha está sob controle do Mestre.',
      'Conexão instantânea na Mesa Online: corrigido o atraso para aparecer como conectado entre celular e desktop (ajuste contra diferença de relógio do aparelho, handshake leve sem esperar retrato e promoção automática ao receber tráfego do Mestre ou do jogador).',
      'Reconexão do Mestre na Mesa Local: a sessão local do Mestre agora fica salva neste navegador e pode ser retomada após recarregar a página.',
      'Fim das duplicatas ao sair e entrar: jogadores que saem ou são expulsos agora são removidos imediatamente na tela do Mestre e reconectam em um único cartão (Online e Local).',
      'Moderação real e clara: silenciar agora bloqueia o envio de mensagens (Online e Local, mantendo ficha e rolagens ativas), expulsar/banir 1h mostra um aviso explícito de ação do Mestre e sessões aceitam máximo de 1 vaga de jogador.',
      'Documentação estilo Godot: barra lateral esquerda colapsável com busca, grupos em dropdown nativo, navegação por trilha (breadcrumb) e paginação Anterior/Próximo.',
      'Mesa Local QR v3 (YK3) e salas locais abertas: QR Codes muito mais compactos para leitura rápida e descoberta com 1 clique entre abas/janelas do mesmo navegador.',
      'Painel Admin em 3 abas: Consumo e limites, Mesas online e Contas e passes, exibindo datas e horários completos de criação e último acesso.',
      'Novo Estúdio Dinâmico de Sistemas (Schema v2): editor híbrido Visual + JSON Avançado, abas/seções livres, 8 tipos de blocos (Atributos, Derivados com fórmulas, Recursos, Perícias, Relógios/Marcadores, Campos, Listas com colunas calculadas e Notas), prévia interativa ao vivo, modelos prontos e migração automática de sistemas e fichas antigas.',
      'Motor seguro de fórmulas e rolagens (AST): suporte a parênteses, condicionais if(), comparações, lógica booleana, agregação sum()/count(), visibilidade condicional na ficha, vantagem/desvantagem (2d20kh1) e rolagem direta de fórmulas como 1d6+6 nos recursos e blocos.',
      'Mesa Local (P2P) e Mesa Online: pareamento direto via WebRTC (código, QR Code e troca instantânea entre abas) e Ponte Online na nuvem com código curto, salas públicas ou privadas, bloqueio de entrada, moderação, reconexão automática e medidor de ping.',
      'Painel do Mestre ao vivo: inspeção e edição remota de fichas dos jogadores conectados, ajuste rápido de PV/Energia, concessão de itens e magias e feed de rolagens da sessão.',
      'Conta Online, Cotas e Passes: login aprovado por convites limitados, notificações, faixas automáticas de economia na cota gratuita, passes de Impulso de Mesa e Cortesia/QA, histórico financeiro e calibração opcional.',
      'MSG e aba Meta: mensageiro integrado com conversas P2P fora da sessão, DMs e grupos da Mesa, além da nova aba Meta dividida em Mestre (avisos) e Geral (bate-papo fora do personagem).',
      'Mídias e recursos no chat: envio de imagens, GIFs animados e mensagens de voz, respostas, encaminhamento, busca, edição, apagar para todos (15 min para jogadores; livre para o Mestre) e papéis de parede por conversa.',
      'Musga (Trilha Sonora e SFX): biblioteca local com capas, categorias, playlists e sincronização em tempo real com a Mesa (controle pelo Mestre e volume local independente).',
      'Diário de Sessão: registro completo de sessões com fixação, busca, índice automático de NPCs e Locais e compartilhamento direto com fichas, Mesa e MSG/Meta.',
      'Zai (Core Plugin · Beta): novo modo de escrita minimalista e gestão de conhecimento no Diário com Live Preview em Markdown, [[WikiLinks]], pastas, busca rápida (Ctrl+K), conexões (backlinks/estrutura) e grafo interativo.',
      'Salvamento explícito de fichas: novas fichas e edições ficam em rascunho e só são gravadas ao clicar em Concluir criação ou Salvar alterações.',
      'Impressão, Modo Dividido e recorte de retrato: visualização para impressão da ficha, leitura lado a lado com livros no desktop e recorte ajustável para imagens de perfil e personagem.',
      'Armazenamento e Backup: exportação e importação em JSON ou ZIP otimizado por categoria (fichas, livros, MSG, Diário, Musga e preferências) e painel detalhado de uso de espaço.',
      'Guia e Documentação integrados nas Configurações: boas práticas, guia completo do Criador de Sistemas e fórmulas, glossário simples, comparativo Local vs. Online, privacidade, passes e referências oficiais.',
      'Mobile e estabilidade: menu radial em grade dinâmica (4 acima + 2 abaixo) centralizada no botão principal, correções contra vazamentos horizontais no mobile, barras fixas na rolagem e silenciamento de erros de rede em segundo plano quando offline.',
      'Grimório do Coração V4.19: revisão das regras base (16 magias por Persona, Tiers Sociais 0–V, Energia negativa com fadiga, Cargas de Sorte, Portas da Morte, XP, Afinidades Anular/Refletir/Drenar e Essência Cognitiva para Sombras).',
      'Catálogo oficial de magias e atalhos: biblioteca nativa integrada em Adicionar Magia e atalhos rápidos de rolagem no modal de dados.',
      'Arquitetura de Plugins: nova aba com Core Plugins (Grimório do Coração) e Meus Plugins para criar, editar, importar e exportar outros sistemas de RPG.',
      'Design minimalista e consistência visual: interface sem neon, sem emojis e sem bordas excessivas, alinhada entre desktop e mobile nos temas Claro e Escuro, com confirmações integradas e aba Extras organizada.',
    ],
  },
  {
    version: 'v0.12.0-alpha',
    date: '27/10/2026',
    changes: [
      'Reestruturação dos módulos e consolidação do grid de fichas.',
    ],
  },
  {
    version: 'v0.11.1-alpha',
    date: '25/10/2026',
    changes: [
      'Leitor de PDF com double-buffering e navegação por teclado e swipe.',
    ],
  },
];
