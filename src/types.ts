export type SheetTabId =
  | 'identidade'
  | 'atributos'
  | 'aspectos'
  | 'sociais'
  | 'personas'
  | 'equipamento'
  | 'confidentes'
  | 'extras';

export type GenericSheetTabId =
  | 'identidade'
  | 'atributos'
  | 'pericias'
  | 'listas'
  | 'notas';

export type AppView =
  | 'welcome'
  | 'list'
  | 'sheet'
  | 'books'
  | 'reader'
  | 'split'
  | 'journal'
  | 'mesa'
  | 'msg'
  | 'musga'
  | 'plugins'
  | 'settings';

export type ThemeMode = 'light' | 'dark';

export type TemplateMode = 'single' | 'split';

export interface Spell {
  name: string;
  type: string;
  category: string;
  tier: number;
  range: string;
  target: string;
  uses: string;
  repress: string;
  effect: string;
}

export interface Persona {
  id: string;
  name: string;
  level: number;
  pm: number;
  pmBonus: number;
  conviction: string;
  naturalAbility: string;
  types: string[];
  resistances: string[];
  weaknesses: string[];
  nullifies?: string[];
  reflects?: string[];
  drains?: string[];
  spells: Spell[];
}

export interface ShadowEssence {
  naturalAbility: string;
  pmBonus: number;
  spells: Spell[];
}

export interface EquipmentItem {
  name: string;
  qty: number;
}

export interface Equipment {
  weapon: {
    name: string;
    damage: string;
    range: string;
    effect: string;
  };
  secondaryAttack: {
    name: string;
    damage: string;
    range: string;
    effect: string;
  };
  armor: {
    name: string;
    rd: number;
    effect: string;
  };
  accessory: {
    name: string;
    effect: string;
  };
  mixedEquip: string;
  items: EquipmentItem[];
  feats: string;
}

export interface Confidant {
  arcana: string;
  name: string;
  rank: number;
}

export interface ExtraInfo {
  pronouns: string;
  age: string;
  nicknames: string;
  birthday: string;
  zodiac: string;
  hometown: string;
  country: string;
  events: string;
  education: string;
  job: string;
  pastExp: string;
  hobbies: string;
  fears: string;
  ambition: string;
  dream: string;
  philosophy: string;
  relationships: string;
  languages: string;
  allies: string;
  rivals: string;
  fame: string;
  height: string;
  weight: string;
  hair: string;
  eyes: string;
  piercings: string;
  scars: string;
  clothes: string;
  body: string;
  food: string;
  music: string;
  tv: string;
  literature: string;
  financial: string;
  housing: string;
  jobSkill: string;
  portrait: string;
  notes: string;
  pr: number;
  workBlocks: string;
  statusBlocks: string;
}

export interface CharacterAttributes {
  FOR: number;
  MAG: number;
  TEC: number;
  AGI: number;
  VIT: number;
  SOR: number;
}

export type SocialSkillName =
  | 'Conhecimento'
  | 'Disciplina'
  | 'Empatia'
  | 'Charme'
  | 'Expressão'
  | 'Coragem';

export interface CustomListEntry {
  id: string;
  title: string;
  subtitle?: string;
  value?: string;
  notes?: string;
  fields?: Record<string, string | number | boolean>;
}

export interface CustomCharacterData {
  archetype: string;
  attributes: Record<string, number>;
  resources: Record<string, { current: number; maxBonus: number }>;
  skills: Record<string, number>;
  fields: Record<string, string>;
  lists: Record<string, CustomListEntry[]>;
  notes: string;
  trackers?: Record<string, number | boolean[]>;
  toggles?: Record<string, boolean>;
}

export interface Character {
  id: string;
  systemId?: string;
  creationMode: boolean;
  name: string;
  class: string;
  level: number;
  xp?: number;
  arcana: string;
  player: string;
  attributes: CharacterAttributes;
  pv: {
    current: number;
    max: number;
    maxBonus: number;
  };
  energia: {
    current: number;
    max: number;
    maxBonus: number;
  };
  iniciativaBonus: number;
  rd: number;
  ptsAspec: number;
  luckCharges?: number;
  deathDoors?: number;
  conviction: string;
  aspects: [string, string, string, string];
  social: Record<SocialSkillName, number>;
  socialTitles: Record<SocialSkillName, string>;
  personas: Persona[];
  shadowEssence?: ShadowEssence;
  equipment: Equipment;
  confidants: Confidant[];
  extra: ExtraInfo;
  portraitImage: string;
  customData?: CustomCharacterData;
  createdAt: number;
  updatedAt: number;
}

/* ---------- Plugin System Types ---------- */

export type PluginOrigin = 'core' | 'user';
export type PluginKind = 'system' | 'module';

export interface SystemAttributeDef {
  id: string;
  key: string;
  label: string;
  defaultValue: number;
}

export interface SystemResourceDef {
  id: string;
  key: string;
  label: string;
  defaultMax: number;
  formula?: string;
  allowNegative?: boolean;
}

export interface SystemSkillDef {
  id: string;
  name: string;
  defaultValue: number;
  attributeKey?: string;
}

export interface SystemFieldDef {
  id: string;
  key: string;
  label: string;
  multiline?: boolean;
  placeholder?: string;
}

export interface SystemListDef {
  id: string;
  key: string;
  label: string;
  itemLabel?: string;
}

export interface SystemDiceShortcut {
  id: string;
  label: string;
  qty: number;
  sides: number;
  modFormula?: string;
  /** Optional full roll expression (e.g. "1d20 + @FOR_MOD + @PROF", "2d20kh1 + @FURT", "1d6 + 6") */
  expression?: string;
}

export type SystemBlockKind =
  | 'attribute'
  | 'resource'
  | 'derived'
  | 'skill'
  | 'tracker'
  | 'field'
  | 'list'
  | 'note';

export type SystemTrackerStyle = 'pips' | 'clock' | 'checks';
export type SystemFieldInputType = 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'tags';

export interface SystemListColumnDef {
  id: string;
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'checkbox';
  options?: string[];
}

export interface SystemBlockDef {
  id: string;
  kind: SystemBlockKind;
  key: string;
  label: string;
  span?: 1 | 2 | 3 | 'full';
  visibleIf?: string;
  helpText?: string;
  highlightOnCard?: boolean;

  // Attribute / Skill numeric settings
  defaultValue?: number;
  min?: number;
  max?: number;
  attributeKey?: string;

  // Resource settings
  defaultMax?: number;
  allowNegative?: boolean;

  // Derived / Resource / Skill formula & Dice roll expression
  formula?: string;
  suffix?: string;
  rollFormula?: string;

  // Tracker settings
  trackerStyle?: SystemTrackerStyle;
  maxFormula?: string;

  // Field settings
  fieldType?: SystemFieldInputType;
  placeholder?: string;
  defaultText?: string;
  defaultBool?: boolean;
  options?: string[];

  // List settings
  itemLabel?: string;
  columns?: SystemListColumnDef[];
  hasNotes?: boolean;

  // Note settings
  rows?: number;
  staticContent?: string;
}

export interface SystemSectionDef {
  id: string;
  title: string;
  description?: string;
  columns?: 1 | 2 | 3;
  collapsible?: boolean;
  visibleIf?: string;
  blocks: SystemBlockDef[];
}

export interface SystemTabDef {
  id: string;
  label: string;
  columns?: 1 | 2;
  visibleIf?: string;
  showIdentityHeader?: boolean;
  sections: SystemSectionDef[];
}

export interface CustomSystemSchema {
  schemaVersion?: 1 | 2;
  metaLabel: string;
  levelLabel: string;
  cardMetrics?: string[];
  tabs?: SystemTabDef[];
  attributes: SystemAttributeDef[];
  resources: SystemResourceDef[];
  skills: SystemSkillDef[];
  fields: SystemFieldDef[];
  lists: SystemListDef[];
  diceShortcuts: SystemDiceShortcut[];
}

export interface PluginDefinition {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  origin: PluginOrigin;
  kind: PluginKind;
  enabled: boolean;
  builtin?: boolean;
  coreSettings?: Record<string, boolean>;
  systemSchema?: CustomSystemSchema;
  updatedAt: number;
}

export interface UserProfile {
  pfp: string;
  username: string;
}

export type MobileFabPosition = 'left' | 'center' | 'right';

export interface AppSettings {
  template: TemplateMode;
  splitRatio: number;
  theme: ThemeMode;
  showWelcome: boolean;
  mobileFabPosition?: MobileFabPosition;
}

export interface BookRecord {
  id: string;
  name: string;
  blob: Blob;
  addedAt: number;
}

export interface DiceRollEntry {
  id: string;
  summary: string;
  result: number;
  rolls: number[];
  sides: number;
  qty: number;
  mod: number;
}

export type MesaRole = 'idle' | 'host' | 'client';

export interface ConnectedPlayer {
  peerId: string;
  uid?: string;
  playerName: string;
  character: Character;
  status: 'connecting' | 'connected' | 'disconnected';
  muted?: boolean;
  lastSyncAt: number;
}

export interface MesaFeedEntry {
  id: string;
  timestamp: number;
  author: string;
  kind: 'roll' | 'grant' | 'system';
  text: string;
}

export interface MsgReplyRef {
  id: string;
  senderName: string;
  text: string;
  hasImage?: boolean;
  isGif?: boolean;
  hasAudio?: boolean;
}

export interface MsgMessage {
  id: string;
  chatId: string;
  sender: 'me' | 'them' | 'system';
  senderKind?: 'host' | 'account' | 'system';
  senderName?: string;
  senderAvatar?: string;
  text: string;
  imageDataUrl?: string;
  audioDataUrl?: string;
  audioDuration?: number;
  replyTo?: MsgReplyRef;
  forwardedFrom?: string;
  timestamp: number;
  delivered?: boolean;
  read?: boolean;
  pending?: boolean;
}

export interface MsgIdentity {
  deviceId: string;
  displayName: string;
  subtitle: string;
  avatar?: string;
  characterId?: string;
}

export interface MesaMsgGroupMemberSummary {
  id: string;
  name: string;
  subtitle: string;
  avatar?: string;
  online: boolean;
  kind: 'player' | 'npc';
}

export interface MsgChat {
  id: string;
  peerDeviceId: string;
  name: string;
  subtitle: string;
  avatar?: string;
  unread: number;
  messages: MsgMessage[];
  updatedAt: number;
  source?: 'qr' | 'mesa' | 'group';
  mesaMyAccountId?: string;
  mesaPeerAccountId?: string;
  mesaGroupId?: string;
  groupDescription?: string;
  groupMembers?: MesaMsgGroupMemberSummary[];
}

export interface MesaMsgAccount {
  id: string;
  kind: 'player' | 'npc';
  peerId?: string;
  name: string;
  subtitle: string;
  avatar?: string;
  online: boolean;
  isHostSelf?: boolean;
  createdAt: number;
}

export interface MesaMsgMessage {
  id: string;
  threadKey: string;
  fromAccountId: string;
  toAccountId: string;
  senderKind: 'account' | 'system';
  text: string;
  imageDataUrl?: string;
  audioDataUrl?: string;
  audioDuration?: number;
  replyTo?: MsgReplyRef;
  forwardedFrom?: string;
  timestamp: number;
}

export interface MesaMsgThread {
  key: string;
  accountA: string;
  accountB: string;
  messages: MesaMsgMessage[];
  updatedAt: number;
}

export interface MesaMsgGroupMessage {
  id: string;
  groupId: string;
  senderAccountId: string;
  senderName: string;
  senderAvatar?: string;
  senderKind: 'host' | 'account' | 'system';
  text: string;
  imageDataUrl?: string;
  audioDataUrl?: string;
  audioDuration?: number;
  replyTo?: MsgReplyRef;
  forwardedFrom?: string;
  timestamp: number;
}

export interface MesaMsgGroup {
  id: string;
  name: string;
  description: string;
  avatar?: string;
  memberAccountIds: string[];
  messages: MesaMsgGroupMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface MesaMsgState {
  accounts: MesaMsgAccount[];
  threads: MesaMsgThread[];
  groups?: MesaMsgGroup[];
}

export interface MasterChannelMessage {
  id: string;
  authorName: string;
  authorPeerId?: string;
  authorIsHost?: boolean;
  text: string;
  imageDataUrl?: string;
  audioDataUrl?: string;
  audioDuration?: number;
  replyTo?: MsgReplyRef;
  forwardedFrom?: string;
  timestamp: number;
}

export type P2PMessage =
  | { type: 'hello'; playerName: string; character: Character; isResync?: boolean }
  | { type: 'player:sync_character'; character: Character }
  | { type: 'host:welcome'; hostName: string; feed: MesaFeedEntry[] }
  | { type: 'host:request_resync'; hostName: string }
  | { type: 'host:update_character'; character: Character; notice?: string }
  | {
      type: 'host:moderation';
      action: 'mute' | 'unmute' | 'kick' | 'temp_ban';
      reason?: string;
    }
  | { type: 'host:notice'; text: string }
  | { type: 'mesa:roll'; entry: MesaFeedEntry }
  | { type: 'mesa:feed_sync'; feed: MesaFeedEntry[] }
  | {
      type: 'mesa:msg_sync';
      myAccountId: string;
      accounts: MesaMsgAccount[];
      threads: MesaMsgThread[];
    }
  | {
      type: 'mesa:msg_send';
      id: string;
      fromAccountId: string;
      toAccountId: string;
      text: string;
      imageDataUrl?: string;
      audioDataUrl?: string;
      audioDuration?: number;
      replyTo?: MsgReplyRef;
      forwardedFrom?: string;
      timestamp: number;
    }
  | { type: 'mesa:msg_thread_removed'; threadKey: string }
  | {
      type: 'mesa:msg_delete';
      fromAccountId: string;
      toAccountId: string;
      ids: string[];
    }
  | {
      type: 'mesa:group_sync';
      myAccountId: string;
      groups: MesaMsgGroup[];
      accounts: MesaMsgAccount[];
    }
  | {
      type: 'mesa:group_send';
      id: string;
      groupId: string;
      fromAccountId: string;
      text: string;
      imageDataUrl?: string;
      audioDataUrl?: string;
      audioDuration?: number;
      replyTo?: MsgReplyRef;
      forwardedFrom?: string;
      timestamp: number;
    }
  | { type: 'mesa:group_removed'; groupId: string }
  | {
      type: 'mesa:group_delete';
      groupId: string;
      fromAccountId: string;
      ids: string[];
    }
  | {
      type: 'mesa:channel_sync';
      hostName: string;
      messages: MasterChannelMessage[];
    }
  | {
      type: 'mesa:channel_post';
      hostName: string;
      message: MasterChannelMessage;
    }
  | { type: 'mesa:channel_delete'; ids: string[] }
  | { type: 'mesa:channel_clear' }
  | {
      type: 'mesa:meta_general_sync';
      messages: MasterChannelMessage[];
    }
  | {
      type: 'mesa:meta_general_post';
      message: MasterChannelMessage;
    }
  | { type: 'mesa:meta_general_delete'; ids: string[] }
  | { type: 'mesa:meta_general_clear' }
  | {
      type: 'msg:hello';
      deviceId: string;
      displayName: string;
      subtitle: string;
      avatar?: string;
    }
  | {
      type: 'msg:text';
      id: string;
      text: string;
      imageDataUrl?: string;
      audioDataUrl?: string;
      audioDuration?: number;
      replyTo?: MsgReplyRef;
      forwardedFrom?: string;
      timestamp: number;
    }
  | { type: 'msg:ack'; id: string }
  | { type: 'msg:read'; ids: string[] }
  | { type: 'msg:delete'; ids: string[] }
  | { type: 'msg:typing'; typing: boolean }
  | { type: 'musga:sync_state'; state: MusgaSyncState }
  | { type: 'musga:track_data'; track: MusgaTrack }
  | { type: 'musga:request_track'; trackId: string }
  | {
      type: 'musga:cache_manifest';
      tracks: Array<{ id: string; updatedAt: number }>;
    }
  | {
      type: 'musga:sfx';
      trackId: string;
      masterVolume: number;
      track?: MusgaTrack;
    }
  | { type: 'musga:stop' };

/* ---------- Musga (Audio & Tabletop Ambience Plugin) Types ---------- */

export type MusgaTrackKind = 'music' | 'sfx';

export interface MusgaTrackMeta {
  id: string;
  title: string;
  artist: string;
  category: string;
  kind: MusgaTrackKind;
  duration: number;
  size: number;
  mimeType: string;
  coverDataUrl?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MusgaTrack extends MusgaTrackMeta {
  audioDataUrl: string;
}

export interface MusgaPlaylist {
  id: string;
  name: string;
  description: string;
  coverDataUrl?: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface MusgaSyncState {
  trackId: string | null;
  trackMeta?: MusgaTrackMeta;
  playing: boolean;
  positionSec: number;
  loop: boolean;
  masterVolume: number;
  sentAt: number;
}

export interface MusgaPrefs {
  localVolume: number;
  muted: boolean;
}

/* ---------- Session Journal Types ---------- */

export interface JournalMention {
  id: string;
  name: string;
  note: string;
}

export interface SessionJournalEntry {
  id: string;
  title: string;
  sessionNumber?: number;
  campaign: string;
  date: string; // YYYY-MM-DD
  summary: string;
  highlights: string;
  npcs: JournalMention[];
  locations: JournalMention[];
  loot: string;
  nextSteps: string;
  characterIds: string[];
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

/* ---------- Zai (Minimalist Knowledge & Live Markdown Plugin) Types ---------- */

export interface ZaiFolder {
  id: string;
  name: string;
  expanded: boolean;
}

export interface ZaiNote {
  id: string;
  folderId: string | null;
  title: string;
  content: string;
  updatedAt: number;
}

export interface ZaiState {
  leftOpen: boolean;
  rightOpen: boolean;
  activeNoteId: string | null;
  folders: ZaiFolder[];
  notes: ZaiNote[];
}

