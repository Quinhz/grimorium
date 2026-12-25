import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Dices,
  Headphones,
  MessageSquare,
  NotebookPen,
  Pause,
  Play,
  Plus,
  Puzzle,
  Radio,
  Settings,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CORE_GRIMORIO_PLUGIN_ID,
  CORE_MSG_PLUGIN_ID,
  CORE_MUSGA_PLUGIN_ID,
  CORE_ZAI_PLUGIN_ID,
  DELETE_FOR_ALL_WINDOW_MS,
  MAX_PERSONA_SPELLS,
  MUSGA_MAX_TRACK_BYTES,
  WELCOME_SEEN_KEY,
} from './data/constants';
import { CORE_GRIMORIO_SPELLS } from './data/coreSpells';
import { ensureV2Schema, loadPlugins, savePlugins } from './data/plugins';
import {
  booksDBAdd,
  booksDBDelete,
  booksDBList,
  defaultShadowEssence,
  exportCharacterJSON,
  loadCharacters,
  loadCustomSpells,
  loadSettings,
  loadSpellPresets,
  loadUser,
  newCharacter,
  normalizeCharacter,
  saveCharacters,
  saveCustomSpells,
  saveSettings,
  saveUser,
  uid,
} from './utils/storage';
import {
  NEW_JOURNAL_ENTRY_ID,
  appendTextToJournalEntry,
  createJournalEntry,
  loadJournalEntries,
  saveJournalEntries,
  type JournalTextTarget,
} from './utils/journalStorage';
import {
  compressDataUrlForP2P,
  loadHiddenMsgIds,
  loadMasterChannel,
  loadMesaMsgState,
  loadMetaGeneral,
  loadMsgChats,
  loadMsgIdentity,
  makeMesaThreadKey,
  saveHiddenMsgIds,
  saveMasterChannel,
  saveMesaMsgState,
  saveMetaGeneral,
  saveMsgChats,
  saveMsgIdentity,
} from './utils/msgStorage';
import {
  applyMediaMapToChannel,
  applyMediaMapToChats,
  applyMediaMapToMesaState,
  estimateDataUrlBytes,
  hasPendingMediaRefs,
  isGifDataUrl,
  isValidIncomingMsgAudio,
  isValidIncomingMsgImage,
  readAllMediaMap,
  resolveMediaForP2P,
  sanitizeAudioDuration,
} from './utils/msgMediaDb';
import {
  compressMusgaCover,
  getAudioPlayableUrl,
  isValidIncomingMusgaTrack,
  loadMusgaPrefs,
  measureAudioDuration,
  musgaDBDelete,
  musgaDBList,
  musgaDBPut,
  musgaPlaylistDelete,
  musgaPlaylistPut,
  musgaPlaylistsList,
  musgaRemoteCacheList,
  musgaRemoteCachePut,
  normalizeIncomingMusgaTrack,
  prepareTrackFromFile,
  saveMusgaPrefs,
  stripTrackAudio,
} from './utils/musgaDb';
import {
  acceptHostAnswer,
  createClientAnswerLink,
  createHostOfferLink,
  createLocalLanHost,
  isLocalBroadcastAvailable,
  joinLocalLanRoom,
  subscribeLocalLanRooms,
  type LocalLanRoomInfo,
  type PeerLink,
} from './utils/p2p';
import {
  clearSavedLocalHostSession,
  loadSavedLocalHostSession,
  saveLocalHostSession,
  type SavedLocalHostSession,
} from './utils/localMesaSession';
import {
  formatFriendlyFirebaseError,
  submitAnonymousCalibrationSummary,
} from './firebase';
import {
  closeOnlineRoom,
  createOnlinePeerLink,
  createOnlineRoom,
  createOnlineSessionId,
  flushOnlineUsageNow,
  getOnlineRoomMeta,
  joinOnlineRoom,
  kickOnlineMember,
  leaveOnlineRoom,
  measureOnlineLatencyMs,
  rejoinOnlineRoomAsHost,
  renewOnlineRoomInviteExpiry,
  resetQuotaExhaustedFlag,
  sendOnlineBroadcastPacket,
  setOnlineMemberModeration,
  setOnlineQuotaCallbacks,
  subscribeOnlineMembers,
  subscribeOnlinePackets,
  subscribeOnlineRoomMeta,
  updateOnlineMemberCharacterName,
  updateOnlineRoomMemberCount,
  updateOnlineRoomSettings,
  type OnlineMemberDoc,
  type OnlineRoomDoc,
} from './utils/onlineMesa';
import {
  getActiveOnlineSessionPointer,
  loadSavedOnlineSessions,
  markSavedOnlineSessionInactive,
  removeSavedOnlineSession,
  setActiveOnlineSessionPointer,
  upsertSavedOnlineSession,
  type SavedOnlineSessionEntry,
} from './utils/onlineSessions';
import {
  evaluateEconomyLevel,
  loadLocalCalibrationState,
  recordCompletedOnlineSession,
  saveLocalCalibrationState,
} from './utils/quotaGovernance';
import { useFirebase } from './contexts/FirebaseContext';
import type {
  AppSettings,
  AppView,
  BookRecord,
  Character,
  ConnectedPlayer,
  DiceRollEntry,
  MasterChannelMessage,
  MesaFeedEntry,
  MesaMsgAccount,
  MesaMsgGroup,
  MesaMsgGroupMemberSummary,
  MesaMsgGroupMessage,
  MesaMsgMessage,
  MesaMsgState,
  MesaMsgThread,
  MesaRole,
  MsgChat,
  MsgIdentity,
  MsgMessage,
  MsgReplyRef,
  MusgaPlaylist,
  MusgaPrefs,
  MusgaSyncState,
  MusgaTrack,
  MusgaTrackKind,
  MusgaTrackMeta,
  P2PMessage,
  PluginDefinition,
  SessionJournalEntry,
  SheetTabId,
  Spell,
  UserProfile,
} from './types';
import { WelcomeScreen } from './components/WelcomeScreen';
import { CharacterList } from './components/CharacterList';
import { CharacterSheet } from './components/CharacterSheet';
import { GenericSheet } from './components/GenericSheet';
import { BooksLibrary } from './components/BooksLibrary';
import type { PendingInvite } from './components/MesaView';
import type { PendingMsgInvite } from './components/MsgView';
import { DiceModal } from './components/DiceModal';
import { SettingsModal } from './components/SettingsModal';
import type { SettingsTabId } from './components/SettingsView';
import { AboutModal } from './components/AboutModal';
import { AddSpellModal } from './components/AddSpellModal';
import {
  MobileRadialNav,
  type MobileNavTarget,
} from './components/MobileRadialNav';

const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);

const PluginsView = lazy(() =>
  import('./components/PluginsView').then((m) => ({ default: m.PluginsView }))
);
const PdfReader = lazy(() =>
  import('./components/PdfReader').then((m) => ({ default: m.PdfReader }))
);
const MesaView = lazy(() =>
  import('./components/MesaView').then((m) => ({ default: m.MesaView }))
);
const MsgView = lazy(() =>
  import('./components/MsgView').then((m) => ({ default: m.MsgView }))
);
const MusgaView = lazy(() =>
  import('./components/MusgaView').then((m) => ({ default: m.MusgaView }))
);
const JournalView = lazy(() =>
  import('./components/JournalView').then((m) => ({ default: m.JournalView }))
);
const PrintPreviewModal = lazy(() =>
  import('./components/PrintPreviewModal').then((m) => ({
    default: m.PrintPreviewModal,
  }))
);
import { MusgaCoverArt } from './components/MusgaCoverArt';
import { CropModal } from './components/CropModal';
import { ConfirmDialog, type DialogState } from './components/ConfirmDialog';

export default function App() {
  const [characters, setCharacters] = useState<Character[]>(() => loadCharacters());
  const [journalEntries, setJournalEntries] = useState<SessionJournalEntry[]>(() =>
    loadJournalEntries()
  );
  const journalEntriesRef = useRef<SessionJournalEntry[]>(journalEntries);
  journalEntriesRef.current = journalEntries;
  const [plugins, setPlugins] = useState<PluginDefinition[]>(() => loadPlugins());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [user, setUser] = useState<UserProfile>(() => loadUser());
  const [customSpells, setCustomSpells] = useState<Spell[]>(() => loadCustomSpells());
  const [spellPresets, setSpellPresets] = useState<Spell[]>([]);
  const [spellPresetsLoading, setSpellPresetsLoading] = useState(true);

  const [view, setView] = useState<AppView>(() =>
    loadSettings().showWelcome ? 'welcome' : 'list'
  );
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SheetTabId>('identidade');
  const [currentBookId, setCurrentBookId] = useState<string | null>(null);

  const [books, setBooks] = useState<BookRecord[]>([]);
  const [booksLoading, setBooksLoading] = useState(false);
  const [booksError, setBooksError] = useState<string | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabId>('general');
  const [settingsTabRequestId, setSettingsTabRequestId] = useState(0);
  const [showAbout, setShowAbout] = useState(false);
  const [showDice, setShowDice] = useState(false);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [showNewCharPicker, setShowNewCharPicker] = useState(false);
  const [draftCharacter, setDraftCharacter] = useState<Character | null>(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const draftDirtyRef = useRef(false);
  const setDraftDirtyState = useCallback((next: boolean) => {
    draftDirtyRef.current = next;
    setDraftDirty(next);
  }, []);
  const [addSpellPersonaIdx, setAddSpellPersonaIdx] = useState<number | null>(null);
  const [diceHistory, setDiceHistory] = useState<DiceRollEntry[]>([]);

  const [cropTask, setCropTask] = useState<{
    file: File;
    target: 'portrait' | 'user';
  } | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const {
    user: fbUser,
    authReady: fbAuthReady,
    userDoc: fbUserDoc,
    isAdmin: fbIsAdmin,
    isApproved: fbApproved,
    hasActivePass: fbHasActivePass,
    systemConfig: fbSystemConfig,
    latestToastAlert,
    unreadNotificationsCount,
    patchUserDocLocal,
  } = useFirebase();
  const fbUserRef = useRef(fbUser);
  fbUserRef.current = fbUser;
  const fbUserDocRef = useRef(fbUserDoc);
  fbUserDocRef.current = fbUserDoc;
  const autoReconnectedSessionRef = useRef(false);

  /* ---------- Mesa Local (P2P WebRTC) & Online State ---------- */
  const [mesaRole, setMesaRole] = useState<MesaRole>('idle');
  const [mesaTransport, setMesaTransport] = useState<'local' | 'online'>('local');
  const mesaTransportRef = useRef<'local' | 'online'>('local');
  mesaTransportRef.current = mesaTransport;
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomDoc | null>(null);
  const onlineRoomRef = useRef<OnlineRoomDoc | null>(null);
  onlineRoomRef.current = onlineRoom;
  const [onlineActionBusy, setOnlineActionBusy] = useState(false);
  const [onlineMembers, setOnlineMembers] = useState<OnlineMemberDoc[]>([]);
  const onlineMembersRef = useRef<OnlineMemberDoc[]>([]);
  onlineMembersRef.current = onlineMembers;
  const [onlinePingMs, setOnlinePingMs] = useState<number | null>(null);
  const [savedOnlineSessions, setSavedOnlineSessions] = useState<SavedOnlineSessionEntry[]>(
    () => loadSavedOnlineSessions()
  );
  const onlineActionAbortRef = useRef<AbortController | null>(null);
  const onlineSessionStartedAtRef = useRef<number | null>(null);
  const onlineSessionStartPacketsRef = useRef<number>(0);
  const onlineSessionStartWritesRef = useRef<number>(0);
  const onlineSessionStartReadsRef = useRef<number>(0);
  const onlineSessionStartBytesRef = useRef<number>(0);
  const [connectedPlayers, setConnectedPlayers] = useState<ConnectedPlayer[]>([]);
  const connectedPlayersRef = useRef<ConnectedPlayer[]>([]);
  connectedPlayersRef.current = connectedPlayers;
  const [localLanOpen, setLocalLanOpen] = useState(false);
  const [localLanRooms, setLocalLanRooms] = useState<LocalLanRoomInfo[]>([]);
  const [localLanBusy, setLocalLanBusy] = useState(false);
  const localLanHostRef = useRef<ReturnType<typeof createLocalLanHost> | null>(null);
  const [savedLocalHostSession, setSavedLocalHostSession] =
    useState<SavedLocalHostSession | null>(() => loadSavedLocalHostSession());
  const [clientMuted, setClientMuted] = useState(false);
  const clientMutedRef = useRef(false);
  clientMutedRef.current = clientMuted;
  const [clientEjectionNotice, setClientEjectionNotice] = useState<{
    action: 'kick' | 'temp_ban';
    hostName: string;
    message: string;
  } | null>(null);
  const [pendingInvite, setPendingInvite] = useState<PendingInvite | null>(null);
  const [inspectingPeerId, setInspectingPeerId] = useState<string | null>(null);
  const [inspectTab, setInspectTab] = useState<SheetTabId>('identidade');
  const [clientStatus, setClientStatus] = useState<
    'idle' | 'generating' | 'waiting_host' | 'connected'
  >('idle');
  const [clientAnswerCode, setClientAnswerCode] = useState('');
  const [clientCharacterId, setClientCharacterId] = useState<string | null>(null);
  const [remoteHostName, setRemoteHostName] = useState('Mestre');
  const remoteHostNameRef = useRef(remoteHostName);
  remoteHostNameRef.current = remoteHostName;
  const [mesaFeed, setMesaFeed] = useState<MesaFeedEntry[]>([]);
  const [clientWasConnected, setClientWasConnected] = useState(false);
  const [lastMesaOfferCode, setLastMesaOfferCode] = useState('');
  const [reconnectCooldownUntil, setReconnectCooldownUntil] = useState(0);
  const [reconnectCooldownSec, setReconnectCooldownSec] = useState(0);
  const [reconnectAttempts, setReconnectAttempts] = useState(0);
  const reconnectCooldownUntilRef = useRef(0);
  reconnectCooldownUntilRef.current = reconnectCooldownUntil;
  const reconnectAttemptsRef = useRef(0);
  reconnectAttemptsRef.current = reconnectAttempts;
  const lastMesaOfferCodeRef = useRef('');
  lastMesaOfferCodeRef.current = lastMesaOfferCode;
  const clientStatusRef = useRef(clientStatus);
  clientStatusRef.current = clientStatus;
  const onlineUnsubsRef = useRef<(() => void)[]>([]);
  const onlineSessionIdRef = useRef<string>(createOnlineSessionId());
  const onlineMemberUidByPeerRef = useRef<Map<string, string>>(new Map());
  const onlineWelcomedPeersRef = useRef<Set<string>>(new Set());
  const historyReadyRef = useRef(false);
  const popstateNavRef = useRef(false);

  const economyEval = useMemo(
    () =>
      evaluateEconomyLevel({
        packetsToday: fbUserDoc?.packetsToday ?? 0,
        dailyLimit: 250,
        hasActivePass: fbHasActivePass || onlineRoom?.mode === 'max',
        isOnlineTransport: mesaTransport === 'online',
        config: fbSystemConfig,
      }),
    [
      fbUserDoc?.packetsToday,
      fbHasActivePass,
      onlineRoom?.mode,
      mesaTransport,
      fbSystemConfig,
    ]
  );

  // Flush batched usage counters when tab is hidden or closing
  useEffect(() => {
    const flushIfOnline = () => {
      if (onlineRoomRef.current?.id) {
        void flushOnlineUsageNow(onlineRoomRef.current.id);
      } else {
        void flushOnlineUsageNow();
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushIfOnline();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('beforeunload', flushIfOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('beforeunload', flushIfOnline);
    };
  }, []);

  // Measure ping/latency periodically ONLY while actively connected in an Online room
  useEffect(() => {
    if (mesaTransport !== 'online' || !onlineRoom?.id) {
      setOnlinePingMs(null);
      return;
    }
    let active = true;
    const sample = async () => {
      const rtt = await measureOnlineLatencyMs(onlineRoom.id);
      if (active && rtt !== null) setOnlinePingMs(rtt);
    };
    void sample();
    const timer = window.setInterval(() => void sample(), 45_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [mesaTransport, onlineRoom?.id]);

  // Browser / mobile back-forward button integration synced with view
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!historyReadyRef.current) {
      historyReadyRef.current = true;
      try {
        window.history.replaceState({ yukiView: view }, '');
      } catch {
        // ignore sandbox restrictions
      }
      return;
    }
    if (popstateNavRef.current) {
      popstateNavRef.current = false;
      return;
    }
    try {
      window.history.pushState({ yukiView: view }, '');
    } catch {
      // ignore sandbox restrictions
    }
  }, [view]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = (ev: PopStateEvent) => {
      const stateView = (ev.state as { yukiView?: AppView } | null)?.yukiView;
      if (stateView && stateView !== view) {
        popstateNavRef.current = true;
        setView(stateView);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [view]);

  useEffect(() => {
    if (reconnectCooldownUntil <= Date.now()) {
      setReconnectCooldownSec(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(
        0,
        Math.ceil((reconnectCooldownUntil - Date.now()) / 1000)
      );
      setReconnectCooldownSec(remaining);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [reconnectCooldownUntil]);

  const hostLinksRef = useRef<Map<string, PeerLink>>(new Map());
  const pendingLinkRef = useRef<PeerLink | null>(null);
  const clientLinkRef = useRef<PeerLink | null>(null);
  const mesaFeedRef = useRef<MesaFeedEntry[]>([]);
  mesaFeedRef.current = mesaFeed;
  const charactersRef = useRef<Character[]>(characters);
  charactersRef.current = characters;
  const clientCharacterIdRef = useRef<string | null>(clientCharacterId);
  clientCharacterIdRef.current = clientCharacterId;
  const userRef = useRef<UserProfile>(user);
  userRef.current = user;

  /* ---------- MSG (P2P Messenger) State ---------- */
  const [msgChats, setMsgChats] = useState<MsgChat[]>(() => loadMsgChats());
  const [msgActiveChatId, setMsgActiveChatId] = useState<string | null>(null);
  const [msgIdentity, setMsgIdentity] = useState<MsgIdentity>(() =>
    loadMsgIdentity(loadUser().username || 'Jogador')
  );
  const [msgOnlineChatIds, setMsgOnlineChatIds] = useState<string[]>([]);
  const [msgTypingChatIds, setMsgTypingChatIds] = useState<string[]>([]);
  const [msgPendingOffer, setMsgPendingOffer] = useState<PendingMsgInvite | null>(null);
  const [msgPendingAnswerCode, setMsgPendingAnswerCode] = useState('');
  const [msgGeneratingAnswer, setMsgGeneratingAnswer] = useState(false);

  /* ---------- Mesa MSG (Host God-Mode & Accounts) State ---------- */
  const [mesaMsgState, setMesaMsgState] = useState<MesaMsgState>(() =>
    loadMesaMsgState()
  );
  const [mesaMsgActiveThreadKey, setMesaMsgActiveThreadKey] = useState<string | null>(
    null
  );
  const [mesaMsgActiveGroupId, setMesaMsgActiveGroupId] = useState<string | null>(
    null
  );
  const [mesaMsgTargetAccountId, setMesaMsgTargetAccountId] = useState<string | null>(
    null
  );
  const mesaMsgStateRef = useRef<MesaMsgState>(mesaMsgState);
  mesaMsgStateRef.current = mesaMsgState;
  const mesaMsgActiveThreadKeyRef = useRef<string | null>(mesaMsgActiveThreadKey);
  mesaMsgActiveThreadKeyRef.current = mesaMsgActiveThreadKey;
  const mesaMsgActiveGroupIdRef = useRef<string | null>(mesaMsgActiveGroupId);
  mesaMsgActiveGroupIdRef.current = mesaMsgActiveGroupId;

  /* ---------- Meta: Mestre (somente leitura) e Geral (todos da Mesa) ---------- */
  const [masterChannel, setMasterChannel] = useState<MasterChannelMessage[]>(() =>
    loadMasterChannel()
  );
  const [metaGeneral, setMetaGeneral] = useState<MasterChannelMessage[]>(() =>
    loadMetaGeneral()
  );
  const [channelUnread, setChannelUnread] = useState(0);
  const [metaGeneralUnread, setMetaGeneralUnread] = useState(0);
  const [channelViewOpen, setChannelViewOpen] = useState(false);
  const masterChannelRef = useRef<MasterChannelMessage[]>(masterChannel);
  masterChannelRef.current = masterChannel;
  const metaGeneralRef = useRef<MasterChannelMessage[]>(metaGeneral);
  metaGeneralRef.current = metaGeneral;
  const channelViewOpenRef = useRef<boolean>(channelViewOpen);
  channelViewOpenRef.current = channelViewOpen;
  const channelViewRoomRef = useRef<'master' | 'general'>('master');
  const handleChannelViewChange = useCallback(
    (open: boolean, room?: 'master' | 'general') => {
      setChannelViewOpen(open);
      if (room) channelViewRoomRef.current = room;
      if (open) {
        if ((room ?? channelViewRoomRef.current) === 'general') {
          setMetaGeneralUnread(0);
        } else {
          setChannelUnread(0);
        }
      }
    },
    []
  );

  const msgLinksByChatRef = useRef<Map<string, PeerLink>>(new Map());
  const msgPendingOfferLinkRef = useRef<PeerLink | null>(null);
  const msgPendingAnswerLinkRef = useRef<PeerLink | null>(null);
  const msgChatsRef = useRef<MsgChat[]>(msgChats);
  msgChatsRef.current = msgChats;
  const msgActiveChatIdRef = useRef<string | null>(msgActiveChatId);
  msgActiveChatIdRef.current = msgActiveChatId;
  const msgViewRef = useRef<AppView>(view);
  msgViewRef.current = view;
  const msgIdentityRef = useRef<MsgIdentity>(msgIdentity);
  msgIdentityRef.current = msgIdentity;
  const msgNotifySettingRef = useRef<boolean>(true);
  const [hiddenMsgIds, setHiddenMsgIds] = useState<Set<string>>(() =>
    loadHiddenMsgIds()
  );
  const hiddenMsgIdsRef = useRef<Set<string>>(hiddenMsgIds);
  hiddenMsgIdsRef.current = hiddenMsgIds;

  const hideLocalMsgIds = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setHiddenMsgIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      hiddenMsgIdsRef.current = next;
      saveHiddenMsgIds(next);
      return next;
    });
  }, []);

  // Hydrate persisted GIF media stored in IndexedDB into memory after reload
  useEffect(() => {
    if (
      !hasPendingMediaRefs(
        msgChatsRef.current,
        mesaMsgStateRef.current,
        masterChannelRef.current
      ) &&
      !hasPendingMediaRefs([], { accounts: [], threads: [], groups: [] }, metaGeneralRef.current)
    ) {
      return;
    }
    let cancelled = false;
    void readAllMediaMap().then((mediaMap) => {
      if (cancelled || mediaMap.size === 0) return;
      const chatsRes = applyMediaMapToChats(msgChatsRef.current, mediaMap);
      if (chatsRes.changed) {
        msgChatsRef.current = chatsRes.next;
        setMsgChats(chatsRes.next);
      }
      const mesaRes = applyMediaMapToMesaState(mesaMsgStateRef.current, mediaMap);
      if (mesaRes.changed) {
        mesaMsgStateRef.current = mesaRes.next;
        setMesaMsgState(mesaRes.next);
      }
      const chRes = applyMediaMapToChannel(masterChannelRef.current, mediaMap);
      if (chRes.changed) {
        masterChannelRef.current = chRes.next;
        setMasterChannel(chRes.next);
      }
      const metaRes = applyMediaMapToChannel(metaGeneralRef.current, mediaMap);
      if (metaRes.changed) {
        metaGeneralRef.current = metaRes.next;
        setMetaGeneral(metaRes.next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [windowWidth, setWindowWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [windowHeight, setWindowHeight] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight : 800
  );

  const splitWrapRef = useRef<HTMLDivElement | null>(null);
  const draggingSplitRef = useRef(false);

  const canSplit = windowWidth >= 900 && windowHeight >= 500;
  const currentCharacter =
    (draftCharacter && draftCharacter.id === currentId ? draftCharacter : null) ??
    characters.find((c) => c.id === currentId) ??
    null;
  const inspectedPlayer =
    mesaRole === 'host' && inspectingPeerId
      ? connectedPlayers.find((p) => p.peerId === inspectingPeerId) ?? null
      : null;

  const pluginMap = useMemo(() => {
    const map = new Map<string, PluginDefinition>();
    plugins.forEach((p) => map.set(p.id, p));
    return map;
  }, [plugins]);

  const corePlugin =
    pluginMap.get(CORE_GRIMORIO_PLUGIN_ID) ??
    plugins.find((p) => p.origin === 'core') ??
    null;

  const msgPlugin = pluginMap.get(CORE_MSG_PLUGIN_ID) ?? null;
  const isMsgEnabled = msgPlugin?.enabled ?? true;
  const msgNotifyOnIncoming = msgPlugin?.coreSettings?.notifyOnIncoming ?? true;
  const msgAllowImages = msgPlugin?.coreSettings?.allowImages ?? true;
  msgNotifySettingRef.current = msgNotifyOnIncoming;

  const musgaPlugin = pluginMap.get(CORE_MUSGA_PLUGIN_ID) ?? null;
  const isMusgaEnabled = musgaPlugin?.enabled ?? true;
  const musgaSyncWithMesa = musgaPlugin?.coreSettings?.syncWithMesa ?? true;
  const musgaNotifyOnTrackChange = musgaPlugin?.coreSettings?.notifyOnTrackChange ?? true;

  const zaiPlugin = pluginMap.get(CORE_ZAI_PLUGIN_ID) ?? null;
  const isZaiEnabled = zaiPlugin?.enabled ?? true;
  const zaiDefaultInJournal = zaiPlugin?.coreSettings?.defaultInJournal ?? false;
  const zaiShowConnections = zaiPlugin?.coreSettings?.showConnectionsPanel ?? true;
  const zaiEnableSpellcheck = zaiPlugin?.coreSettings?.enableSpellcheck ?? false;

  /* ---------- Musga (Persistent Audio & Mesa Ambience) State ---------- */
  const [musgaTracks, setMusgaTracks] = useState<MusgaTrack[]>([]);
  const [musgaPlaylists, setMusgaPlaylists] = useState<MusgaPlaylist[]>([]);
  const [musgaLoading, setMusgaLoading] = useState(true);
  const [musgaPrefs, setMusgaPrefs] = useState<MusgaPrefs>(() => loadMusgaPrefs());
  const [musgaActiveTrackId, setMusgaActiveTrackId] = useState<string | null>(null);
  const [musgaIsPlaying, setMusgaIsPlaying] = useState(false);
  const [musgaCurrentTime, setMusgaCurrentTime] = useState(0);
  const [musgaDuration, setMusgaDuration] = useState(0);
  const [musgaLoop, setMusgaLoop] = useState(true);
  const [musgaMasterVolume, setMusgaMasterVolume] = useState(1);
  const [musgaRemoteSyncState, setMusgaRemoteSyncState] =
    useState<MusgaSyncState | null>(null);
  const [musgaRemoteTrack, setMusgaRemoteTrack] = useState<MusgaTrack | null>(null);
  const [musgaAutoplayBlocked, setMusgaAutoplayBlocked] = useState(false);

  const musgaAudioRef = useRef<HTMLAudioElement | null>(null);
  const musgaSfxAudioRef = useRef<HTMLAudioElement | null>(null);
  const musgaTracksRef = useRef<MusgaTrack[]>(musgaTracks);
  musgaTracksRef.current = musgaTracks;
  const musgaPlaylistsRef = useRef<MusgaPlaylist[]>(musgaPlaylists);
  musgaPlaylistsRef.current = musgaPlaylists;
  const musgaPrefsRef = useRef<MusgaPrefs>(musgaPrefs);
  musgaPrefsRef.current = musgaPrefs;
  const musgaRemoteCacheRef = useRef<Map<string, MusgaTrack>>(new Map());
  const hostSentMusgaTracksRef = useRef<Map<string, Set<string>>>(new Map());
  const hostPeerMusgaKnownRef = useRef<Map<string, Map<string, number>>>(new Map());
  const musgaPreloadTimerRef = useRef<number | null>(null);
  const musgaPreloadBusyRef = useRef(false);
  const musgaRemoteSyncStateRef = useRef<MusgaSyncState | null>(musgaRemoteSyncState);
  musgaRemoteSyncStateRef.current = musgaRemoteSyncState;
  const musgaRemoteTrackRef = useRef<MusgaTrack | null>(musgaRemoteTrack);
  musgaRemoteTrackRef.current = musgaRemoteTrack;
  const musgaHostStateRef = useRef<{
    trackId: string | null;
    playing: boolean;
    loop: boolean;
    masterVolume: number;
  }>({
    trackId: musgaActiveTrackId,
    playing: musgaIsPlaying,
    loop: musgaLoop,
    masterVolume: musgaMasterVolume,
  });
  musgaHostStateRef.current = {
    trackId: musgaActiveTrackId,
    playing: musgaIsPlaying,
    loop: musgaLoop,
    masterVolume: musgaMasterVolume,
  };
  const isMusgaEnabledRef = useRef(isMusgaEnabled);
  isMusgaEnabledRef.current = isMusgaEnabled;
  const musgaSyncWithMesaRef = useRef(musgaSyncWithMesa);
  musgaSyncWithMesaRef.current = musgaSyncWithMesa;
  const musgaNotifyTrackRef = useRef(musgaNotifyOnTrackChange);
  musgaNotifyTrackRef.current = musgaNotifyOnTrackChange;
  const mesaRoleRef = useRef(mesaRole);
  mesaRoleRef.current = mesaRole;
  const musgaProgrammaticOpUntilRef = useRef(0);
  const broadcastMusgaStateRef = useRef<
    | ((override?: {
        track?: MusgaTrack | null;
        playing?: boolean;
        positionSec?: number;
        loop?: boolean;
        masterVolume?: number;
      }) => void)
    | null
  >(null);
  const handleMusgaTogglePlayRef = useRef<(() => void) | null>(null);
  const handleMusgaStopRef = useRef<(() => void) | null>(null);

  const isMusgaRemoteControlled =
    mesaRole === 'client' &&
    clientStatus === 'connected' &&
    musgaSyncWithMesa &&
    Boolean(musgaRemoteSyncState?.trackId);

  const musgaActiveMeta: MusgaTrackMeta | null = useMemo(() => {
    if (isMusgaRemoteControlled) {
      if (musgaRemoteTrack) return stripTrackAudio(musgaRemoteTrack);
      return musgaRemoteSyncState?.trackMeta ?? null;
    }
    if (!musgaActiveTrackId) return null;
    const local = musgaTracks.find((t) => t.id === musgaActiveTrackId);
    return local ? stripTrackAudio(local) : null;
  }, [
    isMusgaRemoteControlled,
    musgaRemoteTrack,
    musgaRemoteSyncState,
    musgaActiveTrackId,
    musgaTracks,
  ]);

  const totalMsgUnread = useMemo(
    () =>
      msgChats.reduce((sum, c) => sum + (c.unread || 0), 0) +
      channelUnread +
      metaGeneralUnread,
    [msgChats, channelUnread, metaGeneralUnread]
  );

  const effectiveMsgOnlineChatIds = useMemo(() => {
    if (mesaRole !== 'client' || clientStatus !== 'connected') {
      return msgOnlineChatIds;
    }
    const activeMesaAccountId = clientCharacterId
      ? `char:${clientCharacterId}`
      : null;
    const mesaIds = msgChats
      .filter(
        (c) =>
          (c.source === 'mesa' || c.source === 'group') &&
          (!activeMesaAccountId || c.mesaMyAccountId === activeMesaAccountId)
      )
      .map((c) => c.id);
    return Array.from(new Set([...msgOnlineChatIds, ...mesaIds]));
  }, [msgOnlineChatIds, msgChats, mesaRole, clientStatus, clientCharacterId]);

  const enabledSystemPlugins = useMemo(
    () => plugins.filter((p) => p.kind === 'system' && p.enabled),
    [plugins]
  );

  const useNativeSpellCatalog =
    corePlugin?.coreSettings?.useNativeSpellCatalog ?? true;

  const mergedSpellPresets = useMemo(() => {
    if (!useNativeSpellCatalog) return spellPresets;
    const seen = new Set<string>();
    const merged: Spell[] = [];
    for (const s of [...spellPresets, ...CORE_GRIMORIO_SPELLS]) {
      const key = `${s.name.trim().toLowerCase()}|${s.type.trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(s);
    }
    return merged;
  }, [useNativeSpellCatalog, spellPresets]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  // Wire Online quota callbacks so packetsToday / writesToday / mediaBytesToday update live
  useEffect(() => {
    setOnlineQuotaCallbacks({
      onUserDocFlushed: (updated) => {
        patchUserDocLocal(updated);
      },
      onQuotaExhausted: () => {
        notify(
          'A cota gratuita diária da Mesa Online foi atingida. Use a Mesa Local (P2P) para continuar sem custos.'
        );
      },
    });
    return () => {
      setOnlineQuotaCallbacks({});
    };
  }, [notify, patchUserDocLocal]);

  const handleHideLocalMessages = useCallback(
    (ids: string[]) => {
      hideLocalMsgIds(ids);
      notify(
        ids.length === 1
          ? 'Mensagem ocultada apenas para você.'
          : `${ids.length} mensagens ocultadas apenas para você.`
      );
    },
    [hideLocalMsgIds, notify]
  );

  const lastOnlineToastSeqRef = useRef(0);
  useEffect(() => {
    if (!latestToastAlert || latestToastAlert.seq <= lastOnlineToastSeqRef.current) return;
    lastOnlineToastSeqRef.current = latestToastAlert.seq;
    notify(latestToastAlert.message);
  }, [latestToastAlert, notify]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  // Sync dark/light theme class on documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Track viewport size for responsive split view
  useEffect(() => {
    const onResize = () => {
      setWindowWidth(window.innerWidth);
      setWindowHeight(window.innerHeight);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (view === 'split' && !canSplit) {
      setView('sheet');
    }
  }, [view, canSplit]);

  // Load CSV spell presets once
  useEffect(() => {
    let cancelled = false;
    setSpellPresetsLoading(true);
    loadSpellPresets()
      .then((list) => {
        if (!cancelled) setSpellPresets(list);
      })
      .finally(() => {
        if (!cancelled) setSpellPresetsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshBooks = useCallback(async () => {
    setBooksLoading(true);
    setBooksError(null);
    try {
      const list = await booksDBList();
      setBooks(list);
    } catch {
      setBooksError(
        'Não foi possível acessar o armazenamento local de livros (IndexedDB).'
      );
    } finally {
      setBooksLoading(false);
    }
  }, []);

  useEffect(() => {
    if (view === 'books' || view === 'split') {
      refreshBooks();
    }
  }, [view, refreshBooks]);

  // Close all WebRTC links on unmount
  useEffect(() => {
    return () => {
      hostLinksRef.current.forEach((link) => link.close());
      hostLinksRef.current.clear();
      pendingLinkRef.current?.close();
      clientLinkRef.current?.close();
      msgLinksByChatRef.current.forEach((link) => link.close());
      msgLinksByChatRef.current.clear();
      msgPendingOfferLinkRef.current?.close();
      msgPendingAnswerLinkRef.current?.close();
      onlineUnsubsRef.current.forEach((unsub) => {
        try {
          unsub();
        } catch {
          // ignore
        }
      });
      onlineUnsubsRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!isMsgEnabled && view === 'msg') {
      setView('list');
    }
    if (!isMusgaEnabled && view === 'musga') {
      setView('list');
    }
  }, [isMsgEnabled, isMusgaEnabled, view]);

  // Load Musga tracks from IndexedDB and wire persistent audio elements
  useEffect(() => {
    let cancelled = false;
    setMusgaLoading(true);
    void Promise.all([musgaDBList(), musgaPlaylistsList(), musgaRemoteCacheList()])
      .then(([list, pls, remoteCached]) => {
        if (!cancelled) {
          setMusgaTracks(list);
          setMusgaPlaylists(pls);
          remoteCached.forEach((t) => {
            if (!musgaRemoteCacheRef.current.has(t.id)) {
              musgaRemoteCacheRef.current.set(t.id, t);
            }
          });
        }
      })
      .finally(() => {
        if (!cancelled) setMusgaLoading(false);
      });

    const audio = new Audio();
    audio.preload = 'auto';
    musgaAudioRef.current = audio;

    const onTime = () => {
      setMusgaCurrentTime(audio.currentTime || 0);
    };
    const onMeta = () => {
      setMusgaDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    };
    const syncExternalHostPlayback = (nextPlaying: boolean) => {
      if (Date.now() < musgaProgrammaticOpUntilRef.current) return;
      if (
        mesaRoleRef.current !== 'host' ||
        !isMusgaEnabledRef.current ||
        !musgaSyncWithMesaRef.current
      ) {
        return;
      }
      const trackId = musgaHostStateRef.current.trackId;
      if (!trackId || !audio.src) return;
      if (!nextPlaying && audio.ended) return;
      if (musgaHostStateRef.current.playing === nextPlaying) return;
      const track = musgaTracksRef.current.find((t) => t.id === trackId);
      if (!track) return;
      musgaHostStateRef.current = {
        ...musgaHostStateRef.current,
        playing: nextPlaying,
      };
      broadcastMusgaStateRef.current?.({
        track,
        playing: nextPlaying,
        positionSec: audio.currentTime || 0,
      });
    };

    const onPlay = () => {
      setMusgaIsPlaying(true);
      syncExternalHostPlayback(true);
    };
    const onPause = () => {
      setMusgaIsPlaying(false);
      syncExternalHostPlayback(false);
    };
    const onEnded = () => {
      if (!audio.loop) {
        setMusgaIsPlaying(false);
        setMusgaCurrentTime(0);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (
        mesaRoleRef.current !== 'host' ||
        !isMusgaEnabledRef.current ||
        !musgaSyncWithMesaRef.current
      ) {
        return;
      }
      const trackId = musgaHostStateRef.current.trackId;
      if (!trackId || !audio.src) return;
      const actuallyPlaying = !audio.paused && !audio.ended;
      if (musgaHostStateRef.current.playing !== actuallyPlaying) {
        setMusgaIsPlaying(actuallyPlaying);
        musgaHostStateRef.current = {
          ...musgaHostStateRef.current,
          playing: actuallyPlaying,
        };
        const track = musgaTracksRef.current.find((t) => t.id === trackId);
        if (track) {
          broadcastMusgaStateRef.current?.({
            track,
            playing: actuallyPlaying,
            positionSec: audio.currentTime || 0,
          });
        }
      }
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      musgaProgrammaticOpUntilRef.current = Date.now() + 250;
      audio.pause();
      audio.src = '';
      musgaAudioRef.current = null;
      if (musgaSfxAudioRef.current) {
        musgaSfxAudioRef.current.pause();
        musgaSfxAudioRef.current.src = '';
        musgaSfxAudioRef.current = null;
      }
    };
  }, []);

  // Keep effective audio element volume synced with local prefs & Mesa master volume
  useEffect(() => {
    const audio = musgaAudioRef.current;
    const localVol = musgaPrefs.muted ? 0 : musgaPrefs.localVolume;
    const remoteMaster = isMusgaRemoteControlled
      ? musgaRemoteSyncState?.masterVolume ?? 1
      : musgaMasterVolume;
    const effVol = Math.max(0, Math.min(1, localVol * remoteMaster));
    if (audio) audio.volume = effVol;
    if (musgaSfxAudioRef.current) musgaSfxAudioRef.current.volume = effVol;
  }, [musgaPrefs, musgaMasterVolume, isMusgaRemoteControlled, musgaRemoteSyncState]);

  // Pause Musga if plugin is disabled
  useEffect(() => {
    if (!isMusgaEnabled && musgaAudioRef.current) {
      musgaProgrammaticOpUntilRef.current = Date.now() + 250;
      musgaAudioRef.current.pause();
      setMusgaIsPlaying(false);
    }
  }, [isMusgaEnabled]);

  // Wire OS Media Session (mobile top miniplayer / lockscreen controls) so Host pause/play syncs to Mesa
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!isMusgaEnabled || !musgaActiveMeta) {
      try {
        ms.metadata = null;
        ms.playbackState = 'none';
        ms.setActionHandler('play', null);
        ms.setActionHandler('pause', null);
        ms.setActionHandler('stop', null);
      } catch {
        // ignore unsupported mediaSession fields
      }
      return;
    }

    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: musgaActiveMeta.title || 'Trilha sonora',
          artist: musgaActiveMeta.artist || 'Musga · Yuki',
          album: musgaActiveMeta.category || 'Mesa de RPG',
          artwork: musgaActiveMeta.coverDataUrl
            ? [{ src: musgaActiveMeta.coverDataUrl }]
            : undefined,
        });
      }
      ms.playbackState = musgaIsPlaying ? 'playing' : 'paused';
      if (!isMusgaRemoteControlled) {
        ms.setActionHandler('play', () => {
          const audio = musgaAudioRef.current;
          if (audio && audio.paused) {
            handleMusgaTogglePlayRef.current?.();
          }
        });
        ms.setActionHandler('pause', () => {
          const audio = musgaAudioRef.current;
          if (audio && !audio.paused) {
            handleMusgaTogglePlayRef.current?.();
          }
        });
        ms.setActionHandler('stop', () => {
          handleMusgaStopRef.current?.();
        });
      } else {
        ms.setActionHandler('play', null);
        ms.setActionHandler('pause', null);
        ms.setActionHandler('stop', null);
      }
    } catch {
      // ignore unsupported mediaSession actions on older mobile browsers
    }
  }, [isMusgaEnabled, isMusgaRemoteControlled, musgaActiveMeta, musgaIsPlaying]);

  useEffect(() => {
    if (view === 'msg' && msgActiveChatId) {
      setMsgChats((prev) => {
        const target = prev.find((c) => c.id === msgActiveChatId);
        if (!target || target.unread === 0) return prev;
        const next = prev.map((c) =>
          c.id === msgActiveChatId ? { ...c, unread: 0 } : c
        );
        saveMsgChats(next);
        return next;
      });
    }
  }, [view, msgActiveChatId]);

  const updateCharacters = useCallback(
    (updater: (prev: Character[]) => Character[]) => {
      setCharacters((prev) => {
        const next = updater(prev);
        charactersRef.current = next;
        if (!saveCharacters(next)) {
          notify('Erro ao salvar alterações localmente.');
        }
        return next;
      });
    },
    [notify]
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const updateUser = useCallback(
    (patch: Partial<UserProfile>) => {
      setUser((prev) => {
        const next = { ...prev, ...patch };
        if (!saveUser(next)) {
          notify('Erro ao salvar perfil localmente.');
        }
        return next;
      });
    },
    [notify]
  );

  /* ---------- Mesa Local (P2P) Handlers ---------- */
  const broadcastFeed = useCallback((nextFeed: MesaFeedEntry[]) => {
    setMesaFeed(nextFeed);
    if (
      mesaTransportRef.current === 'online' &&
      mesaRoleRef.current === 'host' &&
      onlineRoomRef.current?.id
    ) {
      try {
        sessionStorage.setItem(
          `yuki_host_feed_${onlineRoomRef.current.id}`,
          JSON.stringify(nextFeed.slice(0, 40))
        );
      } catch {
        // ignore storage restrictions
      }
    }
    hostLinksRef.current.forEach((link) => {
      link.send({ type: 'mesa:feed_sync', feed: nextFeed });
    });
  }, []);

  const appendFeedAsHost = useCallback(
    (entry: MesaFeedEntry) => {
      const nextFeed = [entry, ...mesaFeedRef.current].slice(0, 40);
      broadcastFeed(nextFeed);
    },
    [broadcastFeed]
  );

  const updateMsgChats = useCallback((updater: (prev: MsgChat[]) => MsgChat[]) => {
    setMsgChats((prev) => {
      const next = updater(prev);
      msgChatsRef.current = next;
      saveMsgChats(next);
      return next;
    });
  }, []);

  const updateMesaMsgState = useCallback(
    (updater: (prev: MesaMsgState) => MesaMsgState) => {
      setMesaMsgState((prev) => {
        const next = updater(prev);
        mesaMsgStateRef.current = next;
        saveMesaMsgState(next);
        return next;
      });
    },
    []
  );

  const pickAvatarForTransport = useCallback((avatar?: string): string | undefined => {
    if (!avatar) return undefined;
    if (mesaTransportRef.current === 'online') {
      return isValidIncomingMsgImage(avatar) ? avatar : undefined;
    }
    return avatar.length <= 45000 ? avatar : undefined;
  }, []);

  const sendMesaMsgSyncForAccount = useCallback(
    (state: MesaMsgState, accountId: string) => {
      const targetAcc = state.accounts.find((a) => a.id === accountId);
      if (!targetAcc || targetAcc.kind !== 'player' || !targetAcc.peerId) return;
      const link = hostLinksRef.current.get(targetAcc.peerId);
      if (!link) return;

      const myThreads = state.threads.filter(
        (t) => t.accountA === accountId || t.accountB === accountId
      );
      const neededIds = new Set<string>([accountId]);
      myThreads.forEach((t) => {
        neededIds.add(t.accountA);
        neededIds.add(t.accountB);
      });
      const relevantAccounts = state.accounts
        .filter((a) => neededIds.has(a.id))
        .map((a) => ({
          ...a,
          avatar: pickAvatarForTransport(a.avatar),
        }));

      const cleanThreads = myThreads.map((t) => ({
        ...t,
        messages: t.messages.map((m) =>
          m.imageDataUrl || m.audioDataUrl
            ? {
                ...m,
                imageDataUrl: m.imageDataUrl
                  ? resolveMediaForP2P(m.imageDataUrl)
                  : undefined,
                audioDataUrl: m.audioDataUrl
                  ? resolveMediaForP2P(m.audioDataUrl)
                  : undefined,
              }
            : m
        ),
      }));

      link.send({
        type: 'mesa:msg_sync',
        myAccountId: accountId,
        accounts: relevantAccounts,
        threads: cleanThreads,
      });

      const myGroups = (state.groups || []).filter((g) =>
        g.memberAccountIds.includes(accountId)
      );
      if (myGroups.length > 0) {
        const groupAccIds = new Set<string>([accountId]);
        myGroups.forEach((g) => {
          g.memberAccountIds.forEach((id) => groupAccIds.add(id));
          g.messages.forEach((m) => {
            if (m.senderKind === 'account' && m.senderAccountId) {
              groupAccIds.add(m.senderAccountId);
            }
          });
        });
        const groupAccounts = state.accounts
          .filter((a) => groupAccIds.has(a.id))
          .map((a) => ({
            ...a,
            avatar: pickAvatarForTransport(a.avatar),
          }));
        link.send({
          type: 'mesa:group_sync',
          myAccountId: accountId,
          groups: myGroups.map((g) => ({
            ...g,
            avatar: pickAvatarForTransport(g.avatar),
            messages: g.messages.map((m) =>
              m.imageDataUrl || m.audioDataUrl
                ? {
                    ...m,
                    imageDataUrl: m.imageDataUrl
                      ? resolveMediaForP2P(m.imageDataUrl)
                      : undefined,
                    audioDataUrl: m.audioDataUrl
                      ? resolveMediaForP2P(m.audioDataUrl)
                      : undefined,
                  }
                : m
            ),
          })),
          accounts: groupAccounts,
        });
      }
    },
    [pickAvatarForTransport]
  );

  const sendMesaGroupSyncForAccount = useCallback(
    (state: MesaMsgState, accountId: string, onlyGroupId?: string) => {
      const targetAcc = state.accounts.find((a) => a.id === accountId);
      if (!targetAcc || targetAcc.kind !== 'player' || !targetAcc.peerId) return;
      const link = hostLinksRef.current.get(targetAcc.peerId);
      if (!link) return;

      const myGroups = (state.groups || []).filter(
        (g) =>
          g.memberAccountIds.includes(accountId) &&
          (!onlyGroupId || g.id === onlyGroupId)
      );
      if (myGroups.length === 0) return;
      const neededIds = new Set<string>([accountId]);
      myGroups.forEach((g) => {
        g.memberAccountIds.forEach((id) => neededIds.add(id));
        g.messages.forEach((m) => {
          if (m.senderKind === 'account' && m.senderAccountId) {
            neededIds.add(m.senderAccountId);
          }
        });
      });
      const relevantAccounts = state.accounts
        .filter((a) => neededIds.has(a.id))
        .map((a) => ({
          ...a,
          avatar: pickAvatarForTransport(a.avatar),
        }));
      link.send({
        type: 'mesa:group_sync',
        myAccountId: accountId,
        groups: myGroups.map((g) => ({
          ...g,
          avatar: pickAvatarForTransport(g.avatar),
          messages: g.messages.map((m) =>
            m.imageDataUrl || m.audioDataUrl
              ? {
                  ...m,
                  imageDataUrl: m.imageDataUrl
                    ? resolveMediaForP2P(m.imageDataUrl)
                    : undefined,
                  audioDataUrl: m.audioDataUrl
                    ? resolveMediaForP2P(m.audioDataUrl)
                    : undefined,
                }
              : m
          ),
        })),
        accounts: relevantAccounts,
      });
    },
    [pickAvatarForTransport]
  );

  const sendMesaGroupSyncAllConnected = useCallback(
    (state: MesaMsgState, memberAccountIds: string[], onlyGroupId?: string) => {
      const seen = new Set<string>();
      memberAccountIds.forEach((accId) => {
        if (seen.has(accId)) return;
        seen.add(accId);
        sendMesaGroupSyncForAccount(state, accId, onlyGroupId);
      });
    },
    [sendMesaGroupSyncForAccount]
  );

  const sendMesaMsgSyncAllConnected = useCallback(
    (state: MesaMsgState, filterAccountIds?: string[]) => {
      const filterSet = filterAccountIds ? new Set(filterAccountIds) : null;
      state.accounts.forEach((acc) => {
        if (acc.kind === 'player' && acc.peerId) {
          if (!filterSet || filterSet.has(acc.id)) {
            sendMesaMsgSyncForAccount(state, acc.id);
          }
        }
      });
    },
    [sendMesaMsgSyncForAccount]
  );

  const upsertMesaPlayerAccount = useCallback(
    (peerId: string, playerName: string, char: Character) => {
      const accountId = `char:${char.id}`;
      const inlineAvatar = pickAvatarForTransport(char.portraitImage);
      const nextSub =
        char.class || char.arcana || playerName || 'Personagem na Mesa';

      let nextStateSnap: MesaMsgState = mesaMsgStateRef.current;
      updateMesaMsgState((prev) => {
        const prevLinkedIds = prev.accounts
          .filter((a) => a.peerId === peerId && a.id !== accountId)
          .map((a) => a.id);

        const existing = prev.accounts.find((a) => a.id === accountId);
        const updatedAccount: MesaMsgAccount = {
          id: accountId,
          kind: 'player',
          peerId,
          name: char.name || playerName || 'Personagem',
          subtitle: nextSub,
          avatar: inlineAvatar ?? existing?.avatar,
          online: true,
          createdAt: existing?.createdAt ?? Date.now(),
        };

        const accounts = [
          ...prev.accounts
            .filter((a) => a.id !== accountId)
            .map((a) =>
              prevLinkedIds.includes(a.id)
                ? { ...a, peerId: undefined, online: false }
                : a
            ),
          updatedAccount,
        ];

        nextStateSnap = { ...prev, accounts };
        return nextStateSnap;
      });

      const affectedIds = new Set<string>([accountId]);
      nextStateSnap.threads.forEach((t) => {
        if (t.accountA === accountId) affectedIds.add(t.accountB);
        if (t.accountB === accountId) affectedIds.add(t.accountA);
      });
      (nextStateSnap.groups || []).forEach((g) => {
        if (g.memberAccountIds.includes(accountId)) {
          g.memberAccountIds.forEach((id) => affectedIds.add(id));
        }
      });
      sendMesaMsgSyncAllConnected(nextStateSnap, Array.from(affectedIds));

      if (char.portraitImage && !inlineAvatar) {
        void compressDataUrlForP2P(char.portraitImage, 96, 0.72).then(
          (compactAvatar) => {
            if (!compactAvatar) return;
            let snapAfterAvatar: MesaMsgState = mesaMsgStateRef.current;
            updateMesaMsgState((prev) => {
              const accounts = prev.accounts.map((a) =>
                a.id === accountId ? { ...a, avatar: compactAvatar } : a
              );
              snapAfterAvatar = { ...prev, accounts };
              return snapAfterAvatar;
            });
            sendMesaMsgSyncAllConnected(snapAfterAvatar, Array.from(affectedIds));
          }
        );
      }
    },
    [pickAvatarForTransport, sendMesaMsgSyncAllConnected, updateMesaMsgState]
  );

  const syncClientMesaGroups = useCallback(
    (
      myAccountId: string,
      accounts: MesaMsgAccount[],
      groups: MesaMsgGroup[]
    ) => {
      const accountMap = new Map(accounts.map((a) => [a.id, a]));
      const notifications: string[] = [];

      updateMsgChats((prev) => {
        const nextMap = new Map(prev.map((c) => [c.id, c]));

        groups.forEach((group) => {
          if (!group.memberAccountIds.includes(myAccountId)) return;
          const chatId = `group:${myAccountId}::${group.id}`;
          const existing = nextMap.get(chatId);
          const existingIds = new Set(
            (existing?.messages || []).map((m) => m.id)
          );

          const hiddenSet = hiddenMsgIdsRef.current;
          const syncedMsgs: MsgMessage[] = group.messages
            .filter((m) => !hiddenSet.has(m.id))
            .map((m) => ({
            id: m.id,
            chatId,
            sender:
              m.senderKind === 'system'
                ? 'system'
                : m.senderKind === 'account' && m.senderAccountId === myAccountId
                ? 'me'
                : 'them',
            senderKind: m.senderKind,
            senderName: m.senderName,
            senderAvatar: m.senderAvatar,
            text: m.text,
            imageDataUrl: m.imageDataUrl,
            audioDataUrl: m.audioDataUrl,
            audioDuration: m.audioDuration,
            replyTo: m.replyTo,
            forwardedFrom: m.forwardedFrom,
            timestamp: m.timestamp,
            delivered: true,
          }));

          const mergedById = new Map<string, MsgMessage>();
          (existing?.messages || []).forEach((m) => {
            if (!hiddenSet.has(m.id)) {
              mergedById.set(m.id, m);
            }
          });
          syncedMsgs.forEach((m) => {
            const prev = mergedById.get(m.id);
            mergedById.set(
              m.id,
              prev
                ? {
                    ...m,
                    imageDataUrl: m.imageDataUrl || prev.imageDataUrl,
                    audioDataUrl: m.audioDataUrl || prev.audioDataUrl,
                    audioDuration: m.audioDuration ?? prev.audioDuration,
                    read: prev.read || m.read,
                  }
                : m
            );
          });

          const combinedMessages = Array.from(mergedById.values()).sort(
            (a, b) => a.timestamp - b.timestamp
          );

          const newIncoming = syncedMsgs.filter(
            (m) => m.sender === 'them' && !existingIds.has(m.id)
          );
          const isViewingChat =
            msgViewRef.current === 'msg' &&
            msgActiveChatIdRef.current === chatId;

          if (
            newIncoming.length > 0 &&
            !isViewingChat &&
            msgNotifySettingRef.current
          ) {
            const last = newIncoming[newIncoming.length - 1];
            const snippet = last.text
              ? last.text.slice(0, 48)
              : last.audioDataUrl
              ? 'Enviou um áudio'
              : isGifDataUrl(last.imageDataUrl)
              ? 'Enviou um GIF'
              : 'Enviou uma imagem';
            notifications.push(
              `Grupo · ${group.name} (${last.senderName || 'Membro'}): ${snippet}`
            );
          }

          const unread = isViewingChat
            ? 0
            : (existing?.unread || 0) + newIncoming.length;

          const memberSummaries: MesaMsgGroupMemberSummary[] =
            group.memberAccountIds
              .map((id) => accountMap.get(id))
              .filter((a): a is MesaMsgAccount => Boolean(a))
              .map((a) => ({
                id: a.id,
                name: a.name,
                subtitle: a.subtitle,
                avatar: a.avatar,
                online: a.online,
                kind: a.kind,
              }));

          nextMap.set(chatId, {
            id: chatId,
            peerDeviceId: group.id,
            name: group.name,
            subtitle: `${group.memberAccountIds.length} ${
              group.memberAccountIds.length === 1 ? 'membro' : 'membros'
            }`,
            avatar: group.avatar ?? existing?.avatar,
            unread,
            messages: combinedMessages,
            updatedAt: Math.max(
              group.updatedAt || 0,
              combinedMessages[combinedMessages.length - 1]?.timestamp || 0,
              existing?.updatedAt || 0
            ),
            source: 'group',
            mesaMyAccountId: myAccountId,
            mesaGroupId: group.id,
            groupDescription: group.description,
            groupMembers: memberSummaries,
          });
        });

        return Array.from(nextMap.values()).sort(
          (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
        );
      });

      if (notifications.length > 0) {
        notify(notifications[notifications.length - 1]);
      }
    },
    [notify, updateMsgChats]
  );

  const syncClientMesaChats = useCallback(
    (
      myAccountId: string,
      accounts: MesaMsgAccount[],
      threads: MesaMsgThread[]
    ) => {
      const accountMap = new Map(accounts.map((a) => [a.id, a]));
      const notifications: string[] = [];

      updateMsgChats((prev) => {
        const nextMap = new Map(prev.map((c) => [c.id, c]));

        threads.forEach((thread) => {
          if (thread.accountA !== myAccountId && thread.accountB !== myAccountId) {
            return;
          }
          const peerAccountId =
            thread.accountA === myAccountId ? thread.accountB : thread.accountA;
          const peerAcc = accountMap.get(peerAccountId);
          const chatId = `mesa:${myAccountId}::${peerAccountId}`;
          const existing = nextMap.get(chatId);
          const existingIds = new Set(
            (existing?.messages || []).map((m) => m.id)
          );

          const hiddenSet = hiddenMsgIdsRef.current;
          const syncedMsgs: MsgMessage[] = thread.messages
            .filter((m) => !hiddenSet.has(m.id))
            .map((m) => ({
            id: m.id,
            chatId,
            sender:
              m.senderKind === 'system'
                ? 'system'
                : m.fromAccountId === myAccountId
                ? 'me'
                : 'them',
            text: m.text,
            imageDataUrl: m.imageDataUrl,
            audioDataUrl: m.audioDataUrl,
            audioDuration: m.audioDuration,
            replyTo: m.replyTo,
            forwardedFrom: m.forwardedFrom,
            timestamp: m.timestamp,
            delivered: true,
          }));

          const mergedById = new Map<string, MsgMessage>();
          (existing?.messages || []).forEach((m) => {
            if (!hiddenSet.has(m.id)) {
              mergedById.set(m.id, m);
            }
          });
          syncedMsgs.forEach((m) => {
            const prev = mergedById.get(m.id);
            mergedById.set(
              m.id,
              prev
                ? {
                    ...m,
                    imageDataUrl: m.imageDataUrl || prev.imageDataUrl,
                    audioDataUrl: m.audioDataUrl || prev.audioDataUrl,
                    audioDuration: m.audioDuration ?? prev.audioDuration,
                    read: prev.read || m.read,
                  }
                : m
            );
          });

          const combinedMessages = Array.from(mergedById.values()).sort(
            (a, b) => a.timestamp - b.timestamp
          );

          const newIncoming = syncedMsgs.filter(
            (m) => m.sender === 'them' && !existingIds.has(m.id)
          );
          const isViewingChat =
            msgViewRef.current === 'msg' &&
            msgActiveChatIdRef.current === chatId;

          if (newIncoming.length > 0 && !isViewingChat && msgNotifySettingRef.current) {
            const last = newIncoming[newIncoming.length - 1];
            const snippet = last.text
              ? last.text.slice(0, 48)
              : last.audioDataUrl
              ? 'Enviou um áudio'
              : isGifDataUrl(last.imageDataUrl)
              ? 'Enviou um GIF'
              : 'Enviou uma imagem';
            notifications.push(
              `MSG · ${peerAcc?.name || 'Contato'}: ${snippet}`
            );
          }

          const unread = isViewingChat
            ? 0
            : (existing?.unread || 0) + newIncoming.length;

          nextMap.set(chatId, {
            id: chatId,
            peerDeviceId: peerAccountId,
            name: peerAcc?.name || existing?.name || 'Personagem',
            subtitle: peerAcc?.subtitle ?? existing?.subtitle ?? 'Mesa',
            avatar: peerAcc?.avatar ?? existing?.avatar,
            unread,
            messages: combinedMessages,
            updatedAt: thread.updatedAt || existing?.updatedAt || Date.now(),
            source: 'mesa',
            mesaMyAccountId: myAccountId,
            mesaPeerAccountId: peerAccountId,
          });
        });

        return Array.from(nextMap.values());
      });

      if (notifications.length > 0) {
        notify(notifications[notifications.length - 1]);
      }
    },
    [notify, updateMsgChats]
  );

  /* ---------- Musga Playback Engine & Mesa Sync Callbacks ---------- */

  const applyMusgaTrackToElement = useCallback(
    (
      audioUrl: string,
      targetSec: number,
      loop: boolean,
      shouldPlay: boolean,
      masterVol: number
    ) => {
      const audio = musgaAudioRef.current;
      if (!audio) return;
      const localVol = musgaPrefsRef.current.muted ? 0 : musgaPrefsRef.current.localVolume;
      audio.volume = Math.max(0, Math.min(1, localVol * masterVol));
      audio.loop = loop;

      const seekSafely = (sec: number) => {
        const clamped = Math.max(0, sec);
        if (audio.readyState >= 1) {
          const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : clamped;
          audio.currentTime = Math.min(clamped, maxDur);
          setMusgaCurrentTime(audio.currentTime);
        } else {
          const onLoaded = () => {
            audio.removeEventListener('loadedmetadata', onLoaded);
            const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : clamped;
            audio.currentTime = Math.min(clamped, maxDur);
            setMusgaCurrentTime(audio.currentTime);
          };
          audio.addEventListener('loadedmetadata', onLoaded);
        }
      };

      const srcKey = `${audioUrl.length}:${audioUrl.slice(0, 32)}:${audioUrl.slice(-24)}`;
      const sourceChanged = audio.getAttribute('data-musga-src') !== srcKey;
      if (sourceChanged) {
        const playableUrl = getAudioPlayableUrl(srcKey, audioUrl);
        audio.setAttribute('data-musga-src', srcKey);
        audio.src = playableUrl;
        audio.load();
        if (targetSec > 0.2) seekSafely(targetSec);
        else setMusgaCurrentTime(0);
      } else if (Math.abs((audio.currentTime || 0) - targetSec) > 1.5) {
        seekSafely(targetSec);
      }

      if (shouldPlay) {
        musgaProgrammaticOpUntilRef.current = Date.now() + 300;
        void audio
          .play()
          .then(() => {
            setMusgaAutoplayBlocked(false);
          })
          .catch((err) => {
            if (err && typeof err === 'object' && (err as { name?: string }).name === 'NotAllowedError') {
              setMusgaAutoplayBlocked(true);
            }
          });
      } else {
        musgaProgrammaticOpUntilRef.current = Date.now() + 250;
        audio.pause();
      }
    },
    []
  );

  const playMusgaSfxAudio = useCallback((track: MusgaTrack, masterVol: number) => {
    if (!isMusgaEnabledRef.current) return;
    try {
      if (musgaSfxAudioRef.current) {
        musgaSfxAudioRef.current.pause();
      }
      const sfxKey = `${track.id}:${track.updatedAt || track.audioDataUrl.length}`;
      const sfxUrl = getAudioPlayableUrl(sfxKey, track.audioDataUrl);
      const sfx = new Audio(sfxUrl);
      const localVol = musgaPrefsRef.current.muted ? 0 : musgaPrefsRef.current.localVolume;
      sfx.volume = Math.max(0, Math.min(1, localVol * masterVol));
      musgaSfxAudioRef.current = sfx;
      sfx.onended = () => {
        if (musgaSfxAudioRef.current === sfx) {
          musgaSfxAudioRef.current = null;
        }
      };
      void sfx.play().catch((err) => {
        if (err && typeof err === 'object' && (err as { name?: string }).name === 'NotAllowedError') {
          setMusgaAutoplayBlocked(true);
        }
      });
    } catch {
      // ignore playback error
    }
  }, []);

  const markTrackSentToPeer = useCallback(
    (peerId: string, track: MusgaTrack) => {
      let sentSet = hostSentMusgaTracksRef.current.get(peerId);
      if (!sentSet) {
        sentSet = new Set();
        hostSentMusgaTracksRef.current.set(peerId, sentSet);
      }
      sentSet.add(track.id);
      let knownMap = hostPeerMusgaKnownRef.current.get(peerId);
      if (!knownMap) {
        knownMap = new Map();
        hostPeerMusgaKnownRef.current.set(peerId, knownMap);
      }
      knownMap.set(track.id, track.updatedAt || 0);
    },
    []
  );

  const peerHasTrack = useCallback((peerId: string, track: MusgaTrack): boolean => {
    const sentSet = hostSentMusgaTracksRef.current.get(peerId);
    if (sentSet?.has(track.id)) return true;
    const knownMap = hostPeerMusgaKnownRef.current.get(peerId);
    if (!knownMap) return false;
    const knownUpdated = knownMap.get(track.id);
    return typeof knownUpdated === 'number' && knownUpdated >= (track.updatedAt || 0);
  }, []);

  const scheduleMusgaPreload = useCallback(() => {
    if (musgaPreloadTimerRef.current !== null) {
      window.clearTimeout(musgaPreloadTimerRef.current);
      musgaPreloadTimerRef.current = null;
    }
    if (
      mesaRoleRef.current !== 'host' ||
      mesaTransportRef.current !== 'online' ||
      !isMusgaEnabledRef.current ||
      !musgaSyncWithMesaRef.current
    ) {
      return;
    }

    musgaPreloadTimerRef.current = window.setTimeout(() => {
      musgaPreloadTimerRef.current = null;
      if (musgaPreloadBusyRef.current) return;
      const room = onlineRoomRef.current;
      const fb = fbUserRef.current;
      if (
        !room ||
        !fb ||
        mesaRoleRef.current !== 'host' ||
        mesaTransportRef.current !== 'online' ||
        hostLinksRef.current.size === 0
      ) {
        return;
      }

      const allTracks = musgaTracksRef.current;
      if (allTracks.length === 0) return;

      const byId = new Map(allTracks.map((t) => [t.id, t]));
      const orderedCandidates: MusgaTrack[] = [];
      const seenCandidateIds = new Set<string>();
      const pushCandidate = (t?: MusgaTrack | null) => {
        if (!t || seenCandidateIds.has(t.id)) return;
        seenCandidateIds.add(t.id);
        orderedCandidates.push(t);
      };

      const activeId = musgaHostStateRef.current.trackId;
      if (activeId) {
        pushCandidate(byId.get(activeId));
        musgaPlaylistsRef.current.forEach((pl) => {
          if (!pl.trackIds.includes(activeId)) return;
          const idx = pl.trackIds.indexOf(activeId);
          for (let offset = 1; offset <= 4; offset++) {
            const nextId = pl.trackIds[(idx + offset) % pl.trackIds.length];
            pushCandidate(byId.get(nextId));
          }
        });
      }

      // Priority SFX (short files -> instant cues) + recent music tracks
      allTracks
        .filter((t) => t.kind === 'sfx')
        .slice(0, 6)
        .forEach((t) => pushCandidate(t));
      allTracks
        .filter((t) => t.kind === 'music')
        .slice(0, 4)
        .forEach((t) => pushCandidate(t));

      const peers = Array.from(hostLinksRef.current.keys());
      const toPreload = orderedCandidates
        .filter((track) => peers.some((pid) => !peerHasTrack(pid, track)))
        .slice(0, 8);

      if (toPreload.length === 0) return;

      musgaPreloadBusyRef.current = true;
      void (async () => {
        try {
          for (const track of toPreload) {
            if (
              mesaRoleRef.current !== 'host' ||
              mesaTransportRef.current !== 'online' ||
              onlineRoomRef.current?.id !== room.id ||
              hostLinksRef.current.size === 0
            ) {
              break;
            }
            const ok = await sendOnlineBroadcastPacket({
              roomId: room.id,
              fromUid: fb.uid,
              fromSessionId: onlineSessionIdRef.current,
              lane: 'musga_preload',
              msg: { type: 'musga:track_data', track },
            });
            if (ok) {
              hostLinksRef.current.forEach((_, pid) => {
                markTrackSentToPeer(pid, track);
              });
            }
          }
        } finally {
          musgaPreloadBusyRef.current = false;
        }
      })();
    }, 350);
  }, [markTrackSentToPeer, peerHasTrack]);

  const broadcastMusgaState = useCallback(
    (override?: {
      track?: MusgaTrack | null;
      playing?: boolean;
      positionSec?: number;
      loop?: boolean;
      masterVolume?: number;
    }) => {
      if (
        mesaRoleRef.current !== 'host' ||
        !isMusgaEnabledRef.current ||
        !musgaSyncWithMesaRef.current
      ) {
        return;
      }

      const cur = musgaHostStateRef.current;
      const track =
        override && 'track' in override
          ? override.track ?? null
          : cur.trackId
          ? musgaTracksRef.current.find((t) => t.id === cur.trackId) ?? null
          : null;

      const isOnline =
        mesaTransportRef.current === 'online' &&
        Boolean(onlineRoomRef.current) &&
        Boolean(fbUserRef.current);

      if (!track) {
        if (isOnline && onlineRoomRef.current && fbUserRef.current) {
          if (hostLinksRef.current.size > 0) {
            void sendOnlineBroadcastPacket({
              roomId: onlineRoomRef.current.id,
              fromUid: fbUserRef.current.uid,
              fromSessionId: onlineSessionIdRef.current,
              lane: 'musga',
              msg: { type: 'musga:stop' },
            });
          }
        } else {
          hostLinksRef.current.forEach((link) => {
            link.send({ type: 'musga:stop' });
          });
        }
        return;
      }

      const state: MusgaSyncState = {
        trackId: track.id,
        trackMeta: stripTrackAudio(track),
        playing: override?.playing ?? cur.playing,
        positionSec:
          override?.positionSec ?? (musgaAudioRef.current?.currentTime || 0),
        loop: override?.loop ?? cur.loop,
        masterVolume: override?.masterVolume ?? cur.masterVolume,
        sentAt: Date.now(),
      };

      if (isOnline && onlineRoomRef.current && fbUserRef.current) {
        const room = onlineRoomRef.current;
        const fb = fbUserRef.current;
        const peerIds = Array.from(hostLinksRef.current.keys());
        if (peerIds.length === 0) return;
        const missingPeer = peerIds.some((pid) => !peerHasTrack(pid, track));
        if (missingPeer) {
          void sendOnlineBroadcastPacket({
            roomId: room.id,
            fromUid: fb.uid,
            fromSessionId: onlineSessionIdRef.current,
            lane: 'musga',
            msg: { type: 'musga:track_data', track },
          });
          peerIds.forEach((pid) => markTrackSentToPeer(pid, track));
        }
        void sendOnlineBroadcastPacket({
          roomId: room.id,
          fromUid: fb.uid,
          fromSessionId: onlineSessionIdRef.current,
          lane: 'musga',
          msg: { type: 'musga:sync_state', state },
        });
        return;
      }

      hostLinksRef.current.forEach((link, peerId) => {
        if (!peerHasTrack(peerId, track)) {
          link.send({ type: 'musga:track_data', track });
          markTrackSentToPeer(peerId, track);
        }
        link.send({ type: 'musga:sync_state', state });
      });
    },
    [markTrackSentToPeer, peerHasTrack]
  );
  broadcastMusgaStateRef.current = broadcastMusgaState;

  const sendMusgaInitialSyncToPeer = useCallback(
    (peerId: string, link: PeerLink) => {
      if (!isMusgaEnabledRef.current || !musgaSyncWithMesaRef.current) return;
      const cur = musgaHostStateRef.current;
      if (!cur.trackId) return;
      const track = musgaTracksRef.current.find((t) => t.id === cur.trackId);
      if (!track) return;

      if (!peerHasTrack(peerId, track)) {
        link.send({ type: 'musga:track_data', track });
        markTrackSentToPeer(peerId, track);
      }
      link.send({
        type: 'musga:sync_state',
        state: {
          trackId: track.id,
          trackMeta: stripTrackAudio(track),
          playing: cur.playing,
          positionSec: musgaAudioRef.current?.currentTime || 0,
          loop: cur.loop,
          masterVolume: cur.masterVolume,
          sentAt: Date.now(),
        },
      });
    },
    [markTrackSentToPeer, peerHasTrack]
  );

  const applyRemoteMusgaSync = useCallback(
    (state: MusgaSyncState, track: MusgaTrack) => {
      const elapsed = state.playing
        ? Math.max(0, (Date.now() - state.sentAt) / 1000)
        : 0;
      let targetSec = Math.max(0, state.positionSec + elapsed);
      if (state.loop && track.duration > 0 && targetSec >= track.duration) {
        targetSec = targetSec % track.duration;
      }
      applyMusgaTrackToElement(
        track.audioDataUrl,
        targetSec,
        state.loop,
        state.playing,
        state.masterVolume
      );
    },
    [applyMusgaTrackToElement]
  );

  const handleMusgaAddTracksToPlaylist = useCallback(
    async (playlistId: string, trackIds: string[]) => {
      const target = musgaPlaylistsRef.current.find((p) => p.id === playlistId);
      if (!target || trackIds.length === 0) return;
      const existing = new Set(target.trackIds);
      const addedIds = trackIds.filter((id) => !existing.has(id));
      if (addedIds.length === 0) {
        notify(`Estes áudios já estão em "${target.name}".`);
        return;
      }
      const updated: MusgaPlaylist = {
        ...target,
        trackIds: [...target.trackIds, ...addedIds],
        updatedAt: Date.now(),
      };
      const ok = await musgaPlaylistPut(updated);
      if (!ok) {
        notify('Não foi possível atualizar a playlist.');
        return;
      }
      setMusgaPlaylists((prev) => {
        const next = prev
          .map((p) => (p.id === updated.id ? updated : p))
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        musgaPlaylistsRef.current = next;
        return next;
      });
      notify(
        addedIds.length === 1
          ? `Áudio adicionado à playlist "${target.name}".`
          : `${addedIds.length} áudios adicionados à playlist "${target.name}".`
      );
    },
    [notify]
  );

  const handleMusgaRemoveTracksFromPlaylist = useCallback(
    async (playlistId: string, trackIds: string[]) => {
      const target = musgaPlaylistsRef.current.find((p) => p.id === playlistId);
      if (!target || trackIds.length === 0) return;
      const removeSet = new Set(trackIds);
      const nextTrackIds = target.trackIds.filter((id) => !removeSet.has(id));
      if (nextTrackIds.length === target.trackIds.length) return;
      const updated: MusgaPlaylist = {
        ...target,
        trackIds: nextTrackIds,
        updatedAt: Date.now(),
      };
      const ok = await musgaPlaylistPut(updated);
      if (!ok) {
        notify('Não foi possível atualizar a playlist.');
        return;
      }
      setMusgaPlaylists((prev) => {
        const next = prev.map((p) => (p.id === updated.id ? updated : p));
        musgaPlaylistsRef.current = next;
        return next;
      });
      notify(
        trackIds.length === 1
          ? `Áudio removido de "${target.name}".`
          : `${trackIds.length} áudios removidos de "${target.name}".`
      );
    },
    [notify]
  );

  const handleMusgaSavePlaylist = useCallback(
    async (payload: {
      id?: string;
      name: string;
      description: string;
      coverDataUrl?: string;
      trackIds: string[];
    }) => {
      const now = Date.now();
      const existing = payload.id
        ? musgaPlaylistsRef.current.find((p) => p.id === payload.id)
        : undefined;
      const playlist: MusgaPlaylist = existing
        ? {
            ...existing,
            name: payload.name,
            description: payload.description,
            coverDataUrl: payload.coverDataUrl,
            trackIds: payload.trackIds,
            updatedAt: now,
          }
        : {
            id: `mpl_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
            name: payload.name,
            description: payload.description,
            coverDataUrl: payload.coverDataUrl,
            trackIds: Array.from(new Set(payload.trackIds)),
            createdAt: now,
            updatedAt: now,
          };
      const ok = await musgaPlaylistPut(playlist);
      if (!ok) {
        notify('Não foi possível salvar a playlist.');
        return;
      }
      setMusgaPlaylists((prev) => {
        const next = existing
          ? prev.map((p) => (p.id === playlist.id ? playlist : p))
          : [playlist, ...prev];
        next.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        musgaPlaylistsRef.current = next;
        return next;
      });
      notify(
        existing
          ? `Playlist "${playlist.name}" atualizada.`
          : `Playlist "${playlist.name}" criada.`
      );
    },
    [notify]
  );

  const handleMusgaDeletePlaylist = useCallback(
    (playlist: MusgaPlaylist) => {
      setDialog({
        title: 'Excluir playlist',
        message: `Excluir a playlist "${playlist.name}"? Os arquivos de áudio continuarão salvos na sua biblioteca do Musga.`,
        confirmLabel: 'Excluir',
        danger: true,
        onConfirm: () => {
          void musgaPlaylistDelete(playlist.id).then((ok) => {
            if (!ok) {
              notify('Não foi possível excluir a playlist.');
              return;
            }
            setMusgaPlaylists((prev) => {
              const next = prev.filter((p) => p.id !== playlist.id);
              musgaPlaylistsRef.current = next;
              return next;
            });
            notify(`Playlist "${playlist.name}" excluída.`);
          });
        },
      });
    },
    [notify]
  );

  const handleMusgaAddFiles = useCallback(
    async (files: FileList | File[], targetPlaylistId?: string) => {
      const arr = Array.from(files);
      if (arr.length === 0) return;
      let added = 0;
      let firstError: string | null = null;
      const newTracks: MusgaTrack[] = [];
      for (const file of arr) {
        try {
          const track = await prepareTrackFromFile(file);
          const ok = await musgaDBPut(track);
          if (ok) {
            newTracks.push(track);
            added += 1;
          }
        } catch (err) {
          if (!firstError) {
            firstError =
              err instanceof Error ? err.message : 'Falha ao importar áudio.';
          }
        }
      }
      if (newTracks.length > 0) {
        setMusgaTracks((prev) => {
          const next = [...newTracks.reverse(), ...prev];
          musgaTracksRef.current = next;
          return next;
        });
        scheduleMusgaPreload();
        if (targetPlaylistId) {
          await handleMusgaAddTracksToPlaylist(
            targetPlaylistId,
            newTracks.map((t) => t.id)
          );
          if (firstError) notify(firstError);
          return;
        }
      }
      if (added > 0 && firstError) {
        notify(`${added} áudio(s) adicionados. ${firstError}`);
      } else if (added > 0) {
        notify(
          added === 1
            ? `Áudio "${newTracks[0].title}" adicionado.`
            : `${added} áudios adicionados à biblioteca.`
        );
      } else if (firstError) {
        notify(firstError);
      }
    },
    [handleMusgaAddTracksToPlaylist, notify, scheduleMusgaPreload]
  );

  const handleMusgaUpdateTrack = useCallback(
    async (updated: MusgaTrack) => {
      const ok = await musgaDBPut(updated);
      if (!ok) {
        notify('Não foi possível salvar as alterações do áudio.');
        return;
      }
      setMusgaTracks((prev) => {
        const next = prev.map((t) => (t.id === updated.id ? updated : t));
        musgaTracksRef.current = next;
        return next;
      });
      hostSentMusgaTracksRef.current.forEach((set) => set.delete(updated.id));
      hostPeerMusgaKnownRef.current.forEach((map) => map.delete(updated.id));
      if (musgaHostStateRef.current.trackId === updated.id) {
        broadcastMusgaState({ track: updated });
      }
      notify('Áudio atualizado.');
    },
    [broadcastMusgaState, notify]
  );

  const handleMusgaStop = useCallback(() => {
    const audio = musgaAudioRef.current;
    if (audio) {
      musgaProgrammaticOpUntilRef.current = Date.now() + 250;
      audio.pause();
      audio.removeAttribute('data-musga-src');
      audio.src = '';
    }
    setMusgaActiveTrackId(null);
    setMusgaIsPlaying(false);
    setMusgaCurrentTime(0);
    setMusgaDuration(0);
    musgaHostStateRef.current = { ...musgaHostStateRef.current, trackId: null, playing: false };
    broadcastMusgaState({ track: null, playing: false, positionSec: 0 });
  }, [broadcastMusgaState]);
  handleMusgaStopRef.current = handleMusgaStop;

  const handleMusgaDeleteTrack = useCallback(
    async (track: MusgaTrack) => {
      await musgaDBDelete(track.id);
      setMusgaTracks((prev) => {
        const next = prev.filter((t) => t.id !== track.id);
        musgaTracksRef.current = next;
        return next;
      });
      // Remove deleted track reference from any playlists
      const affected = musgaPlaylistsRef.current.filter((p) =>
        p.trackIds.includes(track.id)
      );
      if (affected.length > 0) {
        const updatedMap = new Map<string, MusgaPlaylist>();
        for (const pl of affected) {
          const nextPl: MusgaPlaylist = {
            ...pl,
            trackIds: pl.trackIds.filter((id) => id !== track.id),
          };
          updatedMap.set(pl.id, nextPl);
          await musgaPlaylistPut(nextPl);
        }
        setMusgaPlaylists((prev) => {
          const next = prev.map((p) => updatedMap.get(p.id) ?? p);
          musgaPlaylistsRef.current = next;
          return next;
        });
      }
      if (musgaHostStateRef.current.trackId === track.id) {
        handleMusgaStop();
      }
      notify(`"${track.title}" removido.`);
    },
    [handleMusgaStop, notify]
  );

  const handleMusgaPlayTrack = useCallback(
    (track: MusgaTrack) => {
      setMusgaActiveTrackId(track.id);
      setMusgaIsPlaying(true);
      setMusgaCurrentTime(0);
      setMusgaDuration(track.duration || 0);
      const nextLoop = musgaHostStateRef.current.loop;
      const nextMasterVol = musgaHostStateRef.current.masterVolume;
      musgaHostStateRef.current = {
        ...musgaHostStateRef.current,
        trackId: track.id,
        playing: true,
      };
      applyMusgaTrackToElement(track.audioDataUrl, 0, nextLoop, true, nextMasterVol);
      broadcastMusgaState({
        track,
        playing: true,
        positionSec: 0,
        loop: nextLoop,
        masterVolume: nextMasterVol,
      });
      scheduleMusgaPreload();
    },
    [applyMusgaTrackToElement, broadcastMusgaState, scheduleMusgaPreload]
  );

  const handleMusgaTogglePlay = useCallback(() => {
    const audio = musgaAudioRef.current;
    const trackId = musgaHostStateRef.current.trackId;
    if (!audio || !trackId) return;
    const track = musgaTracksRef.current.find((t) => t.id === trackId);
    if (!track) return;
    const nextPlaying = audio.paused;
    musgaProgrammaticOpUntilRef.current = Date.now() + 300;
    if (nextPlaying) {
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
    setMusgaIsPlaying(nextPlaying);
    musgaHostStateRef.current = { ...musgaHostStateRef.current, playing: nextPlaying };
    broadcastMusgaState({
      track,
      playing: nextPlaying,
      positionSec: audio.currentTime || 0,
    });
  }, [broadcastMusgaState]);
  handleMusgaTogglePlayRef.current = handleMusgaTogglePlay;

  const handleMusgaSeek = useCallback(
    (sec: number) => {
      const audio = musgaAudioRef.current;
      const trackId = musgaHostStateRef.current.trackId;
      if (!audio || !trackId) return;
      const clamped = Math.max(0, sec);
      audio.currentTime = clamped;
      setMusgaCurrentTime(clamped);
      const track = musgaTracksRef.current.find((t) => t.id === trackId) ?? null;
      broadcastMusgaState({
        track,
        playing: !audio.paused,
        positionSec: clamped,
      });
    },
    [broadcastMusgaState]
  );

  const handleMusgaToggleLoop = useCallback(() => {
    const nextLoop = !musgaHostStateRef.current.loop;
    setMusgaLoop(nextLoop);
    musgaHostStateRef.current = { ...musgaHostStateRef.current, loop: nextLoop };
    if (musgaAudioRef.current) {
      musgaAudioRef.current.loop = nextLoop;
    }
    if (musgaHostStateRef.current.trackId) {
      broadcastMusgaState({ loop: nextLoop });
    }
  }, [broadcastMusgaState]);

  const handleMusgaChangeMasterVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      setMusgaMasterVolume(clamped);
      musgaHostStateRef.current = {
        ...musgaHostStateRef.current,
        masterVolume: clamped,
      };
      if (musgaHostStateRef.current.trackId) {
        broadcastMusgaState({ masterVolume: clamped });
      }
    },
    [broadcastMusgaState]
  );

  const handleMusgaChangeLocalVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setMusgaPrefs((prev) => {
      const next: MusgaPrefs = {
        localVolume: clamped,
        muted: clamped === 0 ? true : false,
      };
      musgaPrefsRef.current = next;
      saveMusgaPrefs(next);
      return next;
    });
  }, []);

  const handleMusgaToggleMute = useCallback(() => {
    setMusgaPrefs((prev) => {
      const next: MusgaPrefs = { ...prev, muted: !prev.muted };
      musgaPrefsRef.current = next;
      saveMusgaPrefs(next);
      return next;
    });
  }, []);

  const handleMusgaStepTrack = useCallback(
    (dir: -1 | 1, scopeTrackIds?: string[]) => {
      let list: MusgaTrack[];
      if (scopeTrackIds && scopeTrackIds.length > 0) {
        const byId = new Map(musgaTracksRef.current.map((t) => [t.id, t]));
        list = scopeTrackIds
          .map((id) => byId.get(id))
          .filter((t): t is MusgaTrack => Boolean(t && t.kind === 'music'));
      } else {
        list = musgaTracksRef.current.filter((t) => t.kind === 'music');
      }
      if (list.length === 0) return;
      const curIdx = list.findIndex((t) => t.id === musgaHostStateRef.current.trackId);
      const nextIdx =
        curIdx === -1
          ? 0
          : (curIdx + dir + list.length) % list.length;
      handleMusgaPlayTrack(list[nextIdx]);
    },
    [handleMusgaPlayTrack]
  );

  const handleMusgaTriggerSfx = useCallback(
    (track: MusgaTrack) => {
      const masterVol = musgaHostStateRef.current.masterVolume;
      playMusgaSfxAudio(track, masterVol);
      if (
        mesaRoleRef.current === 'host' &&
        isMusgaEnabledRef.current &&
        musgaSyncWithMesaRef.current
      ) {
        if (
          mesaTransportRef.current === 'online' &&
          onlineRoomRef.current &&
          fbUserRef.current
        ) {
          const peerIds = Array.from(hostLinksRef.current.keys());
          if (peerIds.length === 0) return;
          const missingPeer = peerIds.some((pid) => !peerHasTrack(pid, track));
          void sendOnlineBroadcastPacket({
            roomId: onlineRoomRef.current.id,
            fromUid: fbUserRef.current.uid,
            fromSessionId: onlineSessionIdRef.current,
            lane: 'musga',
            msg: {
              type: 'musga:sfx',
              trackId: track.id,
              masterVolume: masterVol,
              track: missingPeer ? track : undefined,
            },
          });
          if (missingPeer) {
            peerIds.forEach((pid) => markTrackSentToPeer(pid, track));
          }
          return;
        }

        hostLinksRef.current.forEach((link, peerId) => {
          const alreadySent = peerHasTrack(peerId, track);
          link.send({
            type: 'musga:sfx',
            trackId: track.id,
            masterVolume: masterVol,
            track: alreadySent ? undefined : track,
          });
          markTrackSentToPeer(peerId, track);
        });
      }
    },
    [markTrackSentToPeer, peerHasTrack, playMusgaSfxAudio]
  );

  const handleMusgaUnlockAutoplay = useCallback(() => {
    const syncState = musgaRemoteSyncStateRef.current;
    const remoteTrack = musgaRemoteTrackRef.current;
    if (syncState && remoteTrack) {
      applyRemoteMusgaSync(syncState, remoteTrack);
    } else if (musgaAudioRef.current) {
      void musgaAudioRef.current
        .play()
        .then(() => setMusgaAutoplayBlocked(false))
        .catch(() => {});
    }
  }, [applyRemoteMusgaSync]);

  const stopOnlineSubscriptions = useCallback(() => {
    onlineUnsubsRef.current.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // ignore
      }
    });
    onlineUnsubsRef.current = [];
    onlineMemberUidByPeerRef.current.clear();
    onlineWelcomedPeersRef.current.clear();
  }, []);

  const handleLeaveMesa = useCallback(
    (opts?: { keepEjectionNotice?: boolean; preserveLocalHost?: boolean }) => {
    const activeOnlineRoom = onlineRoomRef.current;
    const activeRole = mesaRoleRef.current;
    const activeTransport = mesaTransportRef.current;
    const activeFbUid = fbUserRef.current?.uid;

    stopOnlineSubscriptions();
    if (activeTransport === 'local' && activeRole === 'host' && !opts?.preserveLocalHost) {
      clearSavedLocalHostSession();
      setSavedLocalHostSession(null);
    }
    if (activeTransport === 'online' && activeOnlineRoom) {
      // Record completed Online session locally for ethical calibration (offline-safe)
      const startedAt = onlineSessionStartedAtRef.current;
      onlineSessionStartedAtRef.current = null;
      if (startedAt && Date.now() - startedAt >= 60_000) {
        const curDoc = fbUserDocRef.current;
        const durationMin = Math.max(1, (Date.now() - startedAt) / 60_000);
        const playerCount = Math.max(
          1,
          onlineMembersRef.current.filter((m) => m.status === 'active').length ||
            activeOnlineRoom.memberCount ||
            1
        );
        const deltaPackets = Math.max(
          0,
          (curDoc?.packetsToday ?? 0) - onlineSessionStartPacketsRef.current
        );
        const deltaWrites = Math.max(
          0,
          (curDoc?.writesToday ?? 0) - onlineSessionStartWritesRef.current
        );
        const deltaReads = Math.max(
          0,
          (curDoc?.readsToday ?? 0) - onlineSessionStartReadsRef.current
        );
        const deltaBytes = Math.max(
          0,
          (curDoc?.mediaBytesToday ?? 0) - onlineSessionStartBytesRef.current
        );
        const calPrev = loadLocalCalibrationState();
        const { nextState, shouldUploadNow } = recordCompletedOnlineSession(calPrev, {
          durationMin,
          playerCount,
          packetsCount: deltaPackets,
          estimatedWrites: deltaWrites,
          estimatedReads: deltaReads,
          mediaBytes: deltaBytes,
        });
        if (shouldUploadNow && navigator.onLine) {
          void submitAnonymousCalibrationSummary({
            id: shouldUploadNow.id,
            durationMin: shouldUploadNow.durationMin,
            playerCount: shouldUploadNow.playerCount,
            packetsCount: shouldUploadNow.packetsCount,
            estimatedWrites: shouldUploadNow.estimatedWrites,
            estimatedReads: shouldUploadNow.estimatedReads,
            mediaBytes: shouldUploadNow.mediaBytes,
            mediaProfile: shouldUploadNow.mediaProfile,
          })
            .then(() => {
              const marked = {
                ...nextState,
                records: nextState.records.map((r) =>
                  r.id === shouldUploadNow.id ? { ...r, sentToCloud: true } : r
                ),
                pendingUpload: nextState.pendingUpload.filter(
                  (r) => r.id !== shouldUploadNow.id
                ),
              };
              saveLocalCalibrationState(marked);
            })
            .catch(() => {
              // Keeps record queued in pendingUpload for discreet retry when online
            });
        }
      }

      setActiveOnlineSessionPointer(null);
      if (activeRole === 'host') {
        setSavedOnlineSessions(markSavedOnlineSessionInactive(activeOnlineRoom.id));
        try {
          sessionStorage.removeItem(`yuki_host_feed_${activeOnlineRoom.id}`);
        } catch {
          // ignore
        }
        void closeOnlineRoom(activeOnlineRoom.id);
      } else if (activeRole === 'client' && activeFbUid && activeFbUid !== activeOnlineRoom.hostUid) {
        void leaveOnlineRoom(activeOnlineRoom.id, activeFbUid);
      }
    }
    setOnlineMembers([]);
    setOnlinePingMs(null);

    if (musgaPreloadTimerRef.current !== null) {
      window.clearTimeout(musgaPreloadTimerRef.current);
      musgaPreloadTimerRef.current = null;
    }
    hostLinksRef.current.forEach((link) => link.close());
    hostLinksRef.current.clear();
    hostSentMusgaTracksRef.current.clear();
    hostPeerMusgaKnownRef.current.clear();
    pendingLinkRef.current?.close();
    pendingLinkRef.current = null;
    clientLinkRef.current?.close();
    clientLinkRef.current = null;

    if (activeRole === 'client' && musgaRemoteSyncStateRef.current) {
      musgaAudioRef.current?.pause();
      setMusgaRemoteSyncState(null);
      setMusgaRemoteTrack(null);
      setMusgaAutoplayBlocked(false);
      setMusgaIsPlaying(false);
    }

    updateMesaMsgState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.kind === 'player' ? { ...a, peerId: undefined, online: false } : a
      ),
    }));

    localLanHostRef.current?.close();
    localLanHostRef.current = null;
    setLocalLanOpen(false);
    setOnlineRoom(null);
    setMesaTransport('local');
    setMesaRole('idle');
    setConnectedPlayers([]);
    setPendingInvite(null);
    setInspectingPeerId(null);
    setClientStatus('idle');
    setClientAnswerCode('');
    setMesaFeed([]);
    setMesaMsgActiveThreadKey(null);
    setMesaMsgActiveGroupId(null);
    setMesaMsgTargetAccountId(null);
    setClientWasConnected(false);
    setLastMesaOfferCode('');
    setClientMuted(false);
    clientMutedRef.current = false;
    if (!opts?.keepEjectionNotice) {
      setClientEjectionNotice(null);
    }
    setReconnectCooldownUntil(0);
    setReconnectCooldownSec(0);
    setReconnectAttempts(0);
  }, [stopOnlineSubscriptions, updateMesaMsgState]);

  const sendHostInitialSyncToPeer = useCallback(
    (peerId: string, link: PeerLink) => {
      link.send({
        type: 'host:welcome',
        hostName: userRef.current.username || 'Mestre',
        feed: mesaFeedRef.current,
      });
      if (masterChannelRef.current.length > 0) {
        link.send({
          type: 'mesa:channel_sync',
          hostName: userRef.current.username || 'Mestre',
          messages: masterChannelRef.current.map((m) =>
            m.imageDataUrl || m.audioDataUrl
              ? {
                  ...m,
                  imageDataUrl: m.imageDataUrl
                    ? resolveMediaForP2P(m.imageDataUrl)
                    : undefined,
                  audioDataUrl: m.audioDataUrl
                    ? resolveMediaForP2P(m.audioDataUrl)
                    : undefined,
                }
              : m
          ),
        });
      }
      if (metaGeneralRef.current.length > 0) {
        link.send({
          type: 'mesa:meta_general_sync',
          messages: metaGeneralRef.current.map((m) =>
            m.imageDataUrl || m.audioDataUrl
              ? {
                  ...m,
                  imageDataUrl: m.imageDataUrl
                    ? resolveMediaForP2P(m.imageDataUrl)
                    : undefined,
                  audioDataUrl: m.audioDataUrl
                    ? resolveMediaForP2P(m.audioDataUrl)
                    : undefined,
                }
              : m
          ),
        });
      }
      sendMusgaInitialSyncToPeer(peerId, link);
    },
    [sendMusgaInitialSyncToPeer]
  );

  const isPeerMuted = useCallback((peerId: string): boolean => {
    if (mesaTransportRef.current === 'online') {
      const senderUid = onlineMemberUidByPeerRef.current.get(peerId);
      if (senderUid) {
        const mem = onlineMembersRef.current.find((m) => m.uid === senderUid);
        if (mem?.muted) return true;
      }
    }
    const localPlayer = connectedPlayersRef.current.find((p) => p.peerId === peerId);
    return Boolean(localPlayer?.muted);
  }, []);

  const handleHostIncomingMessage = useCallback(
    (peerId: string, link: PeerLink, msg: P2PMessage) => {
      if (
        mesaTransportRef.current === 'online' &&
        msg.type !== 'hello' &&
        !onlineWelcomedPeersRef.current.has(peerId)
      ) {
        onlineWelcomedPeersRef.current.add(peerId);
        sendHostInitialSyncToPeer(peerId, link);
        if (!connectedPlayersRef.current.some((p) => p.peerId === peerId)) {
          link.send({
            type: 'host:request_resync',
            hostName: userRef.current.username || 'Mestre',
          });
        }
      }
      if (msg.type === 'hello') {
        const normChar = normalizeCharacter(msg.character);
        const senderUid =
          mesaTransportRef.current === 'online'
            ? onlineMemberUidByPeerRef.current.get(peerId)
            : undefined;
        const playerLabel = msg.playerName || 'Jogador';
        const onlineMuted = senderUid
          ? Boolean(onlineMembersRef.current.find((m) => m.uid === senderUid)?.muted)
          : false;
        setConnectedPlayers((prev) => {
          // Deduplicate reliably by stable uid (Online) OR disconnected same character/name (Local)
          const staleMatches = prev.filter((p) => {
            if (p.peerId === peerId) return false;
            const knownUid = p.uid || onlineMemberUidByPeerRef.current.get(p.peerId);
            if (senderUid && knownUid === senderUid) return true;
            if (
              !senderUid &&
              p.status !== 'connected' &&
              p.character.id === normChar.id &&
              p.playerName.trim().toLowerCase() === playerLabel.trim().toLowerCase()
            ) {
              return true;
            }
            return false;
          });
          const staleIds = new Set(staleMatches.map((p) => p.peerId));
          const existing =
            prev.find((p) => p.peerId === peerId) || staleMatches[0] || undefined;
          const mergedChar =
            !normChar.portraitImage && existing?.character.portraitImage
              ? { ...normChar, portraitImage: existing.character.portraitImage }
              : normChar;
          const nextPlayer: ConnectedPlayer = {
            peerId,
            uid: senderUid || existing?.uid,
            playerName: playerLabel,
            character: mergedChar,
            status: 'connected',
            muted: senderUid ? onlineMuted : Boolean(existing?.muted),
            lastSyncAt: Date.now(),
          };
          const filtered =
            staleIds.size > 0 ? prev.filter((p) => !staleIds.has(p.peerId)) : prev;
          return filtered.some((p) => p.peerId === peerId)
            ? filtered.map((p) => (p.peerId === peerId ? nextPlayer : p))
            : [...filtered, nextPlayer];
        });
        upsertMesaPlayerAccount(peerId, playerLabel, normChar);
        if (mesaTransportRef.current === 'online') {
          if (!onlineWelcomedPeersRef.current.has(peerId)) {
            onlineWelcomedPeersRef.current.add(peerId);
            sendHostInitialSyncToPeer(peerId, link);
            if (!msg.isResync) {
              appendFeedAsHost({
                id: uid(),
                timestamp: Date.now(),
                author: playerLabel,
                kind: 'system',
                text: `${normChar.name || 'Personagem'} entrou na Mesa online.`,
              });
              notify(`${playerLabel} conectou-se à Mesa online.`);
            }
          } else {
            sendHostInitialSyncToPeer(peerId, link);
          }
          scheduleMusgaPreload();
        } else {
          appendFeedAsHost({
            id: uid(),
            timestamp: Date.now(),
            author: playerLabel,
            kind: 'system',
            text: `${normChar.name || 'Personagem'} entrou na mesa.`,
          });
        }
      } else if (msg.type === 'player:sync_character') {
        const normChar = normalizeCharacter(msg.character);
        setConnectedPlayers((prev) =>
          prev.map((p) =>
            p.peerId === peerId
              ? {
                  ...p,
                  character:
                    !normChar.portraitImage && p.character.portraitImage
                      ? { ...normChar, portraitImage: p.character.portraitImage }
                      : normChar,
                  status: 'connected',
                  lastSyncAt: Date.now(),
                }
              : p
          )
        );
        upsertMesaPlayerAccount(peerId, normChar.player || 'Jogador', normChar);
      } else if (msg.type === 'mesa:roll') {
        appendFeedAsHost(msg.entry);
      } else if (msg.type === 'mesa:msg_send') {
        if (isPeerMuted(peerId)) {
          link.send({
            type: 'host:notice',
            text: 'Você está silenciado pelo Mestre e não pode enviar mensagens agora.',
          });
          return;
        }
        let senderAcc = mesaMsgStateRef.current.accounts.find(
          (a) => a.id === msg.fromAccountId && a.peerId === peerId
        );
        if (!senderAcc && msg.fromAccountId) {
          const candidate = mesaMsgStateRef.current.accounts.find(
            (a) => a.id === msg.fromAccountId && a.kind === 'player'
          );
          if (candidate && (!candidate.peerId || !hostLinksRef.current.has(candidate.peerId))) {
            senderAcc = { ...candidate, peerId, online: true };
            updateMesaMsgState((prev) => ({
              ...prev,
              accounts: prev.accounts.map((a) =>
                a.id === candidate.id ? { ...a, peerId, online: true } : a
              ),
            }));
          }
        }
        if (!senderAcc || !msg.toAccountId || msg.fromAccountId === msg.toAccountId) {
          link.send({
            type: 'host:notice',
            text: 'Não foi possível validar sua conta nesta conversa. Reconecte à Mesa e tente novamente.',
          });
          return;
        }
        const cleanText = typeof msg.text === 'string' ? msg.text.slice(0, 4000) : '';
        const cleanImg = isValidIncomingMsgImage(msg.imageDataUrl)
          ? msg.imageDataUrl
          : undefined;
        const cleanAudio = isValidIncomingMsgAudio(msg.audioDataUrl)
          ? msg.audioDataUrl
          : undefined;
        const cleanAudioDuration = cleanAudio
          ? sanitizeAudioDuration(msg.audioDuration)
          : undefined;
        if (!cleanText.trim() && !cleanImg && !cleanAudio) return;

        const threadKey = makeMesaThreadKey(msg.fromAccountId, msg.toAccountId);
        const targetAcc = mesaMsgStateRef.current.accounts.find(
          (a) => a.id === msg.toAccountId
        );
        const nowTs = msg.timestamp || Date.now();
        const newMsg: MesaMsgMessage = {
          id: msg.id || uid(),
          threadKey,
          fromAccountId: msg.fromAccountId,
          toAccountId: msg.toAccountId,
          senderKind: 'account',
          text: cleanText,
          imageDataUrl: cleanImg,
          audioDataUrl: cleanAudio,
          audioDuration: cleanAudioDuration,
          replyTo:
            msg.replyTo &&
            typeof msg.replyTo === 'object' &&
            typeof msg.replyTo.id === 'string'
              ? {
                  id: String(msg.replyTo.id),
                  senderName: String(msg.replyTo.senderName || 'Conta').slice(0, 80),
                  text: String(msg.replyTo.text || '').slice(0, 200),
                  hasImage: Boolean(msg.replyTo.hasImage),
                  isGif: Boolean(msg.replyTo.isGif),
                  hasAudio: Boolean(msg.replyTo.hasAudio),
                }
              : undefined,
          forwardedFrom:
            typeof msg.forwardedFrom === 'string' && msg.forwardedFrom.trim()
              ? msg.forwardedFrom.trim().slice(0, 80)
              : undefined,
          timestamp: nowTs,
        };

        let nextSnap = mesaMsgStateRef.current;
        updateMesaMsgState((prev) => {
          const existingThread = prev.threads.find((t) => t.key === threadKey);
          let threads: MesaMsgThread[];
          if (existingThread) {
            if (existingThread.messages.some((m) => m.id === newMsg.id)) {
              nextSnap = prev;
              return prev;
            }
            threads = prev.threads.map((t) =>
              t.key === threadKey
                ? {
                    ...t,
                    messages: [...t.messages, newMsg],
                    updatedAt: nowTs,
                  }
                : t
            );
          } else {
            const [a, b] =
              msg.fromAccountId < msg.toAccountId
                ? [msg.fromAccountId, msg.toAccountId]
                : [msg.toAccountId, msg.fromAccountId];
            threads = [
              {
                key: threadKey,
                accountA: a,
                accountB: b,
                messages: [newMsg],
                updatedAt: nowTs,
              },
              ...prev.threads,
            ];
          }
          nextSnap = { ...prev, threads };
          return nextSnap;
        });

        sendMesaMsgSyncAllConnected(nextSnap, [msg.fromAccountId, msg.toAccountId]);

        const viewingThread =
          msgViewRef.current === 'msg' &&
          mesaMsgActiveThreadKeyRef.current === threadKey;
        if (!viewingThread && msgNotifySettingRef.current) {
          const snippet = cleanText
            ? cleanText.slice(0, 42)
            : cleanAudio
            ? 'Enviou um áudio'
            : isGifDataUrl(cleanImg)
            ? 'Enviou um GIF'
            : 'Enviou uma imagem';
          notify(`MSG Mesa · ${senderAcc.name} → ${targetAcc?.name || 'Conta'}: ${snippet}`);
        }
      } else if (msg.type === 'mesa:group_send') {
        if (isPeerMuted(peerId)) {
          link.send({
            type: 'host:notice',
            text: 'Você está silenciado pelo Mestre e não pode enviar mensagens no grupo.',
          });
          return;
        }
        let senderAcc = mesaMsgStateRef.current.accounts.find(
          (a) => a.id === msg.fromAccountId && a.peerId === peerId
        );
        if (!senderAcc && msg.fromAccountId) {
          const candidate = mesaMsgStateRef.current.accounts.find(
            (a) => a.id === msg.fromAccountId && a.kind === 'player'
          );
          if (candidate && (!candidate.peerId || !hostLinksRef.current.has(candidate.peerId))) {
            senderAcc = { ...candidate, peerId, online: true };
            updateMesaMsgState((prev) => ({
              ...prev,
              accounts: prev.accounts.map((a) =>
                a.id === candidate.id ? { ...a, peerId, online: true } : a
              ),
            }));
          }
        }
        const targetGroup = (mesaMsgStateRef.current.groups || []).find(
          (g) => g.id === msg.groupId
        );
        if (
          !senderAcc ||
          !targetGroup ||
          !targetGroup.memberAccountIds.includes(msg.fromAccountId)
        ) {
          link.send({
            type: 'host:notice',
            text: 'Não foi possível enviar no grupo agora. Reconecte à Mesa e tente novamente.',
          });
          return;
        }
        const cleanText = typeof msg.text === 'string' ? msg.text.slice(0, 4000) : '';
        const cleanImg = isValidIncomingMsgImage(msg.imageDataUrl)
          ? msg.imageDataUrl
          : undefined;
        const cleanAudio = isValidIncomingMsgAudio(msg.audioDataUrl)
          ? msg.audioDataUrl
          : undefined;
        const cleanAudioDuration = cleanAudio
          ? sanitizeAudioDuration(msg.audioDuration)
          : undefined;
        if (!cleanText.trim() && !cleanImg && !cleanAudio) return;

        const nowTs = msg.timestamp || Date.now();
        const newGroupMsg: MesaMsgGroupMessage = {
          id: msg.id || uid(),
          groupId: targetGroup.id,
          senderAccountId: senderAcc.id,
          senderName: senderAcc.name,
          senderAvatar: pickAvatarForTransport(senderAcc.avatar),
          senderKind: 'account',
          text: cleanText,
          imageDataUrl: cleanImg,
          audioDataUrl: cleanAudio,
          audioDuration: cleanAudioDuration,
          replyTo:
            msg.replyTo &&
            typeof msg.replyTo === 'object' &&
            typeof msg.replyTo.id === 'string'
              ? {
                  id: String(msg.replyTo.id),
                  senderName: String(msg.replyTo.senderName || 'Conta').slice(0, 80),
                  text: String(msg.replyTo.text || '').slice(0, 200),
                  hasImage: Boolean(msg.replyTo.hasImage),
                  isGif: Boolean(msg.replyTo.isGif),
                  hasAudio: Boolean(msg.replyTo.hasAudio),
                }
              : undefined,
          forwardedFrom:
            typeof msg.forwardedFrom === 'string' && msg.forwardedFrom.trim()
              ? msg.forwardedFrom.trim().slice(0, 80)
              : undefined,
          timestamp: nowTs,
        };

        if (targetGroup.messages.some((m) => m.id === newGroupMsg.id)) {
          return;
        }
        const nextSnap: MesaMsgState = {
          ...mesaMsgStateRef.current,
          groups: (mesaMsgStateRef.current.groups || []).map((g) =>
            g.id === targetGroup.id
              ? {
                  ...g,
                  messages: [...g.messages, newGroupMsg].slice(-150),
                  updatedAt: nowTs,
                }
              : g
          ),
        };
        mesaMsgStateRef.current = nextSnap;
        saveMesaMsgState(nextSnap);
        setMesaMsgState(nextSnap);

        sendMesaGroupSyncAllConnected(nextSnap, targetGroup.memberAccountIds, targetGroup.id);
        const viewingGroup =
          msgViewRef.current === 'msg' && mesaMsgActiveGroupIdRef.current === targetGroup.id;
        if (!viewingGroup && msgNotifySettingRef.current) {
          const snippet = cleanText
            ? cleanText.slice(0, 42)
            : cleanAudio
            ? 'Enviou um áudio'
            : isGifDataUrl(cleanImg)
            ? 'Enviou um GIF'
            : 'Enviou uma imagem';
          notify(`Grupo · ${targetGroup.name} (${senderAcc.name}): ${snippet}`);
        }
      } else if (msg.type === 'mesa:msg_delete') {
        const senderAcc = mesaMsgStateRef.current.accounts.find(
          (a) => a.id === msg.fromAccountId && a.peerId === peerId
        );
        if (!senderAcc || !Array.isArray(msg.ids) || msg.ids.length === 0) {
          return;
        }
        const threadKey = makeMesaThreadKey(msg.fromAccountId, msg.toAccountId);
        const targetThread = mesaMsgStateRef.current.threads.find(
          (t) => t.key === threadKey
        );
        if (!targetThread) return;
        const idSet = new Set(msg.ids.filter((id): id is string => typeof id === 'string'));
        const now = Date.now();
        const removable = new Set(
          targetThread.messages
            .filter(
              (m) =>
                idSet.has(m.id) &&
                m.senderKind === 'account' &&
                m.fromAccountId === senderAcc.id &&
                now - m.timestamp <= DELETE_FOR_ALL_WINDOW_MS
            )
            .map((m) => m.id)
        );
        if (removable.size === 0) return;
        const current = mesaMsgStateRef.current;
        const nextSnap: MesaMsgState = {
          ...current,
          threads: current.threads.map((t) =>
            t.key === threadKey
              ? { ...t, messages: t.messages.filter((m) => !removable.has(m.id)) }
              : t
          ),
        };
        mesaMsgStateRef.current = nextSnap;
        saveMesaMsgState(nextSnap);
        setMesaMsgState(nextSnap);
        sendMesaMsgSyncAllConnected(nextSnap, [targetThread.accountA, targetThread.accountB]);
      } else if (msg.type === 'mesa:group_delete') {
        const senderAcc = mesaMsgStateRef.current.accounts.find(
          (a) => a.id === msg.fromAccountId && a.peerId === peerId
        );
        const targetGroup = (mesaMsgStateRef.current.groups || []).find(
          (g) => g.id === msg.groupId
        );
        if (
          !senderAcc ||
          !targetGroup ||
          !targetGroup.memberAccountIds.includes(senderAcc.id) ||
          !Array.isArray(msg.ids) ||
          msg.ids.length === 0
        ) {
          return;
        }
        const idSet = new Set(msg.ids.filter((id): id is string => typeof id === 'string'));
        const now = Date.now();
        const removable = new Set(
          targetGroup.messages
            .filter(
              (m) =>
                idSet.has(m.id) &&
                m.senderKind === 'account' &&
                m.senderAccountId === senderAcc.id &&
                now - m.timestamp <= DELETE_FOR_ALL_WINDOW_MS
            )
            .map((m) => m.id)
        );
        if (removable.size === 0) return;
        const current = mesaMsgStateRef.current;
        const nextSnap: MesaMsgState = {
          ...current,
          groups: (current.groups || []).map((g) =>
            g.id === targetGroup.id
              ? { ...g, messages: g.messages.filter((m) => !removable.has(m.id)) }
              : g
          ),
        };
        mesaMsgStateRef.current = nextSnap;
        saveMesaMsgState(nextSnap);
        setMesaMsgState(nextSnap);
        sendMesaGroupSyncAllConnected(
          nextSnap,
          targetGroup.memberAccountIds,
          targetGroup.id
        );
      } else if (msg.type === 'mesa:meta_general_post') {
        if (isPeerMuted(peerId)) {
          link.send({
            type: 'host:notice',
            text: 'Você está silenciado pelo Mestre e não pode enviar mensagens no Geral.',
          });
          return;
        }
        const rawMsg = msg.message;
        if (!rawMsg || typeof rawMsg.id !== 'string') return;
        const cleanText =
          typeof rawMsg.text === 'string' ? rawMsg.text.slice(0, 4000) : '';
        const cleanImg = isValidIncomingMsgImage(rawMsg.imageDataUrl)
          ? rawMsg.imageDataUrl
          : undefined;
        const cleanAudio = isValidIncomingMsgAudio(rawMsg.audioDataUrl)
          ? rawMsg.audioDataUrl
          : undefined;
        if (!cleanText.trim() && !cleanImg && !cleanAudio) return;
        if (metaGeneralRef.current.some((m) => m.id === rawMsg.id)) return;
        const peerAccount = mesaMsgStateRef.current.accounts.find(
          (a) => a.peerId === peerId
        );
        const safeAuthorName = String(
          rawMsg.authorName || peerAccount?.name || 'Jogador'
        )
          .trim()
          .slice(0, 60);
        const accepted: MasterChannelMessage = {
          id: rawMsg.id,
          authorName: safeAuthorName || 'Jogador',
          authorPeerId: peerId,
          authorIsHost: false,
          text: cleanText,
          imageDataUrl: cleanImg,
          audioDataUrl: cleanAudio,
          audioDuration: cleanAudio
            ? sanitizeAudioDuration(rawMsg.audioDuration)
            : undefined,
          replyTo: rawMsg.replyTo,
          forwardedFrom:
            typeof rawMsg.forwardedFrom === 'string' && rawMsg.forwardedFrom.trim()
              ? rawMsg.forwardedFrom.slice(0, 60)
              : undefined,
          timestamp: Number(rawMsg.timestamp) || Date.now(),
        };
        const nextMeta = [...metaGeneralRef.current, accepted].slice(-150);
        metaGeneralRef.current = nextMeta;
        saveMetaGeneral(nextMeta);
        setMetaGeneral(nextMeta);
        hostLinksRef.current.forEach((pLink) => {
          pLink.send({ type: 'mesa:meta_general_post', message: accepted });
        });
        const watchingGeneral =
          msgViewRef.current === 'msg' &&
          channelViewOpenRef.current &&
          channelViewRoomRef.current === 'general';
        if (!watchingGeneral) {
          setMetaGeneralUnread((c) => c + 1);
          if (msgNotifySettingRef.current) {
            const snippet = accepted.text
              ? accepted.text.slice(0, 48)
              : accepted.audioDataUrl
              ? 'Enviou um áudio'
              : isGifDataUrl(accepted.imageDataUrl)
              ? 'Enviou um GIF'
              : 'Enviou uma imagem';
            notify(`Meta · Geral (${accepted.authorName}): ${snippet}`);
          }
        }
      } else if (msg.type === 'mesa:meta_general_delete') {
        const reqIds = Array.isArray(msg.ids)
          ? msg.ids.filter((id): id is string => typeof id === 'string')
          : [];
        if (reqIds.length === 0) return;
        const reqSet = new Set(reqIds);
        const now = Date.now();
        const removable = new Set(
          metaGeneralRef.current
            .filter(
              (m) =>
                reqSet.has(m.id) &&
                m.authorPeerId === peerId &&
                !m.authorIsHost &&
                now - m.timestamp <= DELETE_FOR_ALL_WINDOW_MS
            )
            .map((m) => m.id)
        );
        if (removable.size === 0) return;
        const nextMeta = metaGeneralRef.current.filter((m) => !removable.has(m.id));
        metaGeneralRef.current = nextMeta;
        saveMetaGeneral(nextMeta);
        setMetaGeneral(nextMeta);
        const idsToRemove = Array.from(removable);
        hostLinksRef.current.forEach((pLink) => {
          pLink.send({ type: 'mesa:meta_general_delete', ids: idsToRemove });
        });
      } else if (msg.type === 'musga:cache_manifest') {
        if (Array.isArray(msg.tracks)) {
          let knownMap = hostPeerMusgaKnownRef.current.get(peerId);
          if (!knownMap) {
            knownMap = new Map();
            hostPeerMusgaKnownRef.current.set(peerId, knownMap);
          }
          msg.tracks.forEach((entry) => {
            if (entry && typeof entry.id === 'string') {
              knownMap!.set(entry.id, Number(entry.updatedAt) || 0);
            }
          });
          scheduleMusgaPreload();
        }
      } else if (msg.type === 'musga:request_track') {
        const track = musgaTracksRef.current.find((t) => t.id === msg.trackId);
        if (track) {
          link.send({ type: 'musga:track_data', track });
          markTrackSentToPeer(peerId, track);
        }
      }
    },
    [
      appendFeedAsHost,
      isPeerMuted,
      markTrackSentToPeer,
      notify,
      pickAvatarForTransport,
      scheduleMusgaPreload,
      sendHostInitialSyncToPeer,
      sendMesaGroupSyncAllConnected,
      sendMesaMsgSyncAllConnected,
      updateMesaMsgState,
      upsertMesaPlayerAccount,
    ]
  );

  const handleClientIncomingMessage = useCallback(
    (link: PeerLink, msg: P2PMessage) => {
      if (
        clientStatusRef.current === 'waiting_host' &&
        (msg.type === 'host:welcome' ||
          msg.type === 'host:request_resync' ||
          msg.type === 'host:update_character' ||
          msg.type === 'host:notice' ||
          msg.type === 'mesa:feed_sync' ||
          msg.type === 'mesa:msg_sync' ||
          msg.type === 'mesa:group_sync' ||
          msg.type === 'mesa:channel_sync' ||
          msg.type === 'mesa:channel_post' ||
          msg.type === 'mesa:meta_general_sync' ||
          msg.type === 'mesa:meta_general_post' ||
          msg.type === 'musga:sync_state')
      ) {
        setClientStatus('connected');
        setClientWasConnected(true);
      }
      if (msg.type === 'host:welcome') {
        const alreadyConnected = clientStatusRef.current === 'connected';
        setClientStatus('connected');
        setClientWasConnected(true);
        setRemoteHostName(msg.hostName || 'Mestre');
        setMesaFeed(msg.feed || []);
        if (!alreadyConnected) {
          notify(`Conectado à mesa de ${msg.hostName || 'Mestre'}.`);
        }
      } else if (msg.type === 'host:request_resync') {
        setRemoteHostName(msg.hostName || 'Mestre');
        const displayName =
          userRef.current.username || fbUserRef.current?.displayName || 'Jogador';
        const activeChar =
          charactersRef.current.find((c) => c.id === clientCharacterIdRef.current) ||
          charactersRef.current[0];
        if (activeChar) {
          link.send({
            type: 'hello',
            playerName: displayName,
            character: activeChar,
            isResync: true,
          });
        }
        const cachedManifest = [
          ...Array.from(musgaRemoteCacheRef.current.values()),
          ...musgaTracksRef.current,
        ]
          .slice(0, 60)
          .map((t) => ({ id: t.id, updatedAt: t.updatedAt || 0 }));
        if (cachedManifest.length > 0) {
          link.send({ type: 'musga:cache_manifest', tracks: cachedManifest });
        }
      } else if (msg.type === 'host:update_character') {
        const updated = normalizeCharacter(msg.character);
        updateCharacters((prev) => {
          const existing = prev.find((c) => c.id === updated.id);
          const merged =
            !updated.portraitImage && existing?.portraitImage
              ? { ...updated, portraitImage: existing.portraitImage }
              : updated;
          if (!draftDirtyRef.current) {
            setDraftCharacter((dPrev) => (dPrev && dPrev.id === updated.id ? merged : dPrev));
          }
          return existing
            ? prev.map((c) => (c.id === updated.id ? merged : c))
            : [...prev, merged];
        });
        if (msg.notice) notify(msg.notice);
      } else if (msg.type === 'host:notice') {
        if (msg.text) notify(msg.text);
      } else if (msg.type === 'host:moderation') {
        if (msg.action === 'mute') {
          setClientMuted(true);
          clientMutedRef.current = true;
          notify('O Mestre silenciou suas mensagens na Mesa.');
        } else if (msg.action === 'unmute') {
          setClientMuted(false);
          clientMutedRef.current = false;
          notify('O Mestre reativou suas mensagens na Mesa.');
        } else if (msg.action === 'kick' || msg.action === 'temp_ban') {
          const hName = remoteHostNameRef.current || 'Mestre';
          setClientEjectionNotice({
            action: msg.action,
            hostName: hName,
            message:
              msg.reason ||
              (msg.action === 'temp_ban'
                ? `O Mestre (${hName}) afastou você desta Mesa por 1 hora.`
                : `O Mestre (${hName}) expulsou você desta Mesa.`),
          });
          handleLeaveMesa({ keepEjectionNotice: true });
          setView('mesa');
        }
      } else if (msg.type === 'mesa:feed_sync') {
        setMesaFeed(msg.feed || []);
      } else if (msg.type === 'mesa:msg_sync') {
        syncClientMesaChats(msg.myAccountId, msg.accounts, msg.threads);
      } else if (msg.type === 'mesa:msg_thread_removed') {
        updateMsgChats((prev) =>
          prev.filter(
            (c) =>
              !(
                c.source === 'mesa' &&
                makeMesaThreadKey(c.mesaMyAccountId || '', c.mesaPeerAccountId || '') ===
                  msg.threadKey
              )
          )
        );
      } else if (msg.type === 'mesa:group_sync') {
        syncClientMesaGroups(msg.myAccountId, msg.accounts, msg.groups);
      } else if (msg.type === 'mesa:group_removed') {
        updateMsgChats((prev) =>
          prev.filter((c) => !(c.source === 'group' && c.mesaGroupId === msg.groupId))
        );
        setMsgActiveChatId((prev) =>
          prev && prev.endsWith(`::${msg.groupId}`) ? null : prev
        );
      } else if (msg.type === 'mesa:channel_sync') {
        if (msg.hostName) setRemoteHostName(msg.hostName);
        const incoming = Array.isArray(msg.messages)
          ? msg.messages.slice(-150).map((m) => {
              const cleanAudio = isValidIncomingMsgAudio(m.audioDataUrl)
                ? m.audioDataUrl
                : undefined;
              return {
                ...m,
                imageDataUrl: isValidIncomingMsgImage(m.imageDataUrl)
                  ? m.imageDataUrl
                  : undefined,
                audioDataUrl: cleanAudio,
                audioDuration: cleanAudio ? sanitizeAudioDuration(m.audioDuration) : undefined,
              };
            })
          : [];
        setMasterChannel(incoming);
        masterChannelRef.current = incoming;
        saveMasterChannel(incoming);
      } else if (msg.type === 'mesa:channel_post') {
        if (msg.hostName) setRemoteHostName(msg.hostName);
        const rawMsg = msg.message;
        if (!rawMsg || typeof rawMsg.id !== 'string') return;
        const cleanAudio = isValidIncomingMsgAudio(rawMsg.audioDataUrl)
          ? rawMsg.audioDataUrl
          : undefined;
        const incomingMsg: MasterChannelMessage = {
          ...rawMsg,
          imageDataUrl: isValidIncomingMsgImage(rawMsg.imageDataUrl)
            ? rawMsg.imageDataUrl
            : undefined,
          audioDataUrl: cleanAudio,
          audioDuration: cleanAudio ? sanitizeAudioDuration(rawMsg.audioDuration) : undefined,
        };
        if (
          !incomingMsg.text?.trim() &&
          !incomingMsg.imageDataUrl &&
          !incomingMsg.audioDataUrl
        ) {
          return;
        }
        if (masterChannelRef.current.some((m) => m.id === incomingMsg.id)) {
          return;
        }
        const nextChannel = [...masterChannelRef.current, incomingMsg].slice(-150);
        masterChannelRef.current = nextChannel;
        saveMasterChannel(nextChannel);
        setMasterChannel(nextChannel);
        const watchingChannel =
          msgViewRef.current === 'msg' &&
          channelViewOpenRef.current &&
          channelViewRoomRef.current === 'master';
        if (!watchingChannel) {
          setChannelUnread((c) => c + 1);
          if (msgNotifySettingRef.current) {
            const snippet = incomingMsg.text
              ? incomingMsg.text.slice(0, 48)
              : incomingMsg.audioDataUrl
              ? 'Enviou um áudio'
              : isGifDataUrl(incomingMsg.imageDataUrl)
              ? 'Enviou um GIF'
              : 'Enviou uma imagem';
            notify(`Meta · Mestre: ${snippet}`);
          }
        }
      } else if (msg.type === 'mesa:channel_delete') {
        const idSet = new Set(
          Array.isArray(msg.ids)
            ? msg.ids.filter((id): id is string => typeof id === 'string')
            : []
        );
        if (idSet.size === 0) return;
        const nextChannel = masterChannelRef.current.filter((m) => !idSet.has(m.id));
        masterChannelRef.current = nextChannel;
        saveMasterChannel(nextChannel);
        setMasterChannel(nextChannel);
      } else if (msg.type === 'mesa:channel_clear') {
        setMasterChannel([]);
        masterChannelRef.current = [];
        saveMasterChannel([]);
        setChannelUnread(0);
      } else if (msg.type === 'mesa:meta_general_sync') {
        const localSelfIds = new Set(
          metaGeneralRef.current
            .filter((m) => m.authorPeerId === 'self')
            .map((m) => m.id)
        );
        const incoming = Array.isArray(msg.messages)
          ? msg.messages.slice(-150).map((m) => {
              const cleanAudio = isValidIncomingMsgAudio(m.audioDataUrl)
                ? m.audioDataUrl
                : undefined;
              return {
                ...m,
                authorPeerId: localSelfIds.has(m.id) ? 'self' : m.authorPeerId,
                imageDataUrl: isValidIncomingMsgImage(m.imageDataUrl)
                  ? m.imageDataUrl
                  : undefined,
                audioDataUrl: cleanAudio,
                audioDuration: cleanAudio
                  ? sanitizeAudioDuration(m.audioDuration)
                  : undefined,
              };
            })
          : [];
        setMetaGeneral(incoming);
        metaGeneralRef.current = incoming;
        saveMetaGeneral(incoming);
      } else if (msg.type === 'mesa:meta_general_post') {
        const rawMsg = msg.message;
        if (!rawMsg || typeof rawMsg.id !== 'string') return;
        if (metaGeneralRef.current.some((m) => m.id === rawMsg.id)) return;
        const cleanAudio = isValidIncomingMsgAudio(rawMsg.audioDataUrl)
          ? rawMsg.audioDataUrl
          : undefined;
        const incomingMsg: MasterChannelMessage = {
          ...rawMsg,
          imageDataUrl: isValidIncomingMsgImage(rawMsg.imageDataUrl)
            ? rawMsg.imageDataUrl
            : undefined,
          audioDataUrl: cleanAudio,
          audioDuration: cleanAudio
            ? sanitizeAudioDuration(rawMsg.audioDuration)
            : undefined,
        };
        const nextMeta = [...metaGeneralRef.current, incomingMsg].slice(-150);
        metaGeneralRef.current = nextMeta;
        saveMetaGeneral(nextMeta);
        setMetaGeneral(nextMeta);
        const watchingGeneral =
          msgViewRef.current === 'msg' &&
          channelViewOpenRef.current &&
          channelViewRoomRef.current === 'general';
        if (!watchingGeneral) {
          setMetaGeneralUnread((c) => c + 1);
          if (msgNotifySettingRef.current) {
            const snippet = incomingMsg.text
              ? incomingMsg.text.slice(0, 48)
              : incomingMsg.audioDataUrl
              ? 'Enviou um áudio'
              : isGifDataUrl(incomingMsg.imageDataUrl)
              ? 'Enviou um GIF'
              : 'Enviou uma imagem';
            notify(`Meta · Geral (${incomingMsg.authorName}): ${snippet}`);
          }
        }
      } else if (msg.type === 'mesa:meta_general_delete') {
        const idSet = new Set(
          Array.isArray(msg.ids)
            ? msg.ids.filter((id): id is string => typeof id === 'string')
            : []
        );
        if (idSet.size === 0) return;
        const nextMeta = metaGeneralRef.current.filter((m) => !idSet.has(m.id));
        metaGeneralRef.current = nextMeta;
        saveMetaGeneral(nextMeta);
        setMetaGeneral(nextMeta);
      } else if (msg.type === 'mesa:meta_general_clear') {
        setMetaGeneral([]);
        metaGeneralRef.current = [];
        saveMetaGeneral([]);
        setMetaGeneralUnread(0);
      } else if (msg.type === 'musga:track_data') {
        if (!isValidIncomingMusgaTrack(msg.track)) return;
        const norm = normalizeIncomingMusgaTrack(msg.track);
        musgaRemoteCacheRef.current.set(norm.id, norm);
        void musgaRemoteCachePut(norm);
        if (
          musgaRemoteSyncStateRef.current?.trackId === norm.id &&
          isMusgaEnabledRef.current &&
          musgaSyncWithMesaRef.current
        ) {
          setMusgaRemoteTrack(norm);
          musgaRemoteTrackRef.current = norm;
          applyRemoteMusgaSync(musgaRemoteSyncStateRef.current, norm);
        }
      } else if (msg.type === 'musga:sync_state') {
        if (!isMusgaEnabledRef.current || !musgaSyncWithMesaRef.current) return;
        const prevTrackId = musgaRemoteSyncStateRef.current?.trackId;
        musgaRemoteSyncStateRef.current = msg.state;
        setMusgaRemoteSyncState(msg.state);
        if (!msg.state.trackId) {
          musgaAudioRef.current?.pause();
          setMusgaRemoteTrack(null);
          setMusgaIsPlaying(false);
          return;
        }
        const cached =
          musgaRemoteCacheRef.current.get(msg.state.trackId) ||
          musgaTracksRef.current.find((t) => t.id === msg.state.trackId);
        if (cached) {
          setMusgaRemoteTrack(cached);
          musgaRemoteTrackRef.current = cached;
          applyRemoteMusgaSync(msg.state, cached);
        } else {
          setMusgaRemoteTrack(null);
          musgaRemoteTrackRef.current = null;
          link.send({ type: 'musga:request_track', trackId: msg.state.trackId });
        }
        if (
          msg.state.playing &&
          msg.state.trackId !== prevTrackId &&
          musgaNotifyTrackRef.current &&
          msgViewRef.current !== 'musga'
        ) {
          notify(`Musga · Tocando: ${msg.state.trackMeta?.title || 'Nova trilha'}`);
        }
      } else if (msg.type === 'musga:sfx') {
        if (!isMusgaEnabledRef.current || !musgaSyncWithMesaRef.current) return;
        let sfxTrack: MusgaTrack | undefined;
        if (msg.track && isValidIncomingMusgaTrack(msg.track)) {
          sfxTrack = normalizeIncomingMusgaTrack(msg.track);
          musgaRemoteCacheRef.current.set(sfxTrack.id, sfxTrack);
          void musgaRemoteCachePut(sfxTrack);
        } else {
          sfxTrack =
            musgaRemoteCacheRef.current.get(msg.trackId) ||
            musgaTracksRef.current.find((t) => t.id === msg.trackId);
        }
        if (sfxTrack) {
          playMusgaSfxAudio(sfxTrack, Number(msg.masterVolume) || 1);
        }
      } else if (msg.type === 'musga:stop') {
        musgaRemoteSyncStateRef.current = null;
        setMusgaRemoteSyncState(null);
        setMusgaRemoteTrack(null);
        musgaRemoteTrackRef.current = null;
        setMusgaAutoplayBlocked(false);
        if (musgaAudioRef.current) {
          musgaAudioRef.current.pause();
          musgaAudioRef.current.removeAttribute('data-musga-src');
          musgaAudioRef.current.src = '';
        }
        setMusgaIsPlaying(false);
        setMusgaCurrentTime(0);
        setMusgaDuration(0);
      }
    },
    [
      applyRemoteMusgaSync,
      notify,
      playMusgaSfxAudio,
      syncClientMesaChats,
      syncClientMesaGroups,
      updateCharacters,
      updateMsgChats,
    ]
  );

  const handleCancelOnlineAction = useCallback(() => {
    if (onlineActionAbortRef.current) {
      onlineActionAbortRef.current.abort();
      onlineActionAbortRef.current = null;
    }
    setOnlineActionBusy(false);
    setClientStatus('idle');
    setMesaRole('idle');
    setMesaTransport('local');
    setOnlineRoom(null);
    notify('Operação online cancelada.');
  }, [notify]);

  const mountOnlineHostSession = useCallback(
    (
      room: OnlineRoomDoc,
      currentFbUser: NonNullable<typeof fbUser>,
      opts?: { resumed?: boolean }
    ) => {
      const mySessionId = createOnlineSessionId();
      onlineSessionIdRef.current = mySessionId;
      onlineSessionStartedAtRef.current = Date.now();
      onlineSessionStartPacketsRef.current = fbUserDocRef.current?.packetsToday ?? 0;
      onlineSessionStartWritesRef.current = fbUserDocRef.current?.writesToday ?? 0;
      onlineSessionStartReadsRef.current = fbUserDocRef.current?.readsToday ?? 0;
      onlineSessionStartBytesRef.current = fbUserDocRef.current?.mediaBytesToday ?? 0;

      let restoredFeed: MesaFeedEntry[] = [];
      if (opts?.resumed) {
        try {
          const rawFeed = sessionStorage.getItem(`yuki_host_feed_${room.id}`);
          if (rawFeed) {
            const parsed = JSON.parse(rawFeed);
            if (Array.isArray(parsed)) restoredFeed = parsed.slice(0, 40);
          }
        } catch {
          // ignore
        }
      }

      setOnlineRoom(room);
      setMesaTransport('online');
      setMesaRole('host');
      setClientStatus('idle');
      setMesaFeed(restoredFeed);
      setConnectedPlayers([]);
      setSavedOnlineSessions(
        upsertSavedOnlineSession({
          roomId: room.id,
          roomName: room.name,
          hostUid: room.hostUid,
          hostDisplayName: room.hostDisplayName,
          campaignLabel: room.campaignLabel,
          visibility: room.visibility,
          maxMembers: room.maxMembers,
          mode: room.mode,
          lastOpenedAt: Date.now(),
          wasActive: true,
        })
      );
      setActiveOnlineSessionPointer({
        roomId: room.id,
        role: 'host',
        roomName: room.name,
      });

      const mountedAtMs = Date.now();
      const unsubRoom = subscribeOnlineRoomMeta({
        roomId: room.id,
        onRoom: (latest) => {
          if (!latest) {
            notify('Esta Mesa online não está mais disponível.');
            handleLeaveMesa();
            return;
          }
          if (!latest.active) {
            if (Date.now() - mountedAtMs > 4000) {
              notify('Esta Mesa online foi encerrada.');
              handleLeaveMesa();
            }
            return;
          }
          setOnlineRoom(latest);
        },
      });

      const unsubMembers = subscribeOnlineMembers({
        roomId: room.id,
        onMembers: (members) => {
          setOnlineMembers(members);
          const activeCount = Math.max(
            1,
            members.filter((m) => m.status === 'active').length
          );
          void updateOnlineRoomMemberCount(room.id, activeCount, room.maxMembers);
          const activeUids = new Set(
            members.filter((m) => m.status === 'active').map((m) => m.uid)
          );
          const mutedByUid = new Map<string, boolean>();
          members.forEach((m) => {
            mutedByUid.set(m.uid, Boolean(m.muted));
          });
          const removedPeerIds: string[] = [];
          onlineMemberUidByPeerRef.current.forEach((uidVal, pId) => {
            if (!activeUids.has(uidVal)) {
              removedPeerIds.push(pId);
              hostLinksRef.current.get(pId)?.close();
              hostLinksRef.current.delete(pId);
              hostSentMusgaTracksRef.current.delete(pId);
              onlineWelcomedPeersRef.current.delete(pId);
              onlineMemberUidByPeerRef.current.delete(pId);
            }
          });
          const removedSet = new Set(removedPeerIds);
          setConnectedPlayers((prev) =>
            prev
              .filter((p) => {
                if (removedSet.has(p.peerId)) return false;
                if (p.uid && !activeUids.has(p.uid)) return false;
                return true;
              })
              .map((p) => {
                const uidVal = p.uid || onlineMemberUidByPeerRef.current.get(p.peerId);
                if (!uidVal || !mutedByUid.has(uidVal)) return p;
                const nextMuted = Boolean(mutedByUid.get(uidVal));
                return p.muted === nextMuted ? p : { ...p, muted: nextMuted };
              })
          );
          if (removedPeerIds.length > 0) {
            updateMesaMsgState((prev) => ({
              ...prev,
              accounts: prev.accounts.map((a) =>
                a.peerId && removedSet.has(a.peerId)
                  ? { ...a, peerId: undefined, online: false }
                  : a
              ),
            }));
          }
        },
        onError: (reason) => notify(reason),
      });

      const unsubPackets = subscribeOnlinePackets({
        roomId: room.id,
        myUid: currentFbUser.uid,
        mySessionId,
        onPacket: (senderUid, senderSessionId, msg) => {
          const peerId = senderSessionId || senderUid;
          onlineMemberUidByPeerRef.current.set(peerId, senderUid);
          let link = hostLinksRef.current.get(peerId);
          if (!link) {
            link = createOnlinePeerLink({
              roomId: room.id,
              myUid: currentFbUser.uid,
              targetUid: senderUid,
              mySessionId,
              targetSessionId: senderSessionId,
              linkId: peerId,
              onError: (reason) => notify(reason),
            });
            hostLinksRef.current.set(peerId, link);
          }
          handleHostIncomingMessage(peerId, link, msg);
        },
        onError: (reason) => notify(reason),
      });

      onlineUnsubsRef.current = [unsubRoom, unsubMembers, unsubPackets];

      if (opts?.resumed) {
        const hostDisplay = userRef.current.username || room.hostDisplayName || 'Mestre';
        void sendOnlineBroadcastPacket({
          roomId: room.id,
          fromUid: currentFbUser.uid,
          fromSessionId: mySessionId,
          msg: { type: 'host:request_resync', hostName: hostDisplay },
          lane: 'control',
        });
      }
    },
    [handleHostIncomingMessage, handleLeaveMesa, notify]
  );

  const handleStartOnlineHost = useCallback(
    async (opts?: {
      roomName?: string;
      maxMembers?: number;
      visibility?: 'public' | 'private';
      mode?: 'economy' | 'max';
      campaignLabel?: string;
    }) => {
      const currentFbUser = fbUserRef.current;
      if (!currentFbUser || !fbApproved) {
        notify('Entre com uma conta aprovada na Ponte Online para abrir uma Mesa na nuvem.');
        return;
      }
      if (onlineActionBusy) return;
      resetQuotaExhaustedFlag();
      const abort = new AbortController();
      onlineActionAbortRef.current = abort;
      setOnlineActionBusy(true);
      stopOnlineSubscriptions();
      hostLinksRef.current.forEach((l) => l.close());
      hostLinksRef.current.clear();
      hostSentMusgaTracksRef.current.clear();
      hostPeerMusgaKnownRef.current.clear();

      try {
        const hostDisplay = userRef.current.username || currentFbUser.displayName || 'Mestre';
        const room = await createOnlineRoom({
          hostUid: currentFbUser.uid,
          displayName: hostDisplay,
          roomName: opts?.roomName,
          maxMembers: opts?.maxMembers,
          visibility: opts?.visibility,
          mode: opts?.mode,
          campaignLabel: opts?.campaignLabel,
          signal: abort.signal,
        });
        mountOnlineHostSession(room, currentFbUser, { resumed: false });
        notify(`Mesa online ${room.id} criada.`);
      } catch (err) {
        if (!abort.signal.aborted) {
          notify(formatFriendlyFirebaseError(err));
        }
      } finally {
        if (onlineActionAbortRef.current === abort) {
          onlineActionAbortRef.current = null;
        }
        setOnlineActionBusy(false);
      }
    },
    [
      fbApproved,
      mountOnlineHostSession,
      notify,
      onlineActionBusy,
      stopOnlineSubscriptions,
    ]
  );

  const handleResumeOnlineHost = useCallback(
    async (
      roomId: string,
      opts?: { auto?: boolean; reopenIfClosed?: boolean }
    ) => {
      const currentFbUser = fbUserRef.current;
      if (!currentFbUser || !fbApproved) {
        if (!opts?.auto) {
          throw new Error(
            'Entre com uma conta aprovada na Ponte Online para retomar a Mesa.'
          );
        }
        return;
      }
      if (onlineActionBusy) return;
      resetQuotaExhaustedFlag();
      const abort = new AbortController();
      onlineActionAbortRef.current = abort;
      setOnlineActionBusy(true);
      stopOnlineSubscriptions();
      clientLinkRef.current?.close();
      clientLinkRef.current = null;
      hostLinksRef.current.forEach((l) => l.close());
      hostLinksRef.current.clear();
      hostSentMusgaTracksRef.current.clear();
      hostPeerMusgaKnownRef.current.clear();

      try {
        const hostDisplay = userRef.current.username || currentFbUser.displayName || 'Mestre';
        const room = await rejoinOnlineRoomAsHost({
          roomId,
          hostUid: currentFbUser.uid,
          displayName: hostDisplay,
          reopenIfClosed: opts?.reopenIfClosed ?? !opts?.auto,
          canUseMaxMode: fbIsAdmin || fbHasActivePass,
          signal: abort.signal,
        });
        mountOnlineHostSession(room, currentFbUser, { resumed: true });
        notify(`Mesa online ${room.id} retomada como Mestre.`);
      } catch (err) {
        if (opts?.auto) {
          setActiveOnlineSessionPointer(null);
          setSavedOnlineSessions(markSavedOnlineSessionInactive(roomId));
        } else if (!abort.signal.aborted) {
          throw new Error(formatFriendlyFirebaseError(err));
        }
      } finally {
        if (onlineActionAbortRef.current === abort) {
          onlineActionAbortRef.current = null;
        }
        setOnlineActionBusy(false);
      }
    },
    [
      fbApproved,
      fbHasActivePass,
      fbIsAdmin,
      mountOnlineHostSession,
      notify,
      onlineActionBusy,
      stopOnlineSubscriptions,
    ]
  );

  const handleToggleRoomLock = useCallback(
    async (locked: boolean) => {
      const room = onlineRoomRef.current;
      if (!room) return;
      try {
        await updateOnlineRoomSettings(room.id, { locked });
        setOnlineRoom((prev) => (prev ? { ...prev, locked } : prev));
        notify(locked ? 'Novas entradas trancadas na Mesa.' : 'Entradas liberadas novamente.');
      } catch (err) {
        notify(formatFriendlyFirebaseError(err));
      }
    },
    [notify]
  );

  const handleRenewInviteExpiry = useCallback(async () => {
    const room = onlineRoomRef.current;
    if (!room) return;
    try {
      const nextExp = await renewOnlineRoomInviteExpiry(room.id, 120);
      setOnlineRoom((prev) => (prev ? { ...prev, inviteExpiresAt: nextExp } : prev));
      notify('Validade do código/QR renovada por mais 2 horas.');
    } catch (err) {
      notify(formatFriendlyFirebaseError(err));
    }
  }, [notify]);

  const handleModerateMember = useCallback(
    async (
      targetUid: string,
      action: 'mute' | 'unmute' | 'kick' | 'temp_ban' | 'restore'
    ) => {
      const room = onlineRoomRef.current;
      if (!room) return;
      try {
        if (action === 'kick' || action === 'temp_ban' || action === 'mute' || action === 'unmute') {
          const targetPeerIds: string[] = [];
          onlineMemberUidByPeerRef.current.forEach((uidVal, pId) => {
            if (uidVal === targetUid) targetPeerIds.push(pId);
          });
          for (const pId of targetPeerIds) {
            hostLinksRef.current.get(pId)?.send({
              type: 'host:moderation',
              action,
            });
          }
        }
        await setOnlineMemberModeration(room.id, targetUid, action);
        if (action === 'mute' || action === 'unmute') {
          const isMuted = action === 'mute';
          setConnectedPlayers((prev) =>
            prev.map((p) => {
              const uidVal = p.uid || onlineMemberUidByPeerRef.current.get(p.peerId);
              return uidVal === targetUid ? { ...p, muted: isMuted } : p;
            })
          );
        }
        if (action === 'kick' || action === 'temp_ban') {
          const removedSet = new Set<string>();
          onlineMemberUidByPeerRef.current.forEach((uidVal, pId) => {
            if (uidVal === targetUid) {
              removedSet.add(pId);
              hostLinksRef.current.get(pId)?.close();
              hostLinksRef.current.delete(pId);
              hostSentMusgaTracksRef.current.delete(pId);
              onlineWelcomedPeersRef.current.delete(pId);
              onlineMemberUidByPeerRef.current.delete(pId);
            }
          });
          setConnectedPlayers((prev) =>
            prev.filter((p) => !removedSet.has(p.peerId) && p.uid !== targetUid)
          );
          if (removedSet.size > 0) {
            updateMesaMsgState((prev) => ({
              ...prev,
              accounts: prev.accounts.map((a) =>
                a.peerId && removedSet.has(a.peerId)
                  ? { ...a, peerId: undefined, online: false }
                  : a
              ),
            }));
          }
        }
        const label =
          action === 'mute'
            ? 'Jogador silenciado (mensagens bloqueadas).'
            : action === 'unmute'
            ? 'Jogador reativado.'
            : action === 'temp_ban'
            ? 'Jogador afastado por 1 hora pelo Mestre.'
            : action === 'restore'
            ? 'Jogador liberado para retornar.'
            : 'Jogador expulso da Mesa.';
        notify(label);
      } catch (err) {
        notify(formatFriendlyFirebaseError(err));
      }
    },
    [notify, updateMesaMsgState]
  );

  const handleLocalToggleMute = useCallback(
    (peerId: string) => {
      const target = connectedPlayersRef.current.find((p) => p.peerId === peerId);
      if (!target) return;
      const nextMuted = !target.muted;
      setConnectedPlayers((prev) =>
        prev.map((p) => (p.peerId === peerId ? { ...p, muted: nextMuted } : p))
      );
      hostLinksRef.current.get(peerId)?.send({
        type: 'host:moderation',
        action: nextMuted ? 'mute' : 'unmute',
      });
      notify(
        nextMuted
          ? `${target.playerName} silenciado (mensagens bloqueadas).`
          : `${target.playerName} reativado.`
      );
    },
    [notify]
  );

  const handleRemoveSavedOnlineSession = useCallback((roomId: string) => {
    setSavedOnlineSessions(removeSavedOnlineSession(roomId));
  }, []);

  const handleJoinOnlineRoom = useCallback(
    async (rawCode: string) => {
      const currentFbUser = fbUserRef.current;
      if (!currentFbUser || !fbApproved) {
        throw new Error(
          'Entre com uma conta aprovada na Ponte Online para entrar em uma Mesa.'
        );
      }
      if (onlineActionBusy) return;
      resetQuotaExhaustedFlag();
      const abort = new AbortController();
      onlineActionAbortRef.current = abort;
      setOnlineActionBusy(true);
      stopOnlineSubscriptions();
      clientLinkRef.current?.close();
      hostLinksRef.current.forEach((l) => l.close());
      hostLinksRef.current.clear();

      try {
        // If this user IS the host/creator of the room, always reconnect as Host (Mestre), never as a waiting client
        const existingRoom = await getOnlineRoomMeta(rawCode, abort.signal);
        if (existingRoom && existingRoom.hostUid === currentFbUser.uid) {
          const hostDisplay = userRef.current.username || currentFbUser.displayName || 'Mestre';
          const resumedRoom = await rejoinOnlineRoomAsHost({
            roomId: existingRoom.id,
            hostUid: currentFbUser.uid,
            displayName: hostDisplay,
            reopenIfClosed: true,
            canUseMaxMode: fbIsAdmin || fbHasActivePass,
            signal: abort.signal,
          });
          mountOnlineHostSession(resumedRoom, currentFbUser, { resumed: true });
          notify(`Mesa online ${resumedRoom.id} reconectada como Mestre.`);
          return;
        }

        const charId =
          clientCharacterIdRef.current || charactersRef.current[0]?.id || null;
        const charToShare =
          charactersRef.current.find((c) => c.id === charId) || newCharacter();
        if (!charId && charactersRef.current.length === 0) {
          updateCharacters((prev) => [...prev, charToShare]);
          setClientCharacterId(charToShare.id);
        }

        setMesaTransport('online');
        setMesaRole('client');
        setMesaFeed([]);
        setClientStatus('generating');
        setClientAnswerCode('');

        const displayName = userRef.current.username || currentFbUser.displayName || 'Jogador';
        const room = await joinOnlineRoom({
          rawCode,
          uid: currentFbUser.uid,
          displayName,
          characterName: charToShare.name || 'Personagem',
          signal: abort.signal,
        });

        const mySessionId = createOnlineSessionId();
        onlineSessionIdRef.current = mySessionId;
        onlineSessionStartedAtRef.current = Date.now();
        onlineSessionStartPacketsRef.current = fbUserDocRef.current?.packetsToday ?? 0;
        onlineSessionStartWritesRef.current = fbUserDocRef.current?.writesToday ?? 0;
        onlineSessionStartReadsRef.current = fbUserDocRef.current?.readsToday ?? 0;
        onlineSessionStartBytesRef.current = fbUserDocRef.current?.mediaBytesToday ?? 0;
        setOnlineRoom(room);
        setRemoteHostName(room.name || 'Mestre');
        setActiveOnlineSessionPointer({
          roomId: room.id,
          role: 'client',
          roomName: room.name,
        });

        const link = createOnlinePeerLink({
          roomId: room.id,
          myUid: currentFbUser.uid,
          targetUid: room.hostUid,
          mySessionId,
          targetSessionId: '*',
          linkId: room.hostUid,
          onError: (reason) => notify(reason),
        });
        clientLinkRef.current = link;
        setClientStatus('waiting_host');

        const unsubRoom = subscribeOnlineRoomMeta({
          roomId: room.id,
          onRoom: (latest) => {
            if (!latest || !latest.active) {
              notify('O Mestre encerrou esta Mesa online.');
              handleLeaveMesa();
            } else {
              setOnlineRoom(latest);
            }
          },
        });

        let sawSelfActive = false;
        const unsubMembers = subscribeOnlineMembers({
          roomId: room.id,
          onMembers: (members) => {
            const self = members.find((m) => m.uid === currentFbUser.uid);
            if (self) {
              sawSelfActive = self.status === 'active';
              const nextMuted = Boolean(self.muted);
              if (nextMuted !== clientMutedRef.current) {
                setClientMuted(nextMuted);
                clientMutedRef.current = nextMuted;
              }
              if (self.status === 'kicked') {
                const bannedMs = self.bannedUntil?.toMillis?.() ?? 0;
                const isTempBan = bannedMs > Date.now();
                const hName = room.hostDisplayName || room.name || 'Mestre';
                setClientEjectionNotice({
                  action: isTempBan ? 'temp_ban' : 'kick',
                  hostName: hName,
                  message: isTempBan
                    ? `O Mestre (${hName}) afastou você desta Mesa por 1 hora.`
                    : `O Mestre (${hName}) expulsou você desta Mesa.`,
                });
                handleLeaveMesa({ keepEjectionNotice: true });
                setView('mesa');
              }
            } else if (sawSelfActive) {
              const hName = room.hostDisplayName || room.name || 'Mestre';
              setClientEjectionNotice({
                action: 'kick',
                hostName: hName,
                message: `Sua sessão na Mesa de ${hName} foi encerrada.`,
              });
              handleLeaveMesa({ keepEjectionNotice: true });
              setView('mesa');
            }
          },
        });

        const unsubPackets = subscribeOnlinePackets({
          roomId: room.id,
          myUid: currentFbUser.uid,
          mySessionId,
          onPacket: (_senderUid, _senderSessionId, msg) => {
            handleClientIncomingMessage(link, msg);
          },
          onError: (reason) => notify(reason),
        });

        onlineUnsubsRef.current = [unsubRoom, unsubMembers, unsubPackets];

        const activeChar =
          charactersRef.current.find((c) => c.id === clientCharacterIdRef.current) ||
          charToShare;
        const hasPortrait = Boolean(activeChar.portraitImage || activeChar.extra?.portrait);
        link.send({
          type: 'hello',
          playerName: displayName,
          character: hasPortrait
            ? {
                ...activeChar,
                portraitImage: '',
                extra: { ...activeChar.extra, portrait: '' },
              }
            : activeChar,
        });
        if (hasPortrait) {
          // Upload portrait asynchronously after the lightweight hello so connection appears immediately
          link.send({
            type: 'player:sync_character',
            character: activeChar,
          });
        }
        const cachedManifest = [
          ...Array.from(musgaRemoteCacheRef.current.values()),
          ...musgaTracksRef.current,
        ]
          .slice(0, 60)
          .map((t) => ({ id: t.id, updatedAt: t.updatedAt || 0 }));
        if (cachedManifest.length > 0) {
          link.send({ type: 'musga:cache_manifest', tracks: cachedManifest });
        }
      } catch (err) {
        setClientStatus('idle');
        setMesaRole('idle');
        setOnlineRoom(null);
        setMesaTransport('local');
        throw new Error(formatFriendlyFirebaseError(err));
      } finally {
        if (onlineActionAbortRef.current === abort) {
          onlineActionAbortRef.current = null;
        }
        setOnlineActionBusy(false);
      }
    },
    [
      fbApproved,
      fbHasActivePass,
      fbIsAdmin,
      handleClientIncomingMessage,
      handleLeaveMesa,
      mountOnlineHostSession,
      notify,
      onlineActionBusy,
      stopOnlineSubscriptions,
      updateCharacters,
    ]
  );

  // Auto-reconnect the active Online Mesa session after browser reload
  useEffect(() => {
    if (autoReconnectedSessionRef.current) return;
    if (!fbAuthReady || !fbUser || !fbApproved) return;
    autoReconnectedSessionRef.current = true;
    if (mesaRoleRef.current !== 'idle') return;
    const ptr = getActiveOnlineSessionPointer();
    if (!ptr) return;
    if (Date.now() - ptr.savedAt > 12 * 60 * 60 * 1000) {
      setActiveOnlineSessionPointer(null);
      return;
    }
    if (ptr.role === 'host') {
      void handleResumeOnlineHost(ptr.roomId, { auto: true });
    } else {
      void handleJoinOnlineRoom(ptr.roomId).catch(() => {
        setActiveOnlineSessionPointer(null);
      });
    }
  }, [fbAuthReady, fbUser, fbApproved, handleResumeOnlineHost, handleJoinOnlineRoom]);

  const handleCreateInvite = useCallback(async () => {
    const peerId = uid();
    pendingLinkRef.current?.close();
    pendingLinkRef.current = null;
    setPendingInvite({ peerId, offerCode: '', creating: true });

    try {
      const { link, offerCode } = await createHostOfferLink(peerId, {
        onOpen: () => {
          hostLinksRef.current.set(peerId, link);
          pendingLinkRef.current = null;
          setPendingInvite(null);
          sendHostInitialSyncToPeer(peerId, link);
          notify('Novo jogador conectado à mesa.');
        },
        onError: (reason: string) => {
          notify(reason);
        },
        onClose: () => {
          hostLinksRef.current.delete(peerId);
          hostSentMusgaTracksRef.current.delete(peerId);
          setConnectedPlayers((prev) =>
            prev.map((p) =>
              p.peerId === peerId ? { ...p, status: 'disconnected' } : p
            )
          );
          let nextSnap = mesaMsgStateRef.current;
          const offlineIds: string[] = [];
          updateMesaMsgState((prev) => {
            const accounts = prev.accounts.map((a) => {
              if (a.peerId === peerId) {
                offlineIds.push(a.id);
                return { ...a, peerId: undefined, online: false };
              }
              return a;
            });
            nextSnap = { ...prev, accounts };
            return nextSnap;
          });
          if (offlineIds.length > 0) {
            const peerNotifyIds = new Set<string>();
            nextSnap.threads.forEach((t) => {
              if (offlineIds.includes(t.accountA)) peerNotifyIds.add(t.accountB);
              if (offlineIds.includes(t.accountB)) peerNotifyIds.add(t.accountA);
            });
            sendMesaMsgSyncAllConnected(nextSnap, Array.from(peerNotifyIds));
          }
        },
        onMessage: (msg: P2PMessage) => {
          handleHostIncomingMessage(peerId, link, msg);
        },
      });
      pendingLinkRef.current = link;
      setPendingInvite({ peerId, offerCode, creating: false });
    } catch (err) {
      setPendingInvite(null);
      notify(err instanceof Error ? err.message : 'Erro ao gerar convite.');
    }
  }, [
    handleHostIncomingMessage,
    notify,
    sendHostInitialSyncToPeer,
    sendMesaMsgSyncAllConnected,
    updateMesaMsgState,
  ]);

  const handleAcceptAnswer = useCallback(async (_peerId: string, answerCode: string) => {
    const link = pendingLinkRef.current;
    if (!link) throw new Error('Nenhum convite pendente ativo.');
    await acceptHostAnswer(link, answerCode);
  }, []);

  const handleDisconnectPlayer = useCallback(
    (peerId: string) => {
      const link = hostLinksRef.current.get(peerId);
      if (link) {
        try {
          link.send({ type: 'host:moderation', action: 'kick' });
        } catch {
          // ignore
        }
      }
      const memberUid = onlineMemberUidByPeerRef.current.get(peerId);
      onlineMemberUidByPeerRef.current.delete(peerId);
      if (
        mesaTransportRef.current === 'online' &&
        onlineRoomRef.current &&
        memberUid &&
        memberUid !== fbUserRef.current?.uid
      ) {
        void kickOnlineMember(onlineRoomRef.current.id, memberUid).catch(() => {});
      }
      window.setTimeout(() => {
        link?.close();
      }, 60);
      hostLinksRef.current.delete(peerId);
      hostSentMusgaTracksRef.current.delete(peerId);
      onlineWelcomedPeersRef.current.delete(peerId);
      setConnectedPlayers((prev) => prev.filter((p) => p.peerId !== peerId));
      let nextSnap = mesaMsgStateRef.current;
      updateMesaMsgState((prev) => {
        const accounts = prev.accounts.map((a) =>
          a.peerId === peerId ? { ...a, peerId: undefined, online: false } : a
        );
        nextSnap = { ...prev, accounts };
        return nextSnap;
      });
      sendMesaMsgSyncAllConnected(nextSnap);
      if (inspectingPeerId === peerId) setInspectingPeerId(null);
    },
    [inspectingPeerId, sendMesaMsgSyncAllConnected, updateMesaMsgState]
  );

  const handleMasterUpdatePlayer = useCallback(
    (peerId: string, updatedCharacter: Character, notice?: string, feedText?: string) => {
      setConnectedPlayers((prev) =>
        prev.map((p) =>
          p.peerId === peerId
            ? { ...p, character: updatedCharacter, lastSyncAt: Date.now() }
            : p
        )
      );
      upsertMesaPlayerAccount(
        peerId,
        updatedCharacter.player || 'Jogador',
        updatedCharacter
      );
      const link = hostLinksRef.current.get(peerId);
      link?.send({
        type: 'host:update_character',
        character: updatedCharacter,
        notice,
      });
      if (feedText) {
        appendFeedAsHost({
          id: uid(),
          timestamp: Date.now(),
          author: userRef.current.username || 'Mestre',
          kind: 'grant',
          text: feedText,
        });
      }
    },
    [appendFeedAsHost, upsertMesaPlayerAccount]
  );

  const handleClientGenerateAnswer = useCallback(
    async (offerCode: string) => {
      const charId =
        clientCharacterIdRef.current || charactersRef.current[0]?.id || null;
      const charToShare =
        charactersRef.current.find((c) => c.id === charId) || newCharacter();
      if (!charId && charactersRef.current.length === 0) {
        updateCharacters((prev) => [...prev, charToShare]);
        setClientCharacterId(charToShare.id);
      }

      stopOnlineSubscriptions();
      setOnlineRoom(null);
      setMesaTransport('local');
      clientLinkRef.current?.close();
      setClientStatus('generating');
      setClientAnswerCode('');
      const trimmedOffer = offerCode.trim();
      if (trimmedOffer) {
        setLastMesaOfferCode(trimmedOffer);
        lastMesaOfferCodeRef.current = trimmedOffer;
      }

      try {
        const peerId = uid();
        const { link, answerCode } = await createClientAnswerLink(peerId, trimmedOffer, {
          onOpen: () => {
            setClientStatus('connected');
            setClientWasConnected(true);
            setReconnectAttempts(0);
            setReconnectCooldownUntil(0);
            setReconnectCooldownSec(0);
            const activeChar =
              charactersRef.current.find(
                (c) => c.id === clientCharacterIdRef.current
              ) || charToShare;
            link.send({
              type: 'hello',
              playerName: userRef.current.username || 'Jogador',
              character: activeChar,
            });
          },
          onError: (reason: string) => {
            setClientStatus((prev) => (prev === 'connected' ? 'idle' : prev));
            notify(reason);
          },
          onClose: () => {
            setClientStatus((prev) => (prev === 'connected' ? 'idle' : prev));
            if (musgaRemoteSyncStateRef.current) {
              musgaAudioRef.current?.pause();
              setMusgaRemoteSyncState(null);
              setMusgaRemoteTrack(null);
              setMusgaAutoplayBlocked(false);
              setMusgaIsPlaying(false);
            }
            notify('Conexão com o Mestre encerrada. Você pode tentar reconectar na aba Mesa.');
          },
          onMessage: (msg: P2PMessage) => {
            handleClientIncomingMessage(link, msg);
          },
        });
        clientLinkRef.current = link;
        setClientAnswerCode(answerCode);
        setClientStatus('waiting_host');
      } catch (err) {
        setClientStatus('idle');
        throw err;
      }
    },
    [handleClientIncomingMessage, notify, stopOnlineSubscriptions, updateCharacters]
  );

  // Persist Local Host session so browser reload allows Mestre to resume cleanly
  useEffect(() => {
    if (mesaRole !== 'host' || mesaTransport !== 'local') return;
    const snap: SavedLocalHostSession = {
      hostName: userRef.current.username || 'Mestre',
      localLanOpen,
      feed: mesaFeed,
      players: connectedPlayers,
      savedAt: Date.now(),
    };
    saveLocalHostSession(snap);
    setSavedLocalHostSession(snap);
  }, [mesaRole, mesaTransport, localLanOpen, mesaFeed, connectedPlayers]);

  const handleResumeLocalHost = useCallback(() => {
    const saved = savedLocalHostSession || loadSavedLocalHostSession();
    if (!saved) return;
    setClientEjectionNotice(null);
    setMesaTransport('local');
    setOnlineRoom(null);
    setMesaRole('host');
    setMesaFeed(saved.feed || []);
    setConnectedPlayers(
      (saved.players || []).map((p) => ({ ...p, status: 'disconnected' as const }))
    );
    setLocalLanOpen(Boolean(saved.localLanOpen));
    notify(
      saved.localLanOpen
        ? 'Mesa Local retomada como Mestre (sala local reaberta).'
        : 'Mesa Local retomada como Mestre. Use Reconectar/Convidar para os jogadores.'
    );
  }, [savedLocalHostSession, notify]);

  const handleDiscardSavedLocalHost = useCallback(() => {
    clearSavedLocalHostSession();
    setSavedLocalHostSession(null);
  }, []);

  // Discover open local rooms (same browser/device BroadcastChannel, zero quota)
  useEffect(() => {
    if (view !== 'mesa' || mesaRole !== 'idle') {
      return;
    }
    return subscribeLocalLanRooms((rooms) => {
      setLocalLanRooms(rooms);
    });
  }, [view, mesaRole]);

  // Broadcast open local room when host enables "Sala local aberta"
  useEffect(() => {
    const active = mesaRole === 'host' && mesaTransport === 'local' && localLanOpen;
    if (!active) {
      if (localLanHostRef.current) {
        localLanHostRef.current.close();
        localLanHostRef.current = null;
      }
      return;
    }
    if (!isLocalBroadcastAvailable()) {
      setLocalLanOpen(false);
      notify('Descoberta local automática indisponível neste navegador.');
      return;
    }
    const host = createLocalLanHost({
      roomName: `Mesa de ${userRef.current.username || 'Mestre'}`,
      hostName: userRef.current.username || 'Mestre',
      getPlayerCount: () =>
        connectedPlayersRef.current.filter((p) => p.status === 'connected').length,
      onPeerJoined: (peerId, link) => ({
        onOpen: () => {
          hostLinksRef.current.set(peerId, link);
          sendHostInitialSyncToPeer(peerId, link);
          notify('Jogador entrou pela sala local aberta.');
          localLanHostRef.current?.update();
        },
        onError: (reason: string) => {
          notify(reason);
        },
        onClose: () => {
          hostLinksRef.current.delete(peerId);
          hostSentMusgaTracksRef.current.delete(peerId);
          setConnectedPlayers((prev) =>
            prev.map((p) =>
              p.peerId === peerId ? { ...p, status: 'disconnected' } : p
            )
          );
          let nextSnap = mesaMsgStateRef.current;
          const offlineIds: string[] = [];
          updateMesaMsgState((prev) => {
            const accounts = prev.accounts.map((a) => {
              if (a.peerId === peerId) {
                offlineIds.push(a.id);
                return { ...a, peerId: undefined, online: false };
              }
              return a;
            });
            nextSnap = { ...prev, accounts };
            return nextSnap;
          });
          if (offlineIds.length > 0) {
            const peerNotifyIds = new Set<string>();
            nextSnap.threads.forEach((t) => {
              if (offlineIds.includes(t.accountA)) peerNotifyIds.add(t.accountB);
              if (offlineIds.includes(t.accountB)) peerNotifyIds.add(t.accountA);
            });
            sendMesaMsgSyncAllConnected(nextSnap, Array.from(peerNotifyIds));
          }
          localLanHostRef.current?.update();
        },
        onMessage: (msg: P2PMessage) => {
          handleHostIncomingMessage(peerId, link, msg);
        },
      }),
    });
    localLanHostRef.current = host;
    return () => {
      host.close();
      if (localLanHostRef.current === host) {
        localLanHostRef.current = null;
      }
    };
  }, [
    mesaRole,
    mesaTransport,
    localLanOpen,
    handleHostIncomingMessage,
    notify,
    sendHostInitialSyncToPeer,
    sendMesaMsgSyncAllConnected,
    updateMesaMsgState,
  ]);

  const handleJoinLocalLanRoom = useCallback(
    async (room: LocalLanRoomInfo) => {
      if (localLanBusy) return;
      const charId =
        clientCharacterIdRef.current || charactersRef.current[0]?.id || null;
      const charToShare =
        charactersRef.current.find((c) => c.id === charId) || newCharacter();
      if (!charId && charactersRef.current.length === 0) {
        updateCharacters((prev) => [...prev, charToShare]);
        setClientCharacterId(charToShare.id);
      }

      setLocalLanBusy(true);
      stopOnlineSubscriptions();
      setOnlineRoom(null);
      setMesaTransport('local');
      clientLinkRef.current?.close();
      setClientAnswerCode('');
      setClientStatus('waiting_host');
      setMesaRole('client');
      setMesaFeed([]);
      setRemoteHostName(room.hostName || 'Mestre');

      try {
        const peerId = uid();
        const link = await joinLocalLanRoom(peerId, room, {
          onOpen: () => {
            setClientStatus('connected');
            setClientWasConnected(true);
            setReconnectAttempts(0);
            setReconnectCooldownUntil(0);
            setReconnectCooldownSec(0);
            const activeChar =
              charactersRef.current.find(
                (c) => c.id === clientCharacterIdRef.current
              ) || charToShare;
            link.send({
              type: 'hello',
              playerName: userRef.current.username || 'Jogador',
              character: activeChar,
            });
            notify(`Conectado à sala local de ${room.hostName || 'Mestre'}.`);
          },
          onError: (reason: string) => {
            setClientStatus((prev) => (prev === 'connected' ? 'idle' : prev));
            notify(reason);
          },
          onClose: () => {
            setClientStatus((prev) => (prev === 'connected' ? 'idle' : prev));
            if (musgaRemoteSyncStateRef.current) {
              musgaAudioRef.current?.pause();
              setMusgaRemoteSyncState(null);
              setMusgaRemoteTrack(null);
              setMusgaAutoplayBlocked(false);
              setMusgaIsPlaying(false);
            }
            notify('Conexão com a sala local encerrada.');
          },
          onMessage: (msg: P2PMessage) => {
            handleClientIncomingMessage(link, msg);
          },
        });
        clientLinkRef.current = link;
      } catch (err) {
        setClientStatus('idle');
        setMesaRole('idle');
        notify(
          err instanceof Error
            ? err.message
            : 'Não foi possível entrar na sala local.'
        );
      } finally {
        setLocalLanBusy(false);
      }
    },
    [
      localLanBusy,
      handleClientIncomingMessage,
      notify,
      stopOnlineSubscriptions,
      updateCharacters,
    ]
  );

  const handleClientRetryReconnect = useCallback(async () => {
    const now = Date.now();
    const status = clientStatusRef.current;
    if (status === 'connected') return;
    if (status === 'generating' || status === 'waiting_host') {
      notify('Já existe uma tentativa de conexão em andamento. Aguarde um instante.');
      return;
    }
    if (now < reconnectCooldownUntilRef.current) {
      const waitSec = Math.max(
        1,
        Math.ceil((reconnectCooldownUntilRef.current - now) / 1000)
      );
      notify(`Aguarde ${waitSec}s antes de tentar reconectar novamente.`);
      return;
    }
    const offer = lastMesaOfferCodeRef.current.trim();
    if (!offer) {
      notify('Sem convite anterior salvo. Peça um novo código ao Mestre.');
      setMesaRole('client');
      setView('mesa');
      return;
    }
    const nextAttempt = reconnectAttemptsRef.current + 1;
    const cooldownSeconds = nextAttempt === 1 ? 10 : nextAttempt === 2 ? 20 : 30;
    setReconnectAttempts(nextAttempt);
    reconnectAttemptsRef.current = nextAttempt;
    const until = now + cooldownSeconds * 1000;
    setReconnectCooldownUntil(until);
    reconnectCooldownUntilRef.current = until;
    setReconnectCooldownSec(cooldownSeconds);
    setMesaRole('client');
    try {
      await handleClientGenerateAnswer(offer);
      if (nextAttempt >= 2) {
        notify(
          `Tentativa ${nextAttempt}: se não conectar, convites antigos podem ter expirado — peça um novo código ao Mestre.`
        );
      } else {
        notify('Tentando reconectar com o último convite...');
      }
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Não foi possível reconectar. Peça um novo convite ao Mestre.'
      );
    }
  }, [handleClientGenerateAnswer, notify]);

  // Sync local character edits from Client -> Host
  const syncLocalCharacterToHost = useCallback(
    (updated: Character) => {
      if (
        mesaRole === 'client' &&
        clientStatus === 'connected' &&
        updated.id === clientCharacterId
      ) {
        clientLinkRef.current?.send({
          type: 'player:sync_character',
          character: updated,
        });
      }
    },
    [mesaRole, clientStatus, clientCharacterId]
  );

  // Ecosystem sharing from MSG -> Musga, Fichas, Perfil, Mesa
  const handleShareAudioToMusga = useCallback(
    async (payload: {
      audioDataUrl: string;
      audioDuration?: number;
      title: string;
      artist: string;
      category: string;
      kind: MusgaTrackKind;
      playNow?: boolean;
    }) => {
      if (!isMusgaEnabledRef.current) {
        throw new Error('Ative o plugin Musga na aba Plugins primeiro.');
      }
      const sizeBytes = estimateDataUrlBytes(payload.audioDataUrl);
      if (sizeBytes <= 0) {
        throw new Error('Áudio inválido ou ainda carregando.');
      }
      if (sizeBytes > MUSGA_MAX_TRACK_BYTES) {
        throw new Error('O áudio excede o limite de 6 MB do Musga.');
      }
      const mimeMatch =
        /^data:(audio\/[a-zA-Z0-9.+_-]+)(?:;[a-zA-Z0-9=_-]+)*;base64,/.exec(
          payload.audioDataUrl
        );
      const mimeType = mimeMatch ? mimeMatch[1] : 'audio/webm';
      const measured =
        typeof payload.audioDuration === 'number' && payload.audioDuration > 0
          ? payload.audioDuration
          : await measureAudioDuration(payload.audioDataUrl);
      const now = Date.now();
      const track: MusgaTrack = {
        id: `musga_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        title: (payload.title || 'Áudio do MSG').slice(0, 120),
        artist: (payload.artist || '').slice(0, 80),
        category: payload.category || (payload.kind === 'sfx' ? 'Efeito' : 'Ambiente'),
        kind: payload.kind,
        duration: measured,
        size: sizeBytes,
        mimeType,
        createdAt: now,
        updatedAt: now,
        audioDataUrl: payload.audioDataUrl,
      };
      const ok = await musgaDBPut(track);
      if (!ok) {
        throw new Error('Não foi possível salvar o áudio no Musga.');
      }
      setMusgaTracks((prev) => {
        const next = [track, ...prev];
        musgaTracksRef.current = next;
        return next;
      });
      if (payload.playNow) {
        if (isMusgaRemoteControlled) {
          notify('Áudio salvo na biblioteca. O Mestre controla o player ao vivo da Mesa.');
          return;
        }
        if (track.kind === 'sfx') {
          handleMusgaTriggerSfx(track);
        } else {
          handleMusgaPlayTrack(track);
        }
      }
    },
    [handleMusgaPlayTrack, handleMusgaTriggerSfx, isMusgaRemoteControlled, notify]
  );

  const handleShareImageToMusgaCover = useCallback(
    async (trackId: string, imageDataUrl: string) => {
      const target = musgaTracksRef.current.find((t) => t.id === trackId);
      if (!target) throw new Error('Faixa não encontrada no Musga.');
      const cover = await compressMusgaCover(imageDataUrl);
      if (!cover) throw new Error('Não foi possível processar a imagem de capa.');
      await handleMusgaUpdateTrack({
        ...target,
        coverDataUrl: cover,
        updatedAt: Date.now(),
      });
    },
    [handleMusgaUpdateTrack]
  );

  const handleShareImageToCharacter = useCallback(
    async (characterId: string, imageDataUrl: string) => {
      const target = charactersRef.current.find((c) => c.id === characterId);
      if (!target) throw new Error('Personagem não encontrado.');
      const prepared =
        isGifDataUrl(imageDataUrl) && estimateDataUrlBytes(imageDataUrl) <= 220 * 1024
          ? imageDataUrl
          : await compressMusgaCover(imageDataUrl);
      if (!prepared) throw new Error('Não foi possível processar a imagem.');
      const updated: Character = {
        ...target,
        portraitImage: prepared,
        updatedAt: Date.now(),
      };
      updateCharacters((prev) =>
        prev.map((c) => (c.id === characterId ? updated : c))
      );
      syncLocalCharacterToHost(updated);
    },
    [syncLocalCharacterToHost, updateCharacters]
  );

  const handleShareImageToUserProfile = useCallback(
    async (imageDataUrl: string) => {
      const prepared =
        isGifDataUrl(imageDataUrl) && estimateDataUrlBytes(imageDataUrl) <= 220 * 1024
          ? imageDataUrl
          : await compressMusgaCover(imageDataUrl);
      if (!prepared) throw new Error('Não foi possível processar a imagem.');
      updateUser({ pfp: prepared });
    },
    [updateUser]
  );

  const handleShareTextToCharacter = useCallback(
    (
      characterId: string,
      text: string,
      senderName: string,
      targetKind: 'notes' | 'events' | 'item'
    ) => {
      const cleaned = text.trim();
      if (!cleaned) throw new Error('Texto vazio.');
      const char = charactersRef.current.find((c) => c.id === characterId);
      if (!char) throw new Error('Personagem não encontrado.');
      const stamp = new Date().toLocaleDateString('pt-BR');
      const authorTag = senderName ? `${senderName} · ${stamp}` : stamp;
      const noteLine = `• [${authorTag}] ${cleaned}`;
      let updated: Character = char;

      if (char.customData) {
        const plugin = plugins.find((p) => p.id === char.systemId);
        const listKeys =
          plugin?.systemSchema?.lists && plugin.systemSchema.lists.length > 0
            ? plugin.systemSchema.lists.map((l) => l.key)
            : Object.keys(char.customData.lists || {});
        if (targetKind === 'item' && listKeys.length > 0) {
          const listKey = listKeys[0];
          const existingList = char.customData.lists?.[listKey] || [];
          updated = {
            ...char,
            customData: {
              ...char.customData,
              lists: {
                ...char.customData.lists,
                [listKey]: [
                  ...existingList,
                  {
                    id: uid(),
                    title: cleaned.slice(0, 100),
                    notes:
                      senderName === 'Musga'
                        ? `Via Musga (${stamp})`
                        : senderName === 'Diário'
                        ? `Via Diário (${stamp})`
                        : `Via MSG (${authorTag})`,
                  },
                ],
              },
            },
            updatedAt: Date.now(),
          };
        } else {
          const line =
            targetKind === 'events' ? `• [Evento · ${authorTag}] ${cleaned}` : noteLine;
          const curNotes = char.customData.notes || '';
          updated = {
            ...char,
            customData: {
              ...char.customData,
              notes: curNotes ? `${curNotes}\n${line}` : line,
            },
            updatedAt: Date.now(),
          };
        }
      } else if (targetKind === 'item') {
        updated = {
          ...char,
          equipment: {
            ...char.equipment,
            items: [
              ...(char.equipment.items || []),
              { name: cleaned.slice(0, 120), qty: 1 },
            ],
          },
          updatedAt: Date.now(),
        };
      } else if (targetKind === 'events') {
        const curEvents = char.extra.events || '';
        updated = {
          ...char,
          extra: {
            ...char.extra,
            events: curEvents ? `${curEvents}\n${noteLine}` : noteLine,
          },
          updatedAt: Date.now(),
        };
      } else {
        const curNotes = char.extra.notes || '';
        updated = {
          ...char,
          extra: {
            ...char.extra,
            notes: curNotes ? `${curNotes}\n${noteLine}` : noteLine,
          },
          updatedAt: Date.now(),
        };
      }

      updateCharacters((prev) =>
        prev.map((c) => (c.id === characterId ? updated : c))
      );
      syncLocalCharacterToHost(updated);
    },
    [plugins, syncLocalCharacterToHost, updateCharacters]
  );

  const handleShareTextToMesaFeed = useCallback(
    (text: string, senderName: string) => {
      if (mesaRoleRef.current !== 'host') {
        throw new Error('Apenas o Mestre pode publicar no Diário da Mesa.');
      }
      const cleaned = text.trim();
      if (!cleaned) throw new Error('Texto vazio.');
      appendFeedAsHost({
        id: uid(),
        timestamp: Date.now(),
        author:
          senderName === 'Musga'
            ? 'Musga'
            : senderName === 'Diário'
            ? 'Diário'
            : senderName
            ? `${senderName} (MSG)`
            : 'MSG',
        kind: 'system',
        text: cleaned,
      });
    },
    [appendFeedAsHost]
  );

  const handleSaveJournalEntries = useCallback((next: SessionJournalEntry[]) => {
    journalEntriesRef.current = next;
    setJournalEntries(next);
    saveJournalEntries(next);
  }, []);

  const handleShareTextToJournal = useCallback(
    (
      entryIdOrNew: string,
      text: string,
      senderName: string,
      target: JournalTextTarget
    ) => {
      const cleaned = text.trim();
      if (!cleaned) throw new Error('Texto vazio.');
      const current = journalEntriesRef.current;
      if (entryIdOrNew === NEW_JOURNAL_ENTRY_ID || !current.some((e) => e.id === entryIdOrNew)) {
        const fresh = appendTextToJournalEntry(
          createJournalEntry(current),
          cleaned,
          senderName,
          target
        );
        handleSaveJournalEntries([fresh, ...current]);
        return;
      }
      const next = current.map((e) =>
        e.id === entryIdOrNew
          ? appendTextToJournalEntry(e, cleaned, senderName, target)
          : e
      );
      handleSaveJournalEntries(next);
    },
    [handleSaveJournalEntries]
  );

  const handleDiceRoll = useCallback(
    (entry: DiceRollEntry) => {
      setDiceHistory((prev) => [entry, ...prev].slice(0, 20));
      if (mesaRole === 'host') {
        const author = userRef.current.username || 'Mestre';
        appendFeedAsHost({
          id: entry.id,
          timestamp: Date.now(),
          author,
          kind: 'roll',
          text: entry.summary,
        });
      } else if (mesaRole === 'client' && clientStatus === 'connected') {
        const activeChar = charactersRef.current.find(
          (c) => c.id === clientCharacterIdRef.current
        );
        const author = activeChar?.name || userRef.current.username || 'Jogador';
        clientLinkRef.current?.send({
          type: 'mesa:roll',
          entry: {
            id: entry.id,
            timestamp: Date.now(),
            author,
            kind: 'roll',
            text: entry.summary,
          },
        });
      }
    },
    [mesaRole, clientStatus, appendFeedAsHost]
  );

  const handleSavePlugin = useCallback(
    (plugin: PluginDefinition) => {
      setPlugins((prev) => {
        const exists = prev.some((p) => p.id === plugin.id);
        const next = exists
          ? prev.map((p) => (p.id === plugin.id ? plugin : p))
          : [...prev, plugin];
        savePlugins(next);
        return next;
      });
      notify(`Plugin "${plugin.name}" salvo.`);
    },
    [notify]
  );

  const handleTogglePlugin = useCallback((id: string, enabled: boolean) => {
    setPlugins((prev) => {
      const next = prev.map((p) => (p.id === id ? { ...p, enabled } : p));
      savePlugins(next);
      return next;
    });
  }, []);

  const handleUpdateCoreSetting = useCallback(
    (pluginId: string, key: string, value: boolean) => {
      setPlugins((prev) => {
        const next = prev.map((p) =>
          p.id === pluginId
            ? {
                ...p,
                coreSettings: { ...(p.coreSettings ?? {}), [key]: value },
                updatedAt: Date.now(),
              }
            : p
        );
        savePlugins(next);
        return next;
      });
    },
    []
  );

  /* ---------- MSG P2P Messenger Handlers ---------- */

  const sendMsgHello = useCallback(async (link: PeerLink) => {
    const id = msgIdentityRef.current;
    const inlineAvatar =
      id.avatar && id.avatar.length <= 35000 ? id.avatar : undefined;
    link.send({
      type: 'msg:hello',
      deviceId: id.deviceId,
      displayName: id.displayName.trim() || 'Jogador',
      subtitle: id.subtitle.trim(),
      avatar: inlineAvatar,
    });
    if (id.avatar && !inlineAvatar) {
      const compactAvatar = await compressDataUrlForP2P(id.avatar, 96, 0.72);
      if (compactAvatar) {
        link.send({
          type: 'msg:hello',
          deviceId: id.deviceId,
          displayName: id.displayName.trim() || 'Jogador',
          subtitle: id.subtitle.trim(),
          avatar: compactAvatar,
        });
      }
    }
  }, []);

  const createMsgPeerCallbacks = useCallback(
    (getLink: () => PeerLink | null) => {
      let boundChatId: string | null = null;
      return {
        onOpen: () => {
          const link = getLink();
          if (link) {
            void sendMsgHello(link);
          }
        },
        onError: (reason: string) => {
          if (!boundChatId) {
            notify(reason);
          }
        },
        onClose: () => {
          const link = getLink();
          if (boundChatId) {
            const current = msgLinksByChatRef.current.get(boundChatId);
            if (!link || current === link) {
              msgLinksByChatRef.current.delete(boundChatId);
              setMsgOnlineChatIds((prev) => prev.filter((id) => id !== boundChatId));
              setMsgTypingChatIds((prev) => prev.filter((id) => id !== boundChatId));
            }
          }
        },
        onMessage: (msg: P2PMessage) => {
          const link = getLink();
          if (msg.type === 'msg:hello') {
            const existing = msgChatsRef.current.find(
              (c) => c.peerDeviceId === msg.deviceId
            );
            const prevForExisting = existing
              ? msgLinksByChatRef.current.get(existing.id)
              : undefined;
            const isSelfLoopback = Boolean(
              existing &&
                prevForExisting &&
                prevForExisting !== link &&
                prevForExisting.channel?.readyState === 'open' &&
                msg.deviceId === msgIdentityRef.current.deviceId
            );
            const chatId = existing && !isSelfLoopback ? existing.id : uid();
            const peerDeviceKey = isSelfLoopback
              ? `${msg.deviceId}:${chatId}`
              : msg.deviceId;
            const isReconnecting = Boolean(existing && !isSelfLoopback);
            boundChatId = chatId;

            if (link) {
              const prevLink = msgLinksByChatRef.current.get(chatId);
              if (prevLink && prevLink !== link) {
                prevLink.close();
              }
              msgLinksByChatRef.current.set(chatId, link);
            }

            if (msgPendingOfferLinkRef.current === link) {
              msgPendingOfferLinkRef.current = null;
              setMsgPendingOffer(null);
            }
            if (msgPendingAnswerLinkRef.current === link) {
              msgPendingAnswerLinkRef.current = null;
              setMsgPendingAnswerCode('');
            }

            updateMsgChats((prev) => {
              const found = prev.find((c) => c.id === chatId);
              if (found) {
                return prev.map((c) =>
                  c.id === chatId
                    ? {
                        ...c,
                        name: msg.displayName || c.name,
                        subtitle: msg.subtitle ?? c.subtitle,
                        avatar: msg.avatar || c.avatar,
                        updatedAt: Date.now(),
                      }
                    : c
                );
              }
              const created: MsgChat = {
                id: chatId,
                peerDeviceId: peerDeviceKey,
                name: msg.displayName || 'Contato',
                subtitle: msg.subtitle || '',
                avatar: msg.avatar,
                unread: 0,
                messages: [
                  {
                    id: uid(),
                    chatId,
                    sender: 'system',
                    text: 'Chat adicionado por QR Code.',
                    timestamp: Date.now(),
                  },
                ],
                updatedAt: Date.now(),
              };
              return [created, ...prev];
            });

            setMsgOnlineChatIds((prev) =>
              prev.includes(chatId) ? prev : [...prev, chatId]
            );

            // Flush any queued pending messages for this direct P2P chat right after reconnecting
            if (link) {
              const target = msgChatsRef.current.find((c) => c.id === chatId);
              const pendingMsgs = target
                ? target.messages.filter((m) => m.sender === 'me' && m.pending)
                : [];
              if (pendingMsgs.length > 0) {
                const sentIds = new Set<string>();
                for (const pm of pendingMsgs) {
                  const ok = link.send({
                    type: 'msg:text',
                    id: pm.id,
                    text: pm.text,
                    imageDataUrl: pm.imageDataUrl,
                    audioDataUrl: pm.audioDataUrl,
                    audioDuration: pm.audioDuration,
                    replyTo: pm.replyTo,
                    forwardedFrom: pm.forwardedFrom,
                    timestamp: pm.timestamp,
                  });
                  if (ok) sentIds.add(pm.id);
                }
                if (sentIds.size > 0) {
                  updateMsgChats((prev) =>
                    prev.map((c) =>
                      c.id === chatId
                        ? {
                            ...c,
                            messages: c.messages.map((m) =>
                              sentIds.has(m.id) ? { ...m, pending: false } : m
                            ),
                          }
                        : c
                    )
                  );
                }
              }
            }
            setMsgActiveChatId(chatId);
            notify(
              isReconnecting
                ? `${msg.displayName || 'Contato'} reconectado no MSG.`
                : `Chat adicionado com ${msg.displayName || 'Contato'}.`
            );
          } else if (msg.type === 'msg:text' && boundChatId) {
            const targetChatId = boundChatId;
            const cleanImg = isValidIncomingMsgImage(msg.imageDataUrl)
              ? msg.imageDataUrl
              : undefined;
            const cleanAudio = isValidIncomingMsgAudio(msg.audioDataUrl)
              ? msg.audioDataUrl
              : undefined;
            const cleanAudioDuration = cleanAudio
              ? sanitizeAudioDuration(msg.audioDuration)
              : undefined;
            if (!msg.text?.trim() && !cleanImg && !cleanAudio) return;
            const isViewingChat =
              msgViewRef.current === 'msg' && msgActiveChatIdRef.current === targetChatId;

            let senderName = 'Contato';
            updateMsgChats((prev) =>
              prev.map((c) => {
                if (c.id !== targetChatId) return c;
                senderName = c.name;
                if (c.messages.some((m) => m.id === msg.id)) return c;
                return {
                  ...c,
                  unread: isViewingChat ? 0 : (c.unread || 0) + 1,
                  updatedAt: msg.timestamp || Date.now(),
                  messages: [
                    ...c.messages,
                    {
                      id: msg.id,
                      chatId: targetChatId,
                      sender: 'them',
                      text: msg.text,
                      imageDataUrl: cleanImg,
                      audioDataUrl: cleanAudio,
                      audioDuration: cleanAudioDuration,
                      replyTo:
                        msg.replyTo &&
                        typeof msg.replyTo === 'object' &&
                        typeof msg.replyTo.id === 'string'
                          ? {
                              id: String(msg.replyTo.id),
                              senderName: String(msg.replyTo.senderName || 'Contato').slice(0, 80),
                              text: String(msg.replyTo.text || '').slice(0, 200),
                              hasImage: Boolean(msg.replyTo.hasImage),
                              isGif: Boolean(msg.replyTo.isGif),
                              hasAudio: Boolean(msg.replyTo.hasAudio),
                            }
                          : undefined,
                      forwardedFrom:
                        typeof msg.forwardedFrom === 'string' && msg.forwardedFrom.trim()
                          ? msg.forwardedFrom.trim().slice(0, 80)
                          : undefined,
                      timestamp: msg.timestamp || Date.now(),
                      read: isViewingChat,
                    },
                  ],
                };
              })
            );

            setMsgTypingChatIds((prev) => prev.filter((id) => id !== targetChatId));
            link?.send({ type: 'msg:ack', id: msg.id });
            if (isViewingChat && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) {
              link?.send({ type: 'msg:read', ids: [msg.id] });
            }

            if (!isViewingChat && msgNotifySettingRef.current) {
              const snippet = msg.text
                ? msg.text.slice(0, 48)
                : cleanAudio
                ? 'Enviou um áudio'
                : isGifDataUrl(cleanImg)
                ? 'Enviou um GIF'
                : 'Enviou uma imagem';
              notify(`MSG · ${senderName}: ${snippet}`);
            }
          } else if (msg.type === 'msg:delete' && boundChatId) {
            const targetChatId = boundChatId;
            const idSet = new Set(
              Array.isArray(msg.ids)
                ? msg.ids.filter((id): id is string => typeof id === 'string')
                : []
            );
            if (idSet.size === 0) return;
            const now = Date.now();
            updateMsgChats((prev) =>
              prev.map((c) => {
                if (c.id !== targetChatId) return c;
                return {
                  ...c,
                  messages: c.messages.filter(
                    (m) =>
                      !(
                        idSet.has(m.id) &&
                        m.sender === 'them' &&
                        now - m.timestamp <= DELETE_FOR_ALL_WINDOW_MS
                      )
                  ),
                };
              })
            );
          } else if (msg.type === 'msg:ack' && boundChatId) {
            const targetChatId = boundChatId;
            updateMsgChats((prev) =>
              prev.map((c) =>
                c.id === targetChatId
                  ? {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === msg.id ? { ...m, delivered: true } : m
                      ),
                    }
                  : c
              )
            );
          } else if (msg.type === 'msg:read' && boundChatId) {
            const targetChatId = boundChatId;
            const idSet = new Set(
              Array.isArray(msg.ids)
                ? msg.ids.filter((id): id is string => typeof id === 'string')
                : []
            );
            if (idSet.size === 0) return;
            updateMsgChats((prev) =>
              prev.map((c) =>
                c.id === targetChatId
                  ? {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.sender === 'me' && idSet.has(m.id)
                          ? { ...m, delivered: true, read: true }
                          : m
                      ),
                    }
                  : c
              )
            );
          } else if (msg.type === 'msg:typing' && boundChatId) {
            const targetChatId = boundChatId;
            setMsgTypingChatIds((prev) =>
              msg.typing
                ? prev.includes(targetChatId)
                  ? prev
                  : [...prev, targetChatId]
                : prev.filter((id) => id !== targetChatId)
            );
          }
        },
      };
    },
    [notify, sendMsgHello, updateMsgChats]
  );

  const handleMsgCreateOffer = useCallback(async () => {
    const id = uid();
    msgPendingOfferLinkRef.current?.close();
    msgPendingOfferLinkRef.current = null;
    setMsgPendingOffer({ id, offerCode: '', creating: true });

    let linkHolder: PeerLink | null = null;
    try {
      const { link, offerCode } = await createHostOfferLink(
        id,
        createMsgPeerCallbacks(() => linkHolder)
      );
      linkHolder = link;
      msgPendingOfferLinkRef.current = link;
      setMsgPendingOffer({ id, offerCode, creating: false });
    } catch (err) {
      setMsgPendingOffer(null);
      notify(err instanceof Error ? err.message : 'Erro ao gerar QR do chat.');
    }
  }, [createMsgPeerCallbacks, notify]);

  const handleMsgCancelOffer = useCallback(() => {
    msgPendingOfferLinkRef.current?.close();
    msgPendingOfferLinkRef.current = null;
    setMsgPendingOffer(null);
  }, []);

  const handleMsgAcceptAnswer = useCallback(async (answerCode: string) => {
    const link = msgPendingOfferLinkRef.current;
    if (!link) throw new Error('Gere um QR de chat primeiro.');
    await acceptHostAnswer(link, answerCode);
  }, []);

  const handleMsgAcceptOffer = useCallback(
    async (offerCode: string) => {
      msgPendingAnswerLinkRef.current?.close();
      msgPendingAnswerLinkRef.current = null;
      setMsgGeneratingAnswer(true);
      setMsgPendingAnswerCode('');

      let linkHolder: PeerLink | null = null;
      try {
        const { link, answerCode } = await createClientAnswerLink(
          uid(),
          offerCode,
          createMsgPeerCallbacks(() => linkHolder)
        );
        linkHolder = link;
        msgPendingAnswerLinkRef.current = link;
        setMsgPendingAnswerCode(answerCode);
      } finally {
        setMsgGeneratingAnswer(false);
      }
    },
    [createMsgPeerCallbacks]
  );

  const handleMsgResetAnswer = useCallback(() => {
    msgPendingAnswerLinkRef.current?.close();
    msgPendingAnswerLinkRef.current = null;
    setMsgPendingAnswerCode('');
    setMsgGeneratingAnswer(false);
  }, []);

  const handleMsgSendMessage = useCallback(
    (
      chatId: string,
      text: string,
      imageDataUrl?: string,
      meta?: {
        replyTo?: MsgReplyRef;
        forwardedFrom?: string;
        audioDataUrl?: string;
        audioDuration?: number;
      }
    ) => {
      const targetChat = msgChatsRef.current.find((c) => c.id === chatId);
      const msgId = uid();
      const timestamp = Date.now();
      const replyTo = meta?.replyTo;
      const forwardedFrom = meta?.forwardedFrom;
      const audioDataUrl = meta?.audioDataUrl;
      const audioDuration = meta?.audioDuration;

      if (targetChat?.source === 'group') {
        if (clientMutedRef.current && mesaRole === 'client' && clientStatus === 'connected') {
          notify('Você está silenciado pelo Mestre e não pode enviar mensagens neste grupo.');
          return;
        }
        const canSendNow =
          mesaRole === 'client' &&
          clientStatus === 'connected' &&
          Boolean(clientLinkRef.current) &&
          Boolean(targetChat.mesaMyAccountId) &&
          Boolean(targetChat.mesaGroupId);
        const sent = canSendNow
          ? clientLinkRef.current!.send({
              type: 'mesa:group_send',
              id: msgId,
              groupId: targetChat.mesaGroupId!,
              fromAccountId: targetChat.mesaMyAccountId!,
              text,
              imageDataUrl,
              audioDataUrl,
              audioDuration,
              replyTo,
              forwardedFrom,
              timestamp,
            })
          : false;
        if (!sent) {
          notify('Mensagem na fila — será enviada ao grupo quando reconectar.');
        }
        updateMsgChats((prev) =>
          prev.map((c) =>
            c.id === chatId
              ? {
                  ...c,
                  updatedAt: timestamp,
                  messages: [
                    ...c.messages,
                    {
                      id: msgId,
                      chatId,
                      sender: 'me',
                      senderKind: 'account',
                      text,
                      imageDataUrl,
                      audioDataUrl,
                      audioDuration,
                      replyTo,
                      forwardedFrom,
                      timestamp,
                      delivered: false,
                      pending: !sent,
                    },
                  ],
                }
              : c
          )
        );
        return;
      }

      if (targetChat?.source === 'mesa') {
        if (clientMutedRef.current && mesaRole === 'client' && clientStatus === 'connected') {
          notify('Você está silenciado pelo Mestre e não pode enviar mensagens agora.');
          return;
        }
        const canSendNow =
          mesaRole === 'client' &&
          clientStatus === 'connected' &&
          Boolean(clientLinkRef.current) &&
          Boolean(targetChat.mesaMyAccountId) &&
          Boolean(targetChat.mesaPeerAccountId);
        const sent = canSendNow
          ? clientLinkRef.current!.send({
              type: 'mesa:msg_send',
              id: msgId,
              fromAccountId: targetChat.mesaMyAccountId!,
              toAccountId: targetChat.mesaPeerAccountId!,
              text,
              imageDataUrl,
              audioDataUrl,
              audioDuration,
              replyTo,
              forwardedFrom,
              timestamp,
            })
          : false;
        if (!sent) {
          notify('Mensagem na fila — será enviada quando a Mesa reconectar.');
        }
        updateMsgChats((prev) =>
          prev.map((c) =>
            c.id === chatId
              ? {
                  ...c,
                  updatedAt: timestamp,
                  messages: [
                    ...c.messages,
                    {
                      id: msgId,
                      chatId,
                      sender: 'me',
                      text,
                      imageDataUrl,
                      audioDataUrl,
                      audioDuration,
                      replyTo,
                      forwardedFrom,
                      timestamp,
                      delivered: false,
                      pending: !sent,
                    },
                  ],
                }
              : c
          )
        );
        return;
      }

      const link = msgLinksByChatRef.current.get(chatId);
      const sent = link
        ? link.send({
            type: 'msg:text',
            id: msgId,
            text,
            imageDataUrl,
            audioDataUrl,
            audioDuration,
            replyTo,
            forwardedFrom,
            timestamp,
          })
        : false;
      if (!sent) {
        notify('Mensagem na fila — será enviada quando o contato reconectar.');
      }
      updateMsgChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                updatedAt: timestamp,
                messages: [
                  ...c.messages,
                  {
                    id: msgId,
                    chatId,
                    sender: 'me',
                    text,
                    imageDataUrl,
                    audioDataUrl,
                    audioDuration,
                    replyTo,
                    forwardedFrom,
                    timestamp,
                    delivered: false,
                    pending: !sent,
                  },
                ],
              }
            : c
        )
      );
    },
    [clientStatus, mesaRole, notify, updateMsgChats]
  );

  // Flush queued Mesa DM/Group messages automatically once client reconnects
  useEffect(() => {
    if (mesaRole !== 'client' || clientStatus !== 'connected' || !clientLinkRef.current) return;
    if (clientMutedRef.current) return;
    const link = clientLinkRef.current;
    const sentIdsByChat = new Map<string, Set<string>>();
    for (const c of msgChatsRef.current) {
      if (c.source !== 'mesa' && c.source !== 'group') continue;
      const pendings = c.messages.filter((m) => m.sender === 'me' && m.pending);
      if (pendings.length === 0) continue;
      const sentIds = new Set<string>();
      for (const pm of pendings) {
        let ok = false;
        if (c.source === 'group' && c.mesaGroupId && c.mesaMyAccountId) {
          ok = link.send({
            type: 'mesa:group_send',
            id: pm.id,
            groupId: c.mesaGroupId,
            fromAccountId: c.mesaMyAccountId,
            text: pm.text,
            imageDataUrl: pm.imageDataUrl,
            audioDataUrl: pm.audioDataUrl,
            audioDuration: pm.audioDuration,
            replyTo: pm.replyTo,
            forwardedFrom: pm.forwardedFrom,
            timestamp: pm.timestamp,
          });
        } else if (c.source === 'mesa' && c.mesaMyAccountId && c.mesaPeerAccountId) {
          ok = link.send({
            type: 'mesa:msg_send',
            id: pm.id,
            fromAccountId: c.mesaMyAccountId,
            toAccountId: c.mesaPeerAccountId,
            text: pm.text,
            imageDataUrl: pm.imageDataUrl,
            audioDataUrl: pm.audioDataUrl,
            audioDuration: pm.audioDuration,
            replyTo: pm.replyTo,
            forwardedFrom: pm.forwardedFrom,
            timestamp: pm.timestamp,
          });
        }
        if (ok) sentIds.add(pm.id);
      }
      if (sentIds.size > 0) sentIdsByChat.set(c.id, sentIds);
    }
    if (sentIdsByChat.size > 0) {
      updateMsgChats((prev) =>
        prev.map((c) => {
          const ids = sentIdsByChat.get(c.id);
          if (!ids) return c;
          return {
            ...c,
            messages: c.messages.map((m) =>
              ids.has(m.id) ? { ...m, pending: false } : m
            ),
          };
        })
      );
    }
  }, [mesaRole, clientStatus, updateMsgChats]);

  const handleMsgSendTyping = useCallback((chatId: string, typing: boolean) => {
    const link = msgLinksByChatRef.current.get(chatId);
    link?.send({ type: 'msg:typing', typing });
  }, []);

  /* ---------- Host (Mestre) Mesa MSG Account & God-Mode Handlers ---------- */
  const handleMesaCreateAccount = useCallback(
    async (data: { name: string; subtitle: string; avatar?: string }) => {
      const compactAvatar =
        data.avatar && data.avatar.length > 45000
          ? await compressDataUrlForP2P(data.avatar, 96, 0.72)
          : data.avatar;
      const account: MesaMsgAccount = {
        id: `npc:${uid()}`,
        kind: 'npc',
        name: data.name.trim() || 'NPC',
        subtitle: data.subtitle.trim() || 'Contato',
        avatar: compactAvatar,
        online: true,
        createdAt: Date.now(),
      };
      updateMesaMsgState((prev) => ({
        ...prev,
        accounts: [account, ...prev.accounts],
      }));
      notify(`Conta "${account.name}" criada.`);
      return account;
    },
    [notify, updateMesaMsgState]
  );

  const handleMesaUpdateAccount = useCallback(
    async (
      accountId: string,
      patch: { name: string; subtitle: string; avatar?: string }
    ) => {
      const compactAvatar =
        patch.avatar && patch.avatar.length > 45000
          ? await compressDataUrlForP2P(patch.avatar, 96, 0.72)
          : patch.avatar;
      let nextSnap = mesaMsgStateRef.current;
      updateMesaMsgState((prev) => {
        const accounts = prev.accounts.map((a) =>
          a.id === accountId
            ? {
                ...a,
                name: patch.name.trim() || a.name,
                subtitle: patch.subtitle.trim(),
                avatar: compactAvatar,
              }
            : a
        );
        nextSnap = { ...prev, accounts };
        return nextSnap;
      });
      const affected = new Set<string>();
      nextSnap.threads.forEach((t) => {
        if (t.accountA === accountId) affected.add(t.accountB);
        if (t.accountB === accountId) affected.add(t.accountA);
      });
      sendMesaMsgSyncAllConnected(nextSnap, Array.from(affected));
    },
    [sendMesaMsgSyncAllConnected, updateMesaMsgState]
  );

  const handleMesaDeleteAccount = useCallback(
    (accountId: string) => {
      const target = mesaMsgStateRef.current.accounts.find(
        (a) => a.id === accountId
      );
      if (!target || target.kind !== 'npc') return;
      setDialog({
        title: 'Excluir conta da Mesa',
        message: `Excluir a conta "${target.name}" e todas as conversas dela?`,
        confirmLabel: 'Excluir',
        danger: true,
        onConfirm: () => {
          const removedThreadKeys = mesaMsgStateRef.current.threads
            .filter((t) => t.accountA === accountId || t.accountB === accountId)
            .map((t) => t.key);

          const affectedGroups: MesaMsgGroup[] = [];
          let nextSnap = mesaMsgStateRef.current;
          updateMesaMsgState((prev) => {
            const nextGroups = (prev.groups || []).map((g) => {
              if (!g.memberAccountIds.includes(accountId)) return g;
              const updated: MesaMsgGroup = {
                ...g,
                memberAccountIds: g.memberAccountIds.filter(
                  (id) => id !== accountId
                ),
              };
              affectedGroups.push(updated);
              return updated;
            });
            nextSnap = {
              accounts: prev.accounts.filter((a) => a.id !== accountId),
              threads: prev.threads.filter(
                (t) => t.accountA !== accountId && t.accountB !== accountId
              ),
              groups: nextGroups,
            };
            return nextSnap;
          });

          if (
            mesaMsgActiveThreadKeyRef.current &&
            removedThreadKeys.includes(mesaMsgActiveThreadKeyRef.current)
          ) {
            setMesaMsgActiveThreadKey(null);
          }

          removedThreadKeys.forEach((threadKey) => {
            hostLinksRef.current.forEach((link) => {
              link.send({ type: 'mesa:msg_thread_removed', threadKey });
            });
          });
          affectedGroups.forEach((g) => {
            sendMesaGroupSyncAllConnected(nextSnap, g.memberAccountIds, g.id);
          });
          notify(`Conta "${target.name}" excluída.`);
        },
      });
    },
    [notify, sendMesaGroupSyncAllConnected, updateMesaMsgState]
  );

  const handleMesaConnectAccounts = useCallback(
    (fromAccountId: string, toAccountId: string, initialText?: string) => {
      if (!fromAccountId || !toAccountId || fromAccountId === toAccountId) {
        return '';
      }
      const threadKey = makeMesaThreadKey(fromAccountId, toAccountId);
      const now = Date.now();
      const [a, b] =
        fromAccountId < toAccountId
          ? [fromAccountId, toAccountId]
          : [toAccountId, fromAccountId];

      let nextSnap = mesaMsgStateRef.current;
      updateMesaMsgState((prev) => {
        const existing = prev.threads.find((t) => t.key === threadKey);
        const initialMessages: MesaMsgMessage[] = existing
          ? [...existing.messages]
          : [
              {
                id: uid(),
                threadKey,
                fromAccountId,
                toAccountId,
                senderKind: 'system',
                text: 'Chat conectado pela Mesa.',
                timestamp: now,
              },
            ];

        if (initialText && initialText.trim()) {
          initialMessages.push({
            id: uid(),
            threadKey,
            fromAccountId,
            toAccountId,
            senderKind: 'account',
            text: initialText.trim(),
            timestamp: now + 1,
          });
        }

        const updatedThread: MesaMsgThread = {
          key: threadKey,
          accountA: a,
          accountB: b,
          messages: initialMessages,
          updatedAt: now + 1,
        };

        const threads = existing
          ? prev.threads.map((t) => (t.key === threadKey ? updatedThread : t))
          : [updatedThread, ...prev.threads];

        nextSnap = { ...prev, threads };
        return nextSnap;
      });

      sendMesaMsgSyncAllConnected(nextSnap, [fromAccountId, toAccountId]);
      setMesaMsgActiveThreadKey(threadKey);
      return threadKey;
    },
    [sendMesaMsgSyncAllConnected, updateMesaMsgState]
  );

  const handleMesaHostSendMessage = useCallback(
    (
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
    ) => {
      const thread = mesaMsgStateRef.current.threads.find(
        (t) => t.key === threadKey
      );
      if (!thread) return;
      const toAccountId =
        thread.accountA === fromAccountId ? thread.accountB : thread.accountA;
      const now = Date.now();
      const newMsg: MesaMsgMessage = {
        id: uid(),
        threadKey,
        fromAccountId,
        toAccountId,
        senderKind: 'account',
        text,
        imageDataUrl,
        audioDataUrl: meta?.audioDataUrl,
        audioDuration: meta?.audioDuration,
        replyTo: meta?.replyTo,
        forwardedFrom: meta?.forwardedFrom,
        timestamp: now,
      };

      let nextSnap = mesaMsgStateRef.current;
      updateMesaMsgState((prev) => {
        const threads = prev.threads.map((t) =>
          t.key === threadKey
            ? { ...t, messages: [...t.messages, newMsg], updatedAt: now }
            : t
        );
        nextSnap = { ...prev, threads };
        return nextSnap;
      });

      sendMesaMsgSyncAllConnected(nextSnap, [fromAccountId, toAccountId]);
    },
    [sendMesaMsgSyncAllConnected, updateMesaMsgState]
  );

  const handleMesaClearThread = useCallback(
    (threadKey: string) => {
      const target = mesaMsgStateRef.current.threads.find(
        (t) => t.key === threadKey
      );
      if (!target) return;
      setDialog({
        title: 'Limpar conversa da Mesa',
        message: 'Apagar todas as mensagens desta conversa entre os personagens?',
        confirmLabel: 'Limpar',
        danger: true,
        onConfirm: () => {
          let nextSnap = mesaMsgStateRef.current;
          updateMesaMsgState((prev) => {
            const threads = prev.threads.map((t) =>
              t.key === threadKey ? { ...t, messages: [] } : t
            );
            nextSnap = { ...prev, threads };
            return nextSnap;
          });
          sendMesaMsgSyncAllConnected(nextSnap, [
            target.accountA,
            target.accountB,
          ]);
        },
      });
    },
    [sendMesaMsgSyncAllConnected, updateMesaMsgState]
  );

  const handleMesaDeleteThread = useCallback(
    (threadKey: string) => {
      const target = mesaMsgStateRef.current.threads.find(
        (t) => t.key === threadKey
      );
      if (!target) return;
      setDialog({
        title: 'Excluir conversa da Mesa',
        message: 'Remover este chat da Mesa para ambos os personagens?',
        confirmLabel: 'Excluir',
        danger: true,
        onConfirm: () => {
          updateMesaMsgState((prev) => ({
            ...prev,
            threads: prev.threads.filter((t) => t.key !== threadKey),
          }));
          if (mesaMsgActiveThreadKeyRef.current === threadKey) {
            setMesaMsgActiveThreadKey(null);
          }
          [target.accountA, target.accountB].forEach((accId) => {
            const acc = mesaMsgStateRef.current.accounts.find(
              (a) => a.id === accId
            );
            if (acc?.peerId) {
              hostLinksRef.current
                .get(acc.peerId)
                ?.send({ type: 'mesa:msg_thread_removed', threadKey });
            }
          });
        },
      });
    },
    [updateMesaMsgState]
  );

  const handleHostSendChannelMessage = useCallback(
    (
      text: string,
      imageDataUrl?: string,
      meta?: {
        replyTo?: MsgReplyRef;
        forwardedFrom?: string;
        audioDataUrl?: string;
        audioDuration?: number;
      }
    ) => {
      const cleanText = text.trim();
      if (!cleanText && !imageDataUrl && !meta?.audioDataUrl) return;
      const hostName = userRef.current.username || 'Mestre';
      const message: MasterChannelMessage = {
        id: uid(),
        authorName: hostName,
        text: cleanText,
        imageDataUrl,
        audioDataUrl: meta?.audioDataUrl,
        audioDuration: meta?.audioDuration,
        replyTo: meta?.replyTo,
        forwardedFrom: meta?.forwardedFrom,
        timestamp: Date.now(),
      };
      setMasterChannel((prev) => {
        const next = [...prev, message].slice(-150);
        masterChannelRef.current = next;
        saveMasterChannel(next);
        return next;
      });
      hostLinksRef.current.forEach((link) => {
        link.send({ type: 'mesa:channel_post', hostName, message });
      });
    },
    []
  );

  const handleHostDeleteChannelMessages = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const next = masterChannelRef.current.filter((m) => !idSet.has(m.id));
      masterChannelRef.current = next;
      saveMasterChannel(next);
      setMasterChannel(next);
      hostLinksRef.current.forEach((link) => {
        link.send({ type: 'mesa:channel_delete', ids });
      });
      notify(
        ids.length === 1
          ? 'Mensagem apagada para todos no canal.'
          : `${ids.length} mensagens apagadas para todos no canal.`
      );
    },
    [notify]
  );

  const handleMesaHostDeleteMessages = useCallback(
    (threadKey: string, ids: string[]) => {
      if (ids.length === 0) return;
      const target = mesaMsgStateRef.current.threads.find(
        (t) => t.key === threadKey
      );
      if (!target) return;
      const idSet = new Set(ids);
      const current = mesaMsgStateRef.current;
      const nextSnap: MesaMsgState = {
        ...current,
        threads: current.threads.map((t) =>
          t.key === threadKey
            ? { ...t, messages: t.messages.filter((m) => !idSet.has(m.id)) }
            : t
        ),
      };
      mesaMsgStateRef.current = nextSnap;
      saveMesaMsgState(nextSnap);
      setMesaMsgState(nextSnap);
      sendMesaMsgSyncAllConnected(nextSnap, [target.accountA, target.accountB]);
      notify(
        ids.length === 1
          ? 'Mensagem apagada para todos.'
          : `${ids.length} mensagens apagadas para todos.`
      );
    },
    [notify, sendMesaMsgSyncAllConnected]
  );

  const handleMesaHostDeleteGroupMessages = useCallback(
    (groupId: string, ids: string[]) => {
      if (ids.length === 0) return;
      const target = (mesaMsgStateRef.current.groups || []).find(
        (g) => g.id === groupId
      );
      if (!target) return;
      const idSet = new Set(ids);
      const current = mesaMsgStateRef.current;
      const nextSnap: MesaMsgState = {
        ...current,
        groups: (current.groups || []).map((g) =>
          g.id === groupId
            ? { ...g, messages: g.messages.filter((m) => !idSet.has(m.id)) }
            : g
        ),
      };
      mesaMsgStateRef.current = nextSnap;
      saveMesaMsgState(nextSnap);
      setMesaMsgState(nextSnap);
      if (target.memberAccountIds.length > 0) {
        sendMesaGroupSyncAllConnected(
          nextSnap,
          target.memberAccountIds,
          groupId
        );
      }
      notify(
        ids.length === 1
          ? 'Mensagem apagada para todos no grupo.'
          : `${ids.length} mensagens apagadas para todos no grupo.`
      );
    },
    [notify, sendMesaGroupSyncAllConnected]
  );

  const handleMsgDeleteMessages = useCallback(
    (chatId: string, ids: string[], scope: 'me' | 'all') => {
      const targetChat = msgChatsRef.current.find((c) => c.id === chatId);
      if (!targetChat || ids.length === 0) return;
      const idSet = new Set(ids);

      if (scope === 'me') {
        if (targetChat.source === 'mesa' || targetChat.source === 'group') {
          hideLocalMsgIds(ids);
        }
        updateMsgChats((prev) =>
          prev.map((c) =>
            c.id === chatId
              ? { ...c, messages: c.messages.filter((m) => !idSet.has(m.id)) }
              : c
          )
        );
        notify(
          ids.length === 1
            ? 'Mensagem apagada para você.'
            : `${ids.length} mensagens apagadas para você.`
        );
        return;
      }

      const now = Date.now();
      const eligibleIds = targetChat.messages
        .filter(
          (m) =>
            idSet.has(m.id) &&
            m.sender === 'me' &&
            now - m.timestamp <= DELETE_FOR_ALL_WINDOW_MS
        )
        .map((m) => m.id);

      if (eligibleIds.length === 0) {
        notify('Prazo de 15 min expirado ou mensagens de outro autor.');
        return;
      }

      if (targetChat.source === 'group') {
        if (
          mesaRole !== 'client' ||
          clientStatus !== 'connected' ||
          !clientLinkRef.current ||
          !targetChat.mesaMyAccountId ||
          !targetChat.mesaGroupId
        ) {
          notify('Conecte-se à Mesa para apagar mensagens para todos.');
          return;
        }
        clientLinkRef.current.send({
          type: 'mesa:group_delete',
          groupId: targetChat.mesaGroupId,
          fromAccountId: targetChat.mesaMyAccountId,
          ids: eligibleIds,
        });
      } else if (targetChat.source === 'mesa') {
        if (
          mesaRole !== 'client' ||
          clientStatus !== 'connected' ||
          !clientLinkRef.current ||
          !targetChat.mesaMyAccountId ||
          !targetChat.mesaPeerAccountId
        ) {
          notify('Conecte-se à Mesa para apagar mensagens para todos.');
          return;
        }
        clientLinkRef.current.send({
          type: 'mesa:msg_delete',
          fromAccountId: targetChat.mesaMyAccountId,
          toAccountId: targetChat.mesaPeerAccountId,
          ids: eligibleIds,
        });
      } else {
        const link = msgLinksByChatRef.current.get(chatId);
        if (!link) {
          notify('Chat offline. Reconecte para apagar para todos.');
          return;
        }
        link.send({ type: 'msg:delete', ids: eligibleIds });
      }

      const delSet = new Set(eligibleIds);
      updateMsgChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? { ...c, messages: c.messages.filter((m) => !delSet.has(m.id)) }
            : c
        )
      );
      const skipped = ids.length - eligibleIds.length;
      if (skipped > 0) {
        notify(
          `${eligibleIds.length} apagada(s) para todos. ${skipped} fora do prazo de 15 min ou de outro autor.`
        );
      } else {
        notify(
          eligibleIds.length === 1
            ? 'Mensagem apagada para todos.'
            : `${eligibleIds.length} mensagens apagadas para todos.`
        );
      }
    },
    [clientStatus, hideLocalMsgIds, mesaRole, notify, updateMsgChats]
  );

  const handleHostClearChannel = useCallback(() => {
    setDialog({
      title: 'Limpar Meta · Mestre',
      message:
        'Todas as mensagens do canal Mestre serão removidas para você e para os jogadores conectados.',
      confirmLabel: 'Limpar canal',
      danger: true,
      onConfirm: () => {
        setMasterChannel([]);
        masterChannelRef.current = [];
        saveMasterChannel([]);
        setChannelUnread(0);
        hostLinksRef.current.forEach((link) => {
          link.send({ type: 'mesa:channel_clear' });
        });
        notify('Meta · Mestre limpo.');
      },
    });
  }, [notify]);

  const handleSendMetaGeneralMessage = useCallback(
    (
      text: string,
      imageDataUrl?: string,
      meta?: {
        replyTo?: MsgReplyRef;
        forwardedFrom?: string;
        audioDataUrl?: string;
        audioDuration?: number;
      }
    ) => {
      const cleanText = text.trim();
      if (!cleanText && !imageDataUrl && !meta?.audioDataUrl) return;
      if (mesaRole === 'host') {
        const hostName = userRef.current.username || 'Mestre';
        const message: MasterChannelMessage = {
          id: uid(),
          authorName: hostName,
          authorIsHost: true,
          text: cleanText,
          imageDataUrl,
          audioDataUrl: meta?.audioDataUrl,
          audioDuration: meta?.audioDuration,
          replyTo: meta?.replyTo,
          forwardedFrom: meta?.forwardedFrom,
          timestamp: Date.now(),
        };
        setMetaGeneral((prev) => {
          const next = [...prev, message].slice(-150);
          metaGeneralRef.current = next;
          saveMetaGeneral(next);
          return next;
        });
        hostLinksRef.current.forEach((link) => {
          link.send({ type: 'mesa:meta_general_post', message });
        });
        return;
      }
      if (
        mesaRole !== 'client' ||
        clientStatus !== 'connected' ||
        !clientLinkRef.current
      ) {
        notify('Conecte-se à Mesa para enviar mensagens no Geral.');
        return;
      }
      const activeChar = charactersRef.current.find(
        (c) => c.id === clientCharacterId
      );
      const authorName =
        userRef.current.username || activeChar?.name || 'Jogador';
      const localMessage: MasterChannelMessage = {
        id: uid(),
        authorName,
        authorPeerId: 'self',
        authorIsHost: false,
        text: cleanText,
        imageDataUrl,
        audioDataUrl: meta?.audioDataUrl,
        audioDuration: meta?.audioDuration,
        replyTo: meta?.replyTo,
        forwardedFrom: meta?.forwardedFrom,
        timestamp: Date.now(),
      };
      if (clientMutedRef.current) {
        notify('Você está silenciado pelo Mestre e não pode enviar mensagens no Geral.');
        return;
      }
      const sent = clientLinkRef.current.send({
        type: 'mesa:meta_general_post',
        message: {
          ...localMessage,
          authorPeerId: undefined,
        },
      });
      if (!sent) {
        notify('Não foi possível enviar mensagem no Geral.');
        return;
      }
      setMetaGeneral((prev) => {
        const next = [...prev, localMessage].slice(-150);
        metaGeneralRef.current = next;
        saveMetaGeneral(next);
        return next;
      });
    },
    [clientCharacterId, clientStatus, mesaRole, notify]
  );

  const handleDeleteMetaGeneralMessages = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      if (mesaRole === 'host') {
        const idSet = new Set(ids);
        const next = metaGeneralRef.current.filter((m) => !idSet.has(m.id));
        metaGeneralRef.current = next;
        saveMetaGeneral(next);
        setMetaGeneral(next);
        hostLinksRef.current.forEach((link) => {
          link.send({ type: 'mesa:meta_general_delete', ids });
        });
        notify(
          ids.length === 1
            ? 'Mensagem apagada para todos no Geral.'
            : `${ids.length} mensagens apagadas para todos no Geral.`
        );
        return;
      }
      if (
        mesaRole !== 'client' ||
        clientStatus !== 'connected' ||
        !clientLinkRef.current
      ) {
        notify('Conecte-se à Mesa para apagar mensagens para todos.');
        return;
      }
      const idSet = new Set(ids);
      const now = Date.now();
      const eligible = metaGeneralRef.current
        .filter(
          (m) =>
            idSet.has(m.id) &&
            m.authorPeerId === 'self' &&
            now - m.timestamp <= DELETE_FOR_ALL_WINDOW_MS
        )
        .map((m) => m.id);
      if (eligible.length === 0) {
        notify('Prazo de 15 minutos expirado para apagar para todos.');
        return;
      }
      const eligibleSet = new Set(eligible);
      const next = metaGeneralRef.current.filter((m) => !eligibleSet.has(m.id));
      metaGeneralRef.current = next;
      saveMetaGeneral(next);
      setMetaGeneral(next);
      clientLinkRef.current.send({
        type: 'mesa:meta_general_delete',
        ids: eligible,
      });
      notify(
        eligible.length === 1
          ? 'Mensagem apagada para todos no Geral.'
          : `${eligible.length} mensagens apagadas para todos no Geral.`
      );
    },
    [clientStatus, mesaRole, notify]
  );

  const handleHostClearMetaGeneral = useCallback(() => {
    setDialog({
      title: 'Limpar Meta · Geral',
      message:
        'Todas as mensagens do chat Geral serão removidas para você e para os jogadores conectados.',
      confirmLabel: 'Limpar geral',
      danger: true,
      onConfirm: () => {
        setMetaGeneral([]);
        metaGeneralRef.current = [];
        saveMetaGeneral([]);
        setMetaGeneralUnread(0);
        hostLinksRef.current.forEach((link) => {
          link.send({ type: 'mesa:meta_general_clear' });
        });
        notify('Meta · Geral limpo.');
      },
    });
  }, [notify]);

  const handleMesaCreateGroup = useCallback(
    async (data: {
      name: string;
      description: string;
      avatar?: string;
      memberAccountIds: string[];
    }): Promise<MesaMsgGroup> => {
      const now = Date.now();
      const groupId = `grp_${uid()}`;
      const uniqueMembers = Array.from(new Set(data.memberAccountIds));
      const compressedAvatar = data.avatar
        ? await compressDataUrlForP2P(data.avatar, 128, 0.78)
        : undefined;
      const hostName = userRef.current.username || 'Mestre';
      const systemMsgs: MesaMsgGroupMessage[] = [
        {
          id: uid(),
          groupId,
          senderAccountId: 'system',
          senderName: 'Sistema',
          senderKind: 'system',
          text:
            uniqueMembers.length === 0
              ? `Grupo criado por ${hostName}`
              : `Grupo criado por ${hostName} com ${uniqueMembers.length} ${
                  uniqueMembers.length === 1 ? 'membro' : 'membros'
                }`,
          timestamp: now,
        },
      ];
      const newGroup: MesaMsgGroup = {
        id: groupId,
        name: data.name.trim() || 'Novo grupo',
        description: data.description.trim(),
        avatar: compressedAvatar,
        memberAccountIds: uniqueMembers,
        messages: systemMsgs,
        createdAt: now,
        updatedAt: now,
      };
      const nextSnap: MesaMsgState = {
        ...mesaMsgStateRef.current,
        groups: [newGroup, ...(mesaMsgStateRef.current.groups || [])],
      };
      mesaMsgStateRef.current = nextSnap;
      saveMesaMsgState(nextSnap);
      setMesaMsgState(nextSnap);
      if (uniqueMembers.length > 0) {
        sendMesaGroupSyncAllConnected(nextSnap, uniqueMembers, groupId);
      }
      setMesaMsgActiveThreadKey(null);
      setMesaMsgActiveGroupId(groupId);
      notify(`Grupo "${newGroup.name}" criado.`);
      return newGroup;
    },
    [notify, sendMesaGroupSyncAllConnected]
  );

  const handleMesaUpdateGroup = useCallback(
    async (
      groupId: string,
      patch: { name: string; description: string; avatar?: string | null }
    ) => {
      const target = (mesaMsgStateRef.current.groups || []).find(
        (g) => g.id === groupId
      );
      if (!target) return;
      const nextAvatar =
        patch.avatar === null
          ? undefined
          : patch.avatar !== undefined
          ? await compressDataUrlForP2P(patch.avatar, 128, 0.78)
          : target.avatar;
      const current = mesaMsgStateRef.current;
      const nextSnap: MesaMsgState = {
        ...current,
        groups: (current.groups || []).map((g) =>
          g.id === groupId
            ? {
                ...g,
                name: patch.name.trim() || g.name,
                description: patch.description.trim(),
                avatar: nextAvatar,
              }
            : g
        ),
      };
      mesaMsgStateRef.current = nextSnap;
      saveMesaMsgState(nextSnap);
      setMesaMsgState(nextSnap);
      sendMesaGroupSyncAllConnected(nextSnap, target.memberAccountIds, groupId);
      notify('Grupo atualizado.');
    },
    [notify, sendMesaGroupSyncAllConnected]
  );

  const handleMesaAddGroupMembers = useCallback(
    (groupId: string, accountIds: string[]) => {
      const target = (mesaMsgStateRef.current.groups || []).find(
        (g) => g.id === groupId
      );
      if (!target) return;
      const toAdd = Array.from(new Set(accountIds)).filter(
        (id) => !target.memberAccountIds.includes(id)
      );
      if (toAdd.length === 0) return;
      const hostName = userRef.current.username || 'Mestre';
      const now = Date.now();
      const addedNames = toAdd
        .map(
          (id) =>
            mesaMsgStateRef.current.accounts.find((a) => a.id === id)?.name ||
            'Membro'
        )
        .join(', ');
      const sysMsg: MesaMsgGroupMessage = {
        id: uid(),
        groupId,
        senderAccountId: 'system',
        senderName: 'Sistema',
        senderKind: 'system',
        text: `${hostName} adicionou ${addedNames}`,
        timestamp: now,
      };
      const mergedMembers = [...target.memberAccountIds, ...toAdd];
      const current = mesaMsgStateRef.current;
      const nextSnap: MesaMsgState = {
        ...current,
        groups: (current.groups || []).map((g) =>
          g.id === groupId
            ? {
                ...g,
                memberAccountIds: mergedMembers,
                messages: [...g.messages, sysMsg].slice(-150),
                updatedAt: now,
              }
            : g
        ),
      };
      mesaMsgStateRef.current = nextSnap;
      saveMesaMsgState(nextSnap);
      setMesaMsgState(nextSnap);
      sendMesaGroupSyncAllConnected(nextSnap, mergedMembers, groupId);
      notify(
        `${toAdd.length === 1 ? 'Membro adicionado' : 'Membros adicionados'} ao grupo.`
      );
    },
    [notify, sendMesaGroupSyncAllConnected]
  );

  const handleMesaRemoveGroupMember = useCallback(
    (groupId: string, accountId: string) => {
      const target = (mesaMsgStateRef.current.groups || []).find(
        (g) => g.id === groupId
      );
      if (!target || !target.memberAccountIds.includes(accountId)) return;
      const hostName = userRef.current.username || 'Mestre';
      const removedAcc = mesaMsgStateRef.current.accounts.find(
        (a) => a.id === accountId
      );
      const now = Date.now();
      const sysMsg: MesaMsgGroupMessage = {
        id: uid(),
        groupId,
        senderAccountId: 'system',
        senderName: 'Sistema',
        senderKind: 'system',
        text: `${hostName} removeu ${removedAcc?.name || 'um membro'}`,
        timestamp: now,
      };
      const remaining = target.memberAccountIds.filter((id) => id !== accountId);
      const current = mesaMsgStateRef.current;
      const nextSnap: MesaMsgState = {
        ...current,
        groups: (current.groups || []).map((g) =>
          g.id === groupId
            ? {
                ...g,
                memberAccountIds: remaining,
                messages: [...g.messages, sysMsg].slice(-150),
                updatedAt: now,
              }
            : g
        ),
      };
      mesaMsgStateRef.current = nextSnap;
      saveMesaMsgState(nextSnap);
      setMesaMsgState(nextSnap);
      if (removedAcc?.peerId) {
        hostLinksRef.current
          .get(removedAcc.peerId)
          ?.send({ type: 'mesa:group_removed', groupId });
      }
      if (remaining.length > 0) {
        sendMesaGroupSyncAllConnected(nextSnap, remaining, groupId);
      }
      notify(`${removedAcc?.name || 'Membro'} removido do grupo.`);
    },
    [notify, sendMesaGroupSyncAllConnected]
  );

  const handleMesaHostSendGroupMessage = useCallback(
    (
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
    ) => {
      const cleanText = text.trim();
      if (!cleanText && !imageDataUrl && !meta?.audioDataUrl) return;
      const target = (mesaMsgStateRef.current.groups || []).find(
        (g) => g.id === groupId
      );
      if (!target) return;
      const now = Date.now();
      const isHostSender = senderAccountId === 'host' || !senderAccountId;
      const senderAcc = isHostSender
        ? null
        : mesaMsgStateRef.current.accounts.find((a) => a.id === senderAccountId);
      const newMsg: MesaMsgGroupMessage = {
        id: uid(),
        groupId,
        senderAccountId: isHostSender
          ? 'host'
          : senderAcc?.id || 'host',
        senderName: isHostSender
          ? userRef.current.username || 'Mestre'
          : senderAcc?.name || userRef.current.username || 'Mestre',
        senderAvatar: isHostSender
          ? pickAvatarForTransport(userRef.current.pfp)
          : pickAvatarForTransport(senderAcc?.avatar),
        senderKind: isHostSender || !senderAcc ? 'host' : 'account',
        text: cleanText,
        imageDataUrl,
        audioDataUrl: meta?.audioDataUrl,
        audioDuration: meta?.audioDuration,
        replyTo: meta?.replyTo,
        forwardedFrom: meta?.forwardedFrom,
        timestamp: now,
      };
      const current = mesaMsgStateRef.current;
      const nextSnap: MesaMsgState = {
        ...current,
        groups: (current.groups || []).map((g) =>
          g.id === groupId
            ? {
                ...g,
                messages: [...g.messages, newMsg].slice(-150),
                updatedAt: now,
              }
            : g
        ),
      };
      mesaMsgStateRef.current = nextSnap;
      saveMesaMsgState(nextSnap);
      setMesaMsgState(nextSnap);
      if (target.memberAccountIds.length > 0) {
        sendMesaGroupSyncAllConnected(
          nextSnap,
          target.memberAccountIds,
          groupId
        );
      }
    },
    [pickAvatarForTransport, sendMesaGroupSyncAllConnected]
  );

  const handleMesaClearGroup = useCallback(
    (groupId: string) => {
      const target = (mesaMsgStateRef.current.groups || []).find(
        (g) => g.id === groupId
      );
      if (!target) return;
      setDialog({
        title: 'Limpar mensagens do grupo',
        message: `Apagar todas as mensagens de "${target.name}" para você e os membros?`,
        confirmLabel: 'Limpar',
        danger: true,
        onConfirm: () => {
          const current = mesaMsgStateRef.current;
          const nextSnap: MesaMsgState = {
            ...current,
            groups: (current.groups || []).map((g) =>
              g.id === groupId ? { ...g, messages: [] } : g
            ),
          };
          mesaMsgStateRef.current = nextSnap;
          saveMesaMsgState(nextSnap);
          setMesaMsgState(nextSnap);
          if (target.memberAccountIds.length > 0) {
            sendMesaGroupSyncAllConnected(
              nextSnap,
              target.memberAccountIds,
              groupId
            );
          }
          notify('Mensagens do grupo limpas.');
        },
      });
    },
    [notify, sendMesaGroupSyncAllConnected]
  );

  const handleMesaDeleteGroup = useCallback(
    (groupId: string) => {
      const target = (mesaMsgStateRef.current.groups || []).find(
        (g) => g.id === groupId
      );
      if (!target) return;
      setDialog({
        title: 'Excluir grupo',
        message: `Excluir o grupo "${target.name}" e remover o histórico para todos os membros?`,
        confirmLabel: 'Excluir grupo',
        danger: true,
        onConfirm: () => {
          updateMesaMsgState((prev) => ({
            ...prev,
            groups: (prev.groups || []).filter((g) => g.id !== groupId),
          }));
          if (mesaMsgActiveGroupIdRef.current === groupId) {
            setMesaMsgActiveGroupId(null);
          }
          target.memberAccountIds.forEach((accId) => {
            const acc = mesaMsgStateRef.current.accounts.find(
              (a) => a.id === accId
            );
            if (acc?.peerId) {
              hostLinksRef.current
                .get(acc.peerId)
                ?.send({ type: 'mesa:group_removed', groupId });
            }
          });
          notify(`Grupo "${target.name}" excluído.`);
        },
      });
    },
    [notify, updateMesaMsgState]
  );

  const handleMesaConnectHostIdentity = useCallback(
    async (
      targetAccountId: string,
      source: {
        id: string;
        name: string;
        subtitle: string;
        avatar?: string;
      },
      initialText?: string
    ): Promise<{ threadKey: string; fromAccountId: string }> => {
      const fromAccountId = source.id;
      if (!targetAccountId || !fromAccountId || targetAccountId === fromAccountId) {
        return { threadKey: '', fromAccountId };
      }
      const compactAvatar = source.avatar
        ? await compressDataUrlForP2P(source.avatar, 96, 0.72)
        : undefined;
      const now = Date.now();
      const current = mesaMsgStateRef.current;
      const existingAcc = current.accounts.find((a) => a.id === fromAccountId);
      const selfAccount: MesaMsgAccount = {
        id: fromAccountId,
        kind: 'npc',
        name: source.name.trim() || userRef.current.username || 'Mestre',
        subtitle: source.subtitle.trim() || 'Mestre',
        avatar: compactAvatar,
        online: true,
        isHostSelf: true,
        createdAt: existingAcc?.createdAt || now,
      };
      const accounts = existingAcc
        ? current.accounts.map((a) => (a.id === fromAccountId ? selfAccount : a))
        : [selfAccount, ...current.accounts];

      const threadKey = makeMesaThreadKey(fromAccountId, targetAccountId);
      const [a, b] =
        fromAccountId < targetAccountId
          ? [fromAccountId, targetAccountId]
          : [targetAccountId, fromAccountId];
      const existingThread = current.threads.find((t) => t.key === threadKey);
      const initialMessages: MesaMsgMessage[] = existingThread
        ? [...existingThread.messages]
        : [
            {
              id: uid(),
              threadKey,
              fromAccountId,
              toAccountId: targetAccountId,
              senderKind: 'system',
              text: 'Chat conectado pela Mesa.',
              timestamp: now,
            },
          ];
      if (initialText && initialText.trim()) {
        initialMessages.push({
          id: uid(),
          threadKey,
          fromAccountId,
          toAccountId: targetAccountId,
          senderKind: 'account',
          text: initialText.trim(),
          timestamp: now + 1,
        });
      }
      const updatedThread: MesaMsgThread = {
        key: threadKey,
        accountA: a,
        accountB: b,
        messages: initialMessages,
        updatedAt: now + 1,
      };
      const threads = existingThread
        ? current.threads.map((t) => (t.key === threadKey ? updatedThread : t))
        : [updatedThread, ...current.threads];

      const nextSnap: MesaMsgState = {
        ...current,
        accounts,
        threads,
      };
      mesaMsgStateRef.current = nextSnap;
      saveMesaMsgState(nextSnap);
      setMesaMsgState(nextSnap);

      sendMesaMsgSyncAllConnected(nextSnap, [fromAccountId, targetAccountId]);
      setMesaMsgActiveGroupId(null);
      setMesaMsgActiveThreadKey(threadKey);
      return { threadKey, fromAccountId };
    },
    [sendMesaMsgSyncAllConnected]
  );

  const handleMsgUpdateIdentity = useCallback(
    (next: MsgIdentity) => {
      setMsgIdentity(next);
      saveMsgIdentity(next);
      msgIdentityRef.current = next;
      msgLinksByChatRef.current.forEach((link) => {
        void sendMsgHello(link);
      });
      // Keep host:identity account synced with Mesa threads/groups if active
      const current = mesaMsgStateRef.current;
      const hostSelfAcc = current.accounts.find((a) => a.id === 'host:identity');
      if (hostSelfAcc) {
        void (async () => {
          const compactAvatar = next.avatar
            ? await compressDataUrlForP2P(next.avatar, 96, 0.72)
            : undefined;
          const latest = mesaMsgStateRef.current;
          const updatedAccounts = latest.accounts.map((a) =>
            a.id === 'host:identity'
              ? {
                  ...a,
                  name: next.displayName.trim() || userRef.current.username || 'Mestre',
                  subtitle: next.subtitle.trim() || 'Mestre',
                  avatar: compactAvatar,
                  isHostSelf: true,
                }
              : a
          );
          const nextSnap: MesaMsgState = { ...latest, accounts: updatedAccounts };
          mesaMsgStateRef.current = nextSnap;
          saveMesaMsgState(nextSnap);
          setMesaMsgState(nextSnap);
          const affected = new Set<string>();
          nextSnap.threads.forEach((t) => {
            if (t.accountA === 'host:identity') affected.add(t.accountB);
            if (t.accountB === 'host:identity') affected.add(t.accountA);
          });
          if (affected.size > 0) {
            sendMesaMsgSyncAllConnected(nextSnap, Array.from(affected));
          }
          (nextSnap.groups || []).forEach((g) => {
            if (g.memberAccountIds.includes('host:identity')) {
              sendMesaGroupSyncAllConnected(nextSnap, g.memberAccountIds, g.id);
            }
          });
        })();
      }
    },
    [sendMesaGroupSyncAllConnected, sendMesaMsgSyncAllConnected, sendMsgHello]
  );

  const handleMsgSelectChat = useCallback(
    (chatId: string | null) => {
      setMsgActiveChatId(chatId);
      if (!chatId) return;
      const target = msgChatsRef.current.find((c) => c.id === chatId);
      const unreadThemIds = target
        ? target.messages
            .filter((m) => m.sender === 'them' && !m.read)
            .map((m) => m.id)
            .slice(-60)
        : [];
      if (unreadThemIds.length > 0 && target?.source !== 'mesa' && target?.source !== 'group') {
        const link = msgLinksByChatRef.current.get(chatId);
        link?.send({ type: 'msg:read', ids: unreadThemIds });
      }
      updateMsgChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                unread: 0,
                messages:
                  unreadThemIds.length > 0
                    ? c.messages.map((m) =>
                        m.sender === 'them' && !m.read ? { ...m, read: true } : m
                      )
                    : c.messages,
              }
            : c
        )
      );
    },
    [updateMsgChats]
  );

  const handleMsgRenameChat = useCallback(
    (chatId: string, name: string, subtitle: string) => {
      updateMsgChats((prev) =>
        prev.map((c) => (c.id === chatId ? { ...c, name, subtitle } : c))
      );
    },
    [updateMsgChats]
  );

  const handleMsgClearChat = useCallback(
    (chatId: string) => {
      setDialog({
        title: 'Limpar mensagens',
        message: 'Apagar todas as mensagens desta conversa?',
        confirmLabel: 'Limpar',
        danger: true,
        onConfirm: () => {
          updateMsgChats((prev) =>
            prev.map((c) => (c.id === chatId ? { ...c, messages: [] } : c))
          );
        },
      });
    },
    [updateMsgChats]
  );

  const handleMsgDeleteChat = useCallback(
    (chatId: string) => {
      setDialog({
        title: 'Excluir conversa',
        message: 'Excluir este chat e todo o histórico de mensagens?',
        confirmLabel: 'Excluir',
        danger: true,
        onConfirm: () => {
          const link = msgLinksByChatRef.current.get(chatId);
          link?.close();
          msgLinksByChatRef.current.delete(chatId);
          setMsgOnlineChatIds((prev) => prev.filter((id) => id !== chatId));
          setMsgTypingChatIds((prev) => prev.filter((id) => id !== chatId));
          if (msgActiveChatId === chatId) setMsgActiveChatId(null);
          updateMsgChats((prev) => prev.filter((c) => c.id !== chatId));
        },
      });
    },
    [msgActiveChatId, updateMsgChats]
  );

  const handleMsgDisconnectChat = useCallback((chatId: string) => {
    const link = msgLinksByChatRef.current.get(chatId);
    link?.close();
    msgLinksByChatRef.current.delete(chatId);
    setMsgOnlineChatIds((prev) => prev.filter((id) => id !== chatId));
    setMsgTypingChatIds((prev) => prev.filter((id) => id !== chatId));
  }, []);

  const handleDeletePlugin = useCallback(
    (plugin: PluginDefinition) => {
      if (plugin.builtin) return;
      setDialog({
        title: 'Excluir plugin',
        message: `Excluir "${plugin.name}"? Fichas criadas nele manterão os dados salvos.`,
        confirmLabel: 'Excluir',
        danger: true,
        onConfirm: () => {
          setPlugins((prev) => {
            const next = prev.filter((p) => p.id !== plugin.id);
            savePlugins(next);
            return next;
          });
          notify('Plugin excluído.');
        },
      });
    },
    [notify]
  );

  const applyLocalCharacterChange = useCallback(
    (updated: Character) => {
      if (
        (draftCharacter && updated.id === draftCharacter.id) ||
        ((view === 'sheet' || view === 'split') && updated.id === currentId)
      ) {
        setDraftDirtyState(true);
        setDraftCharacter(updated);
        return;
      }
      updateCharacters((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c))
      );
      syncLocalCharacterToHost(updated);
    },
    [currentId, draftCharacter, setDraftDirtyState, syncLocalCharacterToHost, updateCharacters, view]
  );

  const handleSaveSheetDraft = useCallback(() => {
    const target =
      (draftCharacter && draftCharacter.id === currentId ? draftCharacter : null) ??
      characters.find((c) => c.id === currentId) ??
      null;
    if (!target) return;
    const alreadyExists = characters.some((c) => c.id === target.id);
    if (!alreadyExists) {
      const saved: Character = {
        ...target,
        creationMode: false,
        updatedAt: Date.now(),
      };
      updateCharacters((prev) =>
        prev.some((c) => c.id === saved.id)
          ? prev.map((c) => (c.id === saved.id ? saved : c))
          : [...prev, saved]
      );
      setDraftCharacter(saved);
      setDraftDirtyState(false);
      syncLocalCharacterToHost(saved);
      notify('Ficha salva com sucesso.');
      return;
    }
    if (!draftDirtyRef.current) {
      notify('Nenhuma alteração para salvar.');
      return;
    }
    const saved: Character = {
      ...target,
      updatedAt: Date.now(),
    };
    updateCharacters((prev) =>
      prev.map((c) => (c.id === saved.id ? saved : c))
    );
    setDraftCharacter(saved);
    setDraftDirtyState(false);
    syncLocalCharacterToHost(saved);
    notify('Alterações salvas.');
  }, [
    characters,
    currentId,
    draftCharacter,
    notify,
    setDraftDirtyState,
    syncLocalCharacterToHost,
    updateCharacters,
  ]);

  const guardLeaveSheetDraft = useCallback(
    (onLeave: () => void) => {
      if (draftCharacter && currentId === draftCharacter.id) {
        const alreadyExists = characters.some((c) => c.id === draftCharacter.id);
        if (draftDirtyRef.current) {
          setDialog({
            title: alreadyExists ? 'Descartar alterações?' : 'Descartar ficha?',
            message: alreadyExists
              ? 'As alterações feitas nesta ficha ainda não foram salvas. Se sair agora, elas serão perdidas.'
              : 'Esta ficha ainda não foi concluída. Se sair agora, ela não será salva.',
            confirmLabel: 'Descartar',
            danger: true,
            onConfirm: () => {
              setDraftCharacter(null);
              setDraftDirtyState(false);
              if (!alreadyExists) {
                setCurrentId(null);
              }
              onLeave();
            },
          });
          return;
        }
        setDraftCharacter(null);
        setDraftDirtyState(false);
        if (!alreadyExists) {
          setCurrentId(null);
        }
      }
      onLeave();
    },
    [characters, currentId, draftCharacter, setDraftDirtyState]
  );

  const openSettings = useCallback(
    (tab: SettingsTabId = 'general') => {
      if (view === 'welcome') {
        setSettingsInitialTab(tab);
        setSettingsTabRequestId((n) => n + 1);
        setShowSettings(true);
        return;
      }
      guardLeaveSheetDraft(() => {
        setSettingsInitialTab(tab);
        setSettingsTabRequestId((n) => n + 1);
        setShowSettings(false);
        setInspectingPeerId(null);
        setView('settings');
      });
    },
    [guardLeaveSheetDraft, view]
  );

  const handleBackFromSheet = useCallback(() => {
    guardLeaveSheetDraft(() => {
      setCurrentId(null);
      setView('list');
    });
  }, [guardLeaveSheetDraft]);

  const createCharacterWithPlugin = (plugin?: PluginDefinition) => {
    const nc: Character = newCharacter(plugin);
    setDraftCharacter(nc);
    setDraftDirtyState(false);
    setCurrentId(nc.id);
    setActiveTab('identidade');
    setShowNewCharPicker(false);
    setView(settings.template === 'split' && canSplit ? 'split' : 'sheet');
  };

  const handleCreateCharacter = () => {
    if (enabledSystemPlugins.length === 0) {
      notify('Ative ao menos um sistema em Plugins para criar uma ficha.');
      setView('plugins');
      return;
    }
    if (enabledSystemPlugins.length === 1) {
      createCharacterWithPlugin(enabledSystemPlugins[0]);
      return;
    }
    setShowNewCharPicker(true);
  };

  const handleOpenCharacter = (id: string) => {
    const target = characters.find((c) => c.id === id);
    if (target) {
      setDraftCharacter({ ...target });
      setDraftDirtyState(false);
    } else {
      setDraftCharacter(null);
      setDraftDirtyState(false);
    }
    setCurrentId(id);
    setActiveTab('identidade');
    setView(settings.template === 'split' && canSplit ? 'split' : 'sheet');
  };

  const handleDeleteCharacter = (target: Character) => {
    const isUnsavedDraft =
      Boolean(draftCharacter && target.id === draftCharacter.id) &&
      !characters.some((c) => c.id === target.id);
    if (isUnsavedDraft) {
      setDialog({
        title: 'Descartar ficha?',
        message:
          'Esta ficha ainda não foi concluída. Descartar o rascunho atual?',
        confirmLabel: 'Descartar',
        danger: true,
        onConfirm: () => {
          setDraftCharacter(null);
          setDraftDirtyState(false);
          setCurrentId(null);
          setView('list');
        },
      });
      return;
    }
    const label = target.name ? `"${target.name}"` : 'este personagem';
    setDialog({
      title: 'Excluir personagem',
      message: `Excluir ${label}? Essa ação não pode ser desfeita.`,
      confirmLabel: 'Excluir',
      danger: true,
      onConfirm: () => {
        if (draftCharacter && draftCharacter.id === target.id) {
          setDraftCharacter(null);
          setDraftDirtyState(false);
        }
        updateCharacters((prev) => prev.filter((c) => c.id !== target.id));
        if (currentId === target.id) {
          setCurrentId(null);
          setView('list');
        }
      },
    });
  };

  const handleImportCharacters = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const list = Array.isArray(parsed)
          ? parsed
          : parsed.characters && Array.isArray(parsed.characters)
          ? parsed.characters
          : [parsed];
        const normalized = list.map((raw: unknown) => {
          const c = normalizeCharacter(raw);
          return { ...c, id: uid() };
        });
        updateCharacters((prev) => [...prev, ...normalized]);
        notify(`${normalized.length} ficha(s) importada(s).`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'JSON inválido';
        setDialog({
          title: 'Erro ao importar',
          message: msg,
          alertOnly: true,
        });
      }
    };
    reader.readAsText(file);
  };

  const handleAddBook = async (file: File) => {
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      notify('Selecione um arquivo PDF válido.');
      return;
    }
    try {
      await booksDBAdd(file.name, file);
      await refreshBooks();
      notify('Livro adicionado com sucesso.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      setDialog({
        title: 'Erro ao salvar PDF',
        message: msg,
        alertOnly: true,
      });
    }
  };

  const handleDeleteBook = (book: BookRecord) => {
    setDialog({
      title: 'Excluir livro',
      message: `Excluir "${book.name}"? Essa ação não pode ser desfeita.`,
      confirmLabel: 'Excluir',
      danger: true,
      onConfirm: async () => {
        try {
          await booksDBDelete(book.id);
          if (currentBookId === book.id) setCurrentBookId(null);
          await refreshBooks();
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Erro desconhecido';
          notify(`Erro ao excluir: ${msg}`);
        }
      },
    });
  };

  const handleImageFileSelect = (file: File, target: 'portrait' | 'user') => {
    if (!file.type.startsWith('image/')) {
      notify('Selecione um arquivo de imagem.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      notify('Imagem muito grande (máximo 20 MB).');
      return;
    }
    setCropTask({ file, target });
  };

  const getPluginForCharacter = useCallback(
    (char: Character | null): PluginDefinition | null => {
      if (!char) return corePlugin;
      const sid = char.systemId || CORE_GRIMORIO_PLUGIN_ID;
      const found = pluginMap.get(sid);
      if (found) return found;
      if (sid === CORE_GRIMORIO_PLUGIN_ID) return corePlugin;
      if (char.customData) {
        return {
          id: sid,
          name: 'Sistema personalizado (arquivado)',
          version: '1.0.0',
          author: '',
          description: '',
          origin: 'user',
          kind: 'system',
          enabled: true,
          builtin: false,
          systemSchema: ensureV2Schema({
            metaLabel: 'Arquétipo',
            levelLabel: 'Nível',
            attributes: Object.keys(char.customData.attributes).map((k, idx) => ({
              id: `fb-a-${idx}`,
              key: k,
              label: k,
              defaultValue: char.customData!.attributes[k] ?? 0,
            })),
            resources: Object.entries(char.customData.resources).map(([k, v], idx) => ({
              id: `fb-r-${idx}`,
              key: k,
              label: k,
              defaultMax: Math.max(10, v.current ?? 10),
              allowNegative: false,
            })),
            skills: Object.keys(char.customData.skills).map((name, idx) => ({
              id: `fb-s-${idx}`,
              name,
              defaultValue: char.customData!.skills[name] ?? 0,
            })),
            fields: Object.keys(char.customData.fields).map((k, idx) => ({
              id: `fb-f-${idx}`,
              key: k,
              label: k,
              multiline: false,
            })),
            lists: Object.keys(char.customData.lists).map((k, idx) => ({
              id: `fb-l-${idx}`,
              key: k,
              label: k,
              itemLabel: 'Item',
            })),
            diceShortcuts: [],
          }),
          updatedAt: char.updatedAt || 0,
        };
      }
      return corePlugin;
    },
    [pluginMap, corePlugin]
  );

  const sheetTargetCharacter = inspectedPlayer
    ? inspectedPlayer.character
    : currentCharacter;

  const activeSheetPlugin = getPluginForCharacter(sheetTargetCharacter);

  const activeSpellTarget = useMemo(() => {
    if (!sheetTargetCharacter || addSpellPersonaIdx === null) return null;
    if (addSpellPersonaIdx === -1) {
      const essence = sheetTargetCharacter.shadowEssence ?? defaultShadowEssence();
      return {
        name: 'Essência Cognitiva (Sombra)',
        spellsCount: essence.spells.length,
      };
    }
    const p = sheetTargetCharacter.personas[addSpellPersonaIdx];
    if (!p) return null;
    return {
      name: p.name || `Persona ${addSpellPersonaIdx + 1}`,
      spellsCount: p.spells.length,
    };
  }, [sheetTargetCharacter, addSpellPersonaIdx]);

  // Fullscreen Welcome View
  if (view === 'welcome') {
    return (
      <>
        <WelcomeScreen
          showWelcomeSetting={settings.showWelcome}
          onEnter={(dontShowAgain) => {
            try {
              localStorage.setItem(WELCOME_SEEN_KEY, '1');
            } catch {
              // ignore
            }
            updateSettings({ showWelcome: !dontShowAgain });
            setView('list');
          }}
          onOpenSettings={() => openSettings('general')}
        />
        <SettingsModal
          open={showSettings}
          onClose={() => setShowSettings(false)}
          settings={settings}
          onUpdateSettings={updateSettings}
          user={user}
          onUpdateUser={updateUser}
          onSelectUserPfp={(file) => handleImageFileSelect(file, 'user')}
          currentCharacter={currentCharacter}
          onToggleCreationMode={(mode) => {
            if (!currentCharacter) return;
            applyLocalCharacterChange({ ...currentCharacter, creationMode: mode });
          }}
          onPreviewWelcome={() => setView('welcome')}
          onOpenAbout={() => setShowAbout(true)}
          canSplit={canSplit}
          onClearMsgStorage={() => {
            setMsgChats([]);
            msgChatsRef.current = [];
            setMsgActiveChatId(null);
            const emptyMesa = { accounts: [], threads: [], groups: [] };
            setMesaMsgState(emptyMesa);
            mesaMsgStateRef.current = emptyMesa;
            setMesaMsgActiveThreadKey(null);
            setMesaMsgActiveGroupId(null);
            setMasterChannel([]);
            masterChannelRef.current = [];
            setMetaGeneral([]);
            metaGeneralRef.current = [];
            setChannelUnread(0);
            setMetaGeneralUnread(0);
          }}
          onNotify={notify}
          initialTab={settingsInitialTab}
        />
        <AboutModal
          open={showAbout}
          onClose={() => setShowAbout(false)}
          onOpenDocs={() => openSettings('docs')}
        />
        <CropModal
          file={cropTask?.file ?? null}
          onCancel={() => setCropTask(null)}
          onError={(msg) => notify(msg)}
          onConfirm={(dataUrl) => {
            if (cropTask?.target === 'user') updateUser({ pfp: dataUrl });
            setCropTask(null);
          }}
        />
        {toast && <ToastBanner message={toast} />}
      </>
    );
  }

  // Fullscreen PDF Reader View
  if (view === 'reader') {
    return (
      <>
        <Suspense fallback={<LazyViewFallback />}>
          <PdfReader
            bookId={currentBookId}
            canSplit={canSplit}
            hasActiveCharacter={Boolean(currentCharacter)}
            onBack={() => {
              setCurrentBookId(null);
              setView('books');
            }}
            onToggleSplit={() => {
              if (currentCharacter && canSplit) setView('split');
            }}
            onError={(msg) => notify(msg)}
          />
        </Suspense>
        {toast && <ToastBanner message={toast} />}
      </>
    );
  }

  // Split View (Sheet Left + PDF / Book Picker Right)
  if (view === 'split' && currentCharacter && canSplit) {
    const ratio = Math.max(0.25, Math.min(0.75, settings.splitRatio || 0.5));

    return (
      <div
        ref={splitWrapRef}
        className="fixed inset-0 flex overflow-hidden bg-[var(--bg-canvas)]"
        onPointerMove={(e) => {
          if (!draggingSplitRef.current || !splitWrapRef.current) return;
          const rect = splitWrapRef.current.getBoundingClientRect();
          const nextRatio = Math.max(
            0.25,
            Math.min(0.75, (e.clientX - rect.left) / rect.width)
          );
          updateSettings({ splitRatio: nextRatio });
        }}
        onPointerUp={() => {
          draggingSplitRef.current = false;
          document.body.style.cursor = '';
        }}
      >
        <div
          className="h-full overflow-y-auto px-5 py-5"
          style={{ width: `${(ratio * 100).toFixed(2)}%` }}
        >
          {renderSheetElement(currentCharacter, {
            tab: activeTab,
            onChangeTab: setActiveTab,
            onChangeCharacter: applyLocalCharacterChange,
            onBack: handleBackFromSheet,
            onDelete: () => handleDeleteCharacter(currentCharacter),
            onSaveDraft: handleSaveSheetDraft,
            hasUnsavedChanges: draftDirty,
            isSplit: true,
            canSplit,
            onToggleSplit: () => setView('sheet'),
          })}
        </div>

        <div
          role="separator"
          aria-orientation="vertical"
          title="Arraste para redimensionar"
          onPointerDown={(e) => {
            e.preventDefault();
            draggingSplitRef.current = true;
            document.body.style.cursor = 'col-resize';
          }}
          className="group flex w-2 shrink-0 cursor-col-resize items-center justify-center bg-[var(--divider)] hover:bg-[var(--text-muted)] transition-colors"
        >
          <div className="h-10 w-0.5 rounded-full bg-[var(--text-muted)] group-hover:bg-[var(--bg-surface)]" />
        </div>

        <div
          className="h-full overflow-hidden"
          style={{ width: `${((1 - ratio) * 100).toFixed(2)}%` }}
        >
          {currentBookId ? (
            <Suspense fallback={<LazyViewFallback />}>
              <PdfReader
                bookId={currentBookId}
                embedded={true}
                onBack={() => setCurrentBookId(null)}
                onError={(msg) => notify(msg)}
              />
            </Suspense>
          ) : (
            <div className="h-full overflow-y-auto p-6">
              <BooksLibrary
                books={books}
                loading={booksLoading}
                error={booksError}
                onAddBook={handleAddBook}
                onOpenBook={(id) => setCurrentBookId(id)}
                onDeleteBook={handleDeleteBook}
              />
            </div>
          )}
        </div>

        {renderSharedModals()}
      </div>
    );
  }

  function renderSheetElement(
    targetChar: Character,
    opts: {
      tab: SheetTabId;
      onChangeTab: (tab: SheetTabId) => void;
      onChangeCharacter: (updated: Character) => void;
      onBack: () => void;
      onDelete: () => void;
      onSaveDraft?: () => void;
      hasUnsavedChanges?: boolean;
      canSplit: boolean;
      isSplit: boolean;
      onToggleSplit: () => void;
    }
  ) {
    const plugin = getPluginForCharacter(targetChar);
    const isCustomSystem =
      (targetChar.systemId || CORE_GRIMORIO_PLUGIN_ID) !== CORE_GRIMORIO_PLUGIN_ID &&
      Boolean(plugin?.systemSchema);

    const isExistingCharacter = characters.some((c) => c.id === targetChar.id);

    if (isCustomSystem && plugin) {
      return (
        <GenericSheet
          character={targetChar}
          plugin={plugin}
          onChangeCharacter={opts.onChangeCharacter}
          onBack={opts.onBack}
          onOpenDice={() => setShowDice(true)}
          onRollDiceEntry={handleDiceRoll}
          onNotify={notify}
          onExportJSON={() => exportCharacterJSON(targetChar)}
          onOpenPrintPreview={() => setShowPrintPreview(true)}
          onDeleteCharacter={opts.onDelete}
          onSelectPortrait={(file) => handleImageFileSelect(file, 'portrait')}
          canSplit={opts.canSplit}
          isSplit={opts.isSplit}
          onToggleSplit={opts.onToggleSplit}
          isExistingCharacter={isExistingCharacter}
          onSaveDraft={opts.onSaveDraft}
          hasUnsavedChanges={opts.hasUnsavedChanges}
        />
      );
    }

    return (
      <CharacterSheet
        character={targetChar}
        activeTab={opts.tab}
        onChangeTab={opts.onChangeTab}
        onChangeCharacter={opts.onChangeCharacter}
        onBack={opts.onBack}
        onOpenDice={() => setShowDice(true)}
        onExportJSON={() => exportCharacterJSON(targetChar)}
        onOpenPrintPreview={() => setShowPrintPreview(true)}
        onDeleteCharacter={opts.onDelete}
        onSelectPortrait={(file) => handleImageFileSelect(file, 'portrait')}
        onOpenAddSpell={(idx) => setAddSpellPersonaIdx(idx)}
        onNotify={notify}
        onRequestConfirm={(title, message, onConfirm) =>
          setDialog({ title, message, danger: true, onConfirm })
        }
        canSplit={opts.canSplit}
        isSplit={opts.isSplit}
        onToggleSplit={opts.onToggleSplit}
        isExistingCharacter={isExistingCharacter}
        onSaveDraft={opts.onSaveDraft}
        hasUnsavedChanges={opts.hasUnsavedChanges}
      />
    );
  }

  function renderSharedModals() {
    return (
      <>
        <DiceModal
          open={showDice}
          onClose={() => setShowDice(false)}
          history={diceHistory}
          onRoll={handleDiceRoll}
          activeCharacter={sheetTargetCharacter}
          activePlugin={activeSheetPlugin}
        />

        <AboutModal
          open={showAbout}
          onClose={() => setShowAbout(false)}
          onOpenDocs={() => openSettings('docs')}
        />

        {showPrintPreview && (
          <Suspense fallback={null}>
            <PrintPreviewModal
              open={showPrintPreview}
              character={sheetTargetCharacter}
              plugin={activeSheetPlugin}
              onClose={() => setShowPrintPreview(false)}
            />
          </Suspense>
        )}

        <AddSpellModal
          open={addSpellPersonaIdx !== null && Boolean(activeSpellTarget)}
          target={activeSpellTarget}
          presets={mergedSpellPresets}
          presetsLoading={useNativeSpellCatalog ? false : spellPresetsLoading}
          customSpells={customSpells}
          onClose={() => setAddSpellPersonaIdx(null)}
          onAddSpellToPersona={(spell) => {
            if (!sheetTargetCharacter || addSpellPersonaIdx === null) return;
            let updatedChar: Character | null = null;
            let nextCount = 0;

            if (addSpellPersonaIdx === -1) {
              const essence =
                sheetTargetCharacter.shadowEssence ?? defaultShadowEssence();
              if (essence.spells.length >= MAX_PERSONA_SPELLS) return;
              nextCount = essence.spells.length + 1;
              updatedChar = {
                ...sheetTargetCharacter,
                shadowEssence: {
                  ...essence,
                  spells: [...essence.spells, spell],
                },
              };
            } else {
              const targetPersona =
                sheetTargetCharacter.personas[addSpellPersonaIdx];
              if (
                !targetPersona ||
                targetPersona.spells.length >= MAX_PERSONA_SPELLS
              ) {
                return;
              }
              nextCount = targetPersona.spells.length + 1;
              const nextPersonas = sheetTargetCharacter.personas.map((p, i) =>
                i === addSpellPersonaIdx
                  ? { ...p, spells: [...p.spells, spell] }
                  : p
              );
              updatedChar = { ...sheetTargetCharacter, personas: nextPersonas };
            }

            if (!updatedChar) return;
            if (inspectedPlayer) {
              handleMasterUpdatePlayer(
                inspectedPlayer.peerId,
                updatedChar,
                `Mestre adicionou magia: ${spell.name || 'Nova magia'}`
              );
            } else {
              applyLocalCharacterChange(updatedChar);
            }
            if (nextCount >= MAX_PERSONA_SPELLS) {
              setAddSpellPersonaIdx(null);
            }
          }}
          onSaveCustomSpell={(spell) => {
            setCustomSpells((prev) => {
              const next = [...prev, spell];
              saveCustomSpells(next);
              return next;
            });
          }}
          onDeleteCustomSpell={(idx) => {
            setCustomSpells((prev) => {
              const next = prev.filter((_, i) => i !== idx);
              saveCustomSpells(next);
              return next;
            });
          }}
          onRequestConfirmDelete={(idx, spellName) =>
            setDialog({
              title: 'Excluir magia salva',
              message: `Excluir "${spellName || 'esta magia'}" de Minhas Magias?`,
              confirmLabel: 'Excluir',
              danger: true,
              onConfirm: () => {
                setCustomSpells((prev) => {
                  const next = prev.filter((_, i) => i !== idx);
                  saveCustomSpells(next);
                  return next;
                });
              },
            })
          }
        />

        {showNewCharPicker && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowNewCharPicker(false);
            }}
          >
            <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Escolher sistema da ficha
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Selecione qual plugin de sistema usar para o novo personagem.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewCharPicker(false)}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  aria-label="Fechar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 space-y-2 max-h-80 overflow-y-auto pr-1">
                {enabledSystemPlugins.map((plugin) => (
                  <button
                    key={plugin.id}
                    type="button"
                    onClick={() => createCharacterWithPlugin(plugin)}
                    className="flex w-full items-start justify-between gap-3 rounded-xl bg-[var(--bg-subtle)] p-3.5 text-left hover:bg-[var(--bg-subtle-hover)] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)]">
                        {plugin.name}
                      </div>
                      {plugin.description && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">
                          {plugin.description}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      {plugin.origin === 'core' ? 'Core' : 'Meu Plugin'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <CropModal
          file={cropTask?.file ?? null}
          onCancel={() => setCropTask(null)}
          onError={(msg) => notify(msg)}
          onConfirm={(dataUrl) => {
            if (cropTask?.target === 'user') {
              updateUser({ pfp: dataUrl });
            } else if (cropTask?.target === 'portrait' && sheetTargetCharacter) {
              const updatedChar = { ...sheetTargetCharacter, portraitImage: dataUrl };
              if (inspectedPlayer) {
                handleMasterUpdatePlayer(inspectedPlayer.peerId, updatedChar);
              } else {
                applyLocalCharacterChange(updatedChar);
              }
            }
            setCropTask(null);
          }}
        />

        <ConfirmDialog dialog={dialog} onClose={() => setDialog(null)} />

        {toast && <ToastBanner message={toast} />}
      </>
    );
  }

  const isMesaActive =
    mesaRole === 'host' || (mesaRole === 'client' && clientStatus === 'connected');

  const navItems: Array<{
    id: 'list' | 'books' | 'journal' | 'mesa' | 'msg' | 'musga' | 'plugins';
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'list', label: 'Fichas', icon: <Users className="h-4 w-4" /> },
    { id: 'books', label: 'Livros', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'journal', label: 'Diário', icon: <NotebookPen className="h-4 w-4" /> },
    {
      id: 'mesa',
      label: 'Mesa',
      icon: (
        <Radio
          className={`h-4 w-4 ${isMesaActive ? 'text-[var(--ok)]' : ''}`}
        />
      ),
    },
    ...(isMsgEnabled
      ? [
          {
            id: 'msg' as const,
            label: 'MSG',
            icon: (
              <MessageSquare
                className={`h-4 w-4 ${
                  effectiveMsgOnlineChatIds.length > 0 ? 'text-[var(--ok)]' : ''
                }`}
              />
            ),
          },
        ]
      : []),
    ...(isMusgaEnabled
      ? [
          {
            id: 'musga' as const,
            label: 'Musga',
            icon: (
              <Headphones
                className={`h-4 w-4 ${musgaIsPlaying ? 'text-[var(--ok)]' : ''}`}
              />
            ),
          },
        ]
      : []),
    { id: 'plugins', label: 'Plugins', icon: <Puzzle className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-dvh overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-20 md:flex md:w-64 md:flex-col md:justify-between md:overflow-y-auto md:bg-[var(--bg-surface)] md:p-5">
        <div className="space-y-6">
          <div className="flex items-center justify-between px-1">
            <span className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--text-primary)]">
              <img
                src="/android-chrome-192x192.png"
                alt="Yuki"
                className="h-6 w-6 rounded-full object-cover shrink-0"
              />
              <span>Yuki</span>
              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none tracking-wider text-zinc-950 ring-1 ring-black/10 dark:ring-0">
                BETA
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => openSettings('general')}
            className="group flex w-full flex-col items-center rounded-2xl bg-[var(--bg-subtle)] p-4 text-center hover:bg-[var(--bg-subtle-hover)] transition-colors"
            title="Editar perfil e configurações"
          >
            <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-2xl bg-[var(--bg-surface)] text-[var(--text-muted)] transition-transform duration-200 group-hover:scale-[1.02]">
              {user.pfp ? (
                <img
                  src={user.pfp}
                  alt="Foto de perfil"
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-9 w-9" />
              )}
            </div>
            <div className="mt-3 w-full min-w-0">
              <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {user.username || 'Jogador'}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {user.pfp ? 'Editar perfil' : 'Adicionar foto'}
              </div>
            </div>
          </button>

          <nav aria-label="Navegação principal" className="space-y-1">
            {navItems.map((item) => {
              const active =
                (item.id === 'list' && (view === 'list' || view === 'sheet')) ||
                (item.id === 'books' && view === 'books') ||
                (item.id === 'journal' && view === 'journal') ||
                (item.id === 'mesa' && view === 'mesa') ||
                (item.id === 'msg' && view === 'msg') ||
                (item.id === 'musga' && view === 'musga') ||
                (item.id === 'plugins' && view === 'plugins');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    guardLeaveSheetDraft(() => {
                      setInspectingPeerId(null);
                      if (item.id === 'list') {
                        setCurrentId(null);
                        setView('list');
                      } else if (item.id === 'books') {
                        setView('books');
                      } else if (item.id === 'journal') {
                        setView('journal');
                      } else if (item.id === 'msg') {
                        setView('msg');
                      } else if (item.id === 'musga') {
                        setView('musga');
                      } else if (item.id === 'plugins') {
                        setView('plugins');
                      } else {
                        setView('mesa');
                      }
                    });
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/60 hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'mesa' && isMesaActive && (
                    <span className="font-mono-num text-[10px] text-[var(--ok)]">
                      Ativa
                    </span>
                  )}
                  {item.id === 'msg' && totalMsgUnread > 0 && (
                    <span className="font-mono-num rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--accent-fg)]">
                      {totalMsgUnread}
                    </span>
                  )}
                  {item.id === 'musga' && musgaIsPlaying && (
                    <span className="font-mono-num text-[10px] text-[var(--ok)]">
                      Tocando
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setShowDice(true)}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/60 hover:text-[var(--text-primary)] transition-colors"
            >
              <Dices className="h-4 w-4" />
              <span>Rolar Dados</span>
            </button>

            {unreadNotificationsCount > 0 && (
              <button
                type="button"
                onClick={() => openSettings('online')}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Bell className="h-4 w-4 text-[var(--accent)]" />
                  <span>Notificações</span>
                </span>
                <span className="font-mono-num rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--accent-fg)]">
                  {unreadNotificationsCount}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openSettings('general')}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                view === 'settings'
                  ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/60 hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Settings className="h-4 w-4" />
                <span>Configurações</span>
              </span>
              {unreadNotificationsCount > 0 && (
                <span className="font-mono-num rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--accent-fg)]">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
          </nav>
        </div>

        <div className="mt-6 space-y-3">
          {isMusgaEnabled && musgaActiveMeta && (
            <div className="flex items-center gap-2.5 rounded-xl bg-[var(--bg-subtle)] p-2">
              <button
                type="button"
                onClick={() => setView('musga')}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                title="Abrir Musga"
              >
                <MusgaCoverArt
                  coverDataUrl={musgaActiveMeta.coverDataUrl}
                  title={musgaActiveMeta.title}
                  kind={musgaActiveMeta.kind}
                  playing={musgaIsPlaying}
                  sizeClass="h-9 w-9 rounded-lg"
                  iconClass="h-4 w-4"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                    {musgaActiveMeta.title}
                  </div>
                  <div className="truncate text-[10px] text-[var(--text-muted)]">
                    {musgaAutoplayBlocked
                      ? 'Clique em Musga para liberar'
                      : isMusgaRemoteControlled
                      ? remoteHostName
                      : musgaIsPlaying
                      ? 'Tocando'
                      : 'Pausado'}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (musgaAutoplayBlocked) handleMusgaUnlockAutoplay();
                  else if (isMusgaRemoteControlled) handleMusgaToggleMute();
                  else handleMusgaTogglePlay();
                }}
                aria-label={
                  musgaAutoplayBlocked
                    ? 'Ativar som da Mesa'
                    : isMusgaRemoteControlled
                    ? musgaPrefs.muted
                      ? 'Ativar som'
                      : 'Silenciar'
                    : musgaIsPlaying
                    ? 'Pausar'
                    : 'Tocar'
                }
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors"
              >
                {musgaAutoplayBlocked ? (
                  <Volume2 className="h-3.5 w-3.5 text-[var(--warn)]" />
                ) : isMusgaRemoteControlled ? (
                  musgaPrefs.muted ? (
                    <VolumeX className="h-3.5 w-3.5 text-[var(--danger)]" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )
                ) : musgaIsPlaying ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5 ml-0.5" />
                )}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => guardLeaveSheetDraft(handleCreateCharacter)}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] py-2.5 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            <Plus className="h-4 w-4" />
            Novo Personagem
          </button>
          <div className="px-1 text-[11px] text-[var(--text-muted)]">
            {enabledSystemPlugins.length === 1
              ? enabledSystemPlugins[0].name
              : `${enabledSystemPlugins.length} sistemas ativos`}
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between gap-2 bg-[var(--bg-surface)]/95 px-3.5 backdrop-blur-sm md:hidden">
        <button
          type="button"
          onClick={() => {
            guardLeaveSheetDraft(() => {
              setInspectingPeerId(null);
              setCurrentId(null);
              setView('list');
            });
          }}
          className="inline-flex items-center gap-1.5 text-base font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
        >
          <img
            src="/android-chrome-192x192.png"
            alt="Yuki"
            className="h-5 w-5 rounded-full object-cover shrink-0"
          />
          <span>Yuki</span>
          <span className="rounded bg-white px-1 py-0.5 text-[9px] font-bold uppercase leading-none tracking-wider text-zinc-950 ring-1 ring-black/10 dark:ring-0">
            BETA
          </span>
        </button>

        <span className="min-w-0 flex-1 truncate text-center text-xs font-medium text-[var(--text-secondary)]">
          {view === 'list'
            ? 'Fichas'
            : view === 'sheet'
            ? currentCharacter?.name || 'Ficha'
            : view === 'books'
            ? 'Livros'
            : view === 'journal'
            ? 'Diário'
            : view === 'mesa'
            ? 'Mesa'
            : view === 'msg'
            ? 'MSG'
            : view === 'musga'
            ? 'Musga'
            : view === 'plugins'
            ? 'Plugins'
            : view === 'settings'
            ? 'Configurações'
            : ''}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          {unreadNotificationsCount > 0 && (
            <button
              type="button"
              onClick={() => openSettings('online')}
              className="relative flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              aria-label={`${unreadNotificationsCount} notificações online`}
              title="Notificações online"
            >
              <Bell className="h-4 w-4" />
              <span className="font-mono-num absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-semibold leading-none text-[var(--accent-fg)]">
                {unreadNotificationsCount}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDice(true)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            aria-label="Rolar dados"
          >
            <Dices className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => openSettings(unreadNotificationsCount > 0 ? 'online' : 'general')}
            className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:opacity-85 transition-opacity"
            aria-label="Perfil e configurações"
            title="Perfil e configurações"
          >
            {user.pfp ? (
              <img
                src={user.pfp}
                alt={user.username || 'Perfil'}
                className="h-full w-full object-cover"
              />
            ) : (
              <User className="h-4 w-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main
        className={`min-w-0 px-4 pt-20 sm:px-8 md:ml-64 md:py-8 ${
          view === 'msg' &&
          (channelViewOpen ||
            (mesaRole === 'host' &&
              (Boolean(mesaMsgActiveThreadKey) ||
                Boolean(mesaMsgActiveGroupId))) ||
            (mesaRole !== 'host' && Boolean(msgActiveChatId)))
            ? 'pb-4'
            : 'pb-24 sm:pb-24'
        }`}
      >
        {view === 'mesa' && inspectedPlayer ? (
          <div className="space-y-4">
            <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl bg-[var(--bg-surface)] px-4 py-3">
              <div className="min-w-0 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Editando ficha remota de {inspectedPlayer.playerName}
                </span>
                <span className="hidden text-[var(--text-secondary)] sm:inline">
                  {' '}
                  · alterações enviadas automaticamente
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectingPeerId(null)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle-hover)] transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar para Mesa
              </button>
            </div>
            {renderSheetElement(inspectedPlayer.character, {
              tab: inspectTab,
              onChangeTab: setInspectTab,
              onChangeCharacter: (updated) =>
                handleMasterUpdatePlayer(
                  inspectedPlayer.peerId,
                  updated,
                  'Mestre atualizou sua ficha.'
                ),
              onBack: () => setInspectingPeerId(null),
              onDelete: () => handleDisconnectPlayer(inspectedPlayer.peerId),
              canSplit: false,
              isSplit: false,
              onToggleSplit: () => {},
            })}
          </div>
        ) : view === 'mesa' ? (
          <Suspense fallback={<LazyViewFallback />}>
            <MesaView
              role={mesaRole}
              transport={mesaTransport}
              onlineRoom={onlineRoom}
              onlineBusy={onlineActionBusy}
              onlinePingMs={onlinePingMs}
              onlineMembers={onlineMembers}
              savedOnlineSessions={savedOnlineSessions}
              onRemoveSavedOnlineSession={handleRemoveSavedOnlineSession}
              onCancelOnlineAction={handleCancelOnlineAction}
              onToggleRoomLock={handleToggleRoomLock}
              onRenewInviteExpiry={handleRenewInviteExpiry}
              onModerateMember={handleModerateMember}
              economyEval={economyEval}
              hostName={mesaRole === 'host' ? user.username || 'Mestre' : remoteHostName}
              connectedPlayers={connectedPlayers}
              pendingInvite={pendingInvite}
              clientStatus={clientStatus}
              clientAnswerCode={clientAnswerCode}
              clientCharacterId={clientCharacterId || characters[0]?.id || null}
              characters={characters}
              feed={mesaFeed}
              onStartHost={() => {
                setMesaTransport('local');
                setOnlineRoom(null);
                setMesaRole('host');
                setMesaFeed([]);
              }}
              onStartClient={() => {
                setMesaTransport('local');
                setOnlineRoom(null);
                setMesaRole('client');
                setMesaFeed([]);
                if (!clientCharacterId && characters[0]) {
                  setClientCharacterId(characters[0].id);
                }
              }}
              onCreateOnlineRoom={handleStartOnlineHost}
              onResumeOnlineHost={(roomId) => handleResumeOnlineHost(roomId, { reopenIfClosed: true })}
              onJoinOnlineRoom={handleJoinOnlineRoom}
              onLeaveMesa={() => handleLeaveMesa()}
              onCreateInvite={handleCreateInvite}
              onCancelInvite={() => {
                pendingLinkRef.current?.close();
                pendingLinkRef.current = null;
                setPendingInvite(null);
              }}
              onAcceptAnswer={handleAcceptAnswer}
              onDisconnectPlayer={handleDisconnectPlayer}
              onMasterUpdatePlayer={handleMasterUpdatePlayer}
              onInspectPlayerSheet={(peerId) => {
                setInspectTab('identidade');
                setInspectingPeerId(peerId);
              }}
              onClientGenerateAnswer={handleClientGenerateAnswer}
              clientWasConnected={clientWasConnected}
              hasReconnectCode={Boolean(lastMesaOfferCode)}
              reconnectCooldownSec={reconnectCooldownSec}
              reconnectAttempts={reconnectAttempts}
              onClientRetryReconnect={handleClientRetryReconnect}
              onSelectClientCharacter={(charId) => {
                setClientCharacterId(charId);
                if (clientStatus === 'connected') {
                  const chosen = characters.find((c) => c.id === charId);
                  if (chosen) {
                    clientLinkRef.current?.send({
                      type: 'player:sync_character',
                      character: chosen,
                    });
                    if (
                      mesaTransportRef.current === 'online' &&
                      onlineRoomRef.current &&
                      fbUserRef.current
                    ) {
                      void updateOnlineMemberCharacterName(
                        onlineRoomRef.current.id,
                        fbUserRef.current.uid,
                        user.username || fbUserRef.current.displayName || 'Jogador',
                        chosen.name || 'Personagem'
                      );
                    }
                    notify(`Ficha ativa alterada para ${chosen.name || 'Sem nome'}.`);
                  }
                }
              }}
              onOpenClientSheet={(charId) => handleOpenCharacter(charId)}
              onOpenDice={() => setShowDice(true)}
              msgEnabled={isMsgEnabled}
              mesaMsgAccountsCount={mesaMsgState.accounts.length}
              mesaMsgThreadsCount={mesaMsgState.threads.length}
              onOpenMesaMsg={(characterId) => {
                setMesaMsgTargetAccountId(characterId ? `char:${characterId}` : null);
                setView('msg');
              }}
              onNotify={notify}
              localLanOpen={localLanOpen}
              onToggleLocalLanOpen={() => setLocalLanOpen((v) => !v)}
              localLanRooms={localLanRooms}
              localLanBusy={localLanBusy}
              onJoinLocalLanRoom={(room) => {
                void handleJoinLocalLanRoom(room);
              }}
              savedLocalHostSession={savedLocalHostSession}
              onResumeLocalHost={handleResumeLocalHost}
              onDiscardSavedLocalHost={handleDiscardSavedLocalHost}
              onLocalToggleMute={handleLocalToggleMute}
              clientMuted={clientMuted}
              clientEjectionNotice={clientEjectionNotice}
              onDismissEjectionNotice={() => setClientEjectionNotice(null)}
              onOpenDocs={() => openSettings('docs')}
            />
          </Suspense>
        ) : view === 'sheet' && currentCharacter ? (
          renderSheetElement(currentCharacter, {
            tab: activeTab,
            onChangeTab: setActiveTab,
            onChangeCharacter: applyLocalCharacterChange,
            onBack: handleBackFromSheet,
            onDelete: () => handleDeleteCharacter(currentCharacter),
            onSaveDraft: handleSaveSheetDraft,
            hasUnsavedChanges: draftDirty,
            canSplit,
            isSplit: false,
            onToggleSplit: () => {
              if (canSplit) setView('split');
            },
          })
        ) : view === 'msg' && isMsgEnabled ? (
          <Suspense fallback={<LazyViewFallback />}>
            <MsgView
              chats={msgChats}
              activeChatId={msgActiveChatId}
              onlineChatIds={effectiveMsgOnlineChatIds}
              typingChatIds={msgTypingChatIds}
              identity={msgIdentity}
              characters={characters}
              userProfile={user}
              allowImages={msgAllowImages}
              pendingOffer={msgPendingOffer}
              pendingAnswerCode={msgPendingAnswerCode}
              generatingAnswer={msgGeneratingAnswer}
              mesaRole={mesaRole}
              mesaTransport={mesaTransport}
              mesaHostName={remoteHostName}
              mesaClientConnected={mesaRole === 'client' && clientStatus === 'connected'}
              mesaMsgState={mesaMsgState}
              mesaActiveThreadKey={mesaMsgActiveThreadKey}
              mesaActiveGroupId={mesaMsgActiveGroupId}
              mesaTargetAccountId={mesaMsgTargetAccountId}
              onClearMesaTargetAccount={() => setMesaMsgTargetAccountId(null)}
              onSelectMesaThread={(key) => {
                setMesaMsgActiveThreadKey(key);
                if (key) setMesaMsgActiveGroupId(null);
              }}
              onSelectMesaGroup={(groupId) => {
                setMesaMsgActiveGroupId(groupId);
                if (groupId) setMesaMsgActiveThreadKey(null);
              }}
              onMesaCreateAccount={handleMesaCreateAccount}
              onMesaUpdateAccount={handleMesaUpdateAccount}
              onMesaDeleteAccount={handleMesaDeleteAccount}
              onMesaConnectAccounts={handleMesaConnectAccounts}
              onMesaConnectHostIdentity={handleMesaConnectHostIdentity}
              onMesaHostSendMessage={handleMesaHostSendMessage}
              onMesaHostDeleteMessages={handleMesaHostDeleteMessages}
              onMesaClearThread={handleMesaClearThread}
              onMesaDeleteThread={handleMesaDeleteThread}
              onMesaCreateGroup={handleMesaCreateGroup}
              onMesaUpdateGroup={handleMesaUpdateGroup}
              onMesaAddGroupMembers={handleMesaAddGroupMembers}
              onMesaRemoveGroupMember={handleMesaRemoveGroupMember}
              onMesaHostSendGroupMessage={handleMesaHostSendGroupMessage}
              onMesaHostDeleteGroupMessages={handleMesaHostDeleteGroupMessages}
              onMesaClearGroup={handleMesaClearGroup}
              onMesaDeleteGroup={handleMesaDeleteGroup}
              onSelectChat={handleMsgSelectChat}
              onUpdateIdentity={handleMsgUpdateIdentity}
              onCreateOffer={handleMsgCreateOffer}
              onCancelOffer={handleMsgCancelOffer}
              onAcceptAnswer={handleMsgAcceptAnswer}
              onAcceptOffer={handleMsgAcceptOffer}
              onResetAnswer={handleMsgResetAnswer}
              onSendMessage={handleMsgSendMessage}
              onDeleteMessages={handleMsgDeleteMessages}
              hiddenMsgIds={hiddenMsgIds}
              onHideMessages={handleHideLocalMessages}
              onSendTyping={handleMsgSendTyping}
              onRenameChat={handleMsgRenameChat}
              onClearChat={handleMsgClearChat}
              onDeleteChat={handleMsgDeleteChat}
              onDisconnectChat={handleMsgDisconnectChat}
              channelMessages={masterChannel}
              channelUnread={channelUnread}
              metaGeneralMessages={metaGeneral}
              metaGeneralUnread={metaGeneralUnread}
              channelHostName={mesaRole === 'host' ? user.username || 'Mestre' : remoteHostName}
              onChannelViewChange={handleChannelViewChange}
              onHostSendChannelMessage={handleHostSendChannelMessage}
              onHostDeleteChannelMessages={handleHostDeleteChannelMessages}
              onHostClearChannel={handleHostClearChannel}
              onSendMetaGeneralMessage={handleSendMetaGeneralMessage}
              onDeleteMetaGeneralMessages={handleDeleteMetaGeneralMessages}
              onHostClearMetaGeneral={handleHostClearMetaGeneral}
              mesaConnected={
                mesaRole === 'host' ||
                (mesaRole === 'client' && clientStatus === 'connected')
              }
              mesaWasConnected={clientWasConnected}
              mesaHasReconnectCode={Boolean(lastMesaOfferCode)}
              mesaReconnectCooldownSec={reconnectCooldownSec}
              mesaReconnectAttempts={reconnectAttempts}
              onClientRetryReconnect={handleClientRetryReconnect}
              onOpenMesa={() => setView('mesa')}
              musgaEnabled={isMusgaEnabled}
              musgaTracks={musgaTracks}
              onShareAudioToMusga={handleShareAudioToMusga}
              onShareImageToMusgaCover={handleShareImageToMusgaCover}
              onShareImageToCharacter={handleShareImageToCharacter}
              onShareImageToUserProfile={handleShareImageToUserProfile}
              onShareTextToCharacter={handleShareTextToCharacter}
              onShareTextToMesaFeed={handleShareTextToMesaFeed}
              journalEntries={journalEntries}
              onShareTextToJournal={handleShareTextToJournal}
              onOpenView={(nextView) => setView(nextView)}
              appTheme={settings.theme}
              onChangeTheme={(theme) => updateSettings({ theme })}
              economyEval={economyEval}
              onNotify={notify}
            />
          </Suspense>
        ) : view === 'musga' && isMusgaEnabled ? (
          <Suspense fallback={<LazyViewFallback />}>
            <MusgaView
              tracks={musgaTracks}
              loading={musgaLoading}
              mesaRole={mesaRole}
              mesaHostName={mesaRole === 'host' ? user.username || 'Mestre' : remoteHostName}
              mesaClientConnected={mesaRole === 'client' && clientStatus === 'connected'}
              syncWithMesa={musgaSyncWithMesa}
              activeTrackMeta={musgaActiveMeta}
              isPlaying={musgaIsPlaying}
              currentTime={musgaCurrentTime}
              duration={musgaDuration}
              loop={musgaLoop}
              masterVolume={
                isMusgaRemoteControlled
                  ? musgaRemoteSyncState?.masterVolume ?? 1
                  : musgaMasterVolume
              }
              localVolume={musgaPrefs.localVolume}
              muted={musgaPrefs.muted}
              autoplayBlocked={musgaAutoplayBlocked}
              isRemoteControlled={isMusgaRemoteControlled}
              onAddFiles={handleMusgaAddFiles}
              onUpdateTrack={handleMusgaUpdateTrack}
              onDeleteTrack={handleMusgaDeleteTrack}
              onPlayTrack={handleMusgaPlayTrack}
              onTogglePlay={handleMusgaTogglePlay}
              onStop={handleMusgaStop}
              onSeek={handleMusgaSeek}
              onToggleLoop={handleMusgaToggleLoop}
              onChangeMasterVolume={handleMusgaChangeMasterVolume}
              onChangeLocalVolume={handleMusgaChangeLocalVolume}
              onToggleMute={handleMusgaToggleMute}
              onStepTrack={handleMusgaStepTrack}
              onTriggerSfx={handleMusgaTriggerSfx}
              onUnlockAutoplay={handleMusgaUnlockAutoplay}
              onOpenMesa={() => setView('mesa')}
              playlists={musgaPlaylists}
              onSavePlaylist={handleMusgaSavePlaylist}
              onDeletePlaylist={handleMusgaDeletePlaylist}
              onAddTracksToPlaylist={handleMusgaAddTracksToPlaylist}
              onRemoveTracksFromPlaylist={handleMusgaRemoveTracksFromPlaylist}
              msgEnabled={isMsgEnabled}
              characters={characters}
              msgChats={msgChats}
              msgOnlineChatIds={effectiveMsgOnlineChatIds}
              mesaMsgState={mesaMsgState}
              onShareToMsgChat={(chatId, text, meta) =>
                handleMsgSendMessage(chatId, text, undefined, meta)
              }
              onShareToMesaThread={(threadKey, fromAccountId, text, meta) =>
                handleMesaHostSendMessage(threadKey, fromAccountId, text, undefined, meta)
              }
              onShareToMesaGroup={(groupId, senderAccountId, text, meta) =>
                handleMesaHostSendGroupMessage(
                  groupId,
                  senderAccountId,
                  text,
                  undefined,
                  meta
                )
              }
              onShareToChannel={(text, meta) =>
                handleHostSendChannelMessage(text, undefined, meta)
              }
              onShareTextToCharacter={handleShareTextToCharacter}
              onShareTextToMesaFeed={handleShareTextToMesaFeed}
              journalEntries={journalEntries}
              onShareTextToJournal={handleShareTextToJournal}
              onOpenView={(nextView) => setView(nextView)}
              onNotify={notify}
            />
          </Suspense>
        ) : view === 'settings' ? (
          <Suspense fallback={<LazyViewFallback />}>
            <SettingsView
              settings={settings}
              onUpdateSettings={updateSettings}
              user={user}
              onUpdateUser={updateUser}
              onSelectUserPfp={(file) => handleImageFileSelect(file, 'user')}
              currentCharacter={currentCharacter}
              onToggleCreationMode={(mode) => {
                if (!currentCharacter) return;
                applyLocalCharacterChange({ ...currentCharacter, creationMode: mode });
              }}
              onPreviewWelcome={() => setView('welcome')}
              onOpenAbout={() => setShowAbout(true)}
              canSplit={canSplit}
              onClearMsgStorage={() => {
                setMsgChats([]);
                msgChatsRef.current = [];
                setMsgActiveChatId(null);
                const emptyMesa = { accounts: [], threads: [], groups: [] };
                setMesaMsgState(emptyMesa);
                mesaMsgStateRef.current = emptyMesa;
                setMesaMsgActiveThreadKey(null);
                setMesaMsgActiveGroupId(null);
                setMasterChannel([]);
                masterChannelRef.current = [];
                setMetaGeneral([]);
                metaGeneralRef.current = [];
                setChannelUnread(0);
                setMetaGeneralUnread(0);
              }}
              onNotify={notify}
              initialTab={settingsInitialTab}
              tabRequestId={settingsTabRequestId}
            />
          </Suspense>
        ) : view === 'plugins' ? (
          <Suspense fallback={<LazyViewFallback />}>
            <PluginsView
              plugins={plugins}
              onSavePlugin={handleSavePlugin}
              onTogglePlugin={handleTogglePlugin}
              onUpdateCoreSetting={handleUpdateCoreSetting}
              onDeletePlugin={handleDeletePlugin}
              onNotify={notify}
            />
          </Suspense>
        ) : view === 'journal' ? (
          <Suspense fallback={<LazyViewFallback />}>
            <JournalView
              entries={journalEntries}
              characters={characters}
              onSaveEntries={handleSaveJournalEntries}
              onOpenCharacter={handleOpenCharacter}
              msgEnabled={isMsgEnabled}
              msgChats={msgChats}
              msgOnlineChatIds={effectiveMsgOnlineChatIds}
              mesaRole={mesaRole}
              mesaClientConnected={mesaRole === 'client' && clientStatus === 'connected'}
              mesaMsgState={mesaMsgState}
              onShareToMsgChat={(chatId, text) => handleMsgSendMessage(chatId, text)}
              onShareToMesaThread={(threadKey, fromAccountId, text) =>
                handleMesaHostSendMessage(threadKey, fromAccountId, text)
              }
              onShareToMesaGroup={(groupId, senderAccountId, text) =>
                handleMesaHostSendGroupMessage(groupId, senderAccountId, text)
              }
              onShareToChannel={(text) => handleHostSendChannelMessage(text)}
              onShareTextToCharacter={handleShareTextToCharacter}
              onShareTextToMesaFeed={handleShareTextToMesaFeed}
              onOpenView={(nextView) => setView(nextView)}
              onNotify={notify}
              zaiEnabled={isZaiEnabled}
              zaiDefaultMode={zaiDefaultInJournal}
              zaiShowConnections={zaiShowConnections}
              zaiSpellcheck={zaiEnableSpellcheck}
            />
          </Suspense>
        ) : view === 'books' ? (
          <BooksLibrary
            books={books}
            loading={booksLoading}
            error={booksError}
            onAddBook={handleAddBook}
            onOpenBook={(id) => {
              setCurrentBookId(id);
              setView('reader');
            }}
            onDeleteBook={handleDeleteBook}
          />
        ) : (
          <CharacterList
            characters={characters}
            plugins={plugins}
            onCreate={handleCreateCharacter}
            onOpen={handleOpenCharacter}
            onExport={exportCharacterJSON}
            onDelete={handleDeleteCharacter}
            onImport={handleImportCharacters}
          />
        )}
      </main>

      <MobileRadialNav
        activeView={
          view === 'sheet'
            ? 'sheet'
            : view === 'books'
            ? 'books'
            : view === 'journal'
            ? 'journal'
            : view === 'mesa'
            ? 'mesa'
            : view === 'msg'
            ? 'msg'
            : view === 'musga'
            ? 'musga'
            : view === 'plugins'
            ? 'plugins'
            : 'list'
        }
        position={settings.mobileFabPosition || 'right'}
        showMsg={isMsgEnabled}
        showMusga={isMusgaEnabled}
        isMesaActive={isMesaActive}
        msgUnread={totalMsgUnread}
        msgOnline={effectiveMsgOnlineChatIds.length > 0}
        musgaPlaying={musgaIsPlaying}
        hidden={
          view === 'msg' &&
          (channelViewOpen ||
            (mesaRole === 'host' &&
              (Boolean(mesaMsgActiveThreadKey) ||
                Boolean(mesaMsgActiveGroupId))) ||
            (mesaRole !== 'host' && Boolean(msgActiveChatId)))
        }
        onNavigate={(target: MobileNavTarget) => {
          guardLeaveSheetDraft(() => {
            setInspectingPeerId(null);
            if (target === 'list') {
              setCurrentId(null);
              setView('list');
            } else {
              setView(target);
            }
          });
        }}
      />

      {renderSharedModals()}
    </div>
  );
}

const LazyViewFallback: React.FC = () => (
  <div className="flex min-h-[240px] items-center justify-center text-xs text-[var(--text-muted)]">
    Carregando...
  </div>
);

const ToastBanner: React.FC<{ message: string }> = ({ message }) => (
  <div
    role="status"
    className="fixed top-16 md:top-auto md:bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-[var(--accent-fg)] shadow-lg whitespace-nowrap max-w-[92vw] truncate"
  >
    {message}
  </div>
);
