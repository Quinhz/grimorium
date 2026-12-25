import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  CheckSquare,
  Clock,
  Copy,
  CornerUpLeft,
  Forward,
  Image as ImageIcon,
  Info,
  Lock,
  Megaphone,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Settings,
  Share2,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { QrCodeBox } from './QrCodeBox';
import { TonalSelect } from './TonalSelect';
import { QrScannerModal } from './QrScannerModal';
import { ImageViewerModal, type ViewingImage } from './ImageViewerModal';
import {
  MsgEcosystemShareModal,
  type EcosystemShareItem,
} from './MsgEcosystemShareModal';
import { AudioMessagePlayer, formatAudioTime } from './AudioMessagePlayer';
import { MsgAppearanceModal } from './MsgAppearanceModal';
import {
  deleteWallpaperImage,
  loadAllWallpaperImages,
  loadMsgWallpapers,
  resolveEffectiveWallpaper,
  saveMsgWallpapers,
  saveWallpaperImage,
  type MsgWallpaperConfig,
  type MsgWallpaperMap,
} from '../utils/msgAppearance';
import {
  VoiceRecordBar,
  readAudioFileForMsg,
  startMicrophoneCapture,
  type RecordedAudioPayload,
} from './VoiceRecordBar';
import { compressDataUrlForP2P, compressFileForP2P } from '../utils/msgStorage';
import {
  MAX_GIF_BYTES,
  estimateDataUrlBytes,
  isGifDataUrl,
  isIdbMediaRef,
} from '../utils/msgMediaDb';
import { formatBytes } from '../utils/storageMetrics';
import { DELETE_FOR_ALL_WINDOW_MS } from '../data/constants';
import { spawnDisintegrationParticles } from '../utils/disintegrate';
import type {
  AppView,
  Character,
  MasterChannelMessage,
  MesaMsgAccount,
  MesaMsgGroup,
  MesaMsgState,
  MesaRole,
  MsgChat,
  MsgIdentity,
  MsgReplyRef,
  MusgaTrack,
  MusgaTrackKind,
  SessionJournalEntry,
  ThemeMode,
} from '../types';
import type { JournalTextTarget } from '../utils/journalStorage';
import type { EconomyEvaluation } from '../utils/quotaGovernance';

export interface PendingMsgInvite {
  id: string;
  offerCode: string;
  creating: boolean;
}

interface MsgViewProps {
  chats: MsgChat[];
  activeChatId: string | null;
  onlineChatIds: string[];
  typingChatIds: string[];
  identity: MsgIdentity;
  characters: Character[];
  userProfile: { username: string; pfp: string };
  allowImages: boolean;
  pendingOffer: PendingMsgInvite | null;
  pendingAnswerCode: string;
  generatingAnswer: boolean;
  mesaRole?: MesaRole;
  mesaTransport?: 'local' | 'online';
  mesaHostName?: string;
  mesaClientConnected?: boolean;
  mesaMsgState?: MesaMsgState;
  mesaActiveThreadKey?: string | null;
  mesaActiveGroupId?: string | null;
  mesaTargetAccountId?: string | null;
  onClearMesaTargetAccount?: () => void;
  onSelectMesaThread?: (threadKey: string | null) => void;
  onSelectMesaGroup?: (groupId: string | null) => void;
  onMesaCreateAccount?: (data: {
    name: string;
    subtitle: string;
    avatar?: string;
  }) => Promise<MesaMsgAccount>;
  onMesaUpdateAccount?: (
    accountId: string,
    patch: { name: string; subtitle: string; avatar?: string }
  ) => Promise<void>;
  onMesaDeleteAccount?: (accountId: string) => void;
  onMesaConnectAccounts?: (
    fromAccountId: string,
    toAccountId: string,
    initialText?: string
  ) => string;
  onMesaConnectHostIdentity?: (
    targetAccountId: string,
    source: {
      id: string;
      name: string;
      subtitle: string;
      avatar?: string;
    },
    initialText?: string
  ) => Promise<{ threadKey: string; fromAccountId: string }>;
  onMesaHostSendMessage?: (
    threadKey: string,
    fromAccountId: string,
    text: string,
    imageDataUrl?: string,
    meta?: {
      replyTo?: MsgReplyRef;
      forwardedFrom?: string;
      audioDataUrl?: string;
      audioDuration?: number;
    }
  ) => void;
  onMesaHostDeleteMessages?: (threadKey: string, ids: string[]) => void;
  onMesaClearThread?: (threadKey: string) => void;
  onMesaDeleteThread?: (threadKey: string) => void;
  onMesaCreateGroup?: (data: {
    name: string;
    description: string;
    avatar?: string;
    memberAccountIds: string[];
  }) => Promise<MesaMsgGroup>;
  onMesaUpdateGroup?: (
    groupId: string,
    patch: { name: string; description: string; avatar?: string | null }
  ) => Promise<void>;
  onMesaAddGroupMembers?: (groupId: string, accountIds: string[]) => void;
  onMesaRemoveGroupMember?: (groupId: string, accountId: string) => void;
  onMesaHostSendGroupMessage?: (
    groupId: string,
    senderAccountId: string,
    text: string,
    imageDataUrl?: string,
    meta?: {
      replyTo?: MsgReplyRef;
      forwardedFrom?: string;
      audioDataUrl?: string;
      audioDuration?: number;
    }
  ) => void;
  onMesaHostDeleteGroupMessages?: (groupId: string, ids: string[]) => void;
  onMesaClearGroup?: (groupId: string) => void;
  onMesaDeleteGroup?: (groupId: string) => void;
  onSelectChat: (chatId: string | null) => void;
  onUpdateIdentity: (next: MsgIdentity) => void;
  onCreateOffer: () => void;
  onCancelOffer: () => void;
  onAcceptAnswer: (answerCode: string) => Promise<void>;
  onAcceptOffer: (offerCode: string) => Promise<void>;
  onResetAnswer: () => void;
  onSendMessage: (
    chatId: string,
    text: string,
    imageDataUrl?: string,
    meta?: {
      replyTo?: MsgReplyRef;
      forwardedFrom?: string;
      audioDataUrl?: string;
      audioDuration?: number;
    }
  ) => void;
  onDeleteMessages?: (chatId: string, ids: string[], scope: 'me' | 'all') => void;
  hiddenMsgIds?: Set<string>;
  onHideMessages?: (ids: string[]) => void;
  onSendTyping: (chatId: string, typing: boolean) => void;
  onRenameChat: (chatId: string, name: string, subtitle: string) => void;
  onClearChat: (chatId: string) => void;
  onDeleteChat: (chatId: string) => void;
  onDisconnectChat: (chatId: string) => void;
  channelMessages?: MasterChannelMessage[];
  channelUnread?: number;
  metaGeneralMessages?: MasterChannelMessage[];
  metaGeneralUnread?: number;
  channelHostName?: string;
  onChannelViewChange?: (open: boolean, room?: 'master' | 'general') => void;
  onHostSendChannelMessage?: (
    text: string,
    imageDataUrl?: string,
    meta?: {
      replyTo?: MsgReplyRef;
      forwardedFrom?: string;
      audioDataUrl?: string;
      audioDuration?: number;
    }
  ) => void;
  onHostDeleteChannelMessages?: (ids: string[]) => void;
  onHostClearChannel?: () => void;
  onSendMetaGeneralMessage?: (
    text: string,
    imageDataUrl?: string,
    meta?: {
      replyTo?: MsgReplyRef;
      forwardedFrom?: string;
      audioDataUrl?: string;
      audioDuration?: number;
    }
  ) => void;
  onDeleteMetaGeneralMessages?: (ids: string[]) => void;
  onHostClearMetaGeneral?: () => void;
  mesaConnected?: boolean;
  mesaWasConnected?: boolean;
  mesaHasReconnectCode?: boolean;
  mesaReconnectCooldownSec?: number;
  mesaReconnectAttempts?: number;
  onClientRetryReconnect?: () => void;
  onOpenMesa?: () => void;
  musgaEnabled?: boolean;
  musgaTracks?: MusgaTrack[];
  onShareAudioToMusga?: (payload: {
    audioDataUrl: string;
    audioDuration?: number;
    title: string;
    artist: string;
    category: string;
    kind: MusgaTrackKind;
    playNow?: boolean;
  }) => Promise<void>;
  onShareImageToMusgaCover?: (trackId: string, imageDataUrl: string) => Promise<void>;
  onShareImageToCharacter?: (characterId: string, imageDataUrl: string) => Promise<void> | void;
  onShareImageToUserProfile?: (imageDataUrl: string) => Promise<void> | void;
  onShareTextToCharacter?: (
    characterId: string,
    text: string,
    senderName: string,
    target: 'notes' | 'events' | 'item'
  ) => Promise<void> | void;
  onShareTextToMesaFeed?: (text: string, senderName: string) => Promise<void> | void;
  journalEntries?: SessionJournalEntry[];
  onShareTextToJournal?: (
    entryIdOrNew: string,
    text: string,
    senderName: string,
    target: JournalTextTarget
  ) => Promise<void> | void;
  onOpenView?: (view: AppView) => void;
  appTheme?: ThemeMode;
  onChangeTheme?: (theme: ThemeMode) => void;
  economyEval?: EconomyEvaluation;
  onNotify: (msg: string) => void;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatDayLabel(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(d, today)) return 'Hoje';
  if (sameDay(d, yest)) return 'Ontem';
  return d.toLocaleDateString('pt-BR');
}

export const MsgView: React.FC<MsgViewProps> = ({
  chats,
  activeChatId,
  onlineChatIds,
  typingChatIds,
  identity,
  characters,
  userProfile,
  allowImages,
  pendingOffer,
  pendingAnswerCode,
  generatingAnswer,
  mesaRole = 'idle',
  mesaTransport = 'local',
  mesaHostName,
  mesaClientConnected = false,
  mesaMsgState,
  mesaActiveThreadKey = null,
  mesaActiveGroupId = null,
  mesaTargetAccountId = null,
  onClearMesaTargetAccount,
  onSelectMesaThread,
  onSelectMesaGroup,
  onMesaCreateAccount,
  onMesaUpdateAccount,
  onMesaDeleteAccount,
  onMesaConnectAccounts,
  onMesaConnectHostIdentity,
  onMesaHostSendMessage,
  onMesaHostDeleteMessages,
  onMesaClearThread,
  onMesaDeleteThread,
  onMesaCreateGroup,
  onMesaUpdateGroup,
  onMesaAddGroupMembers,
  onMesaRemoveGroupMember,
  onMesaHostSendGroupMessage,
  onMesaHostDeleteGroupMessages,
  onMesaClearGroup,
  onMesaDeleteGroup,
  onSelectChat,
  onUpdateIdentity,
  onCreateOffer,
  onCancelOffer,
  onAcceptAnswer,
  onAcceptOffer,
  onResetAnswer,
  onSendMessage,
  onDeleteMessages,
  hiddenMsgIds,
  onHideMessages,
  onSendTyping,
  onRenameChat,
  onClearChat,
  onDeleteChat,
  onDisconnectChat,
  channelMessages = [],
  channelUnread = 0,
  metaGeneralMessages = [],
  metaGeneralUnread = 0,
  channelHostName = 'Mestre',
  onChannelViewChange,
  onHostSendChannelMessage,
  onHostDeleteChannelMessages,
  onHostClearChannel,
  onSendMetaGeneralMessage,
  onDeleteMetaGeneralMessages,
  onHostClearMetaGeneral,
  mesaConnected = false,
  mesaWasConnected = false,
  mesaHasReconnectCode = false,
  mesaReconnectCooldownSec = 0,
  mesaReconnectAttempts = 0,
  onClientRetryReconnect,
  onOpenMesa,
  musgaEnabled = false,
  musgaTracks = [],
  onShareAudioToMusga,
  onShareImageToMusgaCover,
  onShareImageToCharacter,
  onShareImageToUserProfile,
  onShareTextToCharacter,
  onShareTextToMesaFeed,
  journalEntries = [],
  onShareTextToJournal,
  onOpenView,
  appTheme = 'light',
  onChangeTheme,
  economyEval,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [showIdentityEditor, setShowIdentityEditor] = useState(false);

  // Aparência do MSG (tema global do app + wallpaper por chat)
  const [wallpapers, setWallpapers] = useState<MsgWallpaperMap>(() =>
    loadMsgWallpapers()
  );
  const [wallpaperImages, setWallpaperImages] = useState<Record<string, string>>({});
  const [appearanceModal, setAppearanceModal] = useState<{
    mode: 'settings' | 'chat';
    scopeKey: string;
    chatTitle?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void loadAllWallpaperImages().then((imgs) => {
      if (active) setWallpaperImages(imgs);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveWallpaper = (
    scopeKey: string,
    next: MsgWallpaperConfig | undefined,
    uploadedImage?: { id: string; dataUrl: string }
  ) => {
    const prevCfg = wallpapers[scopeKey];
    const nextMap: MsgWallpaperMap = { ...wallpapers };
    if (next === undefined) {
      delete nextMap[scopeKey];
    } else {
      nextMap[scopeKey] = next;
    }
    setWallpapers(nextMap);
    saveMsgWallpapers(nextMap);

    if (uploadedImage) {
      setWallpaperImages((prev) => ({
        ...prev,
        [uploadedImage.id]: uploadedImage.dataUrl,
      }));
      void saveWallpaperImage(uploadedImage.id, uploadedImage.dataUrl);
    }

    if (
      prevCfg?.kind === 'image' &&
      prevCfg.value &&
      prevCfg.value !== next?.value
    ) {
      const stillUsed = Object.values(nextMap).some(
        (cfg) => cfg?.kind === 'image' && cfg.value === prevCfg.value
      );
      if (!stillUsed) {
        void deleteWallpaperImage(prevCfg.value);
        setWallpaperImages((prev) => {
          if (!(prevCfg.value in prev)) return prev;
          const copy = { ...prev };
          delete copy[prevCfg.value];
          return copy;
        });
      }
    }
    onNotify(
      scopeKey === 'default' || scopeKey.startsWith('default:')
        ? 'Papel de parede padrão desta conta atualizado.'
        : next === undefined
        ? 'Conversa voltou para o papel de parede padrão.'
        : 'Papel de parede da conversa salvo.'
    );
  };

  const handleResetAllWallpapersToDefault = (accountScopeId?: string) => {
    const scopeDefaultKey = accountScopeId ? `default:${accountScopeId}` : 'default';
    const nextMap: MsgWallpaperMap = {};
    for (const [k, v] of Object.entries(wallpapers)) {
      if (!v) continue;
      if (!accountScopeId) {
        if (k === 'default') nextMap[k] = v;
        continue;
      }
      const belongsToAccount =
        k.includes(`:${accountScopeId}::`) ||
        (!k.startsWith('default:') && k !== 'default' && !k.includes('::'));
      if (!belongsToAccount || k === scopeDefaultKey) {
        nextMap[k] = v;
      }
    }
    const stillUsedImages = new Set(
      Object.values(nextMap)
        .filter((cfg): cfg is MsgWallpaperConfig => cfg?.kind === 'image' && Boolean(cfg.value))
        .map((cfg) => cfg.value)
    );
    for (const v of Object.values(wallpapers)) {
      if (v?.kind === 'image' && v.value && !stillUsedImages.has(v.value)) {
        void deleteWallpaperImage(v.value);
      }
    }
    setWallpapers(nextMap);
    saveMsgWallpapers(nextMap);
    onNotify('Todas as conversas desta conta agora usam o papel de parede padrão.');
  };

  const renderWallpaperBackground = (
    scopeKey: string,
    accountDefaultKey?: string
  ) => {
    const wp = resolveEffectiveWallpaper(wallpapers, scopeKey, accountDefaultKey);
    if (!wp) return null;
    const imgUrl =
      wp.kind === 'image'
        ? wallpaperImages[wp.value] ||
          (wp.value.startsWith('data:image/') ? wp.value : '')
        : '';
    const dim = Math.max(0, Math.min(70, wp.dim ?? (wp.kind === 'image' ? 28 : 0)));
    const blur = Math.max(0, Math.min(12, wp.blur ?? 0));
    return (
      <>
        {wp.kind === 'solid' && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ backgroundColor: wp.value }}
            aria-hidden="true"
          />
        )}
        {wp.kind === 'gradient' && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ backgroundImage: wp.value }}
            aria-hidden="true"
          />
        )}
        {wp.kind === 'image' && imgUrl && (
          <div
            className="pointer-events-none absolute -inset-3 bg-cover bg-center"
            style={{
              backgroundImage: `url("${imgUrl}")`,
              filter: blur > 0 ? `blur(${blur}px)` : undefined,
            }}
            aria-hidden="true"
          />
        )}
        {dim > 0 && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ backgroundColor: `rgba(0, 0, 0, ${dim / 100})` }}
            aria-hidden="true"
          />
        )}
      </>
    );
  };

  // Host (Mestre) God-Mode & Account System state
  const isHost = mesaRole === 'host';
  const [hostSubTab, setHostSubTab] = useState<
    'god' | 'accounts' | 'channel' | 'personal'
  >('god');
  const [clientSubTab, setClientSubTab] = useState<'chats' | 'channel'>('chats');
  const [channelOpenMobile, setChannelOpenMobile] = useState(false);
  const [activeMetaRoom, setActiveMetaRoom] = useState<'master' | 'general'>('master');
  const [channelDraft, setChannelDraft] = useState('');
  const [channelImagePreview, setChannelImagePreview] = useState<string | null>(
    null
  );
  const [focusedAccountId, setFocusedAccountId] = useState<string | null>(null);
  const [hostSpeakAsId, setHostSpeakAsId] = useState<string>('');
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const [hostDraft, setHostDraft] = useState('');
  const [hostImagePreview, setHostImagePreview] = useState<string | null>(null);

  // Host modals: Create/Edit Account & Connect Accounts
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [accNameDraft, setAccNameDraft] = useState('');
  const [accSubDraft, setAccSubDraft] = useState('');
  const [accAvatarDraft, setAccAvatarDraft] = useState<string | undefined>(
    undefined
  );
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [connectFromId, setConnectFromId] = useState('');
  const [connectToId, setConnectToId] = useState('');
  const [connectInitialMsg, setConnectInitialMsg] = useState('');
  const [inlineNewNpcName, setInlineNewNpcName] = useState('');
  const [inlineNewNpcSub, setInlineNewNpcSub] = useState('');
  const [creatingInlineNpc, setCreatingInlineNpc] = useState(false);

  // Telegram-style Groups state (Host create/manage & Player view)
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [groupDescDraft, setGroupDescDraft] = useState('');
  const [groupAvatarDraft, setGroupAvatarDraft] = useState<string | undefined>(
    undefined
  );
  const [groupSelectedMemberIds, setGroupSelectedMemberIds] = useState<string[]>(
    []
  );
  const [groupMemberSearch, setGroupMemberSearch] = useState('');
  const [groupDraft, setGroupDraft] = useState('');
  const [groupImagePreview, setGroupImagePreview] = useState<string | null>(null);
  const [hostGroupSpeakAsId, setHostGroupSpeakAsId] = useState<string>('host');
  const [hostGroupMenuOpen, setHostGroupMenuOpen] = useState(false);
  const [showGroupInfoModal, setShowGroupInfoModal] = useState(false);
  const [infoEditName, setInfoEditName] = useState('');
  const [infoEditDesc, setInfoEditDesc] = useState('');
  const [infoEditAvatar, setInfoEditAvatar] = useState<string | undefined | null>(
    undefined
  );
  const [infoAddMemberSearch, setInfoAddMemberSearch] = useState('');
  const [showClientGroupInfo, setShowClientGroupInfo] = useState(false);

  // Add chat via QR modal state
  const [showPairModal, setShowPairModal] = useState(false);
  const [pairTab, setPairTab] = useState<'create' | 'scan'>('create');
  const [scannerTarget, setScannerTarget] = useState<'offer' | 'answer' | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [connectingAnswer, setConnectingAnswer] = useState(false);

  // Chat header menu / rename state
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingContact, setEditingContact] = useState(false);
  const [contactNameDraft, setContactNameDraft] = useState('');
  const [contactSubDraft, setContactSubDraft] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [viewingImage, setViewingImage] = useState<ViewingImage | null>(null);
  const [ecosystemShareItem, setEcosystemShareItem] = useState<EcosystemShareItem | null>(null);

  // Telegram-style message context menu & multi-select state
  type MsgScopeKind = 'channel' | 'host_group' | 'host_thread' | 'client_chat';
  interface ForwardItem {
    text: string;
    imageDataUrl?: string;
    audioDataUrl?: string;
    audioDuration?: number;
    authorName: string;
  }
  const [msgCtxMenu, setMsgCtxMenu] = useState<{
    x: number;
    y: number;
    scope: MsgScopeKind;
    id: string;
    text: string;
    imageDataUrl?: string;
    audioDataUrl?: string;
    audioDuration?: number;
    senderName: string;
    timestamp: number;
    isMine: boolean;
  } | null>(null);
  const [selectionScope, setSelectionScope] = useState<MsgScopeKind | null>(null);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [showBatchDeleteMenu, setShowBatchDeleteMenu] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<
    Partial<Record<MsgScopeKind, MsgReplyRef>>
  >({});
  const [recordingScope, setRecordingScope] = useState<MsgScopeKind | null>(null);
  const [recordingStream, setRecordingStream] = useState<MediaStream | null>(null);
  const [requestingMic, setRequestingMic] = useState(false);
  const [audioPreviews, setAudioPreviews] = useState<
    Partial<Record<MsgScopeKind, RecordedAudioPayload>>
  >({});

  const cancelVoiceRecording = () => {
    setRecordingScope(null);
    setRecordingStream((prev) => {
      if (prev) {
        prev.getTracks().forEach((t) => t.stop());
      }
      return null;
    });
  };

  const beginVoiceRecording = async (scope: MsgScopeKind) => {
    if (requestingMic || recordingScope) return;
    if (economyEval?.blockAudioAndRecord) {
      onNotify(
        economyEval.message ||
          'Gravação e envio de áudio estão pausados no modo de economia da Mesa Online.'
      );
      return;
    }
    setRequestingMic(true);
    try {
      const stream = await startMicrophoneCapture();
      setRecordingStream(stream);
      setRecordingScope(scope);
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Não foi possível iniciar a gravação de áudio.'
      );
    } finally {
      setRequestingMic(false);
    }
  };
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [forwardItems, setForwardItems] = useState<ForwardItem[] | null>(null);
  const [forwardSearch, setForwardSearch] = useState('');
  const [deletingMsgIds, setDeletingMsgIds] = useState<Set<string>>(() => new Set());
  const deletingTimersRef = useRef<number[]>([]);
  const msgCtxMenuRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);

  const triggerDisintegrateDelete = (ids: string[], commit: () => void) => {
    const unique = Array.from(new Set(ids)).filter(Boolean);
    if (unique.length === 0) {
      commit();
      return;
    }

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // Sample live bubble colors, text lines, and images/GIFs before fading the DOM node
    spawnDisintegrationParticles(unique);

    setDeletingMsgIds((prev) => {
      const next = new Set(prev);
      unique.forEach((id) => next.add(id));
      return next;
    });

    const commitTimer = window.setTimeout(() => {
      commit();
      const cleanupTimer = window.setTimeout(() => {
        setDeletingMsgIds((prev) => {
          const next = new Set(prev);
          unique.forEach((id) => next.delete(id));
          return next;
        });
      }, 120);
      deletingTimersRef.current.push(cleanupTimer);
    }, reduced ? 160 : 340);

    deletingTimersRef.current.push(commitTimer);
  };

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const channelComposerRef = useRef<HTMLTextAreaElement | null>(null);
  const groupComposerRef = useRef<HTMLTextAreaElement | null>(null);
  const hostThreadComposerRef = useRef<HTMLTextAreaElement | null>(null);
  const clientComposerRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hostFileInputRef = useRef<HTMLInputElement | null>(null);
  const groupFileInputRef = useRef<HTMLInputElement | null>(null);
  const groupAvatarInputRef = useRef<HTMLInputElement | null>(null);
  const infoAvatarInputRef = useRef<HTMLInputElement | null>(null);
  const channelFileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const nativeAudioFileInputRef = useRef<HTMLInputElement | null>(null);
  const attachPickerTargetRef = useRef<'personal' | 'channel' | 'group' | 'host'>('personal');
  const [attachMenuTarget, setAttachMenuTarget] = useState<'client_chat' | 'channel' | 'group' | 'host' | null>(null);
  const accAvatarInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const hostMenuRef = useRef<HTMLDivElement | null>(null);
  const hostGroupMenuRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const prevChatsCountRef = useRef(chats.length);
  const prevOnlineCountRef = useRef(onlineChatIds.length);

  const clearSelection = () => {
    setSelectionScope(null);
    setSelectedMsgIds([]);
    setShowBatchDeleteMenu(false);
  };

  const toggleSelectMsg = (scope: MsgScopeKind, id: string) => {
    if (selectionScope && selectionScope !== scope) {
      setSelectionScope(scope);
      setSelectedMsgIds([id]);
      setShowBatchDeleteMenu(false);
      return;
    }
    setSelectionScope(scope);
    setSelectedMsgIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [...prev, id];
      if (next.length === 0) {
        setSelectionScope(null);
        setShowBatchDeleteMenu(false);
      }
      return next;
    });
  };

  const openMsgMenuAt = (
    clientX: number,
    clientY: number,
    payload: {
      scope: MsgScopeKind;
      id: string;
      text: string;
      imageDataUrl?: string;
      audioDataUrl?: string;
      audioDuration?: number;
      senderName: string;
      timestamp: number;
      isMine: boolean;
    }
  ) => {
    const menuW = 240;
    const menuH = 310;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const x = Math.max(8, Math.min(clientX, vw - menuW - 8));
    const y = Math.max(8, Math.min(clientY, vh - menuH - 8));
    setMsgCtxMenu({ x, y, ...payload });
  };

  const makeMsgInteractionProps = (
    scope: MsgScopeKind,
    msg: {
      id: string;
      text: string;
      imageDataUrl?: string;
      audioDataUrl?: string;
      audioDuration?: number;
      senderName: string;
      timestamp: number;
      isMine: boolean;
    }
  ) => ({
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      openMsgMenuAt(e.clientX, e.clientY, { scope, ...msg });
    },
    onTouchStart: (e: React.TouchEvent) => {
      if (selectionScope === scope) return;
      const t = e.touches[0];
      if (!t) return;
      longPressStartRef.current = { x: t.clientX, y: t.clientY };
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
      const x = t.clientX;
      const y = t.clientY;
      longPressTimerRef.current = window.setTimeout(() => {
        openMsgMenuAt(x, y, { scope, ...msg });
        longPressTimerRef.current = null;
      }, 430);
    },
    onTouchMove: (e: React.TouchEvent) => {
      if (!longPressStartRef.current || longPressTimerRef.current === null) return;
      const t = e.touches[0];
      if (!t) return;
      const dx = Math.abs(t.clientX - longPressStartRef.current.x);
      const dy = Math.abs(t.clientY - longPressStartRef.current.y);
      if (dx > 10 || dy > 10) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    },
    onTouchEnd: () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      longPressStartRef.current = null;
    },
    onTouchCancel: () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      longPressStartRef.current = null;
    },
    onClick: (e: React.MouseEvent) => {
      if (selectionScope === scope) {
        e.preventDefault();
        e.stopPropagation();
        toggleSelectMsg(scope, msg.id);
      }
    },
  });

  useEffect(() => {
    if (!msgCtxMenu) return;
    const onDown = (e: MouseEvent) => {
      if (
        msgCtxMenuRef.current &&
        !msgCtxMenuRef.current.contains(e.target as Node)
      ) {
        setMsgCtxMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMsgCtxMenu(null);
    };
    const onScroll = () => setMsgCtxMenu(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [msgCtxMenu]);

  useEffect(() => {
    clearSelection();
    setMsgCtxMenu(null);
    setReplyDrafts({});
    cancelVoiceRecording();
  }, [
    activeChatId,
    mesaActiveThreadKey,
    mesaActiveGroupId,
    hostSubTab,
    clientSubTab,
    channelOpenMobile,
  ]);

  const scrollToMessage = (id: string) => {
    const el = document.querySelector(`[data-msg-id="${CSS.escape ? CSS.escape(id) : id}"]`);
    if (!el) {
      onNotify('Mensagem original não está visível nesta conversa.');
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(id);
    window.setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === id ? null : prev));
    }, 1400);
  };

  const renderReplyBlock = (
    replyTo: MsgReplyRef | undefined,
    inverted: boolean
  ) => {
    if (!replyTo) return null;
    const preview =
      replyTo.text?.trim() ||
      (replyTo.hasAudio
        ? 'Áudio'
        : replyTo.isGif
        ? 'GIF'
        : replyTo.hasImage
        ? 'Imagem'
        : 'Mensagem');
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          scrollToMessage(replyTo.id);
        }}
        className={`mb-1.5 block w-full rounded-lg border-l-2 px-2 py-1 text-left text-[11px] transition-opacity hover:opacity-90 ${
          inverted
            ? 'border-current/45 bg-current/12 text-current'
            : 'border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
        }`}
      >
        <div className="truncate font-semibold opacity-90">
          {replyTo.senderName}
        </div>
        <div className="truncate opacity-75">{preview}</div>
      </button>
    );
  };

  const renderForwardedTag = (
    forwardedFrom: string | undefined,
    inverted: boolean
  ) => {
    if (!forwardedFrom) return null;
    return (
      <div
        className={`mb-1 flex items-center gap-1 text-[10px] italic ${
          inverted ? 'opacity-80' : 'text-[var(--text-secondary)]'
        }`}
      >
        <Forward className="h-3 w-3 shrink-0" />
        <span className="truncate">Mensagem encaminhada</span>
      </div>
    );
  };

  const renderAudioPreviewBar = (scope: MsgScopeKind) => {
    const audio = audioPreviews[scope];
    if (!audio) return null;
    return (
      <div className="flex shrink-0 items-center gap-3 border-t border-[var(--divider)] bg-[var(--bg-surface)] px-4 py-2">
        <Mic className="h-4 w-4 shrink-0 text-[var(--accent)]" />
        <span className="flex-1 truncate text-xs text-[var(--text-secondary)]">
          Áudio pronto ({formatAudioTime(audio.duration)} · {formatBytes(estimateDataUrlBytes(audio.dataUrl))})
        </span>
        <button
          type="button"
          onClick={() =>
            setAudioPreviews((prev) => {
              const next = { ...prev };
              delete next[scope];
              return next;
            })
          }
          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          aria-label="Remover áudio"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  };

  const clearAudioPreview = (scope: MsgScopeKind) => {
    setAudioPreviews((prev) => {
      if (!prev[scope]) return prev;
      const next = { ...prev };
      delete next[scope];
      return next;
    });
  };

  const renderReplyPreviewBar = (scope: MsgScopeKind) => {
    const ref = replyDrafts[scope];
    if (!ref) return null;
    const preview =
      ref.text?.trim() ||
      (ref.hasAudio ? 'Áudio' : ref.isGif ? 'GIF' : ref.hasImage ? 'Imagem' : 'Mensagem');
    return (
      <div className="flex shrink-0 items-center gap-2.5 border-t border-[var(--divider)] bg-[var(--bg-surface)] px-3.5 py-2 sm:px-4">
        <CornerUpLeft className="h-4 w-4 shrink-0 text-[var(--accent)]" />
        <div className="min-w-0 flex-1 border-l-2 border-[var(--accent)] pl-2.5">
          <div className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
            Respondendo a {ref.senderName}
          </div>
          <div className="truncate text-xs text-[var(--text-secondary)]">
            {preview}
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            setReplyDrafts((prev) => {
              const next = { ...prev };
              delete next[scope];
              return next;
            })
          }
          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          aria-label="Cancelar resposta"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  };

  const formatDeleteRemaining = (timestamp: number): string => {
    const remainingMs = DELETE_FOR_ALL_WINDOW_MS - (Date.now() - timestamp);
    if (remainingMs <= 0) return '';
    const mins = Math.ceil(remainingMs / 60000);
    return mins <= 1 ? 'Menos de 1 min' : `${mins} min restantes`;
  };

  const renderSelectCheck = (selected: boolean) => (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
        selected
          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
          : 'bg-[var(--bg-subtle)] text-transparent ring-1 ring-[var(--divider)]'
      }`}
    >
      <Check className="h-3 w-3" />
    </span>
  );

  const onlineSet = useMemo(() => new Set(onlineChatIds), [onlineChatIds]);
  const typingSet = useMemo(() => new Set(typingChatIds), [typingChatIds]);

  const sortedChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = chats.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!q) return sorted;
    return sorted.filter((c) =>
      `${c.name} ${c.subtitle}`.toLowerCase().includes(q)
    );
  }, [chats, search]);

  const mesaAccounts = useMemo(
    () => mesaMsgState?.accounts ?? [],
    [mesaMsgState?.accounts]
  );
  const mesaThreads = useMemo(
    () => mesaMsgState?.threads ?? [],
    [mesaMsgState?.threads]
  );
  const mesaGroups = useMemo(
    () => mesaMsgState?.groups ?? [],
    [mesaMsgState?.groups]
  );
  const mesaAccountMap = useMemo(
    () => new Map(mesaAccounts.map((a) => [a.id, a])),
    [mesaAccounts]
  );

  const filteredMesaGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = mesaGroups
      .filter((g) =>
        focusedAccountId ? g.memberAccountIds.includes(focusedAccountId) : true
      )
      .slice()
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!q) return list;
    return list.filter((g) => {
      const memberNames = g.memberAccountIds
        .map((id) => mesaAccountMap.get(id)?.name || '')
        .join(' ');
      return `${g.name} ${g.description} ${memberNames}`
        .toLowerCase()
        .includes(q);
    });
  }, [mesaGroups, focusedAccountId, search, mesaAccountMap]);

  const filteredMesaThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = mesaThreads
      .filter((t) =>
        focusedAccountId
          ? t.accountA === focusedAccountId || t.accountB === focusedAccountId
          : true
      )
      .slice()
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!q) return list;
    return list.filter((t) => {
      const a = mesaAccountMap.get(t.accountA);
      const b = mesaAccountMap.get(t.accountB);
      const label = `${a?.name || ''} ${b?.name || ''} ${a?.subtitle || ''} ${
        b?.subtitle || ''
      }`.toLowerCase();
      return label.includes(q);
    });
  }, [mesaThreads, focusedAccountId, search, mesaAccountMap]);

  const filteredMesaAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = mesaAccounts
      .slice()
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'player' ? -1 : 1;
        return a.name.localeCompare(b.name, 'pt-BR');
      });
    if (!q) return sorted;
    return sorted.filter((a) =>
      `${a.name} ${a.subtitle}`.toLowerCase().includes(q)
    );
  }, [mesaAccounts, search]);

  const isChannelTab = isHost
    ? hostSubTab === 'channel'
    : clientSubTab === 'channel';
  const isGeneralRoom = activeMetaRoom === 'general';
  const activeChannelMessages = isGeneralRoom ? metaGeneralMessages : channelMessages;
  const canWriteActiveMeta = isGeneralRoom
    ? Boolean(onSendMetaGeneralMessage) && (isHost || mesaConnected)
    : isHost && Boolean(onHostSendChannelMessage);
  const metaTabUnread = isHost
    ? metaGeneralUnread
    : channelUnread + metaGeneralUnread;
  const activeMetaTitle = isGeneralRoom ? 'Geral' : 'Mestre';

  const activeMesaGroup = useMemo(
    () =>
      isHost &&
      (hostSubTab === 'god' || hostSubTab === 'accounts') &&
      mesaActiveGroupId
        ? mesaGroups.find((g) => g.id === mesaActiveGroupId) ?? null
        : null,
    [isHost, hostSubTab, mesaActiveGroupId, mesaGroups]
  );

  const activeMesaThread = useMemo(
    () =>
      isHost &&
      (hostSubTab === 'god' || hostSubTab === 'accounts') &&
      mesaActiveThreadKey &&
      !activeMesaGroup
        ? mesaThreads.find((t) => t.key === mesaActiveThreadKey) ?? null
        : null,
    [isHost, hostSubTab, mesaActiveThreadKey, mesaThreads, activeMesaGroup]
  );

  const isHostPanel =
    isHost && (hostSubTab === 'god' || hostSubTab === 'accounts');

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) ?? null,
    [chats, activeChatId]
  );

  // Scoped wallpaper identity so assuming another account keeps its own private wallpapers
  const currentAccountScopeId = useMemo(() => {
    if (isHost) {
      if (hostSubTab === 'channel') return 'host:channel';
      if (activeMesaGroup) return `host:acct:${hostGroupSpeakAsId || 'host'}`;
      if (activeMesaThread) {
        const sid =
          hostSpeakAsId === activeMesaThread.accountA ||
          hostSpeakAsId === activeMesaThread.accountB
            ? hostSpeakAsId
            : activeMesaThread.accountA;
        return `host:acct:${sid}`;
      }
      if (focusedAccountId) return `host:acct:${focusedAccountId}`;
      return 'host:self';
    }
    if (activeChat?.mesaMyAccountId) return `acct:${activeChat.mesaMyAccountId}`;
    return `self:${identity.characterId || 'default'}`;
  }, [
    isHost,
    hostSubTab,
    activeMesaGroup,
    hostGroupSpeakAsId,
    activeMesaThread,
    hostSpeakAsId,
    focusedAccountId,
    activeChat?.mesaMyAccountId,
    identity.characterId,
  ]);
  const currentAccountDefaultKey = `default:${currentAccountScopeId}`;
  const activeMetaWallpaperScope = `channel:${currentAccountScopeId}::${
    isGeneralRoom ? 'general' : 'master'
  }`;

  const renderEconomyNoticeBar = () => {
    if (!economyEval || economyEval.level < 1 || !economyEval.message) return null;
    const toneClass =
      economyEval.level === 3
        ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
        : 'bg-[var(--warn-bg)] text-[var(--warn)]';
    return (
      <div
        className={`flex shrink-0 items-center gap-2 border-t border-[var(--divider)] px-3.5 py-2 text-[11px] leading-snug ${toneClass}`}
      >
        <Info className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 flex-1">{economyEval.message}</span>
      </div>
    );
  };

  const canForwardItem = (it: { audioDataUrl?: string; imageDataUrl?: string }) => {
    if (!economyEval) return true;
    if (it.audioDataUrl && (economyEval.blockAudioAndRecord || economyEval.blockMediaForwarding)) {
      return false;
    }
    if (it.imageDataUrl && economyEval.blockImagesAndGifs) {
      return false;
    }
    return true;
  };

  useEffect(() => {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    onChannelViewChange?.(isChannelTab && (channelOpenMobile || isDesktop), activeMetaRoom);
  }, [isChannelTab, channelOpenMobile, activeMetaRoom, onChannelViewChange]);

  useEffect(() => {
    return () => {
      onChannelViewChange?.(false);
    };
  }, [onChannelViewChange]);

  // Auto-close pairing modal when a new connection completes
  useEffect(() => {
    if (
      showPairModal &&
      (onlineChatIds.length > prevOnlineCountRef.current ||
        chats.length > prevChatsCountRef.current)
    ) {
      setShowPairModal(false);
      setScannerTarget(null);
      setManualInput('');
      setConnectingAnswer(false);
    }
    prevChatsCountRef.current = chats.length;
    prevOnlineCountRef.current = onlineChatIds.length;
  }, [showPairModal, onlineChatIds.length, chats.length]);

  useEffect(() => {
    if (!connectingAnswer || !showPairModal) return;
    const t = window.setTimeout(() => {
      setConnectingAnswer(false);
      onNotify('Conexão expirou. Gere um novo QR e tente novamente.');
    }, 15000);
    return () => window.clearTimeout(t);
  }, [connectingAnswer, showPairModal, onNotify]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [
    activeChat?.id,
    activeChat?.messages.length,
    activeMesaThread?.key,
    activeMesaThread?.messages.length,
    activeMesaGroup?.id,
    activeMesaGroup?.messages.length,
    isChannelTab,
    activeMetaRoom,
    activeChannelMessages.length,
    typingChatIds.length,
  ]);

  useEffect(() => {
    setMenuOpen(false);
    setEditingContact(false);
    setImagePreview(null);
    setShowClientGroupInfo(false);
  }, [activeChatId]);

  useEffect(() => {
    setHostGroupMenuOpen(false);
    setGroupImagePreview(null);
    if (!activeMesaGroup) {
      setShowGroupInfoModal(false);
      return;
    }
    setInfoEditName(activeMesaGroup.name);
    setInfoEditDesc(activeMesaGroup.description);
    setInfoEditAvatar(activeMesaGroup.avatar);
    setHostGroupSpeakAsId((prev) =>
      prev === 'host' || mesaAccountMap.has(prev) ? prev : 'host'
    );
  }, [activeMesaGroup?.id]);

  useEffect(() => {
    setHostMenuOpen(false);
    setHostImagePreview(null);
    if (!activeMesaThread) return;
    if (
      focusedAccountId &&
      (activeMesaThread.accountA === focusedAccountId ||
        activeMesaThread.accountB === focusedAccountId)
    ) {
      setHostSpeakAsId(focusedAccountId);
    } else if (
      hostSpeakAsId !== activeMesaThread.accountA &&
      hostSpeakAsId !== activeMesaThread.accountB
    ) {
      const a = mesaAccountMap.get(activeMesaThread.accountA);
      const b = mesaAccountMap.get(activeMesaThread.accountB);
      setHostSpeakAsId(
        a?.kind === 'npc'
          ? a.id
          : b?.kind === 'npc'
          ? b.id
          : activeMesaThread.accountA
      );
    }
  }, [activeMesaThread?.key, focusedAccountId]);

  useEffect(() => {
    if (!isHost || !mesaTargetAccountId) return;
    setHostSubTab('god');
    const firstNpc = mesaAccounts.find(
      (a) => a.kind === 'npc' && a.id !== mesaTargetAccountId
    );
    const otherAny = mesaAccounts.find((a) => a.id !== mesaTargetAccountId);
    setConnectFromId(firstNpc?.id || otherAny?.id || '');
    setConnectToId(mesaTargetAccountId);
    setConnectInitialMsg('');
    setCreatingInlineNpc(!firstNpc && !otherAny);
    setShowConnectModal(true);
    onClearMesaTargetAccount?.();
  }, [isHost, mesaTargetAccountId, mesaAccounts, onClearMesaTargetAccount]);

  useEffect(() => {
    if (!menuOpen && !hostMenuOpen && !hostGroupMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (
        hostMenuRef.current &&
        !hostMenuRef.current.contains(e.target as Node)
      ) {
        setHostMenuOpen(false);
      }
      if (
        hostGroupMenuRef.current &&
        !hostGroupMenuRef.current.contains(e.target as Node)
      ) {
        setHostGroupMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menuOpen, hostMenuOpen, hostGroupMenuOpen]);

  const closePairModal = () => {
    setShowPairModal(false);
    setScannerTarget(null);
    setManualInput('');
    setConnectingAnswer(false);
    onCancelOffer();
    onResetAnswer();
  };

  const openPairModal = (mode: 'create' | 'scan' = 'create') => {
    setPairTab(mode);
    setManualInput('');
    setConnectingAnswer(false);
    setShowPairModal(true);
    if (mode === 'create' && !pendingOffer) {
      onCreateOffer();
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 2000);
    } catch {
      onNotify('Copie o código manualmente.');
    }
  };

  const handleComposerChange = (value: string) => {
    setDraft(value);
    if (!activeChat || !onlineSet.has(activeChat.id)) return;
    onSendTyping(activeChat.id, value.trim().length > 0);
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      onSendTyping(activeChat.id, false);
    }, 1800);
  };

  const handleSend = () => {
    if (!activeChat) return;
    const text = draft.trim();
    const audio = audioPreviews.client_chat;
    if (!text && !imagePreview && !audio) return;
    const replyTo = replyDrafts.client_chat;
    onSendMessage(
      activeChat.id,
      text,
      imagePreview || undefined,
      replyTo || audio
        ? {
            replyTo,
            audioDataUrl: audio?.dataUrl,
            audioDuration: audio?.duration,
          }
        : undefined
    );
    setDraft('');
    setImagePreview(null);
    clearAudioPreview('client_chat');
    setReplyDrafts((prev) => {
      if (!prev.client_chat) return prev;
      const next = { ...prev };
      delete next.client_chat;
      return next;
    });
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    onSendTyping(activeChat.id, false);
  };

  const handleSelectImage = async (
    file: File,
    target: 'personal' | 'host' | 'channel' | 'group' = 'personal'
  ) => {
    if (file.type.startsWith('audio/')) {
      if (economyEval?.blockAudioAndRecord) {
        onNotify(
          economyEval.message ||
            'Envio de áudio pausado no modo de economia da Mesa Online.'
        );
        return;
      }
      const scope: MsgScopeKind =
        target === 'channel'
          ? 'channel'
          : target === 'group'
          ? 'host_group'
          : target === 'host'
          ? 'host_thread'
          : 'client_chat';
      try {
        const audio = await readAudioFileForMsg(file);
        setAudioPreviews((prev) => ({ ...prev, [scope]: audio }));
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'Não foi possível carregar o áudio.'
        );
      }
      return;
    }

    const isGif =
      file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
    if (!isGif && !file.type.startsWith('image/')) {
      onNotify('Selecione uma imagem, GIF ou áudio válido.');
      return;
    }
    if (economyEval?.blockImagesAndGifs) {
      onNotify(
        economyEval.message ||
          'Envio de imagens e GIFs pausado no modo de economia máxima da Mesa Online.'
      );
      return;
    }

    const applyPreview = (dataUrl: string) => {
      if (target === 'host') {
        setHostImagePreview(dataUrl);
      } else if (target === 'group') {
        setGroupImagePreview(dataUrl);
      } else if (target === 'channel') {
        setChannelImagePreview(dataUrl);
      } else {
        setImagePreview(dataUrl);
      }
    };

    if (isGif) {
      if (file.size > MAX_GIF_BYTES) {
        onNotify(
          `GIF muito grande (${formatBytes(file.size)}). Limite máximo: 4 MB.`
        );
        return;
      }
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || '');
            if (!res.startsWith('data:image/gif')) {
              reject(new Error('Arquivo GIF inválido.'));
              return;
            }
            resolve(res);
          };
          reader.onerror = () => reject(new Error('Erro ao ler GIF.'));
          reader.readAsDataURL(file);
        });
        applyPreview(dataUrl);
      } catch {
        onNotify('Não foi possível carregar o GIF.');
      }
      return;
    }

    const isOnlineMesaTarget =
      mesaTransport === 'online' &&
      (target === 'host' ||
        target === 'group' ||
        target === 'channel' ||
        activeChat?.source === 'mesa' ||
        activeChat?.source === 'group');

    try {
      const attempts = isOnlineMesaTarget
        ? [
            { maxDim: 960, quality: 0.78 },
            { maxDim: 760, quality: 0.68 },
            { maxDim: 600, quality: 0.56 },
          ]
        : [
            { maxDim: 480, quality: 0.7 },
            { maxDim: 420, quality: 0.58 },
            { maxDim: 360, quality: 0.48 },
          ];
      const maxLen = isOnlineMesaTarget ? 900_000 : 55_000;
      let chosen = '';
      for (const step of attempts) {
        const compressed = await compressFileForP2P(file, step.maxDim, step.quality);
        if (compressed.length <= maxLen) {
          chosen = compressed;
          break;
        }
      }
      if (!chosen) {
        onNotify(
          isOnlineMesaTarget
            ? 'Imagem muito pesada para envio na Mesa Online.'
            : 'Imagem muito pesada para envio local (P2P).'
        );
        return;
      }
      applyPreview(chosen);
    } catch {
      onNotify('Não foi possível preparar a imagem.');
    }
  };

  const renderAttachButton = (
    menuKey: 'client_chat' | 'channel' | 'group' | 'host',
    mediaTarget: 'personal' | 'channel' | 'group' | 'host',
    disabled = false
  ) => {
    const isOpen = attachMenuTarget === menuKey;
    const imgBlocked = Boolean(economyEval?.blockImagesAndGifs);
    const audioBlocked = Boolean(economyEval?.blockAudioAndRecord);
    const openPicker = (kind: 'gallery' | 'camera' | 'file') => {
      attachPickerTargetRef.current = mediaTarget;
      setAttachMenuTarget(null);
      if (kind === 'gallery') nativeGalleryInputRef.current?.click();
      else if (kind === 'camera') nativeCameraInputRef.current?.click();
      else nativeAudioFileInputRef.current?.click();
    };
    return (
      <div className="relative shrink-0">
        <button
          type="button"
          disabled={disabled || (imgBlocked && audioBlocked)}
          onClick={() => setAttachMenuTarget((prev) => (prev === menuKey ? null : menuKey))}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] disabled:opacity-35 transition-colors"
          title={
            imgBlocked
              ? 'Mídia pausada no modo de economia'
              : audioBlocked
              ? 'Enviar foto ou imagem (áudio pausado)'
              : 'Enviar foto, câmera, GIF ou áudio'
          }
          aria-label="Anexar foto, câmera, GIF ou áudio"
        >
          <Paperclip className="h-4 w-4" />
        </button>
        {isOpen && (
          <>
            <button
              type="button"
              className="fixed inset-0 z-30 cursor-default bg-transparent"
              aria-label="Fechar menu de anexos"
              onClick={() => setAttachMenuTarget(null)}
            />
            <div className="absolute bottom-11 left-0 z-40 w-44 space-y-0.5 rounded-xl bg-[var(--bg-surface)] p-1.5 shadow-xl">
              {!imgBlocked && (
                <>
                  <button
                    type="button"
                    onClick={() => openPicker('gallery')}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    Galeria de fotos
                  </button>
                  <button
                    type="button"
                    onClick={() => openPicker('camera')}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                  >
                    <Camera className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    Tirar foto
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => openPicker('file')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <Paperclip className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                {audioBlocked ? 'GIF / Arquivo' : imgBlocked ? 'Áudio (arquivo)' : 'GIF / Áudio / Arquivo'}
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const handleChannelSend = () => {
    const sender = isGeneralRoom
      ? onSendMetaGeneralMessage
      : isHost
      ? onHostSendChannelMessage
      : undefined;
    if (!sender) return;
    if (isGeneralRoom && !isHost && !mesaConnected) {
      onNotify('Conecte-se à Mesa para enviar mensagens no Geral.');
      return;
    }
    const text = channelDraft.trim();
    const audio = audioPreviews.channel;
    if (!text && !channelImagePreview && !audio) return;
    const replyTo = replyDrafts.channel;
    sender(
      text,
      channelImagePreview || undefined,
      replyTo || audio
        ? {
            replyTo,
            audioDataUrl: audio?.dataUrl,
            audioDuration: audio?.duration,
          }
        : undefined
    );
    setChannelDraft('');
    setChannelImagePreview(null);
    clearAudioPreview('channel');
    setReplyDrafts((prev) => {
      if (!prev.channel) return prev;
      const next = { ...prev };
      delete next.channel;
      return next;
    });
  };

  const switchMetaRoom = (room: 'master' | 'general') => {
    if (room !== activeMetaRoom) {
      setActiveMetaRoom(room);
      clearSelection();
      setChannelDraft('');
      setChannelImagePreview(null);
      clearAudioPreview('channel');
      setReplyDrafts((prev) => {
        if (!prev.channel) return prev;
        const next = { ...prev };
        delete next.channel;
        return next;
      });
    }
    setChannelOpenMobile(true);
  };

  const openNewAccountModal = () => {
    setEditingAccountId(null);
    setAccNameDraft('');
    setAccSubDraft('');
    setAccAvatarDraft(undefined);
    setShowAccountModal(true);
  };

  const openEditAccountModal = (acc: MesaMsgAccount) => {
    setEditingAccountId(acc.id);
    setAccNameDraft(acc.name);
    setAccSubDraft(acc.subtitle);
    setAccAvatarDraft(acc.avatar);
    setShowAccountModal(true);
  };

  const hostPersonalOptions = useMemo(() => {
    const opts: Array<{
      value: string;
      id: string;
      name: string;
      subtitle: string;
      avatar?: string;
      label: string;
    }> = [
      {
        value: '__self:identity',
        id: 'host:identity',
        name: identity.displayName || userProfile.username || 'Mestre',
        subtitle: identity.subtitle || 'Mestre',
        avatar: identity.avatar || userProfile.pfp || undefined,
        label: `Minha identidade (${identity.displayName || userProfile.username || 'Mestre'})`,
      },
    ];
    characters.forEach((ch) => {
      opts.push({
        value: `__self:char:${ch.id}`,
        id: `host:char:${ch.id}`,
        name: ch.name || 'Sem nome',
        subtitle: ch.class || ch.arcana || 'Personagem',
        avatar: ch.portraitImage || undefined,
        label: `${ch.name || 'Sem nome'} (sua ficha)`,
      });
    });
    return opts;
  }, [identity, userProfile, characters]);

  const activeHostPersonalSource = useMemo(() => {
    if (identity.characterId) {
      const ch = characters.find((c) => c.id === identity.characterId);
      if (ch) {
        return {
          id: `host:char:${ch.id}`,
          name: ch.name || identity.displayName || 'Personagem',
          subtitle: ch.class || ch.arcana || identity.subtitle || 'Personagem',
          avatar: ch.portraitImage || identity.avatar || undefined,
        };
      }
    }
    return {
      id: 'host:identity',
      name: identity.displayName || userProfile.username || 'Mestre',
      subtitle: identity.subtitle || 'Mestre',
      avatar: identity.avatar || userProfile.pfp || undefined,
    };
  }, [identity, characters, userProfile]);

  const mesaPlayerAccounts = useMemo(
    () =>
      mesaAccounts
        .filter((a) => a.kind === 'player')
        .slice()
        .sort((a, b) => {
          if (a.online !== b.online) return a.online ? -1 : 1;
          return a.name.localeCompare(b.name, 'pt-BR');
        }),
    [mesaAccounts]
  );

  const openConnectModal = (preFromId?: string, preToId?: string) => {
    const fromDefault = preFromId || '__self:identity';
    const resolvedFromAccId = fromDefault.startsWith('__self:identity')
      ? 'host:identity'
      : fromDefault.startsWith('__self:char:')
      ? `host:char:${fromDefault.slice('__self:char:'.length)}`
      : fromDefault;
    const toDefault =
      preToId ||
      mesaPlayerAccounts.find((a) => a.id !== resolvedFromAccId)?.id ||
      mesaAccounts.find((a) => a.id !== resolvedFromAccId)?.id ||
      '';
    setConnectFromId(fromDefault);
    setConnectToId(toDefault);
    setConnectInitialMsg('');
    setInlineNewNpcName('');
    setInlineNewNpcSub('');
    setCreatingInlineNpc(false);
    setShowConnectModal(true);
  };

  const handleHostSend = () => {
    if (!activeMesaThread || !onMesaHostSendMessage) return;
    const text = hostDraft.trim();
    const audio = audioPreviews.host_thread;
    if (!text && !hostImagePreview && !audio) return;
    const speaker =
      hostSpeakAsId === activeMesaThread.accountA ||
      hostSpeakAsId === activeMesaThread.accountB
        ? hostSpeakAsId
        : activeMesaThread.accountA;
    const replyTo = replyDrafts.host_thread;
    onMesaHostSendMessage(
      activeMesaThread.key,
      speaker,
      text,
      hostImagePreview || undefined,
      replyTo || audio
        ? {
            replyTo,
            audioDataUrl: audio?.dataUrl,
            audioDuration: audio?.duration,
          }
        : undefined
    );
    setHostDraft('');
    setHostImagePreview(null);
    clearAudioPreview('host_thread');
    setReplyDrafts((prev) => {
      if (!prev.host_thread) return prev;
      const next = { ...prev };
      delete next.host_thread;
      return next;
    });
  };

  const openCreateGroupModal = (preselectedId?: string) => {
    setGroupNameDraft('');
    setGroupDescDraft('');
    setGroupAvatarDraft(undefined);
    setGroupSelectedMemberIds(preselectedId ? [preselectedId] : []);
    setGroupMemberSearch('');
    setShowCreateGroupModal(true);
  };

  const openGroupInfoModal = () => {
    if (!activeMesaGroup) return;
    setInfoEditName(activeMesaGroup.name);
    setInfoEditDesc(activeMesaGroup.description);
    setInfoEditAvatar(activeMesaGroup.avatar);
    setInfoAddMemberSearch('');
    setShowGroupInfoModal(true);
    setHostGroupMenuOpen(false);
  };

  const handleHostGroupSend = () => {
    if (!activeMesaGroup || !onMesaHostSendGroupMessage) return;
    const text = groupDraft.trim();
    const audio = audioPreviews.host_group;
    if (!text && !groupImagePreview && !audio) return;
    const replyTo = replyDrafts.host_group;
    onMesaHostSendGroupMessage(
      activeMesaGroup.id,
      hostGroupSpeakAsId || 'host',
      text,
      groupImagePreview || undefined,
      replyTo || audio
        ? {
            replyTo,
            audioDataUrl: audio?.dataUrl,
            audioDuration: audio?.duration,
          }
        : undefined
    );
    setGroupDraft('');
    setGroupImagePreview(null);
    clearAudioPreview('host_group');
    setReplyDrafts((prev) => {
      if (!prev.host_group) return prev;
      const next = { ...prev };
      delete next.host_group;
      return next;
    });
  };

  const renderAvatar = (name: string, avatar?: string, sizeClass = 'h-10 w-10') => (
    <div
      className={`flex ${sizeClass} shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-secondary)]`}
    >
      {avatar ? (
        <img src={avatar} alt={name} className="h-full w-full object-cover" />
      ) : (
        <span>{(name || '?').trim().slice(0, 1).toUpperCase()}</span>
      )}
    </div>
  );

  const renderGroupAvatar = (
    name: string,
    avatar?: string,
    sizeClass = 'h-10 w-10'
  ) => (
    <div
      className={`flex ${sizeClass} shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)]`}
      title={name}
    >
      {avatar ? (
        <img src={avatar} alt={name} className="h-full w-full object-cover" />
      ) : (
        <Users className="h-4 w-4" />
      )}
    </div>
  );

  const hasRightSelection = isChannelTab
    ? channelOpenMobile
    : isHostPanel
    ? Boolean(activeMesaGroup || activeMesaThread)
    : Boolean(activeChat);

  return (
    <div className="mx-auto flex h-[calc(100dvh-6.75rem)] md:h-[calc(100dvh-4rem)] w-full max-w-6xl min-w-0 flex-col overflow-hidden rounded-2xl bg-[var(--bg-surface)]">
      <div className="flex min-h-0 min-w-0 flex-1">
        {/* LEFT PANE: Chats / Mestre Accounts List */}
        <aside
          className={`flex w-full min-w-0 flex-col border-r border-[var(--divider)] md:w-80 lg:w-88 ${
            hasRightSelection ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* List Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[var(--divider)]">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                MSG
              </h1>
              <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                {isHostPanel
                  ? hostSubTab === 'accounts'
                    ? mesaAccounts.length
                    : filteredMesaGroups.length + filteredMesaThreads.length
                  : chats.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {isHostPanel ? (
                hostSubTab === 'accounts' ? (
                  <button
                    type="button"
                    onClick={openNewAccountModal}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Nova Conta
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        openCreateGroupModal(focusedAccountId || undefined)
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap"
                      title="Criar novo grupo"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Grupo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openConnectModal(focusedAccountId || undefined)
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Chat
                    </button>
                  </>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => openPairModal('create')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  Adicionar Chat
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setAppearanceModal({
                    mode: 'settings',
                    scopeKey: currentAccountDefaultKey,
                  })
                }
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors shrink-0"
                title="Tema e papel de parede do MSG"
                aria-label="Configurações de aparência do MSG"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Mode Switcher Tabs (WhatsApp-style) */}
          {isHost ? (
            <div className="border-b border-[var(--divider)] px-3 py-2">
              <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setHostSubTab('god');
                    setChannelOpenMobile(false);
                    setSearch('');
                  }}
                  className={`rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                    hostSubTab === 'god'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHostSubTab('accounts');
                    setChannelOpenMobile(false);
                    setSearch('');
                  }}
                  className={`rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                    hostSubTab === 'accounts'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Contas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHostSubTab('channel');
                    setChannelOpenMobile(false);
                    setSearch('');
                  }}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                    hostSubTab === 'channel'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>Meta</span>
                  {metaTabUnread > 0 && (
                    <span className="font-mono-num rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[9px] font-semibold leading-none text-[var(--accent-fg)]">
                      {metaTabUnread > 9 ? '9+' : metaTabUnread}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHostSubTab('personal');
                    setChannelOpenMobile(false);
                    setSearch('');
                  }}
                  className={`rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
                    hostSubTab === 'personal'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Pessoal
                </button>
              </div>
            </div>
          ) : (
            <div className="border-b border-[var(--divider)] px-3 py-2">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setClientSubTab('chats');
                    setChannelOpenMobile(false);
                    setSearch('');
                  }}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    clientSubTab === 'chats'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Conversas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setClientSubTab('channel');
                    setChannelOpenMobile(false);
                    setSearch('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    clientSubTab === 'channel'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>Meta</span>
                  {metaTabUnread > 0 && (
                    <span className="font-mono-num rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[9px] font-semibold leading-none text-[var(--accent-fg)]">
                      {metaTabUnread > 9 ? '9+' : metaTabUnread}
                    </span>
                  )}
                </button>
              </div>
            </div>
          )}

          {isChannelTab ? (
            <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-1.5">
              {/* Meta · Mestre */}
              <button
                type="button"
                onClick={() => switchMetaRoom('master')}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors ${
                  activeMetaRoom === 'master'
                    ? 'bg-[var(--bg-subtle)]'
                    : 'hover:bg-[var(--bg-subtle)]/70'
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]">
                  <Megaphone className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      Mestre
                    </span>
                    {channelMessages.length > 0 && (
                      <span className="font-mono-num shrink-0 text-[10px] text-[var(--text-muted)]">
                        {formatTime(
                          channelMessages[channelMessages.length - 1].timestamp
                        )}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-[var(--text-secondary)]">
                      {channelMessages.length > 0
                        ? channelMessages[channelMessages.length - 1].text ||
                          (channelMessages[channelMessages.length - 1].audioDataUrl
                            ? 'Áudio enviado'
                            : isGifDataUrl(
                                channelMessages[channelMessages.length - 1].imageDataUrl
                              )
                            ? 'GIF enviado'
                            : 'Imagem enviada')
                        : isHost
                        ? 'Avisos e pistas para todos'
                        : 'Somente o Mestre envia'}
                    </span>
                    {channelUnread > 0 && (
                      <span className="font-mono-num shrink-0 rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--accent-fg)]">
                        {channelUnread > 9 ? '9+' : channelUnread}
                      </span>
                    )}
                  </div>
                </div>
              </button>

              {/* Meta · Geral */}
              <button
                type="button"
                onClick={() => switchMetaRoom('general')}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors ${
                  activeMetaRoom === 'general'
                    ? 'bg-[var(--bg-subtle)]'
                    : 'hover:bg-[var(--bg-subtle)]/70'
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle-hover)] text-[var(--text-primary)]">
                  <MessageSquare className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      Geral
                    </span>
                    {metaGeneralMessages.length > 0 && (
                      <span className="font-mono-num shrink-0 text-[10px] text-[var(--text-muted)]">
                        {formatTime(
                          metaGeneralMessages[metaGeneralMessages.length - 1]
                            .timestamp
                        )}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-[var(--text-secondary)]">
                      {metaGeneralMessages.length > 0
                        ? `${
                            metaGeneralMessages[metaGeneralMessages.length - 1]
                              .authorName
                          }: ${
                            metaGeneralMessages[metaGeneralMessages.length - 1]
                              .text ||
                            (metaGeneralMessages[metaGeneralMessages.length - 1]
                              .audioDataUrl
                              ? 'Áudio'
                              : isGifDataUrl(
                                  metaGeneralMessages[
                                    metaGeneralMessages.length - 1
                                  ].imageDataUrl
                                )
                              ? 'GIF'
                              : 'Imagem')
                          }`
                        : 'Conversa fora do personagem'}
                    </span>
                    {metaGeneralUnread > 0 && (
                      <span className="font-mono-num shrink-0 rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--accent-fg)]">
                        {metaGeneralUnread > 9 ? '9+' : metaGeneralUnread}
                      </span>
                    )}
                  </div>
                </div>
              </button>

              <p className="mt-3 px-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
                O espaço Meta acompanha a Mesa ativa (P2P ou Online). Quando a sessão fecha, o histórico permanece salvo neste dispositivo para consulta.
              </p>
            </div>
          ) : isHostPanel ? (
            <>
              {/* Focused Account POV Banner */}
              {hostSubTab === 'god' && focusedAccountId && (
                <div className="flex items-center justify-between gap-2 border-b border-[var(--divider)] bg-[var(--bg-subtle)]/70 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    {renderAvatar(
                      mesaAccountMap.get(focusedAccountId)?.name || 'Conta',
                      mesaAccountMap.get(focusedAccountId)?.avatar,
                      'h-7 w-7'
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        MSG de {mesaAccountMap.get(focusedAccountId)?.name || 'Conta'}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        Filtrado por personagem
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFocusedAccountId(null)}
                    className="rounded-md bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Ver todos
                  </button>
                </div>
              )}

              {/* Search for Host */}
              {(mesaAccounts.length > 0 || mesaThreads.length > 0) && (
                <div className="px-4 py-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={
                        hostSubTab === 'accounts'
                          ? 'Buscar conta ou personagem...'
                          : 'Buscar chat entre personagens...'
                      }
                      className="w-full rounded-lg py-1.5 pl-8 pr-3 text-xs"
                    />
                  </div>
                </div>
              )}

              {/* Host Sidebar Body */}
              <div className="flex-1 overflow-y-auto px-2 pb-3">
                {hostSubTab === 'accounts' ? (
                  filteredMesaAccounts.length === 0 ? (
                    <div className="px-4 py-12 text-center">
                      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                        <Users className="h-5 w-5" />
                      </div>
                      <p className="mt-3 text-xs font-medium text-[var(--text-primary)]">
                        Nenhuma conta na Mesa ainda
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        Jogadores conectados entram automaticamente aqui. Você também pode criar contas de NPCs e personagens.
                      </p>
                      <button
                        type="button"
                        onClick={openNewAccountModal}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)]"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Criar primeira conta
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {filteredMesaAccounts.map((acc) => {
                        const threadCount = mesaThreads.filter(
                          (t) => t.accountA === acc.id || t.accountB === acc.id
                        ).length;
                        return (
                          <div
                            key={acc.id}
                            className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 hover:bg-[var(--bg-subtle)]/70 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setFocusedAccountId(acc.id);
                                setHostSubTab('god');
                              }}
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                            >
                              <div className="relative shrink-0">
                                {renderAvatar(acc.name, acc.avatar, 'h-9 w-9')}
                                {acc.online && (
                                  <span
                                    title={
                                      acc.kind === 'player'
                                        ? 'Jogador conectado'
                                        : 'Conta NPC ativa'
                                    }
                                    className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[var(--ok)] ring-2 ring-[var(--bg-surface)]"
                                  />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                                    {acc.name}
                                  </span>
                                  <span className="shrink-0 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--text-muted)]">
                                    {acc.kind === 'player'
                                      ? 'Jogador'
                                      : acc.isHostSelf
                                      ? 'Você'
                                      : 'NPC'}
                                  </span>
                                </div>
                                <div className="truncate text-[11px] text-[var(--text-secondary)]">
                                  {acc.subtitle || 'Sem subtítulo'} · {threadCount}{' '}
                                  {threadCount === 1 ? 'chat' : 'chats'}
                                </div>
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  acc.kind === 'player'
                                    ? openConnectModal('__self:identity', acc.id)
                                    : openConnectModal(acc.id)
                                }
                                className="rounded-lg bg-[var(--bg-subtle)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                title={
                                  acc.kind === 'player'
                                    ? 'Conversar com sua identidade ou conectar conta'
                                    : 'Conectar ou enviar mensagem'
                                }
                                aria-label={`Conectar ${acc.name}`}
                              >
                                <Send className="h-3.5 w-3.5" />
                              </button>
                              {acc.kind === 'npc' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditAccountModal(acc)}
                                    className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                                    title="Editar conta"
                                    aria-label={`Editar ${acc.name}`}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onMesaDeleteAccount?.(acc.id)}
                                    className="rounded-lg p-1.5 text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                                    title="Excluir conta"
                                    aria-label={`Excluir ${acc.name}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : filteredMesaGroups.length === 0 &&
                  filteredMesaThreads.length === 0 ? (
                  <div className="px-4 py-12 text-center">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                      <MessageSquare className="h-5 w-5" />
                    </div>
                    <p className="mt-3 text-xs font-medium text-[var(--text-primary)]">
                      {focusedAccountId
                        ? 'Nenhum chat ou grupo desta conta'
                        : 'Nenhum chat ou grupo ainda'}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      Crie um grupo (com ou sem membros) ou conecte dois personagens da Mesa.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openCreateGroupModal(focusedAccountId || undefined)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
                      >
                        <Users className="h-3.5 w-3.5" />
                        Novo grupo
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openConnectModal(focusedAccountId || undefined)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Conectar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {filteredMesaGroups.map((group) => {
                      const isActive = group.id === activeMesaGroup?.id;
                      const lastMsg =
                        group.messages[group.messages.length - 1];
                      return (
                        <button
                          key={group.id}
                          type="button"
                          onClick={() => onSelectMesaGroup?.(group.id)}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                            isActive
                              ? 'bg-[var(--bg-subtle)]'
                              : 'hover:bg-[var(--bg-subtle)]/60'
                          }`}
                        >
                          <div className="relative shrink-0">
                            {renderGroupAvatar(group.name, group.avatar)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                                  {group.name}
                                </span>
                                <span className="font-mono-num shrink-0 rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[9px] font-medium text-[var(--text-muted)]">
                                  {group.memberAccountIds.length}
                                </span>
                              </div>
                              <span className="font-mono-num shrink-0 text-[10px] text-[var(--text-muted)]">
                                {lastMsg ? formatTime(lastMsg.timestamp) : ''}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                              {lastMsg
                                ? lastMsg.senderKind === 'system'
                                  ? lastMsg.text
                                  : `${lastMsg.senderName}: ${
                                      lastMsg.text ||
                                      (lastMsg.audioDataUrl
                                        ? 'Áudio'
                                        : lastMsg.imageDataUrl
                                        ? isGifDataUrl(lastMsg.imageDataUrl)
                                          ? 'GIF'
                                          : 'Imagem'
                                        : '')
                                    }`
                                : group.description || 'Grupo sem mensagens'}
                            </div>
                          </div>
                        </button>
                      );
                    })}

                    {filteredMesaThreads.map((thread) => {
                      const accA = mesaAccountMap.get(thread.accountA);
                      const accB = mesaAccountMap.get(thread.accountB);
                      const isActive = thread.key === activeMesaThread?.key;
                      const lastMsg =
                        thread.messages[thread.messages.length - 1];
                      const lastSender = lastMsg
                        ? mesaAccountMap.get(lastMsg.fromAccountId)
                        : null;

                      let title = `${accA?.name || 'Conta'} ↔ ${
                        accB?.name || 'Conta'
                      }`;
                      let primaryAvatar = accA?.avatar;
                      let primaryName = accA?.name || 'A';
                      if (focusedAccountId) {
                        const other =
                          thread.accountA === focusedAccountId ? accB : accA;
                        title = other?.name || 'Contato';
                        primaryAvatar = other?.avatar;
                        primaryName = other?.name || '?';
                      }

                      return (
                        <button
                          key={thread.key}
                          type="button"
                          onClick={() => onSelectMesaThread?.(thread.key)}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                            isActive
                              ? 'bg-[var(--bg-subtle)]'
                              : 'hover:bg-[var(--bg-subtle)]/60'
                          }`}
                        >
                          <div className="relative shrink-0">
                            {renderAvatar(primaryName, primaryAvatar)}
                            {!focusedAccountId && accB && (
                              <div className="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-[var(--bg-surface)]">
                                {renderAvatar(accB.name, accB.avatar, 'h-4 w-4')}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                                {title}
                              </span>
                              <span className="font-mono-num shrink-0 text-[10px] text-[var(--text-muted)]">
                                {lastMsg ? formatTime(lastMsg.timestamp) : ''}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                              {lastMsg
                                ? lastMsg.senderKind === 'system'
                                  ? lastMsg.text
                                  : `${lastSender?.name || 'Conta'}: ${
                                      lastMsg.text ||
                                      (lastMsg.audioDataUrl
                                        ? 'Áudio'
                                        : lastMsg.imageDataUrl
                                        ? isGifDataUrl(lastMsg.imageDataUrl)
                                          ? 'GIF'
                                          : 'Imagem'
                                        : '')
                                    }`
                                : 'Sem mensagens ainda'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Active Phone Identity Bar */}
              <div className="border-b border-[var(--divider)] px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {renderAvatar(identity.displayName, identity.avatar, 'h-8 w-8')}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {identity.displayName}
                      </div>
                      <div className="truncate text-[11px] text-[var(--text-muted)]">
                        {mesaRole === 'client' && mesaClientConnected
                          ? `Na Mesa de ${mesaHostName || 'Mestre'}`
                          : identity.subtitle || 'Meu celular'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowIdentityEditor((p) => !p)}
                    className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    {showIdentityEditor ? 'Fechar' : 'Identidade'}
                  </button>
                </div>

                {showIdentityEditor && (
                  <div className="mt-3 space-y-2.5 rounded-xl bg-[var(--bg-subtle)] p-3">
                    <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Assumir perfil ou ficha na conversa
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateIdentity({
                            ...identity,
                            displayName: userProfile.username || 'Jogador',
                            subtitle: 'Perfil',
                            avatar: userProfile.pfp || undefined,
                            characterId: undefined,
                          })
                        }
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                          !identity.characterId
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {userProfile.username || 'Perfil'}
                      </button>
                      {characters.map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() =>
                            onUpdateIdentity({
                              ...identity,
                              displayName: ch.name || 'Sem nome',
                              subtitle: ch.class || ch.arcana || 'Personagem',
                              avatar: ch.portraitImage || undefined,
                              characterId: ch.id,
                            })
                          }
                          className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors truncate max-w-[140px] ${
                            identity.characterId === ch.id
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {ch.name || 'Sem nome'}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <input
                        type="text"
                        value={identity.displayName}
                        placeholder="Nome exibido"
                        onChange={(e) =>
                          onUpdateIdentity({ ...identity, displayName: e.target.value })
                        }
                        className="min-w-0 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={identity.subtitle}
                        placeholder="Número / Subtítulo"
                        onChange={(e) =>
                          onUpdateIdentity({ ...identity, subtitle: e.target.value })
                        }
                        className="min-w-0 w-full rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Host Shortcut: Connect Personal Identity Directly with Mesa Players */}
              {isHost && mesaPlayerAccounts.length > 0 && (
                <div className="border-b border-[var(--divider)] px-4 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      Players da Mesa
                    </span>
                    <span className="truncate text-[10px] text-[var(--text-secondary)]">
                      como {activeHostPersonalSource.name}
                    </span>
                  </div>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {mesaPlayerAccounts.map((player) => (
                      <div
                        key={player.id}
                        className="flex items-center gap-2 rounded-lg bg-[var(--bg-subtle)]/60 px-2.5 py-1.5"
                      >
                        <div className="relative shrink-0">
                          {renderAvatar(player.name, player.avatar, 'h-7 w-7')}
                          {player.online && (
                            <span
                              title="Conectado na Mesa"
                              className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-[var(--ok)] ring-2 ring-[var(--bg-surface)]"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {player.name}
                          </div>
                          <div className="truncate text-[10px] text-[var(--text-muted)]">
                            {player.online ? 'Online' : 'Offline'}
                            {player.subtitle ? ` · ${player.subtitle}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!onMesaConnectHostIdentity) return;
                            const res = await onMesaConnectHostIdentity(
                              player.id,
                              activeHostPersonalSource
                            );
                            if (res.threadKey) {
                              setHostSpeakAsId(res.fromAccountId);
                              setHostSubTab('god');
                              onSelectMesaThread?.(res.threadKey);
                            }
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--accent)] px-2 py-1 text-[10px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                          title={`Conversar com ${player.name} como ${activeHostPersonalSource.name}`}
                        >
                          <Send className="h-3 w-3" />
                          Conversar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Search */}
              {chats.length > 0 && (
                <div className="px-4 py-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar conversa..."
                      className="w-full rounded-lg py-1.5 pl-8 pr-3 text-xs"
                    />
                  </div>
                </div>
              )}

              {/* Conversations List */}
              <div className="flex-1 overflow-y-auto px-2 pb-3">
                {chats.length === 0 ? (
                  <div className="px-4 py-12 text-center">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                      <MessageSquare className="h-5 w-5" />
                    </div>
                    <p className="mt-3 text-xs font-medium text-[var(--text-primary)]">
                      Nenhum chat adicionado
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      Os chats aparecem quando você lê um QR Code ou quando o Mestre conecta personagens na Mesa.
                    </p>
                    <button
                      type="button"
                      onClick={() => openPairModal('scan')}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                    >
                      <ScanLine className="h-3.5 w-3.5" />
                      Ler QR Code
                    </button>
                  </div>
                ) : sortedChats.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                    Nenhuma conversa encontrada.
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    {sortedChats.map((chat) => {
                      const isActive = chat.id === activeChat?.id;
                      const isOnline = onlineSet.has(chat.id);
                      const isTyping = typingSet.has(chat.id);
                      const lastMsg = chat.messages[chat.messages.length - 1];

                      return (
                        <button
                          key={chat.id}
                          type="button"
                          onClick={() => onSelectChat(chat.id)}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                            isActive
                              ? 'bg-[var(--bg-subtle)]'
                              : 'hover:bg-[var(--bg-subtle)]/60'
                          }`}
                        >
                          <div className="relative shrink-0">
                            {chat.source === 'group'
                              ? renderGroupAvatar(chat.name, chat.avatar)
                              : renderAvatar(chat.name, chat.avatar)}
                            {isOnline && (
                              <span
                                title={
                                  chat.source === 'group'
                                    ? 'Grupo conectado via Mesa'
                                    : chat.source === 'mesa'
                                    ? 'Conectado via Mesa'
                                    : 'Conectado P2P'
                                }
                                className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[var(--ok)] ring-2 ring-[var(--bg-surface)]"
                              />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                                  {chat.name}
                                </span>
                                {chat.source === 'group' && (
                                  <span className="shrink-0 rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[9px] font-medium text-[var(--text-muted)]">
                                    Grupo
                                  </span>
                                )}
                                {chat.source === 'mesa' && (
                                  <span className="shrink-0 rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[9px] font-medium text-[var(--text-muted)]">
                                    Mesa
                                  </span>
                                )}
                              </div>
                              <span className="font-mono-num shrink-0 text-[10px] text-[var(--text-muted)]">
                                {lastMsg ? formatTime(lastMsg.timestamp) : ''}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span
                                className={`truncate text-xs ${
                                  isTyping
                                    ? 'text-[var(--ok)] font-medium'
                                    : 'text-[var(--text-secondary)]'
                                }`}
                              >
                                {isTyping
                                  ? 'digitando...'
                                  : lastMsg
                                  ? lastMsg.sender === 'system'
                                    ? lastMsg.text
                                    : lastMsg.sender === 'me'
                                    ? `Você: ${
                                        lastMsg.text ||
                                        (lastMsg.audioDataUrl
                                          ? 'Áudio'
                                          : lastMsg.imageDataUrl
                                          ? isGifDataUrl(lastMsg.imageDataUrl)
                                            ? 'GIF'
                                            : 'Imagem'
                                          : '')
                                      }`
                                    : chat.source === 'group' && lastMsg.senderName
                                    ? `${lastMsg.senderName}: ${
                                        lastMsg.text ||
                                        (lastMsg.audioDataUrl
                                          ? 'Áudio'
                                          : lastMsg.imageDataUrl
                                          ? isGifDataUrl(lastMsg.imageDataUrl)
                                            ? 'GIF'
                                            : 'Imagem'
                                          : '')
                                      }`
                                    : lastMsg.text ||
                                      (lastMsg.audioDataUrl
                                        ? 'Áudio'
                                        : lastMsg.imageDataUrl
                                        ? isGifDataUrl(lastMsg.imageDataUrl)
                                          ? 'GIF'
                                          : 'Imagem'
                                        : '')
                                  : chat.subtitle || 'Sem mensagens ainda'}
                              </span>
                              {chat.unread > 0 && (
                                <span className="font-mono-num shrink-0 rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--accent-fg)]">
                                  {chat.unread}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </aside>

        {/* RIGHT PANE: Conversation */}
        <section
          className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${
            hasRightSelection ? 'flex' : 'hidden md:flex'
          }`}
        >
          {isChannelTab ? (
            <>
              {/* Meta Room Header */}
              <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--divider)] px-3 py-3 sm:px-4">
                <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setChannelOpenMobile(false)}
                    className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] md:hidden"
                    aria-label="Voltar"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                      isGeneralRoom
                        ? 'bg-[var(--bg-subtle-hover)] text-[var(--text-primary)]'
                        : 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    }`}
                  >
                    {isGeneralRoom ? (
                      <MessageSquare className="h-4 w-4" />
                    ) : (
                      <Megaphone className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      Meta · {activeMetaTitle}
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-secondary)]">
                      {isGeneralRoom
                        ? mesaConnected
                          ? 'Todos da Mesa · Fora do personagem'
                          : 'Desconectado · Apenas consulta'
                        : `${channelHostName} · ${
                            isHost ? 'Somente você pode enviar' : 'Somente leitura'
                          }`}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setAppearanceModal({
                        mode: 'chat',
                        scopeKey: activeMetaWallpaperScope,
                        chatTitle: `Meta · ${activeMetaTitle}`,
                      })
                    }
                    className="shrink-0 rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                    title="Papel de parede"
                    aria-label="Papel de parede"
                  >
                    <ImageIcon className="h-4 w-4" />
                  </button>
                  {isHost &&
                    activeChannelMessages.length > 0 &&
                    (isGeneralRoom ? onHostClearMetaGeneral : onHostClearChannel) && (
                      <button
                        type="button"
                        onClick={
                          isGeneralRoom
                            ? onHostClearMetaGeneral
                            : onHostClearChannel
                        }
                        className="shrink-0 rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] transition-colors"
                        title={`Limpar ${activeMetaTitle}`}
                        aria-label={`Limpar ${activeMetaTitle}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                </div>
              </header>

              {/* Meta Room Feed */}
              <div className="relative flex-1 min-h-0 overflow-hidden bg-[var(--bg-canvas)]/55">
                {renderWallpaperBackground(
                  activeMetaWallpaperScope,
                  currentAccountDefaultKey
                )}
                <div className="relative z-10 h-full overflow-y-auto px-4 py-4 space-y-3">
                {activeChannelMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                    <div className="max-w-xs rounded-2xl bg-[var(--bg-surface)]/92 px-6 py-5 shadow-sm backdrop-blur-sm">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                        {isGeneralRoom ? (
                          <MessageSquare className="h-5 w-5" />
                        ) : (
                          <Megaphone className="h-5 w-5" />
                        )}
                      </div>
                      <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
                        {isGeneralRoom
                          ? 'Nenhuma mensagem no Geral ainda'
                          : 'Nenhum anúncio ainda'}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {isGeneralRoom
                          ? 'Use este espaço para conversar fora do personagem com todos conectados à Mesa.'
                          : isHost
                          ? 'Publique comunicados, pistas ou imagens para que todos os jogadores recebam ao mesmo tempo.'
                          : 'Quando o Mestre enviar anúncios ou pistas na Mesa, eles aparecerão aqui.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  activeChannelMessages
                    .filter((m) => !hiddenMsgIds?.has(m.id))
                    .map((msg, idx, arr) => {
                    const prev = arr[idx - 1];
                    const showDay =
                      !prev ||
                      formatDayLabel(prev.timestamp) !==
                        formatDayLabel(msg.timestamp);
                    const author =
                      msg.authorName || (isGeneralRoom ? 'Jogador' : channelHostName);
                    const isMine = isGeneralRoom
                      ? isHost
                        ? Boolean(msg.authorIsHost)
                        : msg.authorPeerId === 'self'
                      : isHost;
                    return (
                      <React.Fragment key={msg.id}>
                        {showDay && (
                          <div className="flex justify-center py-1">
                            <span className="rounded-lg bg-[var(--bg-surface)]/92 px-2.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] shadow-sm backdrop-blur-[2px]">
                              {formatDayLabel(msg.timestamp)}
                            </span>
                          </div>
                        )}
                        <div
                          data-msg-id={msg.id}
                          className={`mx-auto flex w-full ${
                            isGeneralRoom
                              ? isMine
                                ? 'justify-end'
                                : 'justify-start'
                              : 'max-w-xl'
                          } items-center gap-2.5 rounded-2xl transition-all ${
                            selectionScope === 'channel' ? 'cursor-pointer select-none' : ''
                          } ${
                            highlightedMsgId === msg.id ? 'ring-2 ring-[var(--accent)]/60' : ''
                          } ${
                            deletingMsgIds.has(msg.id) ? 'yuki-msg-disintegrate-in' : ''
                          }`}
                          {...makeMsgInteractionProps('channel', {
                            id: msg.id,
                            text: msg.text || '',
                            imageDataUrl: msg.imageDataUrl,
                            audioDataUrl: msg.audioDataUrl,
                            audioDuration: msg.audioDuration,
                            senderName: author,
                            timestamp: msg.timestamp,
                            isMine,
                          })}
                        >
                          {selectionScope === 'channel' &&
                            renderSelectCheck(selectedMsgIds.includes(msg.id))}
                          <article
                            className={`min-w-0 rounded-2xl px-4 py-3 text-sm leading-relaxed transition-colors ${
                              isGeneralRoom ? 'max-w-[82%] sm:max-w-[70%]' : 'flex-1'
                            } ${
                              selectionScope === 'channel' &&
                              selectedMsgIds.includes(msg.id)
                                ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                                : isGeneralRoom && isMine
                                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                            }`}
                          >
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span
                              className={`text-[11px] font-semibold ${
                                isGeneralRoom && isMine
                                  ? 'text-[var(--accent-fg)]/85'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {author}
                              {isGeneralRoom && msg.authorIsHost && (
                                <span className="ml-1.5 font-normal opacity-75">
                                  · Mestre
                                </span>
                              )}
                            </span>
                            <span
                              className={`font-mono-num text-[10px] ${
                                isGeneralRoom && isMine
                                  ? 'text-[var(--accent-fg)]/70'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {formatTime(msg.timestamp)}
                            </span>
                          </div>
                          {renderForwardedTag(msg.forwardedFrom, isGeneralRoom && isMine)}
                          {renderReplyBlock(msg.replyTo, isGeneralRoom && isMine)}
                          {msg.imageDataUrl && !isIdbMediaRef(msg.imageDataUrl) && (
                            <button
                              type="button"
                              onClick={() =>
                                setViewingImage({
                                  src: msg.imageDataUrl!,
                                  title: `Meta · ${activeMetaTitle} · ${author}`,
                                  subtitle: formatTime(msg.timestamp),
                                })
                              }
                              className={`relative mb-2 block overflow-hidden rounded-xl transition-opacity ${
                                selectionScope === 'channel'
                                  ? 'pointer-events-none'
                                  : 'cursor-zoom-in hover:opacity-90'
                              }`}
                              aria-label={isGifDataUrl(msg.imageDataUrl) ? 'Ampliar GIF' : 'Ampliar imagem'}
                            >
                              <img
                                src={msg.imageDataUrl}
                                alt={isGifDataUrl(msg.imageDataUrl) ? 'GIF' : 'Anexo'}
                                className="max-h-72 w-auto rounded-xl object-contain"
                              />
                              {isGifDataUrl(msg.imageDataUrl) && (
                                <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-white">
                                  GIF
                                </span>
                              )}
                            </button>
                          )}
                          {msg.audioDataUrl && (
                            <div className={msg.text ? 'mb-1.5' : ''}>
                              <AudioMessagePlayer
                                id={msg.id}
                                src={msg.audioDataUrl}
                                duration={msg.audioDuration}
                                disableInteract={selectionScope === 'channel'}
                              />
                            </div>
                          )}
                          {msg.text && (
                            <div className="whitespace-pre-wrap break-words">
                              {msg.text}
                            </div>
                          )}
                          </article>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
                </div>
              </div>

              {/* Meta Room Reply / Audio / Image Previews */}
              {canWriteActiveMeta && renderReplyPreviewBar('channel')}
              {canWriteActiveMeta && renderAudioPreviewBar('channel')}

              {canWriteActiveMeta && channelImagePreview && (
                <div className="flex items-center gap-3 border-t border-[var(--divider)] bg-[var(--bg-surface)] px-4 py-2">
                  <img
                    src={channelImagePreview}
                    alt="Prévia"
                    className="h-14 w-14 rounded-lg object-cover"
                  />
                  <span className="min-w-0 flex-1 text-xs text-[var(--text-secondary)]">
                    {isGifDataUrl(channelImagePreview)
                      ? `GIF pronto (${formatBytes(estimateDataUrlBytes(channelImagePreview))})`
                      : 'Imagem pronta para enviar'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setChannelImagePreview(null)}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                    aria-label="Remover anexo"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Meta Bottom Bar: Composer OR Read-Only / Offline Notice */}
              {canWriteActiveMeta ? (
                <>
                  {renderEconomyNoticeBar()}
                  <div className="flex w-full min-w-0 shrink-0 items-end gap-1.5 sm:gap-2 border-t border-[var(--divider)] bg-[var(--bg-surface)] px-2.5 py-2.5 sm:px-4">
                  {recordingScope === 'channel' ? (
                    <VoiceRecordBar
                      initialStream={recordingStream}
                      onSend={(audio) => {
                        setRecordingScope(null);
                        setRecordingStream(null);
                        const replyTo = replyDrafts.channel;
                        const sender = isGeneralRoom
                          ? onSendMetaGeneralMessage
                          : onHostSendChannelMessage;
                        sender?.(
                          channelDraft.trim(),
                          channelImagePreview || undefined,
                          {
                            replyTo,
                            audioDataUrl: audio.dataUrl,
                            audioDuration: audio.duration,
                          }
                        );
                        setChannelDraft('');
                        setChannelImagePreview(null);
                        setReplyDrafts((prev) => {
                          if (!prev.channel) return prev;
                          const next = { ...prev };
                          delete next.channel;
                          return next;
                        });
                      }}
                      onCancel={cancelVoiceRecording}
                      onError={onNotify}
                    />
                  ) : (
                    <>
                      {allowImages && renderAttachButton('channel', 'channel')}
                      <textarea
                        ref={channelComposerRef}
                        rows={1}
                        value={channelDraft}
                        onChange={(e) => setChannelDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleChannelSend();
                          }
                        }}
                        placeholder={
                          isGeneralRoom
                            ? 'Conversar no Geral...'
                            : 'Enviar anúncio para todos...'
                        }
                        className="max-h-28 min-w-0 w-full flex-1 resize-none rounded-xl px-3 py-2 text-sm sm:px-3.5"
                      />
                      {!channelDraft.trim() &&
                      !channelImagePreview &&
                      !audioPreviews.channel ? (
                        <button
                          type="button"
                          disabled={
                            requestingMic || Boolean(economyEval?.blockAudioAndRecord)
                          }
                          onClick={() => void beginVoiceRecording('channel')}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-35 transition-colors"
                          title={
                            economyEval?.blockAudioAndRecord
                              ? 'Gravação pausada no modo de economia'
                              : 'Gravar áudio'
                          }
                          aria-label="Gravar áudio"
                        >
                          <Mic className="h-4 w-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleChannelSend}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                          aria-label={
                            isGeneralRoom
                              ? 'Enviar no Geral'
                              : 'Publicar em Mestre'
                          }
                        >
                          <Send className="h-4 w-4" />
                        </button>
                      )}
                    </>
                  )}
                  </div>
                </>
              ) : (
                <div className="flex shrink-0 items-center justify-center gap-2 border-t border-[var(--divider)] bg-[var(--bg-subtle)]/70 px-4 py-3 text-xs text-[var(--text-secondary)]">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {isGeneralRoom
                      ? 'Conecte-se à Mesa para conversar ao vivo no Geral.'
                      : 'Somente o Mestre pode enviar mensagens neste canal.'}
                  </span>
                </div>
              )}
            </>
          ) : isHostPanel ? (
            activeMesaGroup ? (
              <>
                {/* Host Active Group Header */}
                <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--divider)] px-3 py-3 sm:px-4">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectMesaGroup?.(null)}
                      className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] md:hidden shrink-0"
                      aria-label="Voltar para chats"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={openGroupInfoModal}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left rounded-lg px-1 py-0.5 -mx-1 hover:bg-[var(--bg-subtle)]/60 transition-colors"
                    >
                      {renderGroupAvatar(
                        activeMesaGroup.name,
                        activeMesaGroup.avatar,
                        'h-9 w-9'
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {activeMesaGroup.name}
                        </div>
                        <div className="truncate text-[11px] text-[var(--text-secondary)]">
                          {activeMesaGroup.memberAccountIds.length === 0
                            ? 'Sem membros · toque para adicionar'
                            : `${activeMesaGroup.memberAccountIds.length} ${
                                activeMesaGroup.memberAccountIds.length === 1
                                  ? 'membro'
                                  : 'membros'
                              }`}
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={openGroupInfoModal}
                      className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                      title="Gerenciar membros e grupo"
                      aria-label="Gerenciar membros e grupo"
                    >
                      <Users className="h-4 w-4" />
                    </button>
                    <div ref={hostGroupMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setHostGroupMenuOpen((p) => !p)}
                        className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                        aria-label="Opções do grupo"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                      {hostGroupMenuOpen && (
                        <div className="absolute right-0 top-10 z-20 w-52 rounded-xl bg-[var(--bg-surface)] p-1.5 shadow-xl">
                          <button
                            type="button"
                            onClick={openGroupInfoModal}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          >
                            <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                            Editar grupo e membros
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAppearanceModal({
                                mode: 'chat',
                                scopeKey: `group:${currentAccountScopeId}::${activeMesaGroup.id}`,
                                chatTitle: activeMesaGroup.name,
                              });
                              setHostGroupMenuOpen(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          >
                            <ImageIcon className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                            Papel de parede
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onMesaClearGroup?.(activeMesaGroup.id);
                              setHostGroupMenuOpen(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                            Limpar mensagens
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onMesaDeleteGroup?.(activeMesaGroup.id);
                              setHostGroupMenuOpen(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Excluir grupo
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </header>

                {/* Host Active Group Messages Feed */}
                <div className="relative flex-1 min-h-0 overflow-hidden bg-[var(--bg-canvas)]/55">
                  {renderWallpaperBackground(
                    `group:${currentAccountScopeId}::${activeMesaGroup.id}`,
                    currentAccountDefaultKey
                  )}
                  <div className="relative z-10 h-full overflow-y-auto px-4 py-4 space-y-2.5">
                  {activeMesaGroup.description && (
                    <div className="mx-auto mb-3 max-w-md rounded-xl bg-[var(--bg-surface)] px-3.5 py-2.5 text-center text-[11px] text-[var(--text-secondary)]">
                      {activeMesaGroup.description}
                    </div>
                  )}
                  {activeMesaGroup.messages.length === 0 ? (
                    <div className="py-12 text-center">
                      <span className="inline-block rounded-xl bg-[var(--bg-surface)]/92 px-4 py-2 text-xs text-[var(--text-secondary)] shadow-sm backdrop-blur-sm">
                        Nenhuma mensagem neste grupo ainda.
                      </span>
                    </div>
                  ) : (
                    activeMesaGroup.messages
                      .filter((m) => !hiddenMsgIds?.has(m.id))
                      .map((msg, idx, arr) => {
                      const prev = arr[idx - 1];
                      const showDay =
                        !prev ||
                        formatDayLabel(prev.timestamp) !==
                          formatDayLabel(msg.timestamp);
                      if (msg.senderKind === 'system') {
                        return (
                          <React.Fragment key={msg.id}>
                            {showDay && (
                              <div className="py-2 text-center">
                                <span className="rounded-md bg-[var(--bg-surface)]/92 px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] shadow-sm backdrop-blur-[2px]">
                                  {formatDayLabel(msg.timestamp)}
                                </span>
                              </div>
                            )}
                            <div className="py-1 text-center">
                              <span className="rounded-full bg-[var(--bg-surface)]/92 px-3 py-1 text-[11px] text-[var(--text-secondary)] shadow-sm backdrop-blur-[2px]">
                                {msg.text}
                              </span>
                            </div>
                          </React.Fragment>
                        );
                      }
                      const isHostBubble = msg.senderKind === 'host';
                      return (
                        <React.Fragment key={msg.id}>
                          {showDay && (
                            <div className="py-2 text-center">
                              <span className="rounded-md bg-[var(--bg-surface)]/92 px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] shadow-sm backdrop-blur-[2px]">
                                {formatDayLabel(msg.timestamp)}
                              </span>
                            </div>
                          )}
                          <div
                            data-msg-id={msg.id}
                            className={`flex items-end gap-2 rounded-xl transition-all ${
                              isHostBubble ? 'justify-end' : 'justify-start'
                            } ${
                              selectionScope === 'host_group'
                                ? 'cursor-pointer select-none px-1 py-0.5'
                                : ''
                            } ${
                              selectionScope === 'host_group' &&
                              selectedMsgIds.includes(msg.id)
                                ? 'bg-[var(--bg-subtle)]/80'
                                : ''
                            } ${
                              highlightedMsgId === msg.id ? 'ring-2 ring-[var(--accent)]/60' : ''
                            } ${
                              deletingMsgIds.has(msg.id)
                                ? isHostBubble
                                  ? 'yuki-msg-disintegrate-out'
                                  : 'yuki-msg-disintegrate-in'
                                : ''
                            }`}
                            {...makeMsgInteractionProps('host_group', {
                              id: msg.id,
                              text: msg.text || '',
                              imageDataUrl: msg.imageDataUrl,
                              audioDataUrl: msg.audioDataUrl,
                              audioDuration: msg.audioDuration,
                              senderName: msg.senderName,
                              timestamp: msg.timestamp,
                              isMine: isHostBubble,
                            })}
                          >
                            {selectionScope === 'host_group' && (
                              <div className="self-center">
                                {renderSelectCheck(selectedMsgIds.includes(msg.id))}
                              </div>
                            )}
                            {!isHostBubble &&
                              renderAvatar(
                                msg.senderName,
                                msg.senderAvatar,
                                'h-7 w-7'
                              )}
                            <div
                              className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                                isHostBubble
                                  ? 'rounded-br-sm bg-[var(--accent)] text-[var(--accent-fg)]'
                                  : 'rounded-bl-sm bg-[var(--bg-surface)] text-[var(--text-primary)]'
                              }`}
                            >
                              <div
                                className={`mb-0.5 flex items-center gap-1.5 text-[10px] font-semibold ${
                                  isHostBubble
                                    ? 'opacity-80'
                                    : 'text-[var(--text-secondary)]'
                                }`}
                              >
                                <span className="truncate">{msg.senderName}</span>
                                {isHostBubble && <span>· Mestre</span>}
                              </div>
                              {renderForwardedTag(msg.forwardedFrom, isHostBubble)}
                              {renderReplyBlock(msg.replyTo, isHostBubble)}
                              {msg.imageDataUrl && !isIdbMediaRef(msg.imageDataUrl) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setViewingImage({
                                      src: msg.imageDataUrl!,
                                      title: msg.senderName,
                                      subtitle: `${activeMesaGroup.name} · ${formatTime(msg.timestamp)}`,
                                    })
                                  }
                                  className={`relative mb-1.5 block overflow-hidden rounded-xl transition-opacity ${
                                    selectionScope === 'host_group'
                                      ? 'pointer-events-none'
                                      : 'cursor-zoom-in hover:opacity-90'
                                  }`}
                                  aria-label={isGifDataUrl(msg.imageDataUrl) ? 'Ampliar GIF' : 'Ampliar imagem'}
                                >
                                  <img
                                    src={msg.imageDataUrl}
                                    alt={isGifDataUrl(msg.imageDataUrl) ? 'GIF' : 'Anexo'}
                                    className="max-h-60 w-auto rounded-xl object-contain"
                                  />
                                  {isGifDataUrl(msg.imageDataUrl) && (
                                    <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-white">
                                      GIF
                                    </span>
                                  )}
                                </button>
                              )}
                              {msg.audioDataUrl && (
                                <div className={msg.text ? 'mb-1.5' : ''}>
                                  <AudioMessagePlayer
                                    id={msg.id}
                                    src={msg.audioDataUrl}
                                    duration={msg.audioDuration}
                                    inverted={isHostBubble}
                                    disableInteract={selectionScope === 'host_group'}
                                  />
                                </div>
                              )}
                              {msg.text && (
                                <div className="whitespace-pre-wrap break-words">
                                  {msg.text}
                                </div>
                              )}
                              <div
                                className={`mt-1 text-right font-mono-num text-[10px] ${
                                  isHostBubble
                                    ? 'opacity-75'
                                    : 'text-[var(--text-muted)]'
                                }`}
                              >
                                {formatTime(msg.timestamp)}
                              </div>
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                  </div>
                </div>

                {/* Host Group Speak-As Selector */}
                <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--divider)] bg-[var(--bg-subtle)]/55 px-3 py-1.5 sm:px-4">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="shrink-0 text-[11px] font-medium text-[var(--text-secondary)]">
                      Falar como:
                    </span>
                    <TonalSelect
                      value={hostGroupSpeakAsId}
                      onChange={(val) => setHostGroupSpeakAsId(val)}
                      surface="surface"
                      size="xs"
                      className="min-w-0 max-w-full"
                      options={[
                        { value: 'host', label: `${channelHostName} (Mestre)` },
                        ...activeMesaGroup.memberAccountIds
                          .map((id) => mesaAccountMap.get(id))
                          .filter((a): a is NonNullable<typeof a> => Boolean(a))
                          .map((a) => ({
                            value: a.id,
                            label: `${a.name} (${a.kind === 'player' ? 'Jogador' : 'NPC'})`,
                          })),
                        ...mesaAccounts
                          .filter((a) => !activeMesaGroup.memberAccountIds.includes(a.id))
                          .map((a) => ({
                            value: a.id,
                            label: `${a.name} (fora do grupo · ${
                              a.kind === 'player' ? 'Jogador' : 'NPC'
                            })`,
                          })),
                      ]}
                    />
                  </div>
                </div>

                {renderReplyPreviewBar('host_group')}
                {renderAudioPreviewBar('host_group')}

                {groupImagePreview && (
                  <div className="flex shrink-0 items-center gap-3 border-t border-[var(--divider)] bg-[var(--bg-surface)] px-4 py-2.5">
                    <img
                      src={groupImagePreview}
                      alt="Prévia"
                      className="h-14 w-14 rounded-lg object-cover"
                    />
                    <span className="min-w-0 flex-1 text-xs text-[var(--text-secondary)]">
                      {isGifDataUrl(groupImagePreview)
                        ? `GIF pronto (${formatBytes(estimateDataUrlBytes(groupImagePreview))}) para o grupo`
                        : 'Imagem pronta para o grupo'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setGroupImagePreview(null)}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                      aria-label="Remover anexo"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {/* Host Group Composer */}
                <div className="flex w-full min-w-0 shrink-0 items-end gap-1.5 sm:gap-2 border-t border-[var(--divider)] bg-[var(--bg-surface)] px-2.5 py-2.5 sm:px-4">
                  {recordingScope === 'host_group' ? (
                    <VoiceRecordBar
                      initialStream={recordingStream}
                      onSend={(audio) => {
                        setRecordingScope(null);
                        setRecordingStream(null);
                        const replyTo = replyDrafts.host_group;
                        onMesaHostSendGroupMessage?.(
                          activeMesaGroup.id,
                          hostGroupSpeakAsId || 'host',
                          groupDraft.trim(),
                          groupImagePreview || undefined,
                          {
                            replyTo,
                            audioDataUrl: audio.dataUrl,
                            audioDuration: audio.duration,
                          }
                        );
                        setGroupDraft('');
                        setGroupImagePreview(null);
                        setReplyDrafts((prev) => {
                          if (!prev.host_group) return prev;
                          const next = { ...prev };
                          delete next.host_group;
                          return next;
                        });
                      }}
                      onCancel={cancelVoiceRecording}
                      onError={onNotify}
                    />
                  ) : (
                    <>
                      {allowImages && renderAttachButton('group', 'group')}
                      <textarea
                        ref={groupComposerRef}
                        rows={1}
                        value={groupDraft}
                        onChange={(e) => setGroupDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleHostGroupSend();
                          }
                        }}
                        placeholder={`Mensagem em ${activeMesaGroup.name}...`}
                        className="max-h-28 min-h-[36px] min-w-0 w-full flex-1 resize-none rounded-xl px-3 py-2 text-sm leading-snug"
                      />
                      {!groupDraft.trim() &&
                      !groupImagePreview &&
                      !audioPreviews.host_group ? (
                        <button
                          type="button"
                          disabled={
                            requestingMic || Boolean(economyEval?.blockAudioAndRecord)
                          }
                          onClick={() => void beginVoiceRecording('host_group')}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-35 transition-colors"
                          title={
                            economyEval?.blockAudioAndRecord
                              ? 'Gravação pausada no modo de economia'
                              : 'Gravar áudio'
                          }
                          aria-label="Gravar áudio"
                        >
                          <Mic className="h-4 w-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleHostGroupSend}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                          aria-label="Enviar no grupo"
                        >
                          <Send className="h-4 w-4" />
                        </button>
                      )}
                    </>
                  )}
                </div>
                {renderEconomyNoticeBar()}
              </>
            ) : !activeMesaThread ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                  <Radio className="h-6 w-6" />
                </div>
                <h2 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
                  Visão do Mestre · MSG da Mesa
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                  Acompanhe todas as conversas entre personagens, crie grupos (com ou sem membros), gerencie contas de NPCs e envie mensagens para os jogadores conectados.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      openCreateGroupModal(focusedAccountId || undefined)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Criar Grupo
                  </button>
                  <button
                    type="button"
                    onClick={openNewAccountModal}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Criar Conta / NPC
                  </button>
                  <button
                    type="button"
                    onClick={() => openConnectModal(focusedAccountId || undefined)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Conectar Personagens
                  </button>
                </div>
              </div>
            ) : (
              (() => {
                const accA = mesaAccountMap.get(activeMesaThread.accountA);
                const accB = mesaAccountMap.get(activeMesaThread.accountB);
                const speakAsId =
                  hostSpeakAsId === activeMesaThread.accountA ||
                  hostSpeakAsId === activeMesaThread.accountB
                    ? hostSpeakAsId
                    : activeMesaThread.accountA;
                const speakerAcc = mesaAccountMap.get(speakAsId);

                return (
                  <>
                    {/* Host Thread Header */}
                    <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--divider)] px-3 py-3 sm:px-4">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                        <button
                          type="button"
                          onClick={() => onSelectMesaThread?.(null)}
                          className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] md:hidden"
                          aria-label="Voltar para lista"
                        >
                          <ArrowLeft className="h-4 w-4" />
                        </button>
                        <div className="flex -space-x-2 shrink-0">
                          {renderAvatar(accA?.name || 'A', accA?.avatar, 'h-9 w-9')}
                          {renderAvatar(accB?.name || 'B', accB?.avatar, 'h-9 w-9')}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {accA?.name || 'Personagem'} ↔ {accB?.name || 'Personagem'}
                          </div>
                          <div className="truncate text-[11px] text-[var(--text-secondary)]">
                            Mesa · Modo Deus · {activeMesaThread.messages.length}{' '}
                            {activeMesaThread.messages.length === 1
                              ? 'mensagem'
                              : 'mensagens'}
                          </div>
                        </div>
                      </div>

                      <div ref={hostMenuRef} className="relative shrink-0">
                        <button
                          type="button"
                          onClick={() => setHostMenuOpen((p) => !p)}
                          className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                          aria-label="Opções da conversa"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>

                        {hostMenuOpen && (
                          <div className="absolute right-0 top-10 z-20 w-48 rounded-xl bg-[var(--bg-surface)] p-1.5 shadow-xl">
                            <button
                              type="button"
                              onClick={() => {
                                setAppearanceModal({
                                  mode: 'chat',
                                  scopeKey: `thread:${currentAccountScopeId}::${activeMesaThread.key}`,
                                  chatTitle: `${accA?.name || 'Conta A'} & ${accB?.name || 'Conta B'}`,
                                });
                                setHostMenuOpen(false);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                            >
                              <ImageIcon className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                              Papel de parede
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onMesaClearThread?.(activeMesaThread.key);
                                setHostMenuOpen(false);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                              Limpar mensagens
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onMesaDeleteThread?.(activeMesaThread.key);
                                setHostMenuOpen(false);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Excluir conversa
                            </button>
                          </div>
                        )}
                      </div>
                    </header>

                    {/* Host Thread Messages Feed */}
                    <div className="relative flex-1 min-h-0 overflow-hidden bg-[var(--bg-canvas)]/55">
                      {renderWallpaperBackground(
                        `thread:${currentAccountScopeId}::${activeMesaThread.key}`,
                        currentAccountDefaultKey
                      )}
                      <div className="relative z-10 h-full overflow-y-auto px-4 py-4 space-y-2">
                      {activeMesaThread.messages.length === 0 ? (
                        <div className="py-12 text-center">
                          <span className="inline-block rounded-xl bg-[var(--bg-surface)]/92 px-4 py-2 text-xs text-[var(--text-secondary)] shadow-sm backdrop-blur-sm">
                            Nenhuma mensagem nesta conversa ainda.
                          </span>
                        </div>
                      ) : (
                        activeMesaThread.messages
                          .filter((m) => !hiddenMsgIds?.has(m.id))
                          .map((msg, idx, arr) => {
                          const prev = arr[idx - 1];
                          const showDay =
                            !prev ||
                            formatDayLabel(prev.timestamp) !==
                              formatDayLabel(msg.timestamp);
                          const isSpeaker = msg.fromAccountId === speakAsId;
                          const senderAcc = mesaAccountMap.get(msg.fromAccountId);

                          return (
                            <React.Fragment key={msg.id}>
                              {showDay && (
                                <div className="py-2 text-center">
                                  <span className="rounded-md bg-[var(--bg-surface)]/92 px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] shadow-sm backdrop-blur-[2px]">
                                    {formatDayLabel(msg.timestamp)}
                                  </span>
                                </div>
                              )}

                              {msg.senderKind === 'system' ? (
                                <div className="py-1 text-center">
                                  <span className="text-[11px] text-[var(--text-muted)]">
                                    {msg.text}
                                  </span>
                                </div>
                              ) : (
                                <div
                                  data-msg-id={msg.id}
                                  className={`flex items-center gap-2 rounded-xl transition-all ${
                                    isSpeaker ? 'justify-end' : 'justify-start'
                                  } ${
                                    selectionScope === 'host_thread'
                                      ? 'cursor-pointer select-none px-1 py-0.5'
                                      : ''
                                  } ${
                                    selectionScope === 'host_thread' &&
                                    selectedMsgIds.includes(msg.id)
                                      ? 'bg-[var(--bg-subtle)]/80'
                                      : ''
                                  } ${
                                    highlightedMsgId === msg.id ? 'ring-2 ring-[var(--accent)]/60' : ''
                                  } ${
                                    deletingMsgIds.has(msg.id)
                                      ? isSpeaker
                                        ? 'yuki-msg-disintegrate-out'
                                        : 'yuki-msg-disintegrate-in'
                                      : ''
                                  }`}
                                  {...makeMsgInteractionProps('host_thread', {
                                    id: msg.id,
                                    text: msg.text || '',
                                    imageDataUrl: msg.imageDataUrl,
                                    audioDataUrl: msg.audioDataUrl,
                                    audioDuration: msg.audioDuration,
                                    senderName: senderAcc?.name || 'Conta',
                                    timestamp: msg.timestamp,
                                    isMine: isSpeaker,
                                  })}
                                >
                                  {selectionScope === 'host_thread' &&
                                    !isSpeaker &&
                                    renderSelectCheck(selectedMsgIds.includes(msg.id))}
                                  <div
                                    className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                                      isSpeaker
                                        ? 'rounded-br-sm bg-[var(--accent)] text-[var(--accent-fg)]'
                                        : 'rounded-bl-sm bg-[var(--bg-surface)] text-[var(--text-primary)]'
                                    }`}
                                  >
                                    <div
                                      className={`mb-0.5 text-[10px] font-semibold ${
                                        isSpeaker
                                          ? 'opacity-75'
                                          : 'text-[var(--text-secondary)]'
                                      }`}
                                    >
                                      {senderAcc?.name || 'Conta'}
                                    </div>
                                    {renderForwardedTag(msg.forwardedFrom, isSpeaker)}
                                    {renderReplyBlock(msg.replyTo, isSpeaker)}
                                    {msg.imageDataUrl && !isIdbMediaRef(msg.imageDataUrl) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setViewingImage({
                                            src: msg.imageDataUrl!,
                                            title: senderAcc?.name || 'Imagem',
                                            subtitle: formatTime(msg.timestamp),
                                          })
                                        }
                                        className={`relative mb-1.5 block overflow-hidden rounded-xl transition-opacity ${
                                          selectionScope === 'host_thread'
                                            ? 'pointer-events-none'
                                            : 'cursor-zoom-in hover:opacity-90'
                                        }`}
                                        aria-label={isGifDataUrl(msg.imageDataUrl) ? 'Ampliar GIF' : 'Ampliar imagem'}
                                      >
                                        <img
                                          src={msg.imageDataUrl}
                                          alt={isGifDataUrl(msg.imageDataUrl) ? 'GIF' : 'Anexo'}
                                          className="max-h-60 w-auto rounded-xl object-contain"
                                        />
                                        {isGifDataUrl(msg.imageDataUrl) && (
                                          <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-white">
                                            GIF
                                          </span>
                                        )}
                                      </button>
                                    )}
                                    {msg.audioDataUrl && (
                                      <div className={msg.text ? 'mb-1.5' : ''}>
                                        <AudioMessagePlayer
                                          id={msg.id}
                                          src={msg.audioDataUrl}
                                          duration={msg.audioDuration}
                                          inverted={isSpeaker}
                                          disableInteract={selectionScope === 'host_thread'}
                                        />
                                      </div>
                                    )}
                                    {msg.text && (
                                      <div className="whitespace-pre-wrap break-words">
                                        {msg.text}
                                      </div>
                                    )}
                                    <div
                                      className={`mt-1 flex items-center justify-end gap-1 font-mono-num text-[10px] ${
                                        isSpeaker
                                          ? 'opacity-75'
                                          : 'text-[var(--text-muted)]'
                                      }`}
                                    >
                                      <span>{formatTime(msg.timestamp)}</span>
                                    </div>
                                  </div>
                                  {selectionScope === 'host_thread' &&
                                    isSpeaker &&
                                    renderSelectCheck(selectedMsgIds.includes(msg.id))}
                                </div>
                              )}
                            </React.Fragment>
                          );
                        })
                      )}
                      <div ref={messagesEndRef} />
                      </div>
                    </div>

                    {/* Host Speaker Switcher */}
                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--divider)] bg-[var(--bg-subtle)]/60 px-4 py-2">
                      <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                        Enviar como:
                      </span>
                      {[accA, accB].map(
                        (participant) =>
                          participant && (
                            <button
                              key={participant.id}
                              type="button"
                              onClick={() => setHostSpeakAsId(participant.id)}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                                speakAsId === participant.id
                                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {renderAvatar(
                                participant.name,
                                participant.avatar,
                                'h-4 w-4'
                              )}
                              <span className="truncate max-w-[140px]">
                                {participant.name}
                              </span>
                            </button>
                          )
                      )}
                    </div>

                    {renderReplyPreviewBar('host_thread')}
                    {renderAudioPreviewBar('host_thread')}

                    {hostImagePreview && (
                      <div className="flex items-center gap-3 border-t border-[var(--divider)] bg-[var(--bg-surface)] px-4 py-2.5">
                        <img
                          src={hostImagePreview}
                          alt="Prévia"
                          className="h-14 w-14 rounded-lg object-cover"
                        />
                        <span className="min-w-0 flex-1 text-xs text-[var(--text-secondary)]">
                          {isGifDataUrl(hostImagePreview)
                            ? `GIF pronto (${formatBytes(estimateDataUrlBytes(hostImagePreview))}) para envio`
                            : 'Imagem pronta para envio'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setHostImagePreview(null)}
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                          aria-label="Remover anexo"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}

                    {/* Host Message Composer */}
                    <div className="flex w-full min-w-0 shrink-0 items-end gap-1.5 sm:gap-2 border-t border-[var(--divider)] bg-[var(--bg-surface)] px-2.5 py-2.5 sm:px-4">
                      {recordingScope === 'host_thread' ? (
                        <VoiceRecordBar
                          initialStream={recordingStream}
                          onSend={(audio) => {
                            setRecordingScope(null);
                            setRecordingStream(null);
                            const speaker =
                              hostSpeakAsId === activeMesaThread.accountA ||
                              hostSpeakAsId === activeMesaThread.accountB
                                ? hostSpeakAsId
                                : activeMesaThread.accountA;
                            const replyTo = replyDrafts.host_thread;
                            onMesaHostSendMessage?.(
                              activeMesaThread.key,
                              speaker,
                              hostDraft.trim(),
                              hostImagePreview || undefined,
                              {
                                replyTo,
                                audioDataUrl: audio.dataUrl,
                                audioDuration: audio.duration,
                              }
                            );
                            setHostDraft('');
                            setHostImagePreview(null);
                            setReplyDrafts((prev) => {
                              if (!prev.host_thread) return prev;
                              const next = { ...prev };
                              delete next.host_thread;
                              return next;
                            });
                          }}
                          onCancel={cancelVoiceRecording}
                          onError={onNotify}
                        />
                      ) : (
                        <>
                          {allowImages && renderAttachButton('host', 'host')}

                          <textarea
                            ref={hostThreadComposerRef}
                            rows={1}
                            value={hostDraft}
                            onChange={(e) => setHostDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handleHostSend();
                              }
                            }}
                            placeholder={`Mensagem como ${speakerAcc?.name || 'Conta'}...`}
                            className="max-h-28 min-w-0 w-full flex-1 resize-none rounded-xl px-3 py-2 text-sm sm:px-3.5"
                          />

                          {!hostDraft.trim() &&
                          !hostImagePreview &&
                          !audioPreviews.host_thread ? (
                            <button
                              type="button"
                              disabled={
                                requestingMic || Boolean(economyEval?.blockAudioAndRecord)
                              }
                              onClick={() => void beginVoiceRecording('host_thread')}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-35 transition-colors"
                              title={
                                economyEval?.blockAudioAndRecord
                                  ? 'Gravação pausada no modo de economia'
                                  : 'Gravar áudio'
                              }
                              aria-label="Gravar áudio"
                            >
                              <Mic className="h-4 w-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={handleHostSend}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                              aria-label="Enviar mensagem"
                            >
                              <Send className="h-4 w-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    {renderEconomyNoticeBar()}
                  </>
                );
              })()
            )
          ) : !activeChat ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                <QrCode className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
                Mensagens P2P locais
              </h2>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--text-secondary)]">
                Adicione um chat por QR Code ou conecte-se à Mesa para receber mensagens do Mestre e dos outros personagens.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => openPairModal('create')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Gerar QR do Chat
                </button>
                <button
                  type="button"
                  onClick={() => openPairModal('scan')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                >
                  <ScanLine className="h-3.5 w-3.5" />
                  Ler QR Code
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Active Chat Header */}
              <header className="flex items-center justify-between gap-3 border-b border-[var(--divider)] px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectChat(null)}
                    className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] md:hidden"
                    aria-label="Voltar para chats"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  {activeChat.source === 'group'
                    ? renderGroupAvatar(activeChat.name, activeChat.avatar)
                    : renderAvatar(activeChat.name, activeChat.avatar)}
                  {editingContact ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={contactNameDraft}
                        onChange={(e) => setContactNameDraft(e.target.value)}
                        placeholder="Nome do contato"
                        className="rounded-lg px-2.5 py-1 text-xs"
                      />
                      <input
                        type="text"
                        value={contactSubDraft}
                        onChange={(e) => setContactSubDraft(e.target.value)}
                        placeholder="Número / Nota"
                        className="rounded-lg px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onRenameChat(
                            activeChat.id,
                            contactNameDraft.trim() || activeChat.name,
                            contactSubDraft.trim()
                          );
                          setEditingContact(false);
                        }}
                        className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent-fg)]"
                      >
                        Salvar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingContact(false)}
                        className="rounded-lg bg-[var(--bg-subtle)] px-2 py-1 text-xs text-[var(--text-secondary)]"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : activeChat.source === 'group' ? (
                    <button
                      type="button"
                      onClick={() => setShowClientGroupInfo(true)}
                      className="min-w-0 flex-1 text-left rounded-lg px-1 py-0.5 -mx-1 hover:bg-[var(--bg-subtle)]/60 transition-colors"
                    >
                      <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {activeChat.name}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                        <span
                          className={
                            onlineSet.has(activeChat.id)
                              ? 'text-[var(--ok)] font-medium'
                              : 'text-[var(--text-muted)]'
                          }
                        >
                          {onlineSet.has(activeChat.id)
                            ? 'Grupo · Mesa'
                            : 'Offline'}
                        </span>
                        {activeChat.subtitle && (
                          <span className="truncate text-[var(--text-muted)]">
                            · {activeChat.subtitle}
                          </span>
                        )}
                      </div>
                    </button>
                  ) : (
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {activeChat.name}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                        <span
                          className={
                            onlineSet.has(activeChat.id)
                              ? 'text-[var(--ok)] font-medium'
                              : 'text-[var(--text-muted)]'
                          }
                        >
                          {typingSet.has(activeChat.id)
                            ? 'digitando...'
                            : onlineSet.has(activeChat.id)
                            ? activeChat.source === 'mesa'
                              ? 'Online · Mesa'
                              : 'Online · P2P'
                            : 'Offline'}
                        </span>
                        {activeChat.subtitle && (
                          <span className="truncate text-[var(--text-muted)]">
                            · {activeChat.subtitle}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {activeChat.source === 'group' && (
                    <button
                      type="button"
                      onClick={() => setShowClientGroupInfo(true)}
                      className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                      title="Ver membros do grupo"
                      aria-label="Ver membros do grupo"
                    >
                      <Info className="h-4 w-4" />
                    </button>
                  )}
                  {!onlineSet.has(activeChat.id) &&
                    activeChat.source !== 'mesa' &&
                    activeChat.source !== 'group' && (
                      <button
                        type="button"
                        onClick={() => openPairModal('create')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        Reconectar
                      </button>
                    )}

                  <div ref={menuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setMenuOpen((p) => !p)}
                      className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                      aria-label="Opções do chat"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>

                    {menuOpen && (
                      <div className="absolute right-0 top-10 z-20 w-48 rounded-xl bg-[var(--bg-surface)] p-1.5 shadow-xl">
                        {activeChat.source === 'group' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setShowClientGroupInfo(true);
                              setMenuOpen(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          >
                            <Users className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                            Ver membros
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setContactNameDraft(activeChat.name);
                              setContactSubDraft(activeChat.subtitle);
                              setEditingContact(true);
                              setMenuOpen(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                          >
                            <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                            Renomear contato
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setAppearanceModal({
                              mode: 'chat',
                              scopeKey: `chat:${currentAccountScopeId}::${activeChat.id}`,
                              chatTitle: activeChat.name,
                            });
                            setMenuOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <ImageIcon className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          Papel de parede
                        </button>
                        {onlineSet.has(activeChat.id) &&
                          activeChat.source !== 'mesa' &&
                          activeChat.source !== 'group' && (
                            <button
                              type="button"
                              onClick={() => {
                                onDisconnectChat(activeChat.id);
                                setMenuOpen(false);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                            >
                              <X className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                              Encerrar conexão
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => {
                            onClearChat(activeChat.id);
                            setMenuOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          {activeChat.source === 'group'
                            ? 'Limpar cópia local'
                            : 'Limpar mensagens'}
                        </button>
                        {activeChat.source !== 'group' && (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteChat(activeChat.id);
                              setMenuOpen(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Excluir conversa
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </header>

              {/* Messages Feed */}
              <div className="relative flex-1 min-h-0 overflow-hidden bg-[var(--bg-canvas)]/55">
                {renderWallpaperBackground(
                  `chat:${currentAccountScopeId}::${activeChat.id}`,
                  currentAccountDefaultKey
                )}
                <div className="relative z-10 h-full overflow-y-auto px-4 py-4 space-y-2">
                {activeChat.messages.length === 0 ? (
                  <div className="py-12 text-center">
                    <span className="inline-block rounded-xl bg-[var(--bg-surface)]/92 px-4 py-2 text-xs text-[var(--text-secondary)] shadow-sm backdrop-blur-sm">
                      Nenhuma mensagem nesta conversa ainda.
                    </span>
                  </div>
                ) : (
                  activeChat.messages.map((msg, idx) => {
                    const prev = activeChat.messages[idx - 1];
                    const showDay =
                      !prev ||
                      formatDayLabel(prev.timestamp) !== formatDayLabel(msg.timestamp);

                    return (
                      <React.Fragment key={msg.id}>
                        {showDay && (
                          <div className="py-2 text-center">
                            <span className="rounded-md bg-[var(--bg-surface)]/92 px-2.5 py-1 text-[10px] font-medium text-[var(--text-secondary)] shadow-sm backdrop-blur-[2px]">
                              {formatDayLabel(msg.timestamp)}
                            </span>
                          </div>
                        )}

                        {msg.sender === 'system' ? (
                          <div className="py-1 text-center">
                            <span className="rounded-full bg-[var(--bg-surface)]/92 px-3 py-1 text-[11px] text-[var(--text-secondary)] shadow-sm backdrop-blur-[2px]">
                              {msg.text}
                            </span>
                          </div>
                        ) : (
                          <div
                            data-msg-id={msg.id}
                            className={`flex items-end gap-2 rounded-xl transition-all ${
                              msg.sender === 'me' ? 'justify-end' : 'justify-start'
                            } ${
                              selectionScope === 'client_chat'
                                ? 'cursor-pointer select-none px-1 py-0.5'
                                : ''
                            } ${
                              selectionScope === 'client_chat' &&
                              selectedMsgIds.includes(msg.id)
                                ? 'bg-[var(--bg-subtle)]/80'
                                : ''
                            } ${
                              highlightedMsgId === msg.id ? 'ring-2 ring-[var(--accent)]/60' : ''
                            } ${
                              deletingMsgIds.has(msg.id)
                                ? msg.sender === 'me'
                                  ? 'yuki-msg-disintegrate-out'
                                  : 'yuki-msg-disintegrate-in'
                                : ''
                            }`}
                            {...makeMsgInteractionProps('client_chat', {
                              id: msg.id,
                              text: msg.text || '',
                              imageDataUrl: msg.imageDataUrl,
                              audioDataUrl: msg.audioDataUrl,
                              audioDuration: msg.audioDuration,
                              senderName:
                                msg.sender === 'me'
                                  ? 'Você'
                                  : msg.senderName || activeChat?.name || 'Contato',
                              timestamp: msg.timestamp,
                              isMine: msg.sender === 'me',
                            })}
                          >
                            {selectionScope === 'client_chat' &&
                              msg.sender !== 'me' && (
                                <div className="self-center">
                                  {renderSelectCheck(selectedMsgIds.includes(msg.id))}
                                </div>
                              )}
                            {activeChat.source === 'group' &&
                              msg.sender !== 'me' &&
                              renderAvatar(
                                msg.senderName || 'Membro',
                                msg.senderAvatar,
                                'h-7 w-7'
                              )}
                            <div
                              className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                                msg.sender === 'me'
                                  ? 'rounded-br-sm bg-[var(--accent)] text-[var(--accent-fg)]'
                                  : 'rounded-bl-sm bg-[var(--bg-surface)] text-[var(--text-primary)]'
                              }`}
                            >
                              {activeChat.source === 'group' &&
                                msg.sender !== 'me' && (
                                  <div className="mb-0.5 flex items-center gap-1.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                                    <span className="truncate">
                                      {msg.senderName || 'Membro'}
                                    </span>
                                    {msg.senderKind === 'host' && (
                                      <span className="rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[9px] font-medium text-[var(--text-primary)]">
                                        Mestre
                                      </span>
                                    )}
                                  </div>
                                )}
                              {renderForwardedTag(msg.forwardedFrom, msg.sender === 'me')}
                              {renderReplyBlock(msg.replyTo, msg.sender === 'me')}
                              {msg.imageDataUrl && !isIdbMediaRef(msg.imageDataUrl) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setViewingImage({
                                      src: msg.imageDataUrl!,
                                      title:
                                        msg.sender === 'me'
                                          ? 'Você'
                                          : msg.senderName ||
                                            activeChat?.name ||
                                            'Contato',
                                      subtitle: formatTime(msg.timestamp),
                                    })
                                  }
                                  className={`relative mb-1.5 block overflow-hidden rounded-xl transition-opacity ${
                                    selectionScope === 'client_chat'
                                      ? 'pointer-events-none'
                                      : 'cursor-zoom-in hover:opacity-90'
                                  }`}
                                  aria-label={isGifDataUrl(msg.imageDataUrl) ? 'Ampliar GIF' : 'Ampliar imagem'}
                                >
                                  <img
                                    src={msg.imageDataUrl}
                                    alt={isGifDataUrl(msg.imageDataUrl) ? 'GIF' : 'Anexo'}
                                    className="max-h-60 w-auto rounded-xl object-contain"
                                  />
                                  {isGifDataUrl(msg.imageDataUrl) && (
                                    <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-white">
                                      GIF
                                    </span>
                                  )}
                                </button>
                              )}
                              {msg.audioDataUrl && (
                                <div className={msg.text ? 'mb-1.5' : ''}>
                                  <AudioMessagePlayer
                                    id={msg.id}
                                    src={msg.audioDataUrl}
                                    duration={msg.audioDuration}
                                    inverted={msg.sender === 'me'}
                                    disableInteract={selectionScope === 'client_chat'}
                                  />
                                </div>
                              )}
                              {msg.text && (
                                <div className="whitespace-pre-wrap break-words">
                                  {msg.text}
                                </div>
                              )}
                              <div
                                className={`mt-1 flex items-center justify-end gap-1 font-mono-num text-[10px] ${
                                  msg.sender === 'me'
                                    ? 'opacity-75'
                                    : 'text-[var(--text-muted)]'
                                }`}
                              >
                                <span>{formatTime(msg.timestamp)}</span>
                                {msg.sender === 'me' &&
                                  (msg.pending ? (
                                    <Clock
                                      className="h-3 w-3 opacity-80"
                                      aria-label="Aguardando conexão"
                                    />
                                  ) : msg.read ? (
                                    <CheckCheck
                                      className="h-3.5 w-3.5 text-sky-400"
                                      aria-label="Visualizada"
                                    />
                                  ) : msg.delivered ? (
                                    <CheckCheck className="h-3 w-3" aria-label="Entregue" />
                                  ) : (
                                    <Check className="h-3 w-3" aria-label="Enviada" />
                                  ))}
                              </div>
                            </div>
                            {selectionScope === 'client_chat' &&
                              msg.sender === 'me' && (
                                <div className="self-center">
                                  {renderSelectCheck(selectedMsgIds.includes(msg.id))}
                                </div>
                              )}
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })
                )}

                {typingSet.has(activeChat.id) && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl rounded-bl-sm bg-[var(--bg-surface)] px-3.5 py-2 text-xs text-[var(--text-muted)]">
                      digitando...
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
                </div>
              </div>

              {/* Offline notice or Image preview */}
              {!onlineSet.has(activeChat.id) && (
                <div className="space-y-2 bg-[var(--bg-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 leading-relaxed">
                      {activeChat.source === 'group' || activeChat.source === 'mesa'
                        ? 'Esta conversa depende da Mesa conectada com o Mestre. Para conversar fora dela, use conexão direta via QR Code (P2P) ou Online.'
                        : 'Contato offline. Reconecte via QR Code para enviar mensagens.'}
                    </span>
                    {activeChat.source !== 'mesa' &&
                      activeChat.source !== 'group' && (
                        <button
                          type="button"
                          onClick={() => openPairModal('create')}
                          className="font-medium text-[var(--text-primary)] underline underline-offset-2 shrink-0"
                        >
                          Reconectar QR
                        </button>
                      )}
                  </div>
                  {(activeChat.source === 'mesa' || activeChat.source === 'group') && (
                    <div className="flex flex-wrap items-center gap-2">
                      {mesaWasConnected && mesaHasReconnectCode && onClientRetryReconnect && (
                        <button
                          type="button"
                          disabled={mesaReconnectCooldownSec > 0}
                          onClick={onClientRetryReconnect}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                        >
                          <RefreshCw className="h-3 w-3" />
                          {mesaReconnectCooldownSec > 0
                            ? `Reconectar (${mesaReconnectCooldownSec}s)`
                            : 'Tentar reconectar'}
                        </button>
                      )}
                      {onOpenMesa && (
                        <button
                          type="button"
                          onClick={onOpenMesa}
                          className="rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:opacity-80 transition-opacity"
                        >
                          Ir para Mesa
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openPairModal('create')}
                        className="rounded-md bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        Chat direto (P2P)
                      </button>
                      {mesaReconnectAttempts >= 2 && (
                        <span className="text-[11px] text-[var(--warn)]">
                          Peça um novo convite se o código antigo expirou.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {renderReplyPreviewBar('client_chat')}
              {renderAudioPreviewBar('client_chat')}

              {imagePreview && (
                <div className="flex items-center gap-3 border-t border-[var(--divider)] bg-[var(--bg-surface)] px-4 py-2.5">
                  <img
                    src={imagePreview}
                    alt="Prévia"
                    className="h-14 w-14 rounded-lg object-cover"
                  />
                  <span className="min-w-0 flex-1 text-xs text-[var(--text-secondary)]">
                    {isGifDataUrl(imagePreview)
                      ? `GIF pronto (${formatBytes(estimateDataUrlBytes(imagePreview))}) para envio`
                      : 'Imagem pronta para envio'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setImagePreview(null)}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                    aria-label="Remover anexo"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Message Composer */}
              <div className="flex w-full min-w-0 shrink-0 items-end gap-1.5 sm:gap-2 border-t border-[var(--divider)] bg-[var(--bg-surface)] px-2.5 py-2.5 sm:px-4">
                {recordingScope === 'client_chat' && onlineSet.has(activeChat.id) ? (
                  <VoiceRecordBar
                    initialStream={recordingStream}
                    onSend={(audio) => {
                      setRecordingScope(null);
                      setRecordingStream(null);
                      const replyTo = replyDrafts.client_chat;
                      onSendMessage(
                        activeChat.id,
                        draft.trim(),
                        imagePreview || undefined,
                        {
                          replyTo,
                          audioDataUrl: audio.dataUrl,
                          audioDuration: audio.duration,
                        }
                      );
                      setDraft('');
                      setImagePreview(null);
                      setReplyDrafts((prev) => {
                        if (!prev.client_chat) return prev;
                        const next = { ...prev };
                        delete next.client_chat;
                        return next;
                      });
                    }}
                    onCancel={cancelVoiceRecording}
                    onError={onNotify}
                  />
                ) : (
                  <>
                    {allowImages && renderAttachButton('client_chat', 'personal')}

                    <textarea
                      ref={clientComposerRef}
                      rows={1}
                      value={draft}
                      onChange={(e) => handleComposerChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSend();
                        }
                      }}
                      placeholder={
                        onlineSet.has(activeChat.id)
                          ? 'Escreva uma mensagem...'
                          : 'Mensagem ficará na fila até reconectar...'
                      }
                      className="max-h-28 min-w-0 w-full flex-1 resize-none rounded-xl px-3 py-2 text-sm disabled:opacity-50 sm:px-3.5"
                    />

                    {!draft.trim() &&
                    !imagePreview &&
                    !audioPreviews.client_chat ? (
                      <button
                        type="button"
                        disabled={
                          !onlineSet.has(activeChat.id) ||
                          requestingMic ||
                          Boolean(economyEval?.blockAudioAndRecord)
                        }
                        onClick={() => void beginVoiceRecording('client_chat')}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-35 transition-colors"
                        title={
                          economyEval?.blockAudioAndRecord
                            ? 'Gravação pausada no modo de economia'
                            : 'Gravar áudio'
                        }
                        aria-label="Gravar áudio"
                      >
                        <Mic className="h-4 w-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSend}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors"
                        aria-label={onlineSet.has(activeChat.id) ? 'Enviar mensagem' : 'Enfileirar mensagem'}
                        title={onlineSet.has(activeChat.id) ? 'Enviar mensagem' : 'Será enviada automaticamente ao reconectar'}
                      >
                        <Send className="h-4 w-4" />
                      </button>
                    )}
                  </>
                )}
              </div>
              {renderEconomyNoticeBar()}
            </>
          )}
        </section>
      </div>

      {/* Shared native mobile file pickers (Galeria / Câmera / GIF & Áudio) */}
      <input
        ref={nativeGalleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleSelectImage(f, attachPickerTargetRef.current);
          e.target.value = '';
        }}
      />
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleSelectImage(f, attachPickerTargetRef.current);
          e.target.value = '';
        }}
      />
      <input
        ref={nativeAudioFileInputRef}
        type="file"
        accept={
          economyEval?.blockAudioAndRecord
            ? 'image/*'
            : economyEval?.blockImagesAndGifs
            ? 'audio/*'
            : 'image/gif,audio/*,image/*'
        }
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleSelectImage(f, attachPickerTargetRef.current);
          e.target.value = '';
        }}
      />

      {/* Add / Pair Chat via QR Modal */}
      {showPairModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePairModal();
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] p-6 shadow-2xl space-y-5 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Adicionar chat por QR Code
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Pareie dois aparelhos diretamente na mesma rede sem servidor.
                </p>
              </div>
              <button
                type="button"
                onClick={closePairModal}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mode Switch */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => {
                  setPairTab('create');
                  setManualInput('');
                  if (!pendingOffer) onCreateOffer();
                }}
                className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                  pairTab === 'create'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Mostrar meu QR
              </button>
              <button
                type="button"
                onClick={() => {
                  setPairTab('scan');
                  setManualInput('');
                }}
                className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                  pairTab === 'scan'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Ler QR do contato
              </button>
            </div>

            {pairTab === 'create' ? (
              <div className="space-y-4">
                {!pendingOffer || pendingOffer.creating ? (
                  <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
                    Gerando QR Code do chat...
                  </p>
                ) : (
                  <>
                    <div className="flex flex-col items-center gap-2">
                      <QrCodeBox
                        value={pendingOffer.offerCode}
                        size={200}
                        onReload={onCreateOffer}
                        reloadLabel="Gerar novo QR"
                      />
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        1. Peça para o contato escanear este QR em &ldquo;Ler QR do contato&rdquo;
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText('msg-offer', pendingOffer.offerCode)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        {copiedKey === 'msg-offer' ? (
                          <>
                            <Check className="h-3 w-3 text-[var(--ok)]" />
                            Código copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copiar código
                          </>
                        )}
                      </button>
                    </div>

                    <div className="border-t border-[var(--divider)] pt-4 space-y-2.5">
                      <div className="text-xs font-medium text-[var(--text-primary)]">
                        2. Escaneie o QR de resposta do contato
                      </div>
                      <button
                        type="button"
                        disabled={connectingAnswer}
                        onClick={() => setScannerTarget('answer')}
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] py-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                      >
                        <ScanLine className="h-4 w-4" />
                        {connectingAnswer
                          ? 'Conectando...'
                          : 'Abrir leitor de QR de resposta'}
                      </button>

                      <div className="flex flex-wrap gap-2 pt-1 sm:flex-nowrap">
                        <input
                          type="text"
                          value={manualInput}
                          disabled={connectingAnswer}
                          onChange={(e) => setManualInput(e.target.value)}
                          placeholder="Ou cole YK3:... / YK2:... / YK1:..."
                          className="font-mono-num min-w-[140px] flex-1 rounded-lg px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={!manualInput.trim() || connectingAnswer}
                          onClick={async () => {
                            setConnectingAnswer(true);
                            try {
                              await onAcceptAnswer(manualInput);
                              setManualInput('');
                              onNotify('Resposta aceita. Conectando P2P...');
                            } catch (err) {
                              setConnectingAnswer(false);
                              onNotify(
                                err instanceof Error ? err.message : 'Código inválido.'
                              );
                            }
                          }}
                          className="shrink-0 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40"
                        >
                          {connectingAnswer ? 'Conectando...' : 'Conectar'}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {pendingAnswerCode ? (
                  <div className="flex flex-col items-center gap-2.5">
                    <QrCodeBox value={pendingAnswerCode} size={200} />
                    <span className="text-center text-xs font-medium text-[var(--text-primary)]">
                      Mostre este QR de resposta para o outro aparelho escanear
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText('msg-answer', pendingAnswerCode)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        {copiedKey === 'msg-answer' ? (
                          <>
                            <Check className="h-3 w-3 text-[var(--ok)]" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copiar resposta
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={onResetAnswer}
                        className="rounded-lg px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                      >
                        Ler outro QR
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={generatingAnswer}
                      onClick={() => setScannerTarget('offer')}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] py-3 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
                    >
                      <ScanLine className="h-4 w-4" />
                      {generatingAnswer
                        ? 'Gerando QR de resposta...'
                        : 'Abrir câmera / ler QR do contato'}
                    </button>

                    <div className="border-t border-[var(--divider)] pt-3">
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                        Ou cole o código do convite
                      </label>
                      <div className="mt-1.5 flex flex-wrap gap-2 sm:flex-nowrap">
                        <input
                          type="text"
                          value={manualInput}
                          onChange={(e) => setManualInput(e.target.value)}
                          placeholder="YK3:... / YK2:... / YK1:..."
                          className="font-mono-num min-w-[140px] flex-1 rounded-lg px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={!manualInput.trim() || generatingAnswer}
                          onClick={async () => {
                            try {
                              await onAcceptOffer(manualInput);
                              setManualInput('');
                            } catch (err) {
                              onNotify(
                                err instanceof Error ? err.message : 'Código inválido.'
                              );
                            }
                          }}
                          className="shrink-0 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] disabled:opacity-40"
                        >
                          Gerar resposta
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Host Modal: Create or Edit NPC/Character Account */}
      {showAccountModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAccountModal(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  {editingAccountId ? 'Editar conta da Mesa' : 'Nova conta da Mesa'}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Crie um contato, NPC ou personagem controlado pelo Mestre para conversar no MSG da Mesa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAccountModal(false)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!editingAccountId && characters.length > 0 && (
              <div>
                <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Preencher com uma ficha sua:
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {characters.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        setAccNameDraft(ch.name || 'Personagem');
                        setAccSubDraft(ch.class || ch.arcana || 'Personagem');
                        setAccAvatarDraft(ch.portraitImage || undefined);
                      }}
                      className="rounded-md bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] truncate max-w-[140px]"
                    >
                      {ch.name || 'Sem nome'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-3">
              {renderAvatar(accNameDraft || 'N', accAvatarDraft, 'h-12 w-12')}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => accAvatarInputRef.current?.click()}
                  className="rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)]"
                >
                  {accAvatarDraft ? 'Trocar foto' : 'Escolher foto'}
                </button>
                {accAvatarDraft && (
                  <button
                    type="button"
                    onClick={() => setAccAvatarDraft(undefined)}
                    className="rounded-lg px-2 py-1.5 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                  >
                    Remover
                  </button>
                )}
                <input
                  ref={accAvatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    try {
                      const compressed = await compressFileForP2P(f, 128, 0.72);
                      setAccAvatarDraft(compressed);
                    } catch {
                      onNotify('Imagem inválida.');
                    }
                  }}
                />
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Nome exibido
                </label>
                <input
                  type="text"
                  value={accNameDraft}
                  onChange={(e) => setAccNameDraft(e.target.value)}
                  placeholder="Ex.: Igor, Número Desconhecido..."
                  className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Subtítulo / Número
                </label>
                <input
                  type="text"
                  value={accSubDraft}
                  onChange={(e) => setAccSubDraft(e.target.value)}
                  placeholder="Ex.: Velvet Room, 9999-0000..."
                  className="mt-1 w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAccountModal(false)}
                className="rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!accNameDraft.trim()}
                onClick={async () => {
                  if (editingAccountId && onMesaUpdateAccount) {
                    await onMesaUpdateAccount(editingAccountId, {
                      name: accNameDraft,
                      subtitle: accSubDraft,
                      avatar: accAvatarDraft,
                    });
                    onNotify('Conta atualizada.');
                  } else if (onMesaCreateAccount) {
                    await onMesaCreateAccount({
                      name: accNameDraft,
                      subtitle: accSubDraft,
                      avatar: accAvatarDraft,
                    });
                  }
                  setShowAccountModal(false);
                }}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-40"
              >
                Salvar conta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Host Modal: Connect Two Characters & Optionally Send First Message */}
      {showConnectModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowConnectModal(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Conectar personagens no MSG
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Escolha quem fala com quem. O chat aparece automaticamente no MSG dos jogadores envolvidos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConnectModal(false)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Inline Quick NPC Creator */}
            {creatingInlineNpc ? (
              <div className="rounded-xl bg-[var(--bg-subtle)] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Criar conta rápida de remetente (NPC / Contato)
                  </span>
                  {mesaAccounts.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => setCreatingInlineNpc(false)}
                      className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Usar existente
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={inlineNewNpcName}
                    onChange={(e) => setInlineNewNpcName(e.target.value)}
                    placeholder="Nome (ex.: Desconhecido)"
                    className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={inlineNewNpcSub}
                    onChange={(e) => setInlineNewNpcSub(e.target.value)}
                    placeholder="Subtítulo / Número"
                    className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    De (Conta remetente)
                  </label>
                  <button
                    type="button"
                    onClick={() => setCreatingInlineNpc(true)}
                    className="text-[11px] font-medium text-[var(--text-primary)] underline underline-offset-2"
                  >
                    + Criar nova conta
                  </button>
                </div>
                <TonalSelect
                  value={connectFromId}
                  onChange={(val) => setConnectFromId(val)}
                  placeholder="Selecione uma conta..."
                  size="sm"
                  className="mt-1 w-full"
                  groups={[
                    {
                      label: 'Suas identidades pessoais',
                      options: hostPersonalOptions,
                    },
                    ...(mesaAccounts.length > 0
                      ? [
                          {
                            label: 'Contas da Mesa',
                            options: mesaAccounts.map((a) => ({
                              value: a.id,
                              label: `${a.name} (${
                                a.kind === 'player'
                                  ? 'Jogador'
                                  : a.isHostSelf
                                  ? 'Você'
                                  : 'NPC'
                              })`,
                            })),
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Para (Destinatário)
              </label>
              <TonalSelect
                value={connectToId}
                onChange={(val) => setConnectToId(val)}
                placeholder="Selecione um personagem / conta..."
                size="sm"
                className="mt-1 w-full"
                options={mesaAccounts
                  .filter((a) => {
                    if (creatingInlineNpc) return true;
                    const resolvedFrom =
                      connectFromId === '__self:identity'
                        ? 'host:identity'
                        : connectFromId.startsWith('__self:char:')
                        ? `host:char:${connectFromId.slice('__self:char:'.length)}`
                        : connectFromId;
                    return a.id !== resolvedFrom;
                  })
                  .map((a) => ({
                    value: a.id,
                    label: `${a.name} (${
                      a.kind === 'player'
                        ? 'Jogador'
                        : a.isHostSelf
                        ? 'Você'
                        : 'NPC'
                    })`,
                  }))}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Primeira mensagem (opcional)
              </label>
              <textarea
                rows={2}
                value={connectInitialMsg}
                onChange={(e) => setConnectInitialMsg(e.target.value)}
                placeholder="Deixe vazio só para liberar o contato, ou digite a primeira mensagem..."
                className="mt-1 w-full rounded-lg px-3 py-2 text-xs"
              />
            </div>

            <p className="rounded-lg bg-[var(--bg-subtle)]/70 px-3 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Conexões feitas pela Mesa dependem dela estar aberta. Para conversas independentes entre os jogadores, também é possível usar conexão direta (P2P por QR Code quando offline ou Online).
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowConnectModal(false)}
                className="rounded-lg bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  !connectToId ||
                  (creatingInlineNpc
                    ? !inlineNewNpcName.trim()
                    : !connectFromId || connectFromId === connectToId)
                }
                onClick={async () => {
                  const selfOpt = hostPersonalOptions.find(
                    (o) => o.value === connectFromId
                  );
                  if (
                    !creatingInlineNpc &&
                    selfOpt &&
                    connectToId &&
                    onMesaConnectHostIdentity
                  ) {
                    const res = await onMesaConnectHostIdentity(
                      connectToId,
                      {
                        id: selfOpt.id,
                        name: selfOpt.name,
                        subtitle: selfOpt.subtitle,
                        avatar: selfOpt.avatar,
                      },
                      connectInitialMsg
                    );
                    if (res.threadKey) {
                      setHostSpeakAsId(res.fromAccountId);
                      setHostSubTab('god');
                      onSelectMesaThread?.(res.threadKey);
                    }
                    setShowConnectModal(false);
                    return;
                  }
                  let fromId = connectFromId;
                  if (creatingInlineNpc && onMesaCreateAccount) {
                    const created = await onMesaCreateAccount({
                      name: inlineNewNpcName,
                      subtitle: inlineNewNpcSub || 'Contato',
                    });
                    fromId = created.id;
                  }
                  if (fromId && connectToId && onMesaConnectAccounts) {
                    const key = onMesaConnectAccounts(
                      fromId,
                      connectToId,
                      connectInitialMsg
                    );
                    if (key) {
                      setHostSpeakAsId(fromId);
                      setHostSubTab('god');
                      onSelectMesaThread?.(key);
                    }
                  }
                  setShowConnectModal(false);
                }}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-40"
              >
                {connectInitialMsg.trim() ? 'Conectar e enviar' : 'Conectar chat'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Host Modal: Create Telegram-style Group (0 or more members) */}
      {showCreateGroupModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreateGroupModal(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Novo grupo
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Crie o grupo vazio ou já adicione jogadores e NPCs da Mesa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateGroupModal(false)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => groupAvatarInputRef.current?.click()}
                className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                title="Escolher imagem do grupo"
              >
                {groupAvatarDraft ? (
                  <img
                    src={groupAvatarDraft}
                    alt="Avatar do grupo"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Camera className="h-5 w-5" />
                )}
              </button>
              <input
                ref={groupAvatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    try {
                      const compressed = await compressFileForP2P(f, 160, 0.8);
                      setGroupAvatarDraft(compressed);
                    } catch {
                      onNotify('Não foi possível carregar a imagem.');
                    }
                  }
                  e.target.value = '';
                }}
              />
              <div className="min-w-0 flex-1 space-y-2">
                <input
                  type="text"
                  value={groupNameDraft}
                  onChange={(e) => setGroupNameDraft(e.target.value)}
                  placeholder="Nome do grupo"
                  className="w-full rounded-lg px-3 py-2 text-sm"
                  autoFocus
                />
                {groupAvatarDraft && (
                  <button
                    type="button"
                    onClick={() => setGroupAvatarDraft(undefined)}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Remover foto
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Descrição (opcional)
              </label>
              <textarea
                rows={2}
                value={groupDescDraft}
                onChange={(e) => setGroupDescDraft(e.target.value)}
                placeholder="Ex.: Grupo para planejar a invasão ou notas da equipe"
                className="mt-1 w-full resize-none rounded-lg px-3 py-2 text-xs"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Membros (opcional)
                </span>
                <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                  {groupSelectedMemberIds.length}{' '}
                  {groupSelectedMemberIds.length === 1
                    ? 'selecionado'
                    : 'selecionados'}
                </span>
              </div>

              {mesaAccounts.length > 0 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={groupMemberSearch}
                    onChange={(e) => setGroupMemberSearch(e.target.value)}
                    placeholder="Filtrar personagens ou NPCs..."
                    className="w-full rounded-lg py-1.5 pl-9 pr-3 text-xs"
                  />
                </div>
              )}

              {mesaAccounts.length === 0 ? (
                <p className="rounded-xl bg-[var(--bg-subtle)] px-3 py-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Nenhuma conta cadastrada ainda. Você pode criar o grupo vazio agora e adicionar jogadores ou NPCs depois.
                </p>
              ) : (
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-[var(--bg-canvas)]/55 p-1.5">
                  {mesaAccounts
                    .filter((a) => {
                      const q = groupMemberSearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${a.name} ${a.subtitle}`.toLowerCase().includes(q);
                    })
                    .map((acc) => {
                      const selected = groupSelectedMemberIds.includes(acc.id);
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() =>
                            setGroupSelectedMemberIds((prev) =>
                              prev.includes(acc.id)
                                ? prev.filter((id) => id !== acc.id)
                                : [...prev, acc.id]
                            )
                          }
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                            selected
                              ? 'bg-[var(--bg-surface)]'
                              : 'hover:bg-[var(--bg-subtle)]'
                          }`}
                        >
                          {renderAvatar(acc.name, acc.avatar, 'h-8 w-8')}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                              {acc.name}
                            </div>
                            <div className="truncate text-[10px] text-[var(--text-muted)]">
                              {acc.kind === 'player'
                                ? acc.online
                                  ? 'Jogador · Online'
                                  : 'Jogador · Offline'
                                : 'NPC'}
                              {acc.subtitle ? ` · ${acc.subtitle}` : ''}
                            </div>
                          </div>
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                              selected
                                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                                : 'bg-[var(--bg-subtle)] text-transparent'
                            }`}
                          >
                            <Check className="h-3 w-3" />
                          </span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateGroupModal(false)}
                className="rounded-lg bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!groupNameDraft.trim()}
                onClick={async () => {
                  if (!onMesaCreateGroup || !groupNameDraft.trim()) return;
                  await onMesaCreateGroup({
                    name: groupNameDraft,
                    description: groupDescDraft,
                    avatar: groupAvatarDraft,
                    memberAccountIds: groupSelectedMemberIds,
                  });
                  setHostSubTab('god');
                  setShowCreateGroupModal(false);
                }}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-40"
              >
                Criar grupo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Host Modal: Group Info & Manage Members */}
      {showGroupInfoModal && activeMesaGroup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGroupInfoModal(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Gerenciar grupo
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Edite os dados e adicione ou remova membros da Mesa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGroupInfoModal(false)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => infoAvatarInputRef.current?.click()}
                className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                title="Alterar foto do grupo"
              >
                {infoEditAvatar ? (
                  <img
                    src={infoEditAvatar}
                    alt={infoEditName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Camera className="h-5 w-5" />
                )}
              </button>
              <input
                ref={infoAvatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    try {
                      const compressed = await compressFileForP2P(f, 160, 0.8);
                      setInfoEditAvatar(compressed);
                    } catch {
                      onNotify('Não foi possível carregar a imagem.');
                    }
                  }
                  e.target.value = '';
                }}
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <input
                  type="text"
                  value={infoEditName}
                  onChange={(e) => setInfoEditName(e.target.value)}
                  placeholder="Nome do grupo"
                  className="w-full rounded-lg px-3 py-2 text-sm"
                />
                {infoEditAvatar && (
                  <button
                    type="button"
                    onClick={() => setInfoEditAvatar(null)}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Remover foto
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Descrição
              </label>
              <textarea
                rows={2}
                value={infoEditDesc}
                onChange={(e) => setInfoEditDesc(e.target.value)}
                placeholder="Descrição opcional do grupo"
                className="mt-1 w-full resize-none rounded-lg px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={!infoEditName.trim()}
                onClick={async () => {
                  await onMesaUpdateGroup?.(activeMesaGroup.id, {
                    name: infoEditName,
                    description: infoEditDesc,
                    avatar: infoEditAvatar,
                  });
                }}
                className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-40"
              >
                Salvar alterações
              </button>
            </div>

            {/* Current Members */}
            <div className="space-y-2 border-t border-[var(--divider)] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Membros ({activeMesaGroup.memberAccountIds.length})
                </span>
              </div>
              {activeMesaGroup.memberAccountIds.length === 0 ? (
                <p className="rounded-xl bg-[var(--bg-subtle)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
                  Nenhum membro neste grupo ainda. Adicione abaixo quando quiser.
                </p>
              ) : (
                <div className="max-h-44 space-y-1 overflow-y-auto">
                  {activeMesaGroup.memberAccountIds.map((id) => {
                    const acc = mesaAccountMap.get(id);
                    if (!acc) return null;
                    return (
                      <div
                        key={id}
                        className="flex items-center gap-2.5 rounded-xl bg-[var(--bg-canvas)]/55 px-2.5 py-2"
                      >
                        {renderAvatar(acc.name, acc.avatar, 'h-8 w-8')}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {acc.name}
                          </div>
                          <div className="truncate text-[10px] text-[var(--text-muted)]">
                            {acc.kind === 'player'
                              ? acc.online
                                ? 'Jogador · Online'
                                : 'Jogador · Offline'
                              : 'NPC'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onMesaRemoveGroupMember?.(activeMesaGroup.id, id)
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                          title="Remover do grupo"
                        >
                          <UserMinus className="h-3 w-3" />
                          Remover
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Add Members */}
            {(() => {
              const available = mesaAccounts.filter(
                (a) => !activeMesaGroup.memberAccountIds.includes(a.id)
              );
              const q = infoAddMemberSearch.trim().toLowerCase();
              const filteredAvailable = q
                ? available.filter((a) =>
                    `${a.name} ${a.subtitle}`.toLowerCase().includes(q)
                  )
                : available;
              if (available.length === 0) return null;
              return (
                <div className="space-y-2 border-t border-[var(--divider)] pt-3">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Adicionar membros
                  </span>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={infoAddMemberSearch}
                      onChange={(e) => setInfoAddMemberSearch(e.target.value)}
                      placeholder="Buscar conta..."
                      className="w-full rounded-lg py-1.5 pl-9 pr-3 text-xs"
                    />
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto">
                    {filteredAvailable.map((acc) => (
                      <div
                        key={acc.id}
                        className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-[var(--bg-subtle)]/70"
                      >
                        {renderAvatar(acc.name, acc.avatar, 'h-8 w-8')}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {acc.name}
                          </div>
                          <div className="truncate text-[10px] text-[var(--text-muted)]">
                            {acc.kind === 'player'
                              ? acc.online
                                ? 'Jogador · Online'
                                : 'Jogador · Offline'
                              : 'NPC'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onMesaAddGroupMembers?.(activeMesaGroup.id, [acc.id])
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-fg)]"
                        >
                          <Plus className="h-3 w-3" />
                          Adicionar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Player Modal: Group Info (read-only) */}
      {showClientGroupInfo && activeChat?.source === 'group' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowClientGroupInfo(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] p-6 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {renderGroupAvatar(
                  activeChat.name,
                  activeChat.avatar,
                  'h-12 w-12'
                )}
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-[var(--text-primary)]">
                    {activeChat.name}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {activeChat.subtitle || 'Grupo da Mesa'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowClientGroupInfo(false)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeChat.groupDescription && (
              <p className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {activeChat.groupDescription}
              </p>
            )}

            <div className="space-y-2">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Membros ({activeChat.groupMembers?.length || 0})
              </span>
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {(activeChat.groupMembers || []).map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-2.5 rounded-xl bg-[var(--bg-canvas)]/55 px-2.5 py-2"
                  >
                    {renderAvatar(m.name, m.avatar, 'h-8 w-8')}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {m.name}
                        {m.id === activeChat.mesaMyAccountId && (
                          <span className="ml-1.5 text-[10px] font-normal text-[var(--text-muted)]">
                            (você)
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[10px] text-[var(--text-muted)]">
                        {m.kind === 'player'
                          ? m.online
                            ? 'Online'
                            : 'Offline'
                          : 'Contato da Mesa'}
                        {m.subtitle ? ` · ${m.subtitle}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <QrScannerModal
        open={scannerTarget !== null}
        title={
          scannerTarget === 'offer'
            ? 'Escanear QR do contato'
            : 'Escanear QR de resposta'
        }
        subtitle={
          scannerTarget === 'offer'
            ? 'Aponte para o QR Code exibido no outro aparelho.'
            : 'Aponte para o QR de resposta gerado pelo contato.'
        }
        onClose={() => setScannerTarget(null)}
        onScan={async (code) => {
          const target = scannerTarget;
          setScannerTarget(null);
          try {
            if (target === 'offer') {
              await onAcceptOffer(code);
            } else if (target === 'answer') {
              setConnectingAnswer(true);
              await onAcceptAnswer(code);
              onNotify('Resposta aceita. Conectando P2P...');
            }
          } catch (err) {
            setConnectingAnswer(false);
            onNotify(err instanceof Error ? err.message : 'QR Code inválido.');
          }
        }}
      />
      <ImageViewerModal
        image={viewingImage}
        onClose={() => setViewingImage(null)}
        onShareInApp={(img) => {
          setViewingImage(null);
          setEcosystemShareItem({
            text: '',
            imageDataUrl: img.src,
            senderName: img.title || 'MSG',
          });
        }}
      />

      {/* Telegram-style Message Context Menu (Right-click / Mobile Long-press) */}
      {msgCtxMenu && (() => {
        const canReply =
          msgCtxMenu.scope !== 'channel' || isHost;
        const canDeleteAllClient =
          msgCtxMenu.scope === 'client_chat' &&
          msgCtxMenu.isMine &&
          Date.now() - msgCtxMenu.timestamp <= DELETE_FOR_ALL_WINDOW_MS;
        const remainingLabel =
          msgCtxMenu.scope === 'client_chat' && msgCtxMenu.isMine
            ? formatDeleteRemaining(msgCtxMenu.timestamp)
            : '';

        const copyOne = async () => {
          try {
            await navigator.clipboard.writeText(msgCtxMenu.text);
            onNotify('Mensagem copiada.');
          } catch {
            onNotify('Não foi possível copiar.');
          }
          setMsgCtxMenu(null);
        };

        const handleReplyOne = () => {
          const ref: MsgReplyRef = {
            id: msgCtxMenu.id,
            senderName: msgCtxMenu.senderName,
            text: msgCtxMenu.text.slice(0, 200),
            hasImage: Boolean(msgCtxMenu.imageDataUrl),
            isGif: isGifDataUrl(msgCtxMenu.imageDataUrl),
            hasAudio: Boolean(msgCtxMenu.audioDataUrl),
          };
          const targetScope = msgCtxMenu.scope;
          setReplyDrafts((prev) => ({ ...prev, [targetScope]: ref }));
          setMsgCtxMenu(null);
          requestAnimationFrame(() => {
            const targetEl =
              targetScope === 'channel'
                ? channelComposerRef.current
                : targetScope === 'host_group'
                ? groupComposerRef.current
                : targetScope === 'host_thread'
                ? hostThreadComposerRef.current
                : clientComposerRef.current;
            targetEl?.focus();
          });
        };

        const handleForwardOne = () => {
          if (
            !canForwardItem({
              audioDataUrl: msgCtxMenu.audioDataUrl,
              imageDataUrl: msgCtxMenu.imageDataUrl,
            })
          ) {
            onNotify(
              economyEval?.message ||
                'Encaminhamento deste tipo de mídia está pausado no modo de economia da Mesa Online.'
            );
            setMsgCtxMenu(null);
            return;
          }
          setForwardSearch('');
          setForwardItems([
            {
              text: msgCtxMenu.text,
              imageDataUrl: msgCtxMenu.imageDataUrl,
              audioDataUrl: msgCtxMenu.audioDataUrl,
              audioDuration: msgCtxMenu.audioDuration,
              authorName: msgCtxMenu.senderName,
            },
          ]);
          setMsgCtxMenu(null);
        };

        return (
          <div
            ref={msgCtxMenuRef}
            style={{ left: msgCtxMenu.x, top: msgCtxMenu.y }}
            className="fixed z-[70] w-[240px] overflow-hidden rounded-2xl bg-[var(--bg-surface)] p-1.5 shadow-2xl"
            role="menu"
          >
            {canReply && (
              <button
                type="button"
                onClick={handleReplyOne}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                role="menuitem"
              >
                <CornerUpLeft className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Responder</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleForwardOne}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              role="menuitem"
            >
              <Forward className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Encaminhar</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEcosystemShareItem({
                  text: msgCtxMenu.text,
                  imageDataUrl: msgCtxMenu.imageDataUrl,
                  audioDataUrl: msgCtxMenu.audioDataUrl,
                  audioDuration: msgCtxMenu.audioDuration,
                  senderName: msgCtxMenu.senderName,
                });
                setMsgCtxMenu(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              role="menuitem"
            >
              <Share2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Compartilhar</span>
            </button>

            {msgCtxMenu.text.trim() && (
              <button
                type="button"
                onClick={copyOne}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                role="menuitem"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Copiar texto</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                toggleSelectMsg(msgCtxMenu.scope, msgCtxMenu.id);
                setMsgCtxMenu(null);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              role="menuitem"
            >
              <CheckSquare className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Selecionar</span>
            </button>

            <div className="my-1 border-t border-[var(--divider)]" />

            {/* Apagar para mim — disponível em TODOS os chats/grupos/canal */}
            {msgCtxMenu.scope === 'client_chat' && activeChat && onDeleteMessages ? (
              <button
                type="button"
                onClick={() => {
                  const chatId = activeChat.id;
                  const targetId = msgCtxMenu.id;
                  setMsgCtxMenu(null);
                  triggerDisintegrateDelete([targetId], () =>
                    onDeleteMessages(chatId, [targetId], 'me')
                  );
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                role="menuitem"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                <span>Apagar para mim</span>
              </button>
            ) : (
              onHideMessages && (
                <button
                  type="button"
                  onClick={() => {
                    const targetId = msgCtxMenu.id;
                    setMsgCtxMenu(null);
                    triggerDisintegrateDelete([targetId], () =>
                      onHideMessages([targetId])
                    );
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                  role="menuitem"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                  <span>Apagar para mim</span>
                </button>
              )
            )}

            {/* Apagar para todos — Mestre sem limite de tempo; jogadores 15 min no Geral */}
            {msgCtxMenu.scope === 'channel' &&
              isHost &&
              (isGeneralRoom
                ? onDeleteMetaGeneralMessages
                : onHostDeleteChannelMessages) && (
              <button
                type="button"
                onClick={() => {
                  const targetId = msgCtxMenu.id;
                  const fn = isGeneralRoom
                    ? onDeleteMetaGeneralMessages
                    : onHostDeleteChannelMessages;
                  setMsgCtxMenu(null);
                  triggerDisintegrateDelete([targetId], () => fn?.([targetId]));
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                role="menuitem"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <div className="min-w-0">
                  <div>Apagar para todos</div>
                  <div className="text-[10px] font-normal opacity-75">
                    Mestre · sem limite de tempo
                  </div>
                </div>
              </button>
            )}

            {msgCtxMenu.scope === 'channel' &&
              !isHost &&
              isGeneralRoom &&
              msgCtxMenu.isMine &&
              onDeleteMetaGeneralMessages && (
              <button
                type="button"
                disabled={!canDeleteAllClient}
                onClick={() => {
                  if (!canDeleteAllClient) return;
                  const targetId = msgCtxMenu.id;
                  setMsgCtxMenu(null);
                  triggerDisintegrateDelete([targetId], () =>
                    onDeleteMetaGeneralMessages([targetId])
                  );
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] disabled:opacity-45 disabled:hover:bg-transparent transition-colors"
                role="menuitem"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                <div className="min-w-0">
                  <div>Apagar para todos</div>
                  <div className="text-[10px] font-normal opacity-80">
                    {canDeleteAllClient
                      ? remainingLabel
                      : 'Prazo de 15 min expirado'}
                  </div>
                </div>
              </button>
            )}

            {msgCtxMenu.scope === 'host_group' &&
              activeMesaGroup &&
              onMesaHostDeleteGroupMessages && (
                <button
                  type="button"
                  onClick={() => {
                    const groupId = activeMesaGroup.id;
                    const targetId = msgCtxMenu.id;
                    setMsgCtxMenu(null);
                    triggerDisintegrateDelete([targetId], () =>
                      onMesaHostDeleteGroupMessages(groupId, [targetId])
                    );
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                  role="menuitem"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <div className="min-w-0">
                    <div>Apagar para todos</div>
                    <div className="text-[10px] font-normal opacity-75">
                      Mestre · sem limite de tempo
                    </div>
                  </div>
                </button>
              )}

            {msgCtxMenu.scope === 'host_thread' &&
              activeMesaThread &&
              onMesaHostDeleteMessages && (
                <button
                  type="button"
                  onClick={() => {
                    const threadKey = activeMesaThread.key;
                    const targetId = msgCtxMenu.id;
                    setMsgCtxMenu(null);
                    triggerDisintegrateDelete([targetId], () =>
                      onMesaHostDeleteMessages(threadKey, [targetId])
                    );
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] transition-colors"
                  role="menuitem"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <div className="min-w-0">
                    <div>Apagar para todos</div>
                    <div className="text-[10px] font-normal opacity-75">
                      Mestre · sem limite de tempo
                    </div>
                  </div>
                </button>
              )}

            {msgCtxMenu.scope === 'client_chat' &&
              activeChat &&
              onDeleteMessages &&
              msgCtxMenu.isMine && (
                <button
                  type="button"
                  disabled={!canDeleteAllClient}
                  onClick={() => {
                    if (!canDeleteAllClient) return;
                    const chatId = activeChat.id;
                    const targetId = msgCtxMenu.id;
                    setMsgCtxMenu(null);
                    triggerDisintegrateDelete([targetId], () =>
                      onDeleteMessages(chatId, [targetId], 'all')
                    );
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] disabled:opacity-45 disabled:hover:bg-transparent transition-colors"
                  role="menuitem"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <div className="min-w-0">
                    <div>Apagar para todos</div>
                    <div className="text-[10px] font-normal opacity-80">
                      {canDeleteAllClient
                        ? remainingLabel
                        : 'Prazo de 15 min expirado'}
                    </div>
                  </div>
                </button>
              )}
          </div>
        );
      })()}

      {/* Multi-Select Floating Action Bar */}
      {selectionScope && selectedMsgIds.length > 0 && (() => {
        const idSet = new Set(selectedMsgIds);
        const getSelectedItems = (): ForwardItem[] => {
          if (selectionScope === 'channel') {
            return activeChannelMessages
              .filter((m) => idSet.has(m.id))
              .map((m) => ({
                text: m.text || '',
                imageDataUrl: m.imageDataUrl,
                audioDataUrl: m.audioDataUrl,
                audioDuration: m.audioDuration,
                authorName:
                  m.authorName || (isGeneralRoom ? 'Jogador' : channelHostName),
              }));
          }
          if (selectionScope === 'host_group' && activeMesaGroup) {
            return activeMesaGroup.messages
              .filter((m) => idSet.has(m.id))
              .map((m) => ({
                text: m.text || '',
                imageDataUrl: m.imageDataUrl,
                audioDataUrl: m.audioDataUrl,
                audioDuration: m.audioDuration,
                authorName: m.senderName,
              }));
          }
          if (selectionScope === 'host_thread' && activeMesaThread) {
            return activeMesaThread.messages
              .filter((m) => idSet.has(m.id))
              .map((m) => ({
                text: m.text || '',
                imageDataUrl: m.imageDataUrl,
                audioDataUrl: m.audioDataUrl,
                audioDuration: m.audioDuration,
                authorName:
                  mesaAccountMap.get(m.fromAccountId)?.name || 'Conta',
              }));
          }
          if (selectionScope === 'client_chat' && activeChat) {
            return activeChat.messages
              .filter((m) => idSet.has(m.id))
              .map((m) => ({
                text: m.text || '',
                imageDataUrl: m.imageDataUrl,
                audioDataUrl: m.audioDataUrl,
                audioDuration: m.audioDuration,
                authorName:
                  m.sender === 'me'
                    ? identity.displayName || 'Você'
                    : m.senderName || activeChat.name,
              }));
          }
          return [];
        };

        const selectedItems = getSelectedItems();
        const selectedTexts = selectedItems
          .map((i) => i.text.trim())
          .filter(Boolean);
        const canBatchCopy = selectedTexts.length > 0;
        const canBatchShareInApp =
          selectedItems.length === 1 || selectedTexts.length > 0;
        const canBatchDeleteHost =
          (selectionScope === 'channel' &&
            isHost &&
            Boolean(
              isGeneralRoom
                ? onDeleteMetaGeneralMessages
                : onHostDeleteChannelMessages
            )) ||
          (selectionScope === 'host_group' && Boolean(activeMesaGroup && onMesaHostDeleteGroupMessages)) ||
          (selectionScope === 'host_thread' && Boolean(activeMesaThread && onMesaHostDeleteMessages));
        const clientEligibleForAll =
          selectionScope === 'client_chat' && activeChat
            ? activeChat.messages.filter(
                (m) =>
                  idSet.has(m.id) &&
                  m.sender === 'me' &&
                  Date.now() - m.timestamp <= DELETE_FOR_ALL_WINDOW_MS
              ).length
            : 0;

        const handleCopySelected = async () => {
          if (selectedTexts.length === 0) return;
          try {
            await navigator.clipboard.writeText(selectedTexts.join('\n'));
            onNotify(
              selectedTexts.length === 1
                ? 'Texto copiado.'
                : `${selectedTexts.length} textos copiados.`
            );
          } catch {
            onNotify('Não foi possível copiar.');
          }
          clearSelection();
        };

        const handleHostBatchDeleteAll = () => {
          const ids = [...selectedMsgIds];
          const scope = selectionScope;
          const groupId = activeMesaGroup?.id;
          const threadKey = activeMesaThread?.key;
          clearSelection();
          triggerDisintegrateDelete(ids, () => {
            if (scope === 'channel') {
              if (isGeneralRoom && onDeleteMetaGeneralMessages) {
                onDeleteMetaGeneralMessages(ids);
              } else if (!isGeneralRoom && onHostDeleteChannelMessages) {
                onHostDeleteChannelMessages(ids);
              }
            } else if (
              scope === 'host_group' &&
              groupId &&
              onMesaHostDeleteGroupMessages
            ) {
              onMesaHostDeleteGroupMessages(groupId, ids);
            } else if (
              scope === 'host_thread' &&
              threadKey &&
              onMesaHostDeleteMessages
            ) {
              onMesaHostDeleteMessages(threadKey, ids);
            }
          });
        };

        return (
          <div className="fixed bottom-20 left-1/2 z-[65] flex w-[calc(100vw-24px)] max-w-lg -translate-x-1/2 items-center justify-between gap-2 rounded-2xl bg-[var(--bg-surface)] px-3 py-2.5 shadow-2xl md:bottom-6">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={clearSelection}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                aria-label="Cancelar seleção"
              >
                <X className="h-4 w-4" />
              </button>
              <span className="font-mono-num truncate text-xs font-semibold text-[var(--text-primary)]">
                {selectedMsgIds.length}
              </span>
            </div>

            <div className="relative flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setForwardSearch('');
                  setForwardItems(selectedItems);
                  clearSelection();
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                title="Encaminhar selecionadas"
              >
                <Forward className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Encaminhar</span>
              </button>

              {canBatchShareInApp && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedItems.length === 1) {
                      const one = selectedItems[0];
                      setEcosystemShareItem({
                        text: one.text,
                        imageDataUrl: one.imageDataUrl,
                        audioDataUrl: one.audioDataUrl,
                        audioDuration: one.audioDuration,
                        senderName: one.authorName,
                      });
                    } else {
                      setEcosystemShareItem({
                        text: selectedTexts.join('\n'),
                        senderName: selectedItems[0]?.authorName || 'MSG',
                      });
                    }
                    clearSelection();
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                  title="Compartilhar"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Compartilhar</span>
                </button>
              )}

              {canBatchCopy && (
                <button
                  type="button"
                  onClick={handleCopySelected}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
                  title="Copiar texto"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Copiar</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowBatchDeleteMenu((o) => !o)}
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--danger-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--danger)] hover:opacity-85 transition-opacity"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Apagar</span>
              </button>

              {showBatchDeleteMenu && (
                <div className="absolute bottom-full right-0 mb-2 w-60 rounded-2xl bg-[var(--bg-surface)] p-1.5 shadow-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      const ids = [...selectedMsgIds];
                      const scope = selectionScope;
                      const chatId = activeChat?.id;
                      clearSelection();
                      triggerDisintegrateDelete(ids, () => {
                        if (
                          scope === 'client_chat' &&
                          chatId &&
                          onDeleteMessages
                        ) {
                          onDeleteMessages(chatId, ids, 'me');
                        } else if (onHideMessages) {
                          onHideMessages(ids);
                        }
                      });
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Apagar para mim</span>
                  </button>

                  {canBatchDeleteHost && (
                    <button
                      type="button"
                      onClick={handleHostBatchDeleteAll}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)]"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" />
                      <div className="min-w-0">
                        <div>Apagar para todos</div>
                        <div className="text-[10px] font-normal opacity-80">
                          Mestre · sem limite de tempo
                        </div>
                      </div>
                    </button>
                  )}

                  {selectionScope === 'client_chat' &&
                    activeChat &&
                    onDeleteMessages && (
                      <button
                        type="button"
                        disabled={clientEligibleForAll === 0}
                        onClick={() => {
                          if (clientEligibleForAll === 0) return;
                          const ids = activeChat.messages
                            .filter(
                              (m) =>
                                idSet.has(m.id) &&
                                m.sender === 'me' &&
                                Date.now() - m.timestamp <= DELETE_FOR_ALL_WINDOW_MS
                            )
                            .map((m) => m.id);
                          const chatId = activeChat.id;
                          clearSelection();
                          triggerDisintegrateDelete(ids, () =>
                            onDeleteMessages(chatId, ids, 'all')
                          );
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] disabled:opacity-45"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <div className="min-w-0">
                          <div>Apagar para todos</div>
                          <div className="text-[10px] font-normal opacity-80">
                            {clientEligibleForAll > 0
                              ? `${clientEligibleForAll} dentro de 15 min`
                              : 'Fora do prazo de 15 min'}
                          </div>
                        </div>
                      </button>
                    )}

                  {selectionScope === 'channel' &&
                    !isHost &&
                    isGeneralRoom &&
                    onDeleteMetaGeneralMessages && (() => {
                      const eligibleIds = activeChannelMessages
                        .filter(
                          (m) =>
                            idSet.has(m.id) &&
                            m.authorPeerId === 'self' &&
                            Date.now() - m.timestamp <= DELETE_FOR_ALL_WINDOW_MS
                        )
                        .map((m) => m.id);
                      return (
                        <button
                          type="button"
                          disabled={eligibleIds.length === 0}
                          onClick={() => {
                            if (eligibleIds.length === 0) return;
                            clearSelection();
                            triggerDisintegrateDelete(eligibleIds, () =>
                              onDeleteMetaGeneralMessages(eligibleIds)
                            );
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] disabled:opacity-45"
                        >
                          <Trash2 className="h-3.5 w-3.5 shrink-0" />
                          <div className="min-w-0">
                            <div>Apagar para todos</div>
                            <div className="text-[10px] font-normal opacity-80">
                              {eligibleIds.length > 0
                                ? `${eligibleIds.length} dentro de 15 min`
                                : 'Fora do prazo de 15 min'}
                            </div>
                          </div>
                        </button>
                      );
                    })()}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Forward (Encaminhar) Destination Modal */}
      {forwardItems && forwardItems.length > 0 && (() => {
        const q = forwardSearch.trim().toLowerCase();
        type TargetOption = {
          key: string;
          label: string;
          subtitle: string;
          avatar?: string;
          kind: 'channel' | 'host_group' | 'host_thread' | 'chat';
          onSend: () => void;
        };
        const options: TargetOption[] = [];

        const forwardAllowedItems = forwardItems.filter((it) => canForwardItem(it));
        if (isHost && onHostSendChannelMessage) {
          options.push({
            key: 'channel:master',
            label: 'Meta · Mestre',
            subtitle: 'Enviar anúncio para todos os jogadores',
            kind: 'channel',
            onSend: () => {
              if (forwardAllowedItems.length === 0) {
                onNotify(
                  economyEval?.message ||
                    'Encaminhamento de mídia bloqueado pelo modo de economia.'
                );
                return;
              }
              forwardAllowedItems.forEach((it) => {
                onHostSendChannelMessage(it.text, it.imageDataUrl, {
                  forwardedFrom: it.authorName,
                  audioDataUrl: it.audioDataUrl,
                  audioDuration: it.audioDuration,
                });
              });
            },
          });
        }
        if (onSendMetaGeneralMessage && (isHost || mesaConnected)) {
          options.push({
            key: 'channel:general',
            label: 'Meta · Geral',
            subtitle: 'Conversa aberta da Mesa',
            kind: 'channel',
            onSend: () => {
              if (forwardAllowedItems.length === 0) {
                onNotify(
                  economyEval?.message ||
                    'Encaminhamento de mídia bloqueado pelo modo de economia.'
                );
                return;
              }
              forwardAllowedItems.forEach((it) => {
                onSendMetaGeneralMessage(it.text, it.imageDataUrl, {
                  forwardedFrom: it.authorName,
                  audioDataUrl: it.audioDataUrl,
                  audioDuration: it.audioDuration,
                });
              });
            },
          });
        }
        if (isHost) {
          if (onMesaHostSendGroupMessage) {
            mesaGroups.forEach((g) => {
              options.push({
                key: `hg:${g.id}`,
                label: g.name,
                subtitle: `Grupo · ${g.memberAccountIds.length} membros`,
                avatar: g.avatar,
                kind: 'host_group',
                onSend: () => {
                  if (forwardAllowedItems.length === 0) {
                    onNotify(
                      economyEval?.message ||
                        'Encaminhamento de mídia bloqueado pelo modo de economia.'
                    );
                    return;
                  }
                  forwardAllowedItems.forEach((it) => {
                    onMesaHostSendGroupMessage(
                      g.id,
                      'host',
                      it.text,
                      it.imageDataUrl,
                      {
                        forwardedFrom: it.authorName,
                        audioDataUrl: it.audioDataUrl,
                        audioDuration: it.audioDuration,
                      }
                    );
                  });
                },
              });
            });
          }
          if (onMesaHostSendMessage) {
            mesaThreads.forEach((t) => {
              const a = mesaAccountMap.get(t.accountA);
              const b = mesaAccountMap.get(t.accountB);
              const fromId = a?.isHostSelf
                ? a.id
                : b?.isHostSelf
                ? b.id
                : t.accountA;
              options.push({
                key: `ht:${t.key}`,
                label: `${a?.name || 'Conta'} ↔ ${b?.name || 'Conta'}`,
                subtitle: 'Conversa da Mesa',
                avatar: b?.avatar || a?.avatar,
                kind: 'host_thread',
                onSend: () => {
                  if (forwardAllowedItems.length === 0) {
                    onNotify(
                      economyEval?.message ||
                        'Encaminhamento de mídia bloqueado pelo modo de economia.'
                    );
                    return;
                  }
                  forwardAllowedItems.forEach((it) => {
                    onMesaHostSendMessage(
                      t.key,
                      fromId,
                      it.text,
                      it.imageDataUrl,
                      {
                        forwardedFrom: it.authorName,
                        audioDataUrl: it.audioDataUrl,
                        audioDuration: it.audioDuration,
                      }
                    );
                  });
                },
              });
            });
          }
        }

        sortedChats.forEach((c) => {
          if (!onlineSet.has(c.id)) return;
          options.push({
            key: `chat:${c.id}`,
            label: c.name,
            subtitle:
              c.source === 'group'
                ? 'Grupo da Mesa'
                : c.source === 'mesa'
                ? 'Conversa da Mesa'
                : 'Chat direto P2P',
            avatar: c.avatar,
            kind: 'chat',
            onSend: () => {
              if (forwardAllowedItems.length === 0) {
                onNotify(
                  economyEval?.message ||
                    'Encaminhamento de mídia bloqueado pelo modo de economia.'
                );
                return;
              }
              forwardAllowedItems.forEach((it) => {
                onSendMessage(c.id, it.text, it.imageDataUrl, {
                  forwardedFrom: it.authorName,
                  audioDataUrl: it.audioDataUrl,
                  audioDuration: it.audioDuration,
                });
              });
            },
          });
        });

        const filtered = q
          ? options.filter((o) =>
              `${o.label} ${o.subtitle}`.toLowerCase().includes(q)
            )
          : options;

        return (
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) setForwardItems(null);
            }}
          >
            <div className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-[var(--bg-surface)] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[var(--divider)] px-4 py-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Encaminhar{' '}
                    {forwardItems.length === 1
                      ? 'mensagem'
                      : `${forwardItems.length} mensagens`}
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Escolha o destino abaixo
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setForwardItems(null)}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                  aria-label="Fechar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="border-b border-[var(--divider)] px-4 py-2.5">
                <div className="flex items-center gap-2 rounded-xl bg-[var(--bg-subtle)] px-3 py-1.5">
                  <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={forwardSearch}
                    onChange={(e) => setForwardSearch(e.target.value)}
                    placeholder="Buscar conversa, grupo ou canal..."
                    className="w-full bg-transparent text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {filtered.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                    Nenhuma conversa disponível ou conectada para encaminhar.
                  </p>
                ) : (
                  filtered.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        opt.onSend();
                        onNotify(
                          forwardItems.length === 1
                            ? `Mensagem encaminhada para ${opt.label}.`
                            : `${forwardItems.length} mensagens encaminhadas para ${opt.label}.`
                        );
                        setForwardItems(null);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      {opt.kind === 'channel' ? (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]">
                          <Megaphone className="h-4 w-4" />
                        </div>
                      ) : (
                        renderAvatar(opt.label, opt.avatar, 'h-9 w-9')
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {opt.label}
                        </div>
                        <div className="truncate text-[11px] text-[var(--text-secondary)]">
                          {opt.subtitle}
                        </div>
                      </div>
                      <Forward className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })()}

      <MsgEcosystemShareModal
        item={ecosystemShareItem}
        onClose={() => setEcosystemShareItem(null)}
        characters={characters}
        musgaEnabled={musgaEnabled}
        musgaTracks={musgaTracks}
        mesaRole={mesaRole}
        mesaAccounts={mesaAccounts}
        mesaGroups={mesaGroups}
        onShareAudioToMusga={onShareAudioToMusga}
        onShareImageToMusgaCover={onShareImageToMusgaCover}
        onShareImageToCharacter={onShareImageToCharacter}
        onShareImageToUserProfile={onShareImageToUserProfile}
        onShareImageToMsgIdentity={async (imageDataUrl) => {
          const compact = await compressDataUrlForP2P(imageDataUrl, 96, 0.72);
          if (!compact) {
            throw new Error('Não foi possível preparar a imagem para avatar.');
          }
          onUpdateIdentity({ ...identity, avatar: compact });
        }}
        onShareImageToMesaAccount={
          onMesaUpdateAccount
            ? async (accountId, imageDataUrl) => {
                const acc = mesaAccountMap.get(accountId);
                if (!acc) throw new Error('Conta não encontrada.');
                const compact = await compressDataUrlForP2P(imageDataUrl, 128, 0.78);
                if (!compact) {
                  throw new Error('Não foi possível preparar a imagem para avatar.');
                }
                await onMesaUpdateAccount(accountId, {
                  name: acc.name,
                  subtitle: acc.subtitle,
                  avatar: compact,
                });
              }
            : undefined
        }
        onShareImageToMesaGroup={
          onMesaUpdateGroup
            ? async (groupId, imageDataUrl) => {
                const grp = mesaGroups.find((g) => g.id === groupId);
                if (!grp) throw new Error('Grupo não encontrado.');
                const compact = await compressDataUrlForP2P(imageDataUrl, 128, 0.78);
                if (!compact) {
                  throw new Error('Não foi possível preparar a imagem para o grupo.');
                }
                await onMesaUpdateGroup(groupId, {
                  name: grp.name,
                  description: grp.description,
                  avatar: compact,
                });
              }
            : undefined
        }
        onShareTextToCharacter={onShareTextToCharacter}
        onShareTextToMesaFeed={onShareTextToMesaFeed}
        journalEntries={journalEntries}
        onShareTextToJournal={onShareTextToJournal}
        onOpenView={onOpenView}
        onNotify={onNotify}
      />

      <MsgAppearanceModal
        open={appearanceModal !== null}
        mode={appearanceModal?.mode ?? 'settings'}
        chatTitle={appearanceModal?.chatTitle}
        appTheme={appTheme}
        onChangeTheme={onChangeTheme}
        currentConfig={
          appearanceModal ? wallpapers[appearanceModal.scopeKey] : undefined
        }
        defaultConfig={wallpapers[currentAccountDefaultKey] ?? wallpapers.default}
        imageCache={wallpaperImages}
        onSaveWallpaper={(next, uploaded) => {
          if (!appearanceModal) return;
          handleSaveWallpaper(appearanceModal.scopeKey, next, uploaded);
        }}
        onResetAllChatsToDefault={
          appearanceModal?.mode === 'settings'
            ? () => handleResetAllWallpapersToDefault(currentAccountScopeId)
            : undefined
        }
        onClose={() => setAppearanceModal(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
