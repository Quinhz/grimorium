import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  { experimentalForceLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  if (import.meta.env.DEV) {
    console.warn('Firestore operation failed:', operationType, path || '-', errInfo.error);
  }
  throw new Error(JSON.stringify(errInfo));
}

export function formatFriendlyFirebaseError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  const lower = raw.toLowerCase();
  if (lower.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return host
      ? `Domínio "${host}" não autorizado no Firebase Auth. Adicione-o no Console do Firebase em Authentication → Settings → Authorized domains.`
      : 'Domínio não autorizado no Firebase Auth. Adicione este domínio no Console do Firebase em Authentication → Settings → Authorized domains.';
  }
  if (lower.includes('auth/popup-blocked')) {
    return 'O navegador bloqueou a janela de login do Google. Permita pop-ups para este site e tente novamente.';
  }
  if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
    return 'Ação não permitida pelas regras de segurança.';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota exceeded') || lower.includes('free daily')) {
    return 'Cota diária gratuita do servidor esgotada. Use a Mesa Local (P2P) sem limites ou tente novamente após o reset diário.';
  }
  if (lower.includes('offline') || lower.includes('network')) {
    return 'Sem conexão com o servidor no momento.';
  }
  if (raw.trim().startsWith('{') && raw.includes('"operationType"')) {
    return 'Não foi possível concluir esta operação na nuvem.';
  }
  return raw || 'Não foi possível concluir esta operação.';
}

export function isQuotaExhaustedError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error || '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('resource-exhausted') ||
    lower.includes('quota exceeded') ||
    lower.includes('free daily')
  );
}

export async function testConnection(): Promise<void> {
  // Evita leitura negada em /test/connection a cada abertura (regras usam default-deny).
}

export type UserAccessStatus = 'pending' | 'approved' | 'blocked';
export type UserRole = 'user' | 'admin';
export type UserTier = 'approved' | 'premium' | 'qa';

export interface YukiUserPublicDoc {
  uid: string;
  displayName: string;
  status: UserAccessStatus;
  role: UserRole;
  tier?: UserTier;
  premiumUntil?: Timestamp | null;
  maxRoomSlots?: number;
  invitedByCode?: string;
  quotaDay: string;
  packetsToday: number;
  writesToday?: number;
  readsToday?: number;
  mediaBytesToday?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface YukiBillingEntryDoc {
  id: string;
  ownerUid: string;
  ownerLabel: string;
  roomId?: string;
  kind: 'session_pass' | 'monthly' | 'qa_free';
  freeTierOnly: boolean;
  estimatedWrites: number;
  estimatedReads: number;
  estimatedCostBrl: number;
  paidAmountBrl: number;
  remainingBrl: number;
  note?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface YukiCalibrationSummaryDoc {
  id: string;
  durationMin: number;
  playerCount: number;
  packetsCount: number;
  estimatedWrites: number;
  estimatedReads: number;
  mediaBytes: number;
  mediaProfile: 'light' | 'moderate' | 'heavy';
  createdAt?: unknown;
}

export interface YukiAdminRoomSummary {
  id: string;
  hostUid: string;
  hostDisplayName?: string;
  name: string;
  active: boolean;
  visibility?: 'public' | 'private';
  locked?: boolean;
  mode?: 'economy' | 'max';
  campaignLabel?: string;
  inviteCode?: string;
  inviteExpiresAt?: Timestamp | null;
  boostUntil?: Timestamp | null;
  boostMaxMembers?: number;
  memberCount: number;
  maxMembers: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface YukiInviteDoc {
  code: string;
  ownerUid: string;
  label: string;
  maxUses: number;
  usedCount: number;
  active: boolean;
  expiresAt: Timestamp | unknown;
  createdAt?: unknown;
}

export interface YukiInviteUseDoc {
  uid: string;
  displayName: string;
  status: 'active' | 'kicked';
  usedAt?: unknown;
}

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const CODE_REGEX = /^[A-Z0-9-]+$/;
// Hash apenas para evitar tentativa de criação com erro 403 no primeiro login do Admin.
// A autorização real acontece exclusivamente no servidor (firestore.rules).
const ADMIN_BOOTSTRAP_HASH =
  '7d46e8619f8f547de871f65314b736a5caee6095245663e6e96d2f9c1d41042b';

async function isAdminBootstrapCandidate(user: User | null): Promise<boolean> {
  if (!user?.emailVerified || !user.email) return false;
  if (typeof crypto === 'undefined' || !crypto.subtle) return false;
  try {
    const normalized = user.email.trim().toLowerCase();
    const buf = new TextEncoder().encode(normalized);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex === ADMIN_BOOTSTRAP_HASH;
  } catch {
    return false;
  }
}

export function todayQuotaKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function timestampToMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return Number.isFinite(ts) ? ts : 0;
  if (ts instanceof Date) return Number.isFinite(ts.getTime()) ? ts.getTime() : 0;
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof obj.toMillis === 'function') {
      try {
        return obj.toMillis();
      } catch {
        return 0;
      }
    }
    if (typeof obj.seconds === 'number') {
      const ns = typeof obj.nanoseconds === 'number' ? obj.nanoseconds : 0;
      return obj.seconds * 1000 + Math.floor(ns / 1_000_000);
    }
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function formatDateTimePtBr(ts: unknown): string {
  const ms = timestampToMillis(ts);
  if (!ms) return 'Agora';
  const date = new Date(ms);
  const now = new Date();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const timePart = `${hh}:${mm}`;

  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return `Hoje · ${timePart}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) {
    return `Ontem · ${timePart}`;
  }

  const dd = String(date.getDate()).padStart(2, '0');
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  if (date.getFullYear() === now.getFullYear()) {
    return `${dd}/${mo} · ${timePart}`;
  }
  const yy = String(date.getFullYear()).slice(-2);
  return `${dd}/${mo}/${yy} · ${timePart}`;
}

export function formatExactDateTimePtBr(ts: unknown): string {
  const ms = timestampToMillis(ts);
  if (!ms) return '—';
  const date = new Date(ms);
  const dd = String(date.getDate()).padStart(2, '0');
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mo}/${yyyy} às ${hh}:${mm}`;
}

export function formatRelativeTimePtBr(ts: unknown): string {
  const ms = timestampToMillis(ts);
  if (!ms) return '';
  const diffSec = Math.round((Date.now() - ms) / 1000);
  const abs = Math.abs(diffSec);
  const isFuture = diffSec < 0;

  let text: string;
  if (abs < 60) {
    return isFuture ? 'em instantes' : 'agora mesmo';
  } else if (abs < 3600) {
    text = `${Math.floor(abs / 60)} min`;
  } else if (abs < 86400) {
    const h = Math.floor(abs / 3600);
    text = `${h} h`;
  } else if (abs < 86400 * 30) {
    const d = Math.floor(abs / 86400);
    text = `${d} ${d === 1 ? 'dia' : 'dias'}`;
  } else {
    const m = Math.floor(abs / (86400 * 30));
    text = `${m} ${m === 1 ? 'mês' : 'meses'}`;
  }
  return isFuture ? `em ${text}` : `há ${text}`;
}

function clampDisplayName(raw: string | null | undefined): string {
  const cleaned = String(raw || '').trim().slice(0, 60);
  return cleaned || 'Jogador';
}

export async function loginWithGooglePopup(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function logoutFromFirebase(): Promise<void> {
  await signOut(auth);
}

/**
 * Garante que o documento público (/users/{uid}) e o documento privado
 * de PII (/users/{uid}/private/info) existam para o usuário autenticado.
 */
export async function ensureUserDocuments(user: User): Promise<YukiUserPublicDoc> {
  if (!ID_REGEX.test(user.uid)) {
    throw new Error('UID de usuário inválido.');
  }
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const displayName = clampDisplayName(user.displayName || user.email?.split('@')[0]);
  const email = String(user.email || '').trim().slice(0, 160);

  if (!snap.exists()) {
    const isAdmin = await isAdminBootstrapCandidate(user);
    const newDoc: YukiUserPublicDoc = {
      uid: user.uid,
      displayName,
      status: isAdmin ? 'approved' : 'pending',
      role: isAdmin ? 'admin' : 'user',
      quotaDay: todayQuotaKey(),
      packetsToday: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const batch = writeBatch(db);
    batch.set(userRef, newDoc);
    if (email) {
      batch.set(privateRef, {
        uid: user.uid,
        email,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }
    return newDoc;
  }

  const existingData = snap.data() as YukiUserPublicDoc;

  // Atualiza e-mail privado se ainda não existir
  if (email) {
    try {
      const privSnap = await getDoc(privateRef);
      if (!privSnap.exists()) {
        await setDoc(privateRef, {
          uid: user.uid,
          email,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }

  // Registra horário real do novo acesso no app sem spam (intervalo mínimo de 45s)
  const lastUpdatedMs = timestampToMillis(existingData.updatedAt);
  const shouldTouchAccessTime =
    user.emailVerified &&
    existingData.status !== 'blocked' &&
    (lastUpdatedMs === 0 || Date.now() - lastUpdatedMs > 45_000);

  if (shouldTouchAccessTime) {
    const today = todayQuotaKey();
    const nextQuotaDay =
      existingData.quotaDay && existingData.quotaDay > today
        ? existingData.quotaDay
        : today;
    const nextPacketsToday =
      nextQuotaDay === existingData.quotaDay ? existingData.packetsToday ?? 0 : 0;

    try {
      await updateDoc(userRef, {
        displayName,
        quotaDay: nextQuotaDay,
        packetsToday: nextPacketsToday,
        updatedAt: serverTimestamp(),
      });
      return {
        ...existingData,
        displayName,
        quotaDay: nextQuotaDay,
        packetsToday: nextPacketsToday,
        updatedAt: Timestamp.now(),
      };
    } catch {
      // Falha eventual ao atualizar horário de acesso não deve impedir a sessão
    }
  }

  return existingData;
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  let suffix = '';
  for (let i = 0; i < arr.length; i++) {
    suffix += alphabet[arr[i] % alphabet.length];
  }
  return `YK-${suffix}`;
}

export async function createInvite(params: {
  ownerUid: string;
  label: string;
  maxUses: number;
  daysValid?: number;
}): Promise<YukiInviteDoc> {
  const code = generateInviteCode();
  const label = params.label.trim().slice(0, 60) || 'Mesa Yuki';
  const maxUses = Math.max(1, Math.min(50, Math.round(params.maxUses || 5)));
  const days = Math.max(1, Math.min(90, Math.round(params.daysValid ?? 7)));
  const expiresAt = Timestamp.fromMillis(Date.now() + days * 24 * 60 * 60 * 1000);
  const path = `invites/${code}`;

  const docData: YukiInviteDoc = {
    code,
    ownerUid: params.ownerUid,
    label,
    maxUses,
    usedCount: 0,
    active: true,
    expiresAt,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'invites', code), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return docData;
}

export async function listMyInvites(
  ownerUid: string,
  isAdmin: boolean
): Promise<YukiInviteDoc[]> {
  const path = 'invites';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(30))
      : query(collection(db, path), where('ownerUid', '==', ownerUid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as YukiInviteDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleInviteActive(
  code: string,
  active: boolean
): Promise<void> {
  if (!CODE_REGEX.test(code)) throw new Error('Código inválido.');
  const path = `invites/${code}`;
  try {
    await updateDoc(doc(db, 'invites', code), { active });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeInvite(code: string): Promise<void> {
  if (!CODE_REGEX.test(code)) throw new Error('Código inválido.');
  const path = `invites/${code}`;
  try {
    await deleteDoc(doc(db, 'invites', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listInviteUses(code: string): Promise<YukiInviteUseDoc[]> {
  if (!CODE_REGEX.test(code)) throw new Error('Código inválido.');
  const path = `invites/${code}/uses`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs.map((d) => d.data() as YukiInviteUseDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function setInviteUseStatus(
  code: string,
  targetUid: string,
  status: 'active' | 'kicked'
): Promise<void> {
  if (!CODE_REGEX.test(code) || !ID_REGEX.test(targetUid)) {
    throw new Error('Identificador inválido.');
  }
  const path = `invites/${code}/uses/${targetUid}`;
  try {
    await updateDoc(doc(db, 'invites', code, 'uses', targetUid), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Resgata um código de convite de forma atômica (writeBatch):
 * incrementa usedCount em /invites/{code} e cria /invites/{code}/uses/{uid}.
 */
export async function redeemInviteCode(
  user: User,
  rawCode: string
): Promise<void> {
  const code = rawCode.trim().toUpperCase();
  if (code.length < 4 || code.length > 32 || !CODE_REGEX.test(code)) {
    throw new Error('Código de convite inválido.');
  }
  const inviteRef = doc(db, 'invites', code);
  const useRef = doc(db, 'invites', code, 'uses', user.uid);
  const path = `invites/${code}`;

  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!inviteSnap.exists()) {
    throw new Error('Convite não encontrado.');
  }
  const data = inviteSnap.data() as YukiInviteDoc;
  if (!data.active) {
    throw new Error('Este convite foi revogado.');
  }
  const expMs =
    data.expiresAt instanceof Timestamp
      ? data.expiresAt.toMillis()
      : Number(data.expiresAt || 0);
  if (expMs > 0 && expMs <= Date.now()) {
    throw new Error('Este convite expirou.');
  }
  if (data.usedCount >= data.maxUses) {
    throw new Error('Este convite atingiu o limite de usos.');
  }

  const batch = writeBatch(db);
  batch.update(inviteRef, { usedCount: data.usedCount + 1 });
  batch.set(useRef, {
    uid: user.uid,
    displayName: clampDisplayName(user.displayName || user.email?.split('@')[0]),
    status: 'active',
    usedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function sortUsersForAdmin(rows: YukiUserPublicDoc[]): YukiUserPublicDoc[] {
  return [...rows].sort((a, b) => {
    const aPending = a.status === 'pending' ? 1 : 0;
    const bPending = b.status === 'pending' ? 1 : 0;
    if (aPending !== bPending) return bPending - aPending;
    const aTs = Math.max(timestampToMillis(a.updatedAt), timestampToMillis(a.createdAt));
    const bTs = Math.max(timestampToMillis(b.updatedAt), timestampToMillis(b.createdAt));
    return bTs - aTs;
  });
}

function sortInvitesNewestFirst(rows: YukiInviteDoc[]): YukiInviteDoc[] {
  return [...rows].sort(
    (a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt)
  );
}

export function subscribeMyInvites(
  ownerUid: string,
  isAdmin: boolean,
  onInvites: (invites: YukiInviteDoc[]) => void,
  onError?: (msg: string) => void
): () => void {
  const path = 'invites';
  const q = isAdmin
    ? query(collection(db, path), limit(30))
    : query(collection(db, path), where('ownerUid', '==', ownerUid), limit(30));

  return onSnapshot(
    q,
    (snap) => {
      const rows = sortInvitesNewestFirst(
        snap.docs.map((d) => d.data() as YukiInviteDoc)
      );
      onInvites(rows);
    },
    (err) => {
      onError?.(formatFriendlyFirebaseError(err));
    }
  );
}

export async function listAllUsersForAdmin(): Promise<YukiUserPublicDoc[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(30)));
    return sortUsersForAdmin(snap.docs.map((d) => d.data() as YukiUserPublicDoc));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeAdminUsers(
  onUsers: (users: YukiUserPublicDoc[]) => void,
  onError?: (msg: string) => void
): () => void {
  const path = 'users';
  const q = query(collection(db, path), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const rows = sortUsersForAdmin(
        snap.docs.map((d) => d.data() as YukiUserPublicDoc)
      );
      onUsers(rows);
    },
    (err) => {
      onError?.(formatFriendlyFirebaseError(err));
    }
  );
}

export async function adminSetUserStatus(
  targetUid: string,
  status: UserAccessStatus
): Promise<void> {
  if (!ID_REGEX.test(targetUid)) throw new Error('UID inválido.');
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function isUserPassActive(docData: YukiUserPublicDoc | null | undefined, nowMs = Date.now()): boolean {
  if (!docData) return false;
  if (docData.role === 'admin') return true;
  if (docData.status !== 'approved') return false;
  if (docData.tier !== 'premium' && docData.tier !== 'qa') return false;
  if (!docData.premiumUntil) return true;
  const untilMs = timestampToMillis(docData.premiumUntil);
  return untilMs > 0 && untilMs > nowMs;
}

export function subscribeOwnUserDoc(
  uid: string,
  onDoc: (userDoc: YukiUserPublicDoc | null) => void,
  onError?: (msg: string) => void
): () => void {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onDoc(snap.exists() ? (snap.data() as YukiUserPublicDoc) : null);
    },
    (err) => {
      onError?.(formatFriendlyFirebaseError(err));
    }
  );
}

export async function adminUpdateUserTierAndPass(params: {
  targetUid: string;
  tier: UserTier;
  premiumUntilMs: number | null;
  maxRoomSlots?: number;
}): Promise<void> {
  if (!ID_REGEX.test(params.targetUid)) throw new Error('UID inválido.');
  const patch: Record<string, unknown> = {
    status: 'approved',
    tier: params.tier,
    premiumUntil:
      params.premiumUntilMs && params.premiumUntilMs > 0
        ? Timestamp.fromMillis(params.premiumUntilMs)
        : null,
    updatedAt: serverTimestamp(),
  };
  if (typeof params.maxRoomSlots === 'number') {
    patch.maxRoomSlots = Math.max(2, Math.min(30, Math.round(params.maxRoomSlots)));
  }
  await updateDoc(doc(db, 'users', params.targetUid), patch);
}

export async function flushUserUsageCounters(params: {
  uid: string;
  deltaPackets: number;
  deltaWrites: number;
  deltaReads: number;
  deltaMediaBytes: number;
}): Promise<YukiUserPublicDoc | null> {
  if (!ID_REGEX.test(params.uid)) return null;
  if (
    params.deltaPackets <= 0 &&
    params.deltaWrites <= 0 &&
    params.deltaReads <= 0 &&
    params.deltaMediaBytes <= 0
  ) {
    return null;
  }
  try {
    const userRef = doc(db, 'users', params.uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return null;
    const data = snap.data() as YukiUserPublicDoc;
    if (data.status === 'blocked') return null;

    const today = todayQuotaKey();
    const isSameDay = data.quotaDay === today;
    const nextQuotaDay = data.quotaDay && data.quotaDay > today ? data.quotaDay : today;
    const basePackets = isSameDay ? Number(data.packetsToday) || 0 : 0;
    const baseWrites = isSameDay ? Number(data.writesToday) || 0 : 0;
    const baseReads = isSameDay ? Number(data.readsToday) || 0 : 0;
    const baseBytes = isSameDay ? Number(data.mediaBytesToday) || 0 : 0;

    const nextPackets = Math.min(20000, basePackets + Math.max(0, Math.round(params.deltaPackets)));
    const nextWrites = Math.min(100000, baseWrites + Math.max(0, Math.round(params.deltaWrites)));
    const nextReads = Math.min(200000, baseReads + Math.max(0, Math.round(params.deltaReads)));
    const nextBytes = Math.min(2000000000, baseBytes + Math.max(0, Math.round(params.deltaMediaBytes)));

    await updateDoc(userRef, {
      quotaDay: nextQuotaDay,
      packetsToday: nextPackets,
      writesToday: nextWrites,
      readsToday: nextReads,
      mediaBytesToday: nextBytes,
      updatedAt: serverTimestamp(),
    });

    return {
      ...data,
      quotaDay: nextQuotaDay,
      packetsToday: nextPackets,
      writesToday: nextWrites,
      readsToday: nextReads,
      mediaBytesToday: nextBytes,
      updatedAt: Timestamp.now(),
    };
  } catch {
    return null;
  }
}

export async function fetchSystemConfigDoc(): Promise<{
  maintenanceWeekday: number;
  maintenanceNote: string;
  warnThresholdPct: number;
  audioBlockPct: number;
  strictBlockPct: number;
  usdToBrl: number;
} | null> {
  try {
    const snap = await getDoc(doc(db, 'config', 'system'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      maintenanceWeekday: Number(d.maintenanceWeekday ?? 3),
      maintenanceNote: String(d.maintenanceNote || ''),
      warnThresholdPct: Number(d.warnThresholdPct ?? 50),
      audioBlockPct: Number(d.audioBlockPct ?? 70),
      strictBlockPct: Number(d.strictBlockPct ?? 80),
      usdToBrl: Number(d.usdToBrl ?? 5.8),
    };
  } catch {
    return null;
  }
}

export async function saveSystemConfigDoc(cfg: {
  maintenanceWeekday: number;
  maintenanceNote: string;
  warnThresholdPct: number;
  audioBlockPct: number;
  strictBlockPct: number;
  usdToBrl: number;
}): Promise<void> {
  await setDoc(doc(db, 'config', 'system'), {
    maintenanceWeekday: Math.max(0, Math.min(6, Math.round(cfg.maintenanceWeekday))),
    maintenanceNote: String(cfg.maintenanceNote || '').slice(0, 160),
    warnThresholdPct: Math.max(10, Math.min(95, Math.round(cfg.warnThresholdPct))),
    audioBlockPct: Math.max(10, Math.min(98, Math.round(cfg.audioBlockPct))),
    strictBlockPct: Math.max(10, Math.min(100, Math.round(cfg.strictBlockPct))),
    usdToBrl: Math.max(1, Math.min(30, Number(cfg.usdToBrl) || 5.8)),
    updatedAt: serverTimestamp(),
  });
}

export async function submitAnonymousCalibrationSummary(entry: {
  id: string;
  durationMin: number;
  playerCount: number;
  packetsCount: number;
  estimatedWrites: number;
  estimatedReads: number;
  mediaBytes: number;
  mediaProfile: 'light' | 'moderate' | 'heavy';
}): Promise<void> {
  // Strictly anonymous: no uid, no email, no room name, no chat content.
  await setDoc(doc(db, 'calibration', entry.id), {
    id: entry.id,
    durationMin: Math.max(1, Math.min(1440, Math.round(entry.durationMin))),
    playerCount: Math.max(1, Math.min(40, Math.round(entry.playerCount))),
    packetsCount: Math.max(0, Math.round(entry.packetsCount)),
    estimatedWrites: Math.max(0, Math.round(entry.estimatedWrites)),
    estimatedReads: Math.max(0, Math.round(entry.estimatedReads)),
    mediaBytes: Math.max(0, Math.round(entry.mediaBytes)),
    mediaProfile: entry.mediaProfile,
    createdAt: serverTimestamp(),
  });
}

export async function listCalibrationSummariesForAdmin(): Promise<YukiCalibrationSummaryDoc[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'calibration'), orderBy('createdAt', 'desc'), limit(60))
    );
    return snap.docs.map((d) => d.data() as YukiCalibrationSummaryDoc);
  } catch {
    return [];
  }
}

export async function listBillingEntries(uid: string, isAdmin: boolean): Promise<YukiBillingEntryDoc[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'billing'), orderBy('updatedAt', 'desc'), limit(80))
      : query(collection(db, 'billing'), where('ownerUid', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as YukiBillingEntryDoc)
      .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
  } catch {
    return [];
  }
}

export async function upsertBillingEntry(params: {
  id?: string;
  ownerUid: string;
  ownerLabel: string;
  roomId?: string;
  kind: 'session_pass' | 'monthly' | 'qa_free';
  freeTierOnly: boolean;
  estimatedWrites: number;
  estimatedReads: number;
  estimatedCostBrl: number;
  paidAmountBrl: number;
  note?: string;
  isNew?: boolean;
}): Promise<string> {
  const entryId = params.id || `bil_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const remainingBrl = Number((params.paidAmountBrl - params.estimatedCostBrl).toFixed(2));
  const payload: Record<string, unknown> = {
    id: entryId,
    ownerUid: params.ownerUid,
    ownerLabel: (params.ownerLabel || 'Conta').trim().slice(0, 60),
    roomId: (params.roomId || '').trim().slice(0, 32),
    kind: params.kind,
    freeTierOnly: Boolean(params.freeTierOnly),
    estimatedWrites: Math.max(0, Math.round(params.estimatedWrites)),
    estimatedReads: Math.max(0, Math.round(params.estimatedReads)),
    estimatedCostBrl: Math.max(0, Number(params.estimatedCostBrl.toFixed(4))),
    paidAmountBrl: Math.max(0, Number(params.paidAmountBrl.toFixed(2))),
    remainingBrl,
    note: (params.note || '').trim().slice(0, 160),
    updatedAt: serverTimestamp(),
  };
  if (params.isNew !== false) {
    payload.createdAt = serverTimestamp();
    await setDoc(doc(db, 'billing', entryId), payload);
  } else {
    await updateDoc(doc(db, 'billing', entryId), payload);
  }
  return entryId;
}

export async function deleteBillingEntry(entryId: string): Promise<void> {
  await deleteDoc(doc(db, 'billing', entryId));
}

export async function listRoomsForAdmin(): Promise<YukiAdminRoomSummary[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'rooms'), orderBy('updatedAt', 'desc'), limit(40))
    );
    return snap.docs.map((d) => d.data() as YukiAdminRoomSummary);
  } catch {
    return [];
  }
}

export async function listPublicActiveRooms(): Promise<YukiAdminRoomSummary[]> {
  try {
    const q = query(
      collection(db, 'rooms'),
      where('active', '==', true),
      where('visibility', '==', 'public'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as YukiAdminRoomSummary);
  } catch {
    return [];
  }
}

export async function adminForceCloseRoom(roomId: string): Promise<void> {
  await updateDoc(doc(db, 'rooms', roomId), {
    active: false,
    locked: true,
    updatedAt: serverTimestamp(),
  });
}
