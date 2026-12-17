// Firestore reads and writes for version-2 plays and team playbook settings. Uses only what the existing
// firestore.rules already allow (tested in rules-tests): the team owner reads/writes `plays` of their team and
// updates their team document. Updates never send teamId or createdBy (the rules deny changing them).
import { addDoc, collection, doc, getDocFromServer, getDocsFromServer, query, runTransaction, where } from 'firebase/firestore';
import { auth, db } from '../../firebase';
import { LEVEL_ORDER, type Level } from '../../football-core';
import { mergeTeamSettings } from './settingsMerge';
import { DEFAULT_SETTINGS, isPlayV2, type PlayV2, type TeamPlaybookSettings } from './playModel';

type StoreFailure = 'signed-out' | 'no-team' | 'permission' | 'network';
export type StoreError =
  | { kind: StoreFailure | 'invalid'; message: string }
  | { kind: 'conflict'; message: string; current: TeamPlaybookSettings };

type Action = 'load' | 'save' | 'settings';

const MESSAGES: Record<StoreFailure, Record<Action, string>> = {
  'signed-out': {
    load: 'Sign in to see your playbook.',
    save: "Couldn't save: sign in first.",
    settings: "Couldn't save: sign in first.",
  },
  'no-team': {
    load: 'Pick a team to see its playbook.',
    save: "Couldn't save: pick a team first.",
    settings: "Couldn't save: pick a team first.",
  },
  permission: {
    load: "Couldn't load: only the team's coach can see its plays.",
    save: "Couldn't save: only the team's coach can edit plays.",
    settings: "Couldn't save: only the team's coach can change the playbook settings.",
  },
  network: {
    load: "Couldn't load: check your connection and try again.",
    save: "Couldn't save: check your connection and try again. Your changes are still here.",
    settings: "Couldn't save your settings. Check your connection and try again.",
  },
};

const storeError = (kind: StoreFailure, action: Action): StoreError => ({ kind, message: MESSAGES[kind][action] });

export function isStoreError(e: unknown): e is StoreError {
  return typeof e === 'object' && e !== null && 'kind' in e && 'message' in e && typeof (e as StoreError).message === 'string';
}

function toStoreError(e: unknown, action: Action): StoreError {
  if (isStoreError(e)) return e;
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : '';
  if (code === 'permission-denied') return storeError('permission', action);
  if (code === 'unauthenticated') return storeError('signed-out', action);
  return storeError('network', action);
}

async function guarded<T>(action: Action, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    throw toStoreError(e, action);
  }
}

const toDate = (v: unknown): Date | undefined => {
  if (v instanceof Date) return v;
  if (typeof v === 'object' && v !== null && 'toDate' in v && typeof (v as { toDate: unknown }).toDate === 'function') {
    return (v as { toDate(): Date }).toDate();
  }
  return undefined;
};

/** Firestore rejects `undefined`; library data is plain JSON, so a JSON round trip is a safe deep copy. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The fields a coach edits. Never teamId, createdBy or createdAt. */
function editableFields(play: PlayV2): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    schemaVersion: 2,
    coordinateProfile: 'cc-yards-v1',
    name: play.name,
    formation: plain(play.formation),
    assignments: plain(play.assignments),
    read: plain(play.read),
    level: play.level,
    tags: [...play.tags],
    notes: play.notes,
  };
  if (play.conceptId !== undefined) fields.conceptId = play.conceptId;
  if (play.fromLibrary !== undefined) fields.fromLibrary = { ...play.fromLibrary };
  return fields;
}

function validId(value: string): boolean {
  return typeof value === 'string' && value.length > 0 && value.length <= 1500 && !value.includes('/') && value !== '.' && value !== '..';
}

export async function listPlaysV2(teamId: string): Promise<PlayV2[]> {
  if (!validId(teamId)) throw storeError('no-team', 'load');
  return guarded('load', async () => {
    const snap = await getDocsFromServer(query(collection(db, 'plays'), where('teamId', '==', teamId)));
    const plays: PlayV2[] = [];
    for (const d of snap.docs) {
      const data: unknown = d.data();
      if (!isPlayV2(data) || data.teamId !== teamId) continue;
      const raw = data as PlayV2 & { createdAt?: unknown; updatedAt?: unknown };
      plays.push({ ...raw, id: d.id, createdAt: toDate(raw.createdAt), updatedAt: toDate(raw.updatedAt) });
    }
    return plays.sort((a, b) => a.name.localeCompare(b.name));
  });
}

/** Adds a new play (as `uid`) or updates an existing one by id. Resolves to the play's id. */
export async function savePlayV2(play: PlayV2, uid: string): Promise<string> {
  requireSession(uid, 'save');
  if (!validId(play.teamId)) throw storeError('no-team', 'save');
  return guarded('save', async () => {
    const now = new Date();
    if (play.id !== undefined) {
      if (!validId(play.id)) throw storeError('permission', 'save');
      const ref = doc(db, 'plays', play.id);
      // One coach can own two teams. Rules can authorize both, so compare the
      // actual target to the selected play's team inside the write transaction.
      await runTransaction(db, async tx => {
        const stored = (await tx.get(ref)).data();
        requireSession(uid, 'save');
        if (!stored || stored.teamId !== play.teamId || stored.schemaVersion !== 2) throw storeError('permission', 'save');
        tx.update(ref, { ...editableFields(play), updatedAt: now });
      });
      return play.id;
    }
    const ref = await addDoc(collection(db, 'plays'), {
      ...editableFields(play),
      teamId: play.teamId,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    });
    return ref.id;
  });
}

const isLevel = (v: unknown): v is Level => typeof v === 'string' && (LEVEL_ORDER as readonly string[]).includes(v);

function invalidSettings(): never {
  throw { kind: 'invalid', message: 'Check your playbook settings. Keep up to 256 team words and 256 formations with unique IDs.' } satisfies StoreError;
}

// Missing keys are supported on legacy teams. Never replace a malformed or newer
// document with defaults, or silently collapse two formations sharing an ID.
function readSettings(stored: unknown): TeamPlaybookSettings {
  if (stored === undefined) return plain(DEFAULT_SETTINGS);
  if (!stored || typeof stored !== 'object' || Array.isArray(stored) ||
      Object.keys(stored).some(k => !['terminology', 'level', 'formations'].includes(k))) invalidSettings();
  const { terminology = {}, level = DEFAULT_SETTINGS.level, formations = [] } = stored as Partial<TeamPlaybookSettings>;
  if (!isLevel(level) || !terminology || typeof terminology !== 'object' || Array.isArray(terminology) ||
      Object.keys(terminology).length > 256 ||
      Object.entries(terminology).some(([k, v]) => !k || k === '__proto__' || typeof v !== 'string' || !v.trim())) invalidSettings();
  if (!Array.isArray(formations) || formations.length > 256 ||
      formations.some(f => !f || typeof f.id !== 'string' || !f.id.startsWith('team:') || !f.name || typeof f.name !== 'string' ||
        !Array.isArray(f.players) || !Array.isArray(f.levels) || !f.levels.every(isLevel) ||
        f.players.some(p => !p || typeof p.role !== 'string' || !Number.isFinite(p.at?.x) || !Number.isFinite(p.at?.y) ||
          typeof p.onLine !== 'boolean')) ||
      new Set(formations.map(f => f.id)).size !== formations.length) invalidSettings();
  return { terminology, level, formations };
}

function requireSession(uid: string, action: Action): void {
  if (!uid || auth.currentUser?.uid !== uid || auth.currentUser.isAnonymous) throw storeError('signed-out', action);
}

function ownerSettings(data: Record<string, unknown> | undefined, uid: string, action: Action): TeamPlaybookSettings {
  requireSession(uid, action);
  if (!data || data.ownerId !== uid || (data.archived !== undefined && data.archived !== false)) {
    throw storeError('permission', action);
  }
  return readSettings(data.playbook);
}

export async function loadTeamSettings(teamId: string, uid: string): Promise<TeamPlaybookSettings> {
  if (!validId(teamId)) throw storeError('no-team', 'load');
  requireSession(uid, 'load');
  return guarded('load', async () => {
    const snap = await getDocFromServer(doc(db, 'teams', teamId));
    return ownerSettings(snap.data(), uid, 'load');
  });
}

export async function saveTeamSettings(
  teamId: string, next: TeamPlaybookSettings, base: TeamPlaybookSettings, uid: string,
): Promise<TeamPlaybookSettings> {
  if (!validId(teamId)) throw storeError('no-team', 'settings');
  requireSession(uid, 'settings');
  const before = readSettings(base);
  const wanted = readSettings(next);
  return guarded('settings', async () => {
    const ref = doc(db, 'teams', teamId);
    const saved = await runTransaction(db, async tx => {
      requireSession(uid, 'settings');
      const snap = await tx.get(ref);
      const stored = ownerSettings(snap.data(), uid, 'settings');
      const { merged, conflicts } = mergeTeamSettings(before, wanted, stored);
      if (conflicts.length) {
        const message = `Another device changed the same ${conflicts[0]}. Your change wasn't saved. Review the saved version before trying again.`;
        throw { kind: 'conflict', current: stored, message } satisfies StoreError;
      }
      const playbook = plain(readSettings(merged));
      tx.update(ref, { playbook });
      return playbook;
    });
    requireSession(uid, 'settings');
    return saved;
  });
}
