import { doc, collection, addDoc, getDocsFromServer, query, where, orderBy, onSnapshot, runTransaction } from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { db, auth } from "../firebase";
import { isStoredPracticeFocus, storedPracticeFocus } from '../coach-workflow/practiceFocus';
import { isPlaybookV4Enabled } from '../features/playbook2/flags';

// Types
export interface PracticePlan {
  id?: string;
  teamId: string;
  name: string;
  date: string;
  duration: number;
  periods: PracticePeriod[];
  goals: string[];
  notes: string;
  focusPlay?: import('../coach-workflow/practiceFocus').StoredPracticePlayFocus;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PracticePeriod {
  id: string;
  name: string;
  duration: number;
  drills: Drill[];
  intensity: number;
}

export interface Drill {
  id: string;
  name: string;
  description: string;
  duration: number;
  equipment: string[];
  playersInvolved: number;
}

export interface Play {
  id?: string;
  teamId: string;
  name: string;
  formation: string;
  description: string;
  routes: Route[];
  players: Player[];
  tags: string[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  sport: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Route {
  id: string;
  playerId: string;
  path: Point[];
  type: 'run' | 'pass' | 'block';
  timing: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Player {
  id: string;
  number: number;
  position: string;
  x: number;
  y: number;
}

// Firebase Emulators (for local development)
if (import.meta.env.DEV) {
  // connectAuthEmulator(auth, 'http://localhost:9099');
  // connectFirestoreEmulator(db, 'localhost', 8080);
}

// Auth State Management
let currentUser: User | null = null;
let authStateReady = false;
const authStateListeners: ((user: User | null) => void)[] = [];

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  authStateReady = true;
  authStateListeners.forEach(listener => listener(user));
});

export function getCurrentUser(): User {
  if (!currentUser) {
    throw new Error('No authenticated user found. Please log in.');
  }
  return currentUser;
}

export function waitForAuth(): Promise<User | null> {
  return new Promise((resolve) => {
    if (authStateReady) {
      resolve(currentUser);
    } else {
      authStateListeners.push(resolve);
    }
  });
}

export function onAuthStateChange(listener: (user: User | null) => void): () => void {
  authStateListeners.push(listener);

  // Call immediately if auth state is ready
  if (authStateReady) {
    listener(currentUser);
  }

  return () => {
    const index = authStateListeners.indexOf(listener);
    if (index > -1) {
      authStateListeners.splice(index, 1);
    }
  };
}

// Security: the previous global 'offline_operations' queue was plaintext, not tied to a
// Firebase auth UID or team, and automatically replayed under whoever signed in next.
// New code MUST NOT load, execute, or persist that queue; it is quarantined for an
// explicit owner-authorized legacy-data decision rather than silently discarded.
export const LEGACY_OFFLINE_QUEUE_KEY = 'offline_operations';

export function hasQuarantinedLegacyOfflineOperations(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(LEGACY_OFFLINE_QUEUE_KEY) !== null;
  } catch {
    return false;
  }
}

/** Data-destroying action: call only from an explicit user/owner-confirmed cleanup UI. */
export function discardQuarantinedLegacyOfflineOperations(): void {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(LEGACY_OFFLINE_QUEUE_KEY);
}

/** Old extension point kept to fail closed. Never queue sensitive writes for later replay. */
export function addToOfflineQueue(_operation: unknown): never {
  throw new Error('Unscoped offline queue disabled for privacy. Reconnect before saving.');
}

function requireOnlineWrite(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Offline changes cannot be safely saved. Reconnect before saving; no data was queued.');
  }
}

// Firestore SDK calls below still rely on authenticated server rules; an internet connection
// hint does not prove connectivity. Do not show "cloud saved" until a write promise resolves.
// A separately reviewed, account-scoped offline design can replace this conservative policy.

// PRACTICE PLANS API
function sameSession(uid: string) {
  if (!uid || auth.currentUser?.uid !== uid || auth.currentUser.isAnonymous || currentUser?.uid !== uid) {
    throw new Error('Your account changed. Reopen this team to continue.');
  }
}

function checkPathId(id: string) {
  if (!id?.trim() || id.includes('/') || id === '.' || id === '..') throw new Error('Invalid record reference.');
}

// Firestore permits a coach to own more than one team. Resolve the selected target
// inside every transaction attempt, even when the same coach owns both records.
async function changeRecord(
  kind: 'practicePlans' | 'plays', teamId: string, id: string, updates?: Partial<PracticePlan> | Partial<Play>,
) {
  const uid = getCurrentUser().uid;
  requireOnlineWrite();
  checkPathId(teamId);
  checkPathId(id);
  const target = doc(db, kind, id);
  const editable = kind === 'plays'
    ? ['name', 'formation', 'description', 'routes', 'players', 'tags', 'difficulty', 'sport']
    : ['name', 'date', 'duration', 'periods', 'goals', 'notes'];
  const patch = updates && Object.fromEntries(Object.entries(updates).filter(([key]) => editable.includes(key)));
  await runTransaction(db, async tx => {
    sameSession(uid);
    const record = (await tx.get(target)).data();
    sameSession(uid);
    if (!record || record.teamId !== teamId || record.createdBy !== uid ||
        (kind === 'plays' && (record.schemaVersion ?? 1) !== 1)) {
      throw new Error('This record is unavailable in the selected team and editor.');
    }
    if (patch) tx.update(target, { ...patch, updatedAt: new Date() });
    else tx.delete(target);
  });
}

export async function savePracticePlan(teamId: string, planData: Omit<PracticePlan, 'id' | 'teamId' | 'createdAt' | 'updatedAt' | 'createdBy'>): Promise<string> {
  const user = getCurrentUser();
  sameSession(user.uid);
  checkPathId(teamId);
  requireOnlineWrite();
  if (planData.focusPlay !== undefined && !isStoredPracticeFocus(planData.focusPlay)) {
    throw new Error('Invalid practice play reference.');
  }
  const focus = planData.focusPlay && storedPracticeFocus(planData.focusPlay);
  const plan = {
    ...planData,
    ...(focus ? { focusPlay: focus } : {}),
    teamId,
    createdBy: user.uid,
    createdAt: new Date(),
    updatedAt: new Date()
  };
  if (focus?.schemaVersion === 4) {
    if (!isPlaybookV4Enabled()) throw new Error('Revision links are unavailable.');
    // Keep the playbook code lazy. Reading the exact revision in the transaction prevents a
    // concurrent deletion or retention prune from racing the handoff into a newly saved plan.
    const { loadPlayRevisionV4 } = await import('../features/playbook2/playStoreV4');
    const ref = doc(collection(db, 'practicePlans'));
    await runTransaction(db, async tx => {
      sameSession(user.uid);
      const play = await loadPlayRevisionV4(teamId, focus.playId, focus.revision, tx);
      sameSession(user.uid);
      if (play.name !== focus.playName) throw Object.assign(new Error('Play reference mismatch.'), { code: 'invalid-revision' });
      tx.set(ref, plan);
    });
    return ref.id;
  }
  const docRef = await addDoc(collection(db, 'practicePlans'), plan);
  return docRef.id;
}

export async function getPracticePlans(teamId: string): Promise<PracticePlan[]> {
  const uid = getCurrentUser().uid;
  checkPathId(teamId);
  sameSession(uid);

  try {
    const q = query(
      collection(db, 'practicePlans'),
      where('teamId', '==', teamId),
      orderBy('createdAt', 'desc')
    );

    const querySnapshot = await getDocsFromServer(q);
    sameSession(uid);
    return querySnapshot.docs.filter(d => d.data().teamId === teamId && !d.metadata.hasPendingWrites)
      .map(d => ({ ...d.data(), id: d.id })) as PracticePlan[];
  } catch (error) {
    console.error('Error fetching practice plans:', error);
    throw error;
  }
}

export async function updatePracticePlan(teamId: string, planId: string, updates: Partial<PracticePlan>): Promise<void> {
  await changeRecord('practicePlans', teamId, planId, updates);
}

export async function deletePracticePlan(teamId: string, planId: string): Promise<void> {
  await changeRecord('practicePlans', teamId, planId);
}

// SMART PLAYBOOK API
export async function savePlay(teamId: string, playData: Omit<Play, 'id' | 'teamId' | 'createdAt' | 'updatedAt' | 'createdBy'>): Promise<string> {
  const user = getCurrentUser();
  sameSession(user.uid);
  checkPathId(teamId);
  requireOnlineWrite();
  const play = {
    ...playData,
    teamId,
    createdBy: user.uid,
    createdAt: new Date(),
    updatedAt: new Date()
  };
  const docRef = await addDoc(collection(db, 'plays'), play);
  return docRef.id;
}

// Versioned plays (v2 and the canonical v3, src/features/playbook2 and src/football-core) share the plays collection;
// version-1 readers never see any of them.
const isPlayV2Doc = (data: unknown) => {
  const version = typeof data === 'object' && data !== null ? (data as { schemaVersion?: unknown }).schemaVersion : undefined;
  return typeof version === 'number' && version >= 2;
};

export async function getPlays(teamId: string): Promise<Play[]> {
  const uid = getCurrentUser().uid;
  checkPathId(teamId);
  sameSession(uid);

  try {
    const q = query(
      collection(db, 'plays'),
      where('teamId', '==', teamId),
      orderBy('createdAt', 'desc')
    );

    const querySnapshot = await getDocsFromServer(q);
    sameSession(uid);
    return querySnapshot.docs
      .filter(d => d.data().teamId === teamId && !d.metadata.hasPendingWrites && !isPlayV2Doc(d.data()))
      .map(d => ({ ...d.data(), id: d.id })) as Play[];
  } catch (error) {
    console.error('Error fetching plays:', error);
    throw error;
  }
}

export async function updatePlay(teamId: string, playId: string, updates: Partial<Play>): Promise<void> {
  await changeRecord('plays', teamId, playId, updates);
}

export async function deletePlay(teamId: string, playId: string): Promise<void> {
  await changeRecord('plays', teamId, playId);
}

// REAL-TIME SUBSCRIPTIONS
function subscribeToRecords<T extends Play | PracticePlan>(
  kind: 'plays' | 'practicePlans', teamId: string, callback: (items: T[]) => void,
  onUnavailable?: (reason: string) => void,
) {
  const uid = getCurrentUser().uid;
  checkPathId(teamId);
  sameSession(uid);
  let active = true;
  const unavailable = (message: string) => {
    if (onUnavailable) onUnavailable(message);
    else callback([]);
  };
  const records = query(collection(db, kind), where('teamId', '==', teamId), orderBy('createdAt', 'desc'));
  const stop = onSnapshot(records, { includeMetadataChanges: true }, snapshot => {
    if (!active || auth.currentUser?.uid !== uid) return;
    if (snapshot.metadata.fromCache) {
      unavailable('Waiting for the server to verify saved records. Reconnect if offline.');
      return;
    }
    callback(snapshot.docs
      .filter(d => !d.metadata.hasPendingWrites && d.data().teamId === teamId &&
        (kind !== 'plays' || !isPlayV2Doc(d.data())))
      .map(d => ({ ...d.data(), id: d.id }) as T));
  }, error => {
    if (!active || auth.currentUser?.uid !== uid) return;
    unavailable(error.code === 'permission-denied' || error.code === 'unauthenticated'
      ? 'Could not verify owner access. Check your account and team.'
      : 'Could not load saved records. Reconnect and try again.');
  });
  return () => { active = false; stop(); };
}

export function subscribeToPracticePlans(
  teamId: string, callback: (plans: PracticePlan[]) => void, onUnavailable?: (reason: string) => void,
) {
  return subscribeToRecords<PracticePlan>('practicePlans', teamId, callback, onUnavailable);
}

export function subscribeToPlays(
  teamId: string, callback: (plays: Play[]) => void, onUnavailable?: (reason: string) => void,
) {
  return subscribeToRecords<Play>('plays', teamId, callback, onUnavailable);
}

export async function migrateFromLocalStorage(teamId: string): Promise<void> {
  getCurrentUser();
  if (!teamId) throw new Error('Select a team before reviewing legacy browser data.');
  // Old browser records lack authenticated ownership provenance. Silently copying them
  // into the current coach's Firestore team could cross a user boundary.
  throw new Error('Legacy browser data migration is paused pending coach ownership verification.');
}

export { db, auth };
