import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Camera,
  Check,
  Copy,
  Dices,
  ExternalLink,
  Globe,
  Info,
  KeyRound,
  MessageSquare,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  Trash2,
  User,
  UserPlus,
  Clock,
  Lock,
  Unlock,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { QrCodeBox } from './QrCodeBox';
import { QrScannerModal } from './QrScannerModal';
import { TonalSelect } from './TonalSelect';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  formatFriendlyFirebaseError,
  listPublicActiveRooms,
  redeemInviteCode,
  type YukiAdminRoomSummary,
} from '../firebase';
import { getOnlineConfigStatus } from '../utils/onlineConfig';
import {
  formatOnlineRoomQrValue,
  parseOnlineRoomInput,
  type OnlineMemberDoc,
  type OnlineRoomDoc,
} from '../utils/onlineMesa';
import type { SavedOnlineSessionEntry } from '../utils/onlineSessions';
import type { SavedLocalHostSession } from '../utils/localMesaSession';
import type { LocalLanRoomInfo } from '../utils/p2p';
import {
  WEEKDAY_LABELS_PT,
  isMaintenanceDayToday,
  type EconomyEvaluation,
} from '../utils/quotaGovernance';
import { CORE_GRIMORIO_PLUGIN_ID, MAX_PERSONA_SPELLS } from '../data/constants';
import { recalcCharacter } from '../utils/storage';
import type {
  Character,
  ConnectedPlayer,
  MesaFeedEntry,
  MesaRole,
  Spell,
} from '../types';

export interface PendingInvite {
  peerId: string;
  offerCode: string;
  creating: boolean;
}

type QrScanContext =
  | null
  | 'client-offer'
  | 'host-answer'
  | 'online-join';

interface CreateOnlineRoomOptions {
  roomName?: string;
  maxMembers?: number;
  visibility?: 'public' | 'private';
  mode?: 'economy' | 'max';
  campaignLabel?: string;
}

interface MesaViewProps {
  role: MesaRole;
  transport: 'local' | 'online';
  onlineRoom: OnlineRoomDoc | null;
  onlineBusy?: boolean;
  onlinePingMs?: number | null;
  onlineMembers?: OnlineMemberDoc[];
  savedOnlineSessions?: SavedOnlineSessionEntry[];
  onRemoveSavedOnlineSession?: (roomId: string) => void;
  onCancelOnlineAction?: () => void;
  onToggleRoomLock?: (locked: boolean) => void;
  onRenewInviteExpiry?: () => void;
  onModerateMember?: (
    targetUid: string,
    action: 'mute' | 'unmute' | 'kick' | 'temp_ban' | 'restore'
  ) => void;
  economyEval?: EconomyEvaluation;
  hostName: string;
  connectedPlayers: ConnectedPlayer[];
  pendingInvite: PendingInvite | null;
  clientStatus: 'idle' | 'generating' | 'waiting_host' | 'connected';
  clientAnswerCode: string;
  clientCharacterId: string | null;
  characters: Character[];
  feed: MesaFeedEntry[];
  onStartHost: () => void;
  onStartClient: () => void;
  onCreateOnlineRoom: (opts?: CreateOnlineRoomOptions) => Promise<void>;
  onResumeOnlineHost?: (roomId: string) => Promise<void>;
  onJoinOnlineRoom: (roomCode: string) => Promise<void>;
  onLeaveMesa: () => void;
  onCreateInvite: () => void;
  onCancelInvite: () => void;
  onAcceptAnswer: (peerId: string, answerCode: string) => Promise<void>;
  onDisconnectPlayer: (peerId: string) => void;
  onMasterUpdatePlayer: (
    peerId: string,
    updatedCharacter: Character,
    notice?: string,
    feedText?: string
  ) => void;
  onInspectPlayerSheet: (peerId: string) => void;
  onClientGenerateAnswer: (offerCode: string) => Promise<void>;
  clientWasConnected?: boolean;
  hasReconnectCode?: boolean;
  reconnectCooldownSec?: number;
  reconnectAttempts?: number;
  onClientRetryReconnect?: () => void;
  onSelectClientCharacter: (characterId: string) => void;
  onOpenClientSheet: (characterId: string) => void;
  onOpenDice: () => void;
  msgEnabled?: boolean;
  mesaMsgAccountsCount?: number;
  mesaMsgThreadsCount?: number;
  onOpenMesaMsg?: (characterId?: string) => void;
  onNotify: (msg: string) => void;
  localLanOpen?: boolean;
  onToggleLocalLanOpen?: () => void;
  localLanRooms?: LocalLanRoomInfo[];
  localLanBusy?: boolean;
  onJoinLocalLanRoom?: (room: LocalLanRoomInfo) => void;
  savedLocalHostSession?: SavedLocalHostSession | null;
  onResumeLocalHost?: () => void;
  onDiscardSavedLocalHost?: () => void;
  onLocalToggleMute?: (peerId: string) => void;
  clientMuted?: boolean;
  clientEjectionNotice?: {
    action: 'kick' | 'temp_ban';
    hostName: string;
    message: string;
  } | null;
  onDismissEjectionNotice?: () => void;
  onOpenDocs?: () => void;
}

export const MesaView: React.FC<MesaViewProps> = ({
  role,
  transport,
  onlineRoom,
  onlineBusy = false,
  onlinePingMs = null,
  onlineMembers = [],
  savedOnlineSessions = [],
  onRemoveSavedOnlineSession,
  onCancelOnlineAction,
  onToggleRoomLock,
  onRenewInviteExpiry,
  onModerateMember,
  economyEval,
  hostName,
  connectedPlayers,
  pendingInvite,
  clientStatus,
  clientAnswerCode,
  clientCharacterId,
  characters,
  feed,
  onStartHost,
  onStartClient,
  onCreateOnlineRoom,
  onResumeOnlineHost,
  onJoinOnlineRoom,
  onLeaveMesa,
  onCreateInvite,
  onCancelInvite,
  onAcceptAnswer,
  onDisconnectPlayer,
  onMasterUpdatePlayer,
  onInspectPlayerSheet,
  onClientGenerateAnswer,
  clientWasConnected = false,
  hasReconnectCode = false,
  reconnectCooldownSec = 0,
  reconnectAttempts = 0,
  onClientRetryReconnect,
  onSelectClientCharacter,
  onOpenClientSheet,
  onOpenDice,
  msgEnabled,
  mesaMsgAccountsCount = 0,
  mesaMsgThreadsCount = 0,
  onOpenMesaMsg,
  onNotify,
  localLanOpen = false,
  onToggleLocalLanOpen,
  localLanRooms = [],
  localLanBusy = false,
  onJoinLocalLanRoom,
  savedLocalHostSession = null,
  onResumeLocalHost,
  onDiscardSavedLocalHost,
  onLocalToggleMute,
  clientMuted = false,
  clientEjectionNotice = null,
  onDismissEjectionNotice,
  onOpenDocs,
}) => {
  const {
    user: fbUser,
    authReady,
    userDoc,
    isAdmin,
    isApproved,
    hasActivePass,
    systemConfig,
    loadingProfile,
    authError,
    signInWithGoogle,
    refreshProfile,
  } = useFirebase();
  const onlineCfg = getOnlineConfigStatus();
  const isMaintToday = isMaintenanceDayToday(systemConfig);
  const canUseMaxMode = isAdmin || hasActivePass;
  const maxAllowedSlots = Math.min(
    30,
    Math.max(2, isAdmin ? 30 : userDoc?.maxRoomSlots || 12)
  );
  const maxPlayerSlots = Math.max(1, maxAllowedSlots - 1);

  const [idleMode, setIdleMode] = useState<'online' | 'local'>(() =>
    onlineCfg.configured && fbUser && isApproved ? 'online' : 'local'
  );
  const [onlineRoomNameInput, setOnlineRoomNameInput] = useState('');
  const [onlineCampaignInput, setOnlineCampaignInput] = useState('');
  const [onlinePlayerSlots, setOnlinePlayerSlots] = useState<number>(() =>
    Math.min(6, maxPlayerSlots)
  );
  const [onlineVisibility, setOnlineVisibility] = useState<'private' | 'public'>('private');
  const [onlineMode, setOnlineMode] = useState<'economy' | 'max'>('economy');
  const [onlineCodeInput, setOnlineCodeInput] = useState('');
  const [publicRooms, setPublicRooms] = useState<YukiAdminRoomSummary[]>([]);
  const [loadingPublicRooms, setLoadingPublicRooms] = useState(false);
  const [inviteRedeemInput, setInviteRedeemInput] = useState('');
  const [redeemingInvite, setRedeemingInvite] = useState(false);
  const [showOnlineInviteBox, setShowOnlineInviteBox] = useState(true);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (role !== 'host' || transport !== 'online' || !onlineRoom?.inviteExpiresAt) return;
    const t = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [role, transport, onlineRoom?.inviteExpiresAt]);

  const handleLoadPublicRooms = async () => {
    setLoadingPublicRooms(true);
    try {
      const list = await listPublicActiveRooms();
      setPublicRooms(list);
      if (list.length === 0) {
        onNotify('Nenhuma Mesa pública ativa no momento.');
      }
    } finally {
      setLoadingPublicRooms(false);
    }
  };

  const formatInviteRemaining = () => {
    const expMs = onlineRoom?.inviteExpiresAt?.toMillis?.() ?? 0;
    if (!expMs) return null;
    const diff = expMs - nowTick;
    if (diff <= 0) return 'Expirado';
    const mins = Math.ceil(diff / 60000);
    if (mins >= 60) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return `${h}h${m > 0 ? ` ${m}min` : ''}`;
    }
    return `${mins}min`;
  };

  const formatBytesCompact = (bytes: number) => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${bytes} B`;
  };

  const [qrScanContext, setQrScanContext] = useState<QrScanContext>(null);
  const [answerInput, setAnswerInput] = useState('');
  const [offerInput, setOfferInput] = useState('');
  const [acceptingAnswer, setAcceptingAnswer] = useState(false);
  const [waitingConnect, setWaitingConnect] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [grantModeByPeer, setGrantModeByPeer] = useState<
    Record<string, 'none' | 'item' | 'spell'>
  >({});
  const [itemDraftByPeer, setItemDraftByPeer] = useState<
    Record<string, { name: string; qty: number }>
  >({});
  const [spellDraftByPeer, setSpellDraftByPeer] = useState<
    Record<
      string,
      { personaIdx: number; name: string; type: string; tier: number; effect: string }
    >
  >({});

  useEffect(() => {
    if (role === 'host' && transport === 'online') {
      setShowOnlineInviteBox(true);
    }
  }, [role, transport, onlineRoom?.id]);

  useEffect(() => {
    if (!pendingInvite) {
      setWaitingConnect(false);
      setAcceptingAnswer(false);
    }
  }, [pendingInvite]);

  useEffect(() => {
    if (!waitingConnect || !pendingInvite) return;
    const t = window.setTimeout(() => {
      setWaitingConnect(false);
      onNotify(
        'A conexão direta P2P demorou para responder (firewall ou rede Wi-Fi isolada). Gere um novo convite ou use a Mesa Online.'
      );
    }, 25000);
    return () => window.clearTimeout(t);
  }, [waitingConnect, pendingInvite, onNotify]);

  const copyCode = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      onNotify('Não foi possível copiar automaticamente. Selecione o texto manualmente.');
    }
  };

  const handleRedeemInviteInline = async () => {
    if (!fbUser || !inviteRedeemInput.trim() || redeemingInvite) return;
    setRedeemingInvite(true);
    try {
      await redeemInviteCode(fbUser, inviteRedeemInput.trim().toUpperCase());
      setInviteRedeemInput('');
      await refreshProfile();
      onNotify('Convite aceito. Acesso à Mesa Online liberado!');
    } catch (err) {
      onNotify(formatFriendlyFirebaseError(err));
    } finally {
      setRedeemingInvite(false);
    }
  };

  const handleQrScanned = async (rawValue: string) => {
    const context = qrScanContext;
    setQrScanContext(null);
    const cleaned = rawValue.trim();
    if (!cleaned) return;

    if (context === 'host-answer') {
      if (!pendingInvite) return;
      setAnswerInput(cleaned);
      setAcceptingAnswer(true);
      try {
        await onAcceptAnswer(pendingInvite.peerId, cleaned);
        setAnswerInput('');
        setWaitingConnect(true);
        onNotify('QR Code lido! Conectando jogador...');
      } catch (err) {
        setWaitingConnect(false);
        onNotify(err instanceof Error ? err.message : 'QR Code inválido.');
      } finally {
        setAcceptingAnswer(false);
      }
      return;
    }

    if (context === 'online-join') {
      const roomCode = parseOnlineRoomInput(cleaned);
      if (!roomCode) {
        onNotify('QR Code não corresponde a uma Mesa online (MK-...).');
        return;
      }
      setOnlineCodeInput(roomCode);
      try {
        await onJoinOnlineRoom(roomCode);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Não foi possível entrar na Mesa.');
      }
      return;
    }

    if (context === 'client-offer') {
      // Allow scanning an Online Room QR seamlessly too
      const maybeOnline = parseOnlineRoomInput(cleaned);
      if (maybeOnline && cleaned.toUpperCase().includes('YKM:')) {
        if (!fbUser || !isApproved) {
          setIdleMode('online');
          setOnlineCodeInput(maybeOnline);
          onNotify(
            `Mesa online ${maybeOnline} detectada. Entre com Google na aba Mesa Online para acessar.`
          );
          return;
        }
        try {
          await onJoinOnlineRoom(maybeOnline);
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Erro ao entrar na Mesa online.');
        }
        return;
      }

      setOfferInput(cleaned);
      try {
        await onClientGenerateAnswer(cleaned);
        onNotify('QR do Mestre lido! Mostre o QR de resposta ao Mestre.');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Código de convite inválido.');
      }
    }
  };

  const qrModalElement = (
    <QrScannerModal
      open={qrScanContext !== null}
      title={
        qrScanContext === 'host-answer'
          ? 'Ler resposta do jogador'
          : qrScanContext === 'online-join'
          ? 'Ler QR da Mesa Online'
          : 'Ler convite do Mestre'
      }
      subtitle={
        qrScanContext === 'host-answer'
          ? 'Aponte a câmera para o QR Code "2. Resposta do Jogador" na tela do jogador.'
          : qrScanContext === 'online-join'
          ? 'Aponte a câmera para o QR Code exibido na Mesa online do Mestre.'
          : 'Aponte a câmera para o QR Code gerado no aparelho do Mestre.'
      }
      onScan={(val) => {
        void handleQrScanned(val);
      }}
      onClose={() => setQrScanContext(null)}
    />
  );

  /* ---------- ROLE SELECTION (IDLE) ---------- */
  if (role === 'idle') {
    const selectedIdleChar =
      characters.find((c) => c.id === clientCharacterId) ?? characters[0] ?? null;

    return (
      <div className="mx-auto w-full max-w-4xl space-y-6">
        {qrModalElement}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              Mesa
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Sincronize fichas, rolagens e mensagens entre Mestre e jogadores.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenDocs && (
              <button
                type="button"
                onClick={onOpenDocs}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Guia
              </button>
            )}
            <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setIdleMode('online')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  idleMode === 'online'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                Mesa Online
              </button>
              <button
                type="button"
                onClick={() => setIdleMode('local')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  idleMode === 'local'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Wifi className="h-3.5 w-3.5" />
                Mesa Local (Offline)
              </button>
            </div>
          </div>
        </div>

        {clientEjectionNotice && (
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl bg-[var(--danger-bg)] px-4 py-3.5">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-sm font-semibold text-[var(--danger)]">
                {clientEjectionNotice.action === 'temp_ban'
                  ? 'Afastado da Mesa pelo Mestre (1h)'
                  : 'Expulso da Mesa pelo Mestre'}
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                {clientEjectionNotice.message}
              </p>
            </div>
            {onDismissEjectionNotice && (
              <button
                type="button"
                onClick={onDismissEjectionNotice}
                className="shrink-0 rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:opacity-85 transition-opacity"
              >
                Entendi
              </button>
            )}
          </div>
        )}

        {idleMode === 'online' ? (
          !onlineCfg.configured ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
              Ponte Online indisponível nesta compilação. Utilize a aba <strong className="font-medium text-[var(--text-primary)]">Mesa Local (Offline)</strong>.
            </div>
          ) : !authReady || loadingProfile ? (
            <div className="yuki-reveal rounded-2xl bg-[var(--bg-surface)] p-6 space-y-3 text-sm text-[var(--text-secondary)]">
              <div className="inline-flex items-center gap-2">
                <span>Verificando conta da Ponte Online</span>
                <span className="yuki-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              </div>
              <div className="max-w-xs yuki-load-track" aria-hidden="true">
                <div className="yuki-load-bar" />
              </div>
            </div>
          ) : !fbUser ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] p-6 space-y-4">
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Entre com sua conta para usar a Mesa Online
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  A Mesa Online conecta celular e notebook mesmo quando o Wi-Fi bloqueia conexão direta P2P ou quando cada pessoa está em uma rede diferente (4G/Wi-Fi). Basta um código curto ou QR Code rápido.
                </p>
              </div>
              {authError && (
                <p className="rounded-xl bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs text-[var(--danger)]">
                  {authError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Globe className="h-4 w-4" />
                Entrar com Google
              </button>
            </div>
          ) : !isApproved ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] p-6 space-y-4">
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  {userDoc?.status === 'blocked'
                    ? 'Acesso online suspenso'
                    : 'Conta aguardando liberação para a Mesa Online'}
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {userDoc?.status === 'blocked'
                    ? 'Esta conta foi bloqueada para Mesas online.'
                    : 'Conectado como ' + (fbUser.email || fbUser.displayName || 'usuário') + '. Peça um código de convite da Ponte Online ao Mestre ou administrador e resgate abaixo:'}
                </p>
              </div>
              {userDoc?.status !== 'blocked' && (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative min-w-0 flex-1">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={inviteRedeemInput}
                      onChange={(e) => setInviteRedeemInput(e.target.value.toUpperCase())}
                      placeholder="Código de convite (ex.: YK-XXXXXX)"
                      className="font-mono-num w-full rounded-lg py-2 pr-3 pl-9 text-xs uppercase"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!inviteRedeemInput.trim() || redeemingInvite}
                    onClick={() => void handleRedeemInviteInline()}
                    className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    {redeemingInvite ? 'Validando...' : 'Resgatar convite'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {isMaintToday && (
                <div className="flex items-start gap-2.5 rounded-xl bg-[var(--warn-bg)] px-4 py-2.5 text-xs text-[var(--warn)]">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Hoje ({WEEKDAY_LABELS_PT[systemConfig.maintenanceWeekday]}) é o dia semanal de manutenção programada ({systemConfig.maintenanceNote}). Você pode jogar normalmente, mas Mesas inativas e mídias temporárias passam por limpeza hoje.
                  </span>
                </div>
              )}

              {economyEval && economyEval.level >= 1 && economyEval.message && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-xs ${
                    economyEval.level === 3
                      ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                      : 'bg-[var(--warn-bg)] text-[var(--warn)]'
                  }`}
                >
                  <span className="min-w-0 flex-1">{economyEval.message}</span>
                  <button
                    type="button"
                    onClick={() => setIdleMode('local')}
                    className="shrink-0 rounded-lg bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                  >
                    Usar Mesa Local (P2P)
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col justify-between rounded-2xl bg-[var(--bg-surface)] p-6 space-y-4">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      Criar Mesa Online (Mestre)
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      Gera um código curto (ex.: MK-7K9P) e QR Code leve para conectar jogadores em qualquer rede.
                    </p>
                    <div className="mt-4 space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)]">
                          Nome da Mesa (opcional)
                        </label>
                        <input
                          type="text"
                          value={onlineRoomNameInput}
                          onChange={(e) => setOnlineRoomNameInput(e.target.value)}
                          placeholder="Ex.: Sessão de Sexta"
                          className="mt-1 w-full rounded-lg px-3 py-2 text-xs"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-xs font-medium text-[var(--text-secondary)]">
                            Jogadores (máx. {maxPlayerSlots})
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={maxPlayerSlots}
                            value={Math.max(1, Math.min(onlinePlayerSlots, maxPlayerSlots))}
                            onChange={(e) => {
                              const v = Number(e.target.value) || 1;
                              setOnlinePlayerSlots(Math.max(1, Math.min(maxPlayerSlots, v)));
                            }}
                            className="font-mono-num mt-1 w-full rounded-lg px-3 py-2 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[var(--text-secondary)]">
                            Visibilidade
                          </label>
                          <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
                            <button
                              type="button"
                              onClick={() => setOnlineVisibility('private')}
                              className={`rounded-md py-1 text-[11px] font-medium transition-colors ${
                                onlineVisibility === 'private'
                                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              Privada
                            </button>
                            <button
                              type="button"
                              onClick={() => setOnlineVisibility('public')}
                              className={`rounded-md py-1 text-[11px] font-medium transition-colors ${
                                onlineVisibility === 'public'
                                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              Pública
                            </button>
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)]">
                          Campanha (opcional)
                        </label>
                        <input
                          type="text"
                          value={onlineCampaignInput}
                          onChange={(e) => setOnlineCampaignInput(e.target.value)}
                          placeholder="Ex.: Arco de Shibuya"
                          className="mt-1 w-full rounded-lg px-3 py-2 text-xs"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-subtle)] px-3 py-2.5">
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--text-primary)]">
                            Modo Potência Máxima
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            {canUseMaxMode
                              ? 'Sem restrições de economia para esta Mesa.'
                              : 'Indisponível no nível gratuito (Impulso de Mesa).'}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canUseMaxMode}
                          onClick={() =>
                            setOnlineMode((prev) => (prev === 'max' ? 'economy' : 'max'))
                          }
                          className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-40 ${
                            onlineMode === 'max' && canUseMaxMode
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                              : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          {onlineMode === 'max' && canUseMaxMode ? 'Ativo' : 'Desativado'}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={onlineBusy}
                        onClick={() =>
                          void onCreateOnlineRoom({
                            roomName: onlineRoomNameInput,
                            campaignLabel: onlineCampaignInput,
                            maxMembers: Math.min(
                              maxAllowedSlots,
                              Math.max(2, Math.min(onlinePlayerSlots, maxPlayerSlots) + 1)
                            ),
                            visibility: onlineVisibility,
                            mode: canUseMaxMode ? onlineMode : 'economy',
                          })
                        }
                        className="yuki-press flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
                      >
                        <span>{onlineBusy ? 'Criando Mesa' : 'Criar Mesa Online'}</span>
                        {onlineBusy && (
                          <span className="yuki-dots" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                          </span>
                        )}
                      </button>
                      {onlineBusy && onCancelOnlineAction && (
                        <button
                          type="button"
                          onClick={onCancelOnlineAction}
                          className="yuki-press rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                    {onlineBusy && (
                      <div className="yuki-load-track" aria-hidden="true">
                        <div className="yuki-load-bar" />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-2xl bg-[var(--bg-surface)] p-6 space-y-4">
                  <div className="space-y-3">
                    <div>
                      <h2 className="text-base font-semibold text-[var(--text-primary)]">
                        Entrar em Mesa Online (Jogador)
                      </h2>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        Leia o QR Code do Mestre ou digite o código curto da Mesa para conectar sua ficha.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)]">
                        Ficha para usar na Mesa
                      </label>
                      <TonalSelect
                        value={selectedIdleChar?.id || ''}
                        onChange={(val) => onSelectClientCharacter(val)}
                        placeholder="Nenhuma ficha criada (criaremos uma nova)"
                        size="sm"
                        className="mt-1 w-full"
                        options={characters.map((c) => ({
                          value: c.id,
                          label: `${c.name || 'Sem nome'} (${c.class || 'Sem classe'} · Nv. ${c.level})`,
                        }))}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)]">
                        Código da Mesa
                      </label>
                      <div className="mt-1 flex gap-2">
                        <input
                          type="text"
                          value={onlineCodeInput}
                          onChange={(e) => setOnlineCodeInput(e.target.value.toUpperCase())}
                          placeholder="MK-XXXXXX"
                          className="font-mono-num min-w-0 flex-1 rounded-lg px-3 py-2 text-xs uppercase"
                        />
                        <button
                          type="button"
                          onClick={() => setQrScanContext('online-join')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          Ler QR
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={!onlineCodeInput.trim() || onlineBusy}
                        onClick={async () => {
                          try {
                            await onJoinOnlineRoom(onlineCodeInput);
                          } catch (err) {
                            onNotify(
                              err instanceof Error
                                ? err.message
                                : 'Não foi possível entrar na Mesa.'
                            );
                          }
                        }}
                        className="yuki-press flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--bg-subtle)] py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-45 transition-colors"
                      >
                        <span>{onlineBusy ? 'Entrando' : 'Entrar na Mesa'}</span>
                        {onlineBusy && (
                          <span className="yuki-dots" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                          </span>
                        )}
                      </button>
                      {onlineBusy && onCancelOnlineAction && (
                        <button
                          type="button"
                          onClick={onCancelOnlineAction}
                          className="yuki-press rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                    {onlineBusy && (
                      <div className="yuki-load-track" aria-hidden="true">
                        <div className="yuki-load-bar" />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Saved Local Sessions (no auto-reconnect all) */}
              {savedOnlineSessions.length > 0 && (
                <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Sessões recentes salvas neste navegador
                    </h3>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Suas mesas criadas ficam listadas aqui. Toque para reconectar como Mestre quando quiser retomar.
                    </p>
                  </div>
                  <div className="divide-y divide-[var(--divider)]">
                    {savedOnlineSessions.slice(0, 5).map((s) => {
                      const isSavedHost = !s.hostUid || s.hostUid === fbUser?.uid;
                      return (
                        <div
                          key={s.roomId}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate">
                              <span className="font-medium text-[var(--text-primary)]">
                                {s.roomName}
                              </span>
                              <span className="font-mono-num ml-2 text-[11px] text-[var(--text-muted)]">
                                {s.roomId}
                              </span>
                              {s.campaignLabel && (
                                <span className="ml-2 text-[11px] text-[var(--text-secondary)]">
                                  · {s.campaignLabel}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                              <span>
                                {isSavedHost
                                  ? 'Você é o Mestre'
                                  : `Iniciada por ${s.hostDisplayName || 'Mestre'}`}
                              </span>
                              <span>·</span>
                              <span
                                className={
                                  s.wasActive ? 'text-[var(--ok)] font-medium' : 'text-[var(--text-muted)]'
                                }
                              >
                                {s.wasActive ? 'Sessão aberta' : 'Encerrada'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={onlineBusy}
                              onClick={() => {
                                setOnlineCodeInput(s.roomId);
                                const action =
                                  isSavedHost && onResumeOnlineHost
                                    ? onResumeOnlineHost(s.roomId)
                                    : onJoinOnlineRoom(s.roomId);
                                void action.catch((err) =>
                                  onNotify(
                                    err instanceof Error
                                      ? err.message
                                      : 'Não foi possível reconectar à Mesa.'
                                  )
                                );
                              }}
                              className="rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40 whitespace-nowrap"
                            >
                              {isSavedHost
                                ? s.wasActive
                                  ? 'Reconectar como Mestre'
                                  : 'Reabrir como Mestre'
                                : 'Entrar'}
                            </button>
                            {onRemoveSavedOnlineSession && (
                              <button
                                type="button"
                                onClick={() => onRemoveSavedOnlineSession(s.roomId)}
                                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                                aria-label="Remover sessão salva"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Optional Public Rooms Browser (manual refresh to save reads) */}
              <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Mesas públicas ativas
                    </h3>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Mesas marcadas como Públicas podem ser encontradas por qualquer usuário aprovado.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={loadingPublicRooms}
                    onClick={() => void handleLoadPublicRooms()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${loadingPublicRooms ? 'animate-spin' : ''}`}
                    />
                    {loadingPublicRooms ? 'Buscando...' : 'Buscar Mesas'}
                  </button>
                </div>
                {publicRooms.length > 0 && (
                  <div className="divide-y divide-[var(--divider)]">
                    {publicRooms.map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate">
                            <span className="font-medium text-[var(--text-primary)]">
                              {r.name}
                            </span>
                            <span className="font-mono-num ml-2 text-[11px] text-[var(--text-muted)]">
                              {r.id} · {r.memberCount}/{r.maxMembers}
                            </span>
                            {r.campaignLabel && (
                              <span className="ml-2 text-[11px] text-[var(--text-secondary)]">
                                · {r.campaignLabel}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            Iniciada por {r.hostDisplayName || 'Mestre'}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(r.locked) || onlineBusy}
                          onClick={() => {
                            setOnlineCodeInput(r.id);
                            void onJoinOnlineRoom(r.id).catch((err) =>
                              onNotify(
                                err instanceof Error
                                  ? err.message
                                  : 'Não foi possível entrar na Mesa.'
                              )
                            );
                          }}
                          className="rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40"
                        >
                          {r.locked ? 'Trancada' : 'Entrar'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        ) : (
          <div className="space-y-4">
            {savedLocalHostSession && onResumeLocalHost && (
              <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Radio className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                      <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                        Retomar Mesa Local como Mestre
                      </h2>
                    </div>
                    <p className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                      {savedLocalHostSession.players.length} jogador(es) ·{' '}
                      {savedLocalHostSession.feed.length} evento(s) no feed
                      {savedLocalHostSession.localLanOpen ? ' · Sala local' : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onResumeLocalHost}
                      className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                    >
                      Retomar como Mestre
                    </button>
                    {onDiscardSavedLocalHost && (
                      <button
                        type="button"
                        onClick={onDiscardSavedLocalHost}
                        className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                      >
                        Descartar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col justify-between rounded-2xl bg-[var(--bg-surface)] p-6">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Abrir Mesa (Mestre)
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    Controle fichas, PV, Energia, rolagens e mensagens direto no navegador.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onStartHost}
                  className="mt-6 w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                >
                  Criar mesa como Mestre
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl bg-[var(--bg-surface)] p-6">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Entrar na Mesa (Jogador)
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    Conecte sua ficha lendo o QR Code compacto (YK3) ou colando o convite do Mestre.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onStartClient}
                  className="mt-6 w-full rounded-lg bg-[var(--bg-subtle)] py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                >
                  Entrar como Jogador
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wifi className="h-4 w-4 text-[var(--text-secondary)]" />
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Salas locais abertas
                  </h3>
                </div>
                <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                  {localLanRooms.length > 0
                    ? `${localLanRooms.length} encontrada(s)`
                    : 'Procurando...'}
                </span>
              </div>

              {localLanRooms.length === 0 ? (
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Nenhuma sala aberta neste navegador. Entre aparelhos diferentes, use o QR Code (YK3) ou a Mesa Online.
                </p>
              ) : (
                <div className="divide-y divide-[var(--divider)]">
                  {localLanRooms.map((room) => (
                    <div
                      key={`${room.roomId}:${room.hostSessionId}`}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                            {room.roomName}
                          </span>
                          <span className="font-mono-num text-[11px] text-[var(--ok)]">
                            Aberta
                          </span>
                        </div>
                        <div className="font-mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">
                          Mestre: {room.hostName} · {room.playerCount} jogador(es) · {room.roomId}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={localLanBusy}
                        onClick={() => onJoinLocalLanRoom?.(room)}
                        className="shrink-0 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors"
                      >
                        {localLanBusy ? 'Entrando...' : 'Entrar'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--bg-subtle)]/70 px-4 py-2.5 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Info className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            <span>
              {idleMode === 'local'
                ? 'Sem custo de servidor. Reconexão, QR YK3 e moderação estão detalhados na Documentação.'
                : 'Sincronização em nuvem entre redes diferentes. Veja regras de vagas e moderação na Documentação.'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {onOpenDocs && (
              <button
                type="button"
                onClick={onOpenDocs}
                className="rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:opacity-80 transition-opacity"
              >
                Abrir Documentação
              </button>
            )}
            {idleMode === 'local' && onlineCfg.configured && (
              <button
                type="button"
                onClick={() => setIdleMode('online')}
                className="rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:opacity-80 transition-opacity"
              >
                Mesa Online
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* ---------- HOST (MESTRE) VIEW ---------- */
  if (role === 'host') {
    const isOnlineHost = transport === 'online' && Boolean(onlineRoom);

    return (
      <div className="mx-auto w-full max-w-5xl space-y-6">
        {qrModalElement}

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-[var(--ok)]" />
              <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                {isOnlineHost ? 'Mesa Online · Mestre' : 'Mesa Local · Mestre'}
              </h1>
            </div>
            <p className="font-mono-num mt-1 text-xs text-[var(--text-secondary)]">
              {connectedPlayers.filter((p) => p.status === 'connected').length}{' '}
              jogador(es) conectado(s) ·{' '}
              {isOnlineHost
                ? `Mesa ${onlineRoom?.id} · ${onlineRoom?.visibility === 'public' ? 'Pública' : 'Privada'}${
                    onlineRoom?.hostDisplayName ? ` · iniciada por ${onlineRoom.hostDisplayName}` : ''
                  }${
                    onlinePingMs ? ` · ${onlinePingMs} ms` : ''
                  }`
                : 'conexão direta P2P'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {msgEnabled && onOpenMesaMsg && (
              <button
                type="button"
                onClick={() => onOpenMesaMsg()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                <MessageSquare className="h-4 w-4" />
                <span>MSG da Mesa</span>
                {(mesaMsgAccountsCount > 0 || mesaMsgThreadsCount > 0) && (
                  <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    · {mesaMsgThreadsCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenDice}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            >
              <Dices className="h-4 w-4" />
              Rolar Dados
            </button>
            {isOnlineHost ? (
              <button
                type="button"
                onClick={() => setShowOnlineInviteBox((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <QrCode className="h-4 w-4" />
                {showOnlineInviteBox ? 'Ocultar código' : 'Código / QR da Mesa'}
              </button>
            ) : (
              <>
                {onToggleLocalLanOpen && (
                  <button
                    type="button"
                    onClick={onToggleLocalLanOpen}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                      localLanOpen
                        ? 'bg-[var(--ok-bg)] text-[var(--ok)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                    }`}
                    title="Torna esta mesa visível para outras abas/janelas deste navegador sem QR Code"
                  >
                    <Wifi className="h-4 w-4" />
                    {localLanOpen ? 'Sala local aberta' : 'Abrir sala local'}
                  </button>
                )}
                {!pendingInvite && (
                  <button
                    type="button"
                    onClick={() => {
                      setAnswerInput('');
                      onCreateInvite();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                  >
                    <UserPlus className="h-4 w-4" />
                    Convidar jogador
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={onLeaveMesa}
              className="rounded-lg px-3 py-2 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
            >
              Encerrar mesa
            </button>
          </div>
        </div>

        {/* Local LAN discovery notice */}
        {!isOnlineHost && localLanOpen && (
          <div className="flex items-start gap-2.5 rounded-xl bg-[var(--ok-bg)] px-4 py-2.5 text-xs text-[var(--ok)]">
            <Wifi className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Sala local aberta: visível neste navegador para entrar com 1 clique (sem QR e sem internet). Para outros aparelhos no Wi-Fi, use o botão “Convidar jogador” e o QR compacto (YK3).
            </span>
          </div>
        )}

        {/* Online Host Maintenance / Economy Notice */}
        {isOnlineHost && isMaintToday && (
          <div className="flex items-start gap-2.5 rounded-xl bg-[var(--warn-bg)] px-4 py-2.5 text-xs text-[var(--warn)]">
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Dia semanal de manutenção ({WEEKDAY_LABELS_PT[systemConfig.maintenanceWeekday]}): Mesas inativas e mídias temporárias passam por limpeza programada hoje.
            </span>
          </div>
        )}
        {isOnlineHost && economyEval && economyEval.level >= 1 && economyEval.message && (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs leading-relaxed ${
              economyEval.level === 3
                ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                : 'bg-[var(--warn-bg)] text-[var(--warn)]'
            }`}
          >
            {economyEval.message}
          </div>
        )}

        {/* Online Room Invite Box */}
        {isOnlineHost && onlineRoom && showOnlineInviteBox && (
          <div className="rounded-2xl bg-[var(--bg-surface)] p-6 space-y-5">
            <div className="grid grid-cols-1 items-center gap-6 sm:grid-cols-[auto_1fr]">
              <div className="flex flex-col items-center gap-2">
                <QrCodeBox
                  value={formatOnlineRoomQrValue(onlineRoom.id)}
                  size={188}
                  onReload={onRenewInviteExpiry}
                  reloadLabel="Recarregar QR"
                />
                <span className="text-[11px] text-[var(--text-muted)]">
                  Toque no QR para ampliar
                </span>
              </div>
              <div className="space-y-3 min-w-0">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    {onlineRoom.name}
                    {onlineRoom.campaignLabel && (
                      <span className="ml-2 text-xs font-normal text-[var(--text-secondary)]">
                        · {onlineRoom.campaignLabel}
                      </span>
                    )}
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    Peça para cada jogador abrir <strong className="font-medium text-[var(--text-primary)]">Mesa → Mesa Online → Entrar em Mesa Online</strong> e ler este QR Code ou digitar o código abaixo.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="font-mono-num rounded-xl bg-[var(--bg-subtle)] px-4 py-2 text-lg font-semibold tracking-wider text-[var(--text-primary)]">
                    {onlineRoom.id}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyCode('online-room', onlineRoom.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                  >
                    {copiedId === 'online-room' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copiar código
                      </>
                    )}
                  </button>
                  {onToggleRoomLock && (
                    <button
                      type="button"
                      onClick={() => onToggleRoomLock(!onlineRoom.locked)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                        onlineRoom.locked
                          ? 'bg-[var(--warn-bg)] text-[var(--warn)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                      }`}
                    >
                      {onlineRoom.locked ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Destrancar entradas
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          Trancar Mesa
                        </>
                      )}
                    </button>
                  )}
                  {onRenewInviteExpiry && (
                    <button
                      type="button"
                      onClick={onRenewInviteExpiry}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Renovar validade
                    </button>
                  )}
                </div>

                <div className="font-mono-num flex flex-wrap gap-3 text-[11px] text-[var(--text-muted)]">
                  <span>
                    Jogadores: {Math.max(0, onlineRoom.memberCount - 1)}/
                    {Math.max(1, onlineRoom.maxMembers - 1)}
                  </span>
                  <span>
                    Modo: {onlineRoom.mode === 'max' ? 'Potência Máxima' : 'Econômico'}
                  </span>
                  {formatInviteRemaining() && (
                    <span>Validade do convite: {formatInviteRemaining()}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Online Members Moderation & Session Usage (visible only to Mestre) */}
            {onlineMembers.filter((m) => m.role !== 'host').length > 0 && (
              <div className="border-t border-[var(--divider)] pt-4 space-y-2">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Participantes e uso desta sessão
                </div>
                <div className="divide-y divide-[var(--divider)]">
                  {onlineMembers
                    .filter((m) => m.role !== 'host')
                    .map((m) => {
                      const bannedMs = m.bannedUntil?.toMillis?.() ?? 0;
                      const isBanned = m.status === 'kicked' && bannedMs > Date.now();
                      return (
                        <div
                          key={m.uid}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-[var(--text-primary)]">
                              {m.displayName}
                            </span>
                            <span className="ml-1.5 text-[11px] text-[var(--text-secondary)]">
                              ({m.characterName})
                            </span>
                            <span className="font-mono-num ml-2 text-[11px] text-[var(--text-muted)]">
                              {typeof m.pingMs === 'number' ? `${m.pingMs} ms` : '— ms'} ·{' '}
                              {m.packetsSession || 0} pct ·{' '}
                              {formatBytesCompact(m.bytesSession || 0)}
                            </span>
                            {m.muted && (
                              <span className="ml-2 text-[11px] text-[var(--warn)]">
                                Silenciado
                              </span>
                            )}
                            {m.status === 'kicked' && (
                              <span className="ml-2 text-[11px] text-[var(--danger)]">
                                {isBanned ? 'Banido (1h)' : 'Removido'}
                              </span>
                            )}
                          </div>
                          {onModerateMember && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {m.status === 'active' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onModerateMember(
                                        m.uid,
                                        m.muted ? 'unmute' : 'mute'
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
                                  >
                                    {m.muted ? (
                                      <>
                                        <Volume2 className="h-3 w-3" /> Reativar
                                      </>
                                    ) : (
                                      <>
                                        <VolumeX className="h-3 w-3" /> Silenciar
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onModerateMember(m.uid, 'kick')}
                                    className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                                  >
                                    Expulsar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onModerateMember(m.uid, 'temp_ban')}
                                    className="rounded-lg bg-[var(--danger-bg)] px-2.5 py-1 text-[11px] text-[var(--danger)]"
                                  >
                                    Ban 1h
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onModerateMember(m.uid, 'restore')}
                                  className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-primary)]"
                                >
                                  Permitir volta
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Pending Local P2P Invite Panel */}
        {!isOnlineHost && pendingInvite && (
          <div className="rounded-2xl bg-[var(--bg-surface)] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Conectar novo jogador
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Peça para o jogador ler este QR Code (ou colar o código), e depois leia o QR de resposta dele aqui.
                </p>
              </div>
              <button
                type="button"
                onClick={onCancelInvite}
                className="rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                Cancelar
              </button>
            </div>

            {pendingInvite.creating ? (
              <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                Gerando código local de conexão...
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-[auto_1fr]">
                <div className="flex flex-col items-center gap-2 max-w-full">
                  <QrCodeBox
                    value={pendingInvite.offerCode}
                    size={236}
                    onReload={onCreateInvite}
                    reloadLabel="Gerar novo QR"
                  />
                  <span className="text-[11px] text-[var(--text-muted)]">
                    1. Convite do Mestre (toque para ampliar)
                  </span>
                </div>

                <div className="space-y-4 min-w-0">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-medium text-[var(--text-secondary)]">
                        Código do convite (envie ao jogador)
                      </label>
                      <button
                        type="button"
                        onClick={() => copyCode('offer', pendingInvite.offerCode)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                      >
                        {copiedId === 'offer' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copiar código
                          </>
                        )}
                      </button>
                    </div>
                    <textarea
                      readOnly
                      rows={2}
                      value={pendingInvite.offerCode}
                      onClick={(e) => e.currentTarget.select()}
                      className="font-mono-num mt-1.5 w-full rounded-lg px-3 py-2 text-[11px] text-[var(--text-secondary)]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      2. Resposta do jogador (QR Code ou texto)
                    </label>
                    <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={answerInput}
                        onChange={(e) => setAnswerInput(e.target.value)}
                        placeholder="YK3:... / YK2:... / YK1:..."
                        className="font-mono-num min-w-0 flex-1 rounded-lg px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={acceptingAnswer || waitingConnect}
                        onClick={() => setQrScanContext('host-answer')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40 transition-colors whitespace-nowrap"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Ler QR Code
                      </button>
                      <button
                        type="button"
                        disabled={
                          !answerInput.trim() || acceptingAnswer || waitingConnect
                        }
                        onClick={async () => {
                          setAcceptingAnswer(true);
                          try {
                            await onAcceptAnswer(pendingInvite.peerId, answerInput);
                            setAnswerInput('');
                            setWaitingConnect(true);
                            onNotify('Resposta aceita. Conectando jogador...');
                          } catch (err) {
                            setWaitingConnect(false);
                            onNotify(
                              err instanceof Error ? err.message : 'Código inválido.'
                            );
                          } finally {
                            setAcceptingAnswer(false);
                          }
                        }}
                        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors whitespace-nowrap"
                      >
                        {acceptingAnswer || waitingConnect
                          ? 'Conectando...'
                          : 'Conectar jogador'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main Grid: Connected Players + Mesa Feed */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px] lg:items-start">
          {/* Players */}
          <div className="space-y-4">
            {connectedPlayers.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-surface)] px-6 py-12 text-center">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Nenhum jogador conectado ainda
                </p>
                <p className="mx-auto mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
                  {isOnlineHost
                    ? `Compartilhe o código ${onlineRoom?.id || ''} ou o QR Code acima com os jogadores.`
                    : 'Clique em “Convidar jogador” para gerar o código ou QR Code de pareamento local.'}
                </p>
              </div>
            ) : (
              connectedPlayers.map((pl) => {
                const c = pl.character;
                const mode = grantModeByPeer[pl.peerId] || 'none';
                const itemDraft = itemDraftByPeer[pl.peerId] || { name: '', qty: 1 };
                const spellDraft = spellDraftByPeer[pl.peerId] || {
                  personaIdx: 0,
                  name: '',
                  type: '',
                  tier: 1,
                  effect: '',
                };

                const pushChange = (nextChar: Character, notice?: string, feedText?: string) => {
                  onMasterUpdatePlayer(
                    pl.peerId,
                    recalcCharacter(nextChar),
                    notice,
                    feedText
                  );
                };

                return (
                  <article
                    key={pl.peerId}
                    className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-5"
                  >
                    {/* Player Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                          {c.portraitImage ? (
                            <img
                              src={c.portraitImage}
                              alt={c.name || 'Retrato'}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <User className="h-5 w-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="truncate text-base font-semibold text-[var(--text-primary)]">
                              {c.name || 'Sem nome'}
                            </h3>
                            <span
                              className={`text-[11px] font-medium ${
                                pl.status === 'connected'
                                  ? 'text-[var(--ok)]'
                                  : 'text-[var(--danger)]'
                              }`}
                            >
                              · {pl.status === 'connected' ? 'Conectado' : 'Desconectado'}
                            </span>
                            {pl.muted && (
                              <span className="text-[11px] font-medium text-[var(--warn)]">
                                · Silenciado
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-[var(--text-secondary)]">
                            {pl.playerName} · {c.class || 'Sem classe'} · Nv. {c.level}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {!isOnlineHost && pl.status !== 'connected' && (
                          <button
                            type="button"
                            disabled={Boolean(pendingInvite)}
                            onClick={() => {
                              setAnswerInput('');
                              onCreateInvite();
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors"
                            title={
                              pendingInvite
                                ? 'Já existe um convite aberto acima'
                                : 'Gerar novo convite para reconectar este jogador'
                            }
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>{pendingInvite ? 'Convite aberto' : 'Reconectar'}</span>
                          </button>
                        )}
                        {!isOnlineHost && onLocalToggleMute && (
                          <button
                            type="button"
                            onClick={() => onLocalToggleMute(pl.peerId)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              pl.muted
                                ? 'bg-[var(--warn-bg)] text-[var(--warn)]'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                            }`}
                            title={
                              pl.muted
                                ? 'Reativar envio de mensagens deste jogador'
                                : 'Bloquear envio de mensagens deste jogador'
                            }
                          >
                            {pl.muted ? (
                              <>
                                <Volume2 className="h-3.5 w-3.5" />
                                <span>Reativar</span>
                              </>
                            ) : (
                              <>
                                <VolumeX className="h-3.5 w-3.5" />
                                <span>Silenciar</span>
                              </>
                            )}
                          </button>
                        )}
                        {msgEnabled && onOpenMesaMsg && (
                          <button
                            type="button"
                            onClick={() => onOpenMesaMsg(c.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>Mandar MSG</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onInspectPlayerSheet(pl.peerId)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Ficha completa</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDisconnectPlayer(pl.peerId)}
                          className="rounded-lg p-1.5 text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                          aria-label={`Expulsar ${pl.playerName}`}
                          title="Expulsar jogador"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Live PV & Energia Controls */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--text-secondary)]">PV</span>
                          <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                            {c.pv.current} / {c.pv.max}
                          </span>
                        </div>
                        <div className="mt-2.5 flex items-center gap-1.5">
                          {[-5, -1].map((delta) => (
                            <button
                              key={delta}
                              type="button"
                              onClick={() => {
                                const nextVal = Math.max(0, c.pv.current + delta);
                                pushChange(
                                  { ...c, pv: { ...c.pv, current: nextVal } },
                                  `PV ajustado para ${nextVal}/${c.pv.max}`
                                );
                              }}
                              className="font-mono-num flex-1 rounded-lg bg-[var(--bg-surface)] py-1.5 text-xs font-medium hover:opacity-80 transition-opacity"
                            >
                              {delta}
                            </button>
                          ))}
                          <input
                            type="number"
                            min={0}
                            value={c.pv.current}
                            onChange={(e) => {
                              const nextVal = Math.max(0, Number(e.target.value) || 0);
                              pushChange(
                                { ...c, pv: { ...c.pv, current: nextVal } },
                                `PV atualizado para ${nextVal}/${c.pv.max}`
                              );
                            }}
                            className="font-mono-num w-14 rounded-lg bg-[var(--bg-surface)] py-1.5 text-center text-xs font-semibold sm:w-16"
                          />
                          {[1, 5].map((delta) => (
                            <button
                              key={delta}
                              type="button"
                              onClick={() => {
                                const nextVal = Math.max(0, c.pv.current + delta);
                                pushChange(
                                  { ...c, pv: { ...c.pv, current: nextVal } },
                                  `PV ajustado para ${nextVal}/${c.pv.max}`
                                );
                              }}
                              className="font-mono-num min-w-0 flex-1 rounded-lg bg-[var(--bg-surface)] py-1.5 text-xs font-medium hover:opacity-80 transition-opacity"
                            >
                              +{delta}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[var(--text-secondary)]">
                            Energia
                          </span>
                          <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                            {c.energia.current} / {c.energia.max}
                          </span>
                        </div>
                        <div className="mt-2.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const nextVal = c.energia.current - 1;
                              pushChange(
                                { ...c, energia: { ...c.energia, current: nextVal } },
                                `Energia ajustada para ${nextVal}/${c.energia.max}`
                              );
                            }}
                            className="font-mono-num min-w-0 flex-1 rounded-lg bg-[var(--bg-surface)] py-1.5 text-xs font-medium hover:opacity-80 transition-opacity"
                          >
                            -1
                          </button>
                          <input
                            type="number"
                            value={c.energia.current}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              const nextVal = Number.isNaN(raw) ? 0 : raw;
                              pushChange(
                                { ...c, energia: { ...c.energia, current: nextVal } },
                                `Energia atualizada para ${nextVal}/${c.energia.max}`
                              );
                            }}
                            className="font-mono-num w-16 rounded-lg bg-[var(--bg-surface)] py-1.5 text-center text-xs font-semibold sm:w-20"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextVal = c.energia.current + 1;
                              pushChange(
                                { ...c, energia: { ...c.energia, current: nextVal } },
                                `Energia ajustada para ${nextVal}/${c.energia.max}`
                              );
                            }}
                            className="font-mono-num min-w-0 flex-1 rounded-lg bg-[var(--bg-surface)] py-1.5 text-xs font-medium hover:opacity-80 transition-opacity"
                          >
                            +1
                          </button>
                        </div>
                      </div>
                    </div>

                    {c.systemId && c.systemId !== CORE_GRIMORIO_PLUGIN_ID && c.customData && (
                      <div className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                        Ficha personalizada: abra &ldquo;Ficha completa&rdquo; para ajustar os recursos deste sistema.
                      </div>
                    )}

                    {/* Quick Status & Resources */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <label className="block text-[11px] text-[var(--text-secondary)]">
                          RD
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={c.rd}
                          onChange={(e) =>
                            pushChange({
                              ...c,
                              rd: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="font-mono-num mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--text-secondary)]">
                          Pts. Aspecto
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={c.ptsAspec}
                          onChange={(e) =>
                            pushChange({
                              ...c,
                              ptsAspec: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="font-mono-num mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--text-secondary)]">
                          PR
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.25"
                          value={c.extra.pr || 0}
                          onChange={(e) =>
                            pushChange({
                              ...c,
                              extra: {
                                ...c.extra,
                                pr: Math.max(0, Number(e.target.value) || 0),
                              },
                            })
                          }
                          className="font-mono-num mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--text-secondary)]">
                          Status / Bloqueios
                        </label>
                        <input
                          type="text"
                          value={c.extra.statusBlocks}
                          placeholder="Nenhum"
                          onChange={(e) =>
                            pushChange({
                              ...c,
                              extra: { ...c.extra, statusBlocks: e.target.value },
                            })
                          }
                          className="mt-1 w-full rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>

                    {/* Grant Actions: Item or Spell */}
                    <div className="border-t border-[var(--divider)] pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setGrantModeByPeer((prev) => ({
                              ...prev,
                              [pl.peerId]: mode === 'item' ? 'none' : 'item',
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                            mode === 'item'
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                          }`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Dar item
                        </button>
                        <button
                          type="button"
                          disabled={c.personas.length === 0}
                          onClick={() =>
                            setGrantModeByPeer((prev) => ({
                              ...prev,
                              [pl.peerId]: mode === 'spell' ? 'none' : 'spell',
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                            mode === 'spell'
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]'
                          }`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Dar magia
                        </button>
                        {c.personas.length === 0 && (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            Sem persona para receber magia
                          </span>
                        )}
                      </div>

                      {mode === 'item' && (
                        <div className="mt-3 flex flex-col gap-2 rounded-xl bg-[var(--bg-subtle)] p-3 sm:flex-row sm:items-end">
                          <div className="min-w-0 flex-1">
                            <label className="block text-[11px] text-[var(--text-secondary)]">
                              Item
                            </label>
                            <input
                              type="text"
                              value={itemDraft.name}
                              onChange={(e) =>
                                setItemDraftByPeer((prev) => ({
                                  ...prev,
                                  [pl.peerId]: { ...itemDraft, name: e.target.value },
                                }))
                              }
                              placeholder="Ex.: Poção de Cura, Chave..."
                              className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                            />
                          </div>
                          <div className="w-24">
                            <label className="block text-[11px] text-[var(--text-secondary)]">
                              Qtd.
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={itemDraft.qty}
                              onChange={(e) =>
                                setItemDraftByPeer((prev) => ({
                                  ...prev,
                                  [pl.peerId]: {
                                    ...itemDraft,
                                    qty: Math.max(1, Number(e.target.value) || 1),
                                  },
                                }))
                              }
                              className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={!itemDraft.name.trim()}
                            onClick={() => {
                              const name = itemDraft.name.trim();
                              const qty = Math.max(1, itemDraft.qty);
                              pushChange(
                                {
                                  ...c,
                                  equipment: {
                                    ...c.equipment,
                                    items: [...c.equipment.items, { name, qty }],
                                  },
                                },
                                `Mestre enviou ${qty}x ${name}`,
                                `${hostName} enviou ${qty}x ${name} para ${c.name || pl.playerName}`
                              );
                              setItemDraftByPeer((prev) => ({
                                ...prev,
                                [pl.peerId]: { name: '', qty: 1 },
                              }));
                              setGrantModeByPeer((prev) => ({
                                ...prev,
                                [pl.peerId]: 'none',
                              }));
                            }}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Enviar
                          </button>
                        </div>
                      )}

                      {mode === 'spell' && c.personas.length > 0 && (
                        <div className="mt-3 space-y-2.5 rounded-xl bg-[var(--bg-subtle)] p-3">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div>
                              <label className="block text-[11px] text-[var(--text-secondary)]">
                                Persona
                              </label>
                              <TonalSelect
                                value={String(spellDraft.personaIdx)}
                                onChange={(val) =>
                                  setSpellDraftByPeer((prev) => ({
                                    ...prev,
                                    [pl.peerId]: {
                                      ...spellDraft,
                                      personaIdx: Number(val) || 0,
                                    },
                                  }))
                                }
                                surface="surface"
                                size="xs"
                                className="mt-1 w-full"
                                options={c.personas.map((p, idx) => ({
                                  value: String(idx),
                                  label: `${p.name || `Persona ${idx + 1}`} (${p.spells.length}/${MAX_PERSONA_SPELLS})`,
                                }))}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[var(--text-secondary)]">
                                Nome da Magia
                              </label>
                              <input
                                type="text"
                                value={spellDraft.name}
                                onChange={(e) =>
                                  setSpellDraftByPeer((prev) => ({
                                    ...prev,
                                    [pl.peerId]: { ...spellDraft, name: e.target.value },
                                  }))
                                }
                                placeholder="Ex.: Agilao"
                                className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] text-[var(--text-secondary)]">
                                  Tipo
                                </label>
                                <input
                                  type="text"
                                  value={spellDraft.type}
                                  onChange={(e) =>
                                    setSpellDraftByPeer((prev) => ({
                                      ...prev,
                                      [pl.peerId]: { ...spellDraft, type: e.target.value },
                                    }))
                                  }
                                  placeholder="Fogo"
                                  className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-[var(--text-secondary)]">
                                  Tier
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.25"
                                  value={spellDraft.tier}
                                  onChange={(e) =>
                                    setSpellDraftByPeer((prev) => ({
                                      ...prev,
                                      [pl.peerId]: {
                                        ...spellDraft,
                                        tier: Math.max(0, Number(e.target.value) || 0),
                                      },
                                    }))
                                  }
                                  className="font-mono-num mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                                />
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                            <div className="min-w-0 flex-1">
                              <label className="block text-[11px] text-[var(--text-secondary)]">
                                Efeito
                              </label>
                              <input
                                type="text"
                                value={spellDraft.effect}
                                onChange={(e) =>
                                  setSpellDraftByPeer((prev) => ({
                                    ...prev,
                                    [pl.peerId]: { ...spellDraft, effect: e.target.value },
                                  }))
                                }
                                placeholder="Descrição rápida do efeito..."
                                className="mt-1 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={!spellDraft.name.trim()}
                              onClick={() => {
                                const targetPersona = c.personas[spellDraft.personaIdx];
                                if (!targetPersona) return;
                                if (targetPersona.spells.length >= MAX_PERSONA_SPELLS) {
                                  onNotify(
                                    `Esta persona já atingiu o limite de ${MAX_PERSONA_SPELLS} magias.`
                                  );
                                  return;
                                }
                                const newSpell: Spell = {
                                  name: spellDraft.name.trim(),
                                  type: spellDraft.type.trim(),
                                  category: '',
                                  tier: spellDraft.tier,
                                  range: '',
                                  target: '',
                                  uses: '',
                                  repress: '',
                                  effect: spellDraft.effect.trim(),
                                };
                                const nextPersonas = c.personas.map((p, idx) =>
                                  idx === spellDraft.personaIdx
                                    ? { ...p, spells: [...p.spells, newSpell] }
                                    : p
                                );
                                pushChange(
                                  { ...c, personas: nextPersonas },
                                  `Mestre enviou magia: ${newSpell.name}`,
                                  `${hostName} concedeu a magia ${newSpell.name} para ${c.name || pl.playerName}`
                                );
                                setSpellDraftByPeer((prev) => ({
                                  ...prev,
                                  [pl.peerId]: {
                                    personaIdx: 0,
                                    name: '',
                                    type: '',
                                    tier: 1,
                                    effect: '',
                                  },
                                }));
                                setGrantModeByPeer((prev) => ({
                                  ...prev,
                                  [pl.peerId]: 'none',
                                }));
                              }}
                              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors"
                            >
                              <Send className="h-3.5 w-3.5" />
                              Enviar magia
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Mesa Feed */}
          <MesaFeedPanel feed={feed} />
        </div>
      </div>
    );
  }

  /* ---------- CLIENT (JOGADOR) VIEW ---------- */
  const selectedChar = characters.find((c) => c.id === clientCharacterId) ?? null;
  const isOnlineClient = transport === 'online';

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      {qrModalElement}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Radio
              className={`h-4 w-4 ${
                clientStatus === 'connected'
                  ? 'text-[var(--ok)]'
                  : 'text-[var(--text-muted)]'
              }`}
            />
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              {isOnlineClient ? 'Mesa Online · Jogador' : 'Mesa Local · Jogador'}
            </h1>
          </div>
          <p className="font-mono-num mt-1 text-xs text-[var(--text-secondary)]">
            {clientStatus === 'connected'
              ? `Conectado à Mesa de ${hostName}${
                  isOnlineClient && onlineRoom ? ` (${onlineRoom.id})` : ''
                }${
                  isOnlineClient && onlineRoom?.hostDisplayName
                    ? ` · iniciada por ${onlineRoom.hostDisplayName}`
                    : ''
                }${isOnlineClient && onlinePingMs ? ` · ${onlinePingMs} ms` : ''}. Alterações feitas pelo Mestre atualizam sua ficha automaticamente.`
              : isOnlineClient
              ? `Entrando na Mesa ${onlineRoom?.id || ''}...`
              : 'Leia o QR Code do Mestre ou cole o código de convite abaixo.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {clientStatus === 'connected' && (
            <button
              type="button"
              onClick={onOpenDice}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
            >
              <Dices className="h-4 w-4" />
              Rolar Dados
            </button>
          )}
          <button
            type="button"
            onClick={onLeaveMesa}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Sair da mesa
          </button>
        </div>
      </div>

      {/* Client Muted Notice */}
      {clientMuted && (
        <div className="flex items-start gap-2.5 rounded-xl bg-[var(--warn-bg)] px-4 py-2.5 text-xs text-[var(--warn)]">
          <VolumeX className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Você está silenciado pelo Mestre: ficha e rolagens seguem ativas, envio de mensagens está bloqueado.
          </span>
        </div>
      )}

      {/* Client Online Maintenance & Economy Notice */}
      {isOnlineClient && isMaintToday && (
        <div className="flex items-start gap-2.5 rounded-xl bg-[var(--warn-bg)] px-4 py-2.5 text-xs text-[var(--warn)]">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Dia semanal de manutenção ({WEEKDAY_LABELS_PT[systemConfig.maintenanceWeekday]}): Mesas inativas e mídias temporárias passam por limpeza programada hoje.
          </span>
        </div>
      )}
      {isOnlineClient && economyEval && economyEval.level >= 1 && economyEval.message && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs leading-relaxed ${
            economyEval.level === 3
              ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
              : 'bg-[var(--warn-bg)] text-[var(--warn)]'
          }`}
        >
          {economyEval.message}
        </div>
      )}

      {/* Character Selection */}
      <div className="rounded-2xl bg-[var(--bg-surface)] p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 flex-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Ficha compartilhada com o Mestre
            </label>
            <TonalSelect
              value={clientCharacterId || ''}
              onChange={(val) => onSelectClientCharacter(val)}
              placeholder="Nenhuma ficha criada"
              size="md"
              className="mt-1.5 w-full"
              options={characters.map((c) => ({
                value: c.id,
                label: `${c.name || 'Sem nome'} (${c.class || 'Sem classe'} · Nv. ${c.level})`,
              }))}
            />
          </div>
          {selectedChar && (
            <button
              type="button"
              onClick={() => onOpenClientSheet(selectedChar.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir minha ficha
            </button>
          )}
        </div>
      </div>

      {/* Handshake / Connection */}
      {clientStatus !== 'connected' ? (
        isOnlineClient ? (
          <div className="yuki-reveal rounded-2xl bg-[var(--bg-surface)] p-6 space-y-3 text-center">
            <h2 className="inline-flex items-center justify-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <span>Sincronizando com a Mesa {onlineRoom?.id || ''}</span>
              <span className="yuki-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </h2>
            <div className="mx-auto max-w-xs yuki-load-track" aria-hidden="true">
              <div className="yuki-load-bar" />
            </div>
            <p className="mx-auto max-w-md text-xs text-[var(--text-secondary)]">
              Aguardando a resposta inicial do Mestre. Certifique-se de que o Mestre está com a Mesa aberta na tela dele.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl bg-[var(--bg-surface)] p-6 space-y-5">
            {clientWasConnected && (
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 space-y-3">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Você foi desconectado da Mesa de {hostName}
                  </h2>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    As conversas, grupos e o Meta da Mesa dependem dela estar aberta e conectada para se manterem sincronizados.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {hasReconnectCode && onClientRetryReconnect && (
                    <button
                      type="button"
                      disabled={
                        reconnectCooldownSec > 0 ||
                        clientStatus === 'generating' ||
                        clientStatus === 'waiting_host'
                      }
                      onClick={onClientRetryReconnect}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          clientStatus === 'generating' ? 'animate-spin' : ''
                        }`}
                      />
                      <span>
                        {clientStatus === 'generating'
                          ? 'Gerando tentativa...'
                          : clientStatus === 'waiting_host'
                          ? 'Aguardando Mestre...'
                          : reconnectCooldownSec > 0
                          ? `Tentar reconectar (${reconnectCooldownSec}s)`
                          : 'Tentar reconectar'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setOfferInput('');
                      document.getElementById('mesa-offer-input')?.focus();
                    }}
                    className="rounded-lg bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:opacity-80 transition-opacity"
                  >
                    Usar novo código
                  </button>
                </div>
                {reconnectAttempts >= 2 && (
                  <p className="text-[11px] leading-relaxed text-[var(--warn)]">
                    Muitas tentativas seguidas ({reconnectAttempts}). Convites antigos podem ter expirado — se não reconectar, peça um novo código ao Mestre ou use a Mesa Online.
                  </p>
                )}
                {reconnectAttempts === 1 && reconnectCooldownSec > 0 && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Aguarde {reconnectCooldownSec}s antes de tentar novamente para evitar tentativas repetidas.
                  </p>
                )}
              </div>
            )}

            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {clientWasConnected ? 'Entrar com novo convite' : 'Parear com o Mestre'}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Leia o QR Code na tela do Mestre ou cole o código de convite para gerar sua resposta.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                1. Convite do Mestre (QR Code ou código)
              </label>
              <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                <input
                  id="mesa-offer-input"
                  type="text"
                  value={offerInput}
                  onChange={(e) => setOfferInput(e.target.value)}
                  placeholder="YK3:... / YK2:... / YK1:..."
                  className="font-mono-num min-w-0 flex-1 rounded-lg px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={clientStatus === 'generating'}
                  onClick={() => setQrScanContext('client-offer')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Ler QR Code
                </button>
                <button
                  type="button"
                  disabled={!offerInput.trim() || clientStatus === 'generating'}
                  onClick={async () => {
                    try {
                      await onClientGenerateAnswer(offerInput);
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Código inválido.');
                    }
                  }}
                  className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  {clientStatus === 'generating' ? 'Gerando...' : 'Gerar resposta'}
                </button>
              </div>
            </div>

            {clientAnswerCode && (
              <div className="grid grid-cols-1 gap-6 border-t border-[var(--divider)] pt-5 md:grid-cols-[auto_1fr]">
                <div className="flex flex-col items-center gap-2 max-w-full">
                  <QrCodeBox
                    value={clientAnswerCode}
                    size={236}
                    onReload={
                      offerInput.trim()
                        ? () => {
                            void onClientGenerateAnswer(offerInput);
                          }
                        : undefined
                    }
                    reloadLabel="Recarregar QR"
                  />
                  <span className="text-[11px] text-[var(--text-muted)]">
                    2. Resposta do Jogador (toque para ampliar)
                  </span>
                </div>

                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[var(--text-secondary)]">
                      Mostre este QR ou envie o código de resposta ao Mestre
                    </label>
                    <button
                      type="button"
                      onClick={() => copyCode('answer', clientAnswerCode)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                    >
                      {copiedId === 'answer' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar resposta
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    readOnly
                    rows={3}
                    value={clientAnswerCode}
                    onClick={(e) => e.currentTarget.select()}
                    className="font-mono-num w-full rounded-lg px-3 py-2 text-[11px] text-[var(--text-secondary)]"
                  />
                  <p className="text-xs text-[var(--text-muted)]">
                    Aguardando o Mestre ler este QR ou confirmar o código...
                  </p>
                </div>
              </div>
            )}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px] lg:items-start">
          {selectedChar && (
            <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Resumo ao vivo
                </h2>
                <span className="font-mono-num text-xs text-[var(--ok)]">
                  Sincronizado
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">PV</div>
                  <div className="font-mono-num mt-1 text-base font-semibold">
                    {selectedChar.pv.current}/{selectedChar.pv.max}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">Energia</div>
                  <div className="font-mono-num mt-1 text-base font-semibold">
                    {selectedChar.energia.current}/{selectedChar.energia.max}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">RD / PR</div>
                  <div className="font-mono-num mt-1 text-base font-semibold">
                    {selectedChar.rd} / {selectedChar.extra.pr || 0}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">Itens</div>
                  <div className="font-mono-num mt-1 text-base font-semibold">
                    {selectedChar.equipment.items.length}
                  </div>
                </div>
              </div>
              {selectedChar.extra.statusBlocks && (
                <p className="text-xs text-[var(--warn)]">
                  Status: {selectedChar.extra.statusBlocks}
                </p>
              )}
            </div>
          )}

          <MesaFeedPanel feed={feed} />
        </div>
      )}

      {clientStatus === 'connected' && (
        <div className="flex items-start gap-2.5 rounded-xl bg-[var(--bg-subtle)]/70 px-4 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          <p>
            Chats, grupos e o Meta criados pela Mesa dependem desta sessão ativa com o Mestre para se manterem sincronizados.
          </p>
        </div>
      )}
    </div>
  );
};

const MesaFeedPanel: React.FC<{ feed: MesaFeedEntry[] }> = ({ feed }) => (
  <aside className="rounded-2xl bg-[var(--bg-surface)] p-5">
    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
      Registro da Mesa
    </h2>
    {feed.length === 0 ? (
      <p className="mt-3 text-xs text-[var(--text-muted)]">
        Nenhuma rolagem ou ação registrada ainda.
      </p>
    ) : (
      <div className="mt-3 max-h-80 overflow-y-auto divide-y divide-[var(--divider)]">
        {feed.map((item) => (
          <div key={item.id} className="py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2 text-[var(--text-muted)]">
              <span className="font-medium text-[var(--text-primary)]">
                {item.author}
              </span>
              <span className="font-mono-num text-[10px]">
                {new Date(item.timestamp).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <p className="font-mono-num mt-0.5 text-[var(--text-secondary)]">
              {item.text}
            </p>
          </div>
        ))}
      </div>
    )}
  </aside>
);
