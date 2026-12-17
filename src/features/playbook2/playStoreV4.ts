// Firestore persistence for canonical v4 plays. Contract: docs/smart-playbook/SCHEMA_V4.md.
//
// - Every save writes the play AND an immutable copy at plays/{id}/revisions/{revision} in one atomic commit, so
//   there is always a history to go back to. The security rules refuse a play write without its revision copy.
// - An update runs in a transaction and only writes if the stored revision is still the one the coach opened.
//   Otherwise it throws a `PlayConflict` and writes nothing; the editor keeps the coach's unsaved work.
// - Only the newest REVISION_RETENTION copies are kept; the oldest is removed in the same transaction.
// - A v2 or v3 play is never rewritten. Saving a converted play creates a new v4 document whose provenance points
//   at the original.
// - Publishing writes a separate create-only snapshot. The play document itself has no "published" switch.
import {
  collection, doc, documentId, getDocFromServer, getDocsFromServer, limit, orderBy, query, runTransaction, startAfter, where,
  type Transaction,
} from 'firebase/firestore';
import { db } from '../../firebase';
import { readPlayDocumentV4, validatePlayDocV4, type PlayDocV4 } from '../../football-core';

/** Revision copies kept per play. At a few kilobytes each this bounds history to roughly 100 KB per play. */
export const REVISION_RETENTION = 25;

export type PlayConflict = { kind: 'conflict'; message: string; storedRevision: number | null };

export const isPlayConflict = (e: unknown): e is PlayConflict =>
  typeof e === 'object' && e !== null && (e as PlayConflict).kind === 'conflict';

const conflict = (storedRevision: number | null): PlayConflict => ({
  kind: 'conflict',
  storedRevision,
  message:
    storedRevision === null
      ? "Couldn't save: this play was deleted since you opened it. Your changes are still here."
      : "Couldn't save: this play was changed somewhere else since you opened it. Your changes are still here — reload to see the other version before saving again.",
});

export type PlayRevisionRecord = { teamId: string; playId: string; revision: number; savedBy: string; savedAt: Date; play: PlayDocV4 };
export type PublishedPlayRecord = {
  schemaVersion: 4;
  kind: 'published-play';
  teamId: string;
  playId: string;
  revision: number;
  publishedBy: string;
  publishedAt: Date;
  play: PlayDocV4;
};

export const publishedSnapshotId = (playId: string, revision: number) => `${playId}_r${revision}`;

const playRef = (id: string) => doc(db, 'plays', id);
const revisionRef = (id: string, revision: number) => doc(db, 'plays', id, 'revisions', String(revision));

/** The stored document minus bookkeeping fields that are not part of the play. */
function playFields(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const { updatedAt: _updatedAt, ...rest } = raw as Record<string, unknown>;
  void _updatedAt;
  return rest;
}

export type SaveTarget =
  | { id: string; expectedRevision: number; expectedTeamId: string }
  | { id?: undefined; expectedTeamId: string };

// A coach can own two teams. Passing Firestore rules on both is not enough to establish which one
// the coach is editing. Reject stale or damaged draft pointers before exposing or replacing content.
function checkId(id: string) {
  if (typeof id !== 'string' || !id.trim() || id.length > 1500 || id.includes('/') || id === '.' || id === '..') {
    throw new Error('Invalid playbook document id.');
  }
}

function checkTeam(teamId: unknown, expectedTeamId: string) {
  checkId(expectedTeamId);
  if (teamId !== expectedTeamId) throw new Error('This play does not belong to the selected team.');
}

async function requireOwner(tx: Transaction, teamId: string, uid: string) {
  const team = (await tx.get(doc(db, 'teams', teamId))).data();
  if (!uid || team?.ownerId !== uid || (team.archived !== undefined && team.archived !== false)) {
    throw Object.assign(new Error('Changes require the owner of an active team.'), { code: 'permission-denied' });
  }
}

async function currentPlay(tx: Transaction, teamId: string, id: string, expectedRevision: number) {
  checkId(id);
  checkId(teamId);
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) throw new Error('Invalid play revision.');
  const snap = await tx.get(playRef(id));
  if (!snap.exists()) throw conflict(null);
  const stored = snap.data();
  checkTeam(stored.teamId, teamId);
  if (stored.schemaVersion !== 4) throw new Error('Refusing to change a non-v4 play.');
  if (stored.revision !== expectedRevision) throw conflict(typeof stored.revision === 'number' ? stored.revision : null);
  const result = readPlayDocumentV4(playFields(stored), id);
  if (result.status !== 'ok') throw new Error('Refusing to change a damaged play.');
  return result.value;
}

// Both a single pin and a history list must check the nested play against its enclosing record.
function checkedRevision(raw: unknown, teamId: string, playId: string, revision: number): PlayDocV4 {
  const record = raw as Partial<PlayRevisionRecord> | undefined;
  if (!Number.isSafeInteger(revision) || revision < 1 || !record || record.teamId !== teamId ||
      record.playId !== playId || record.revision !== revision ||
      record.play?.teamId !== teamId || record.play.revision !== revision || validatePlayDocV4(record.play).length) {
    throw Object.assign(new Error('Could not verify this play’s revision history.'), { code: 'invalid-revision' });
  }
  return record.play;
}

/** A direct immutable-copy lookup for practice. The caller may include it in a plan transaction.
 * Never substitute the current play if the requested revision has expired, disappeared or changed scope. */
export async function loadPlayRevisionV4(
  teamId: string, playId: string, revision: number, tx?: Transaction,
): Promise<PlayDocV4> {
  checkId(teamId);
  checkId(playId);
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('Invalid play revision.');
  const ref = revisionRef(playId, revision);
  const snap = tx ? await tx.get(ref) : await getDocFromServer(ref);
  return checkedRevision(snap.data(), teamId, playId, revision);
}

/** Saves a v4 play with its revision copy. Resolves to `{ id, revision }` of what was written. */
export async function savePlayDocV4(play: PlayDocV4, uid: string, target: SaveTarget): Promise<{ id: string; revision: number }> {
  const problems = validatePlayDocV4(play);
  if (problems.length) throw new Error(`Refusing to save a malformed play: ${problems.join(' ')}`);
  const savedAt = new Date();

  checkTeam(play.teamId, target.expectedTeamId);
  if (target.id === undefined) {
    const ref = doc(collection(db, 'plays'));
    const created: PlayDocV4 = { ...structuredClone(play), revision: 1, createdBy: uid };
    const record: PlayRevisionRecord = { teamId: created.teamId, playId: ref.id, revision: 1, savedBy: uid, savedAt, play: created };
    // A batch can queue offline and later create a second play after a coach retries from a draft.
    // Use a server-backed transaction for creation just as for updates. Rules still enforce ownership.
    await runTransaction(db, async tx => {
      await requireOwner(tx, created.teamId, uid);
      tx.set(ref, { ...created, updatedAt: savedAt });
      tx.set(revisionRef(ref.id, 1), record);
    });
    return { id: ref.id, revision: 1 };
  }

  const id = target.id;
  const expected = target.expectedRevision;
  return runTransaction(db, async tx => {
    // All reads first (a Firestore transaction requirement).
    await requireOwner(tx, target.expectedTeamId, uid);
    const stored = await currentPlay(tx, target.expectedTeamId, id, expected);
    const revision = expected + 1;
    const expiring = revision - REVISION_RETENTION;
    if (expiring >= 1) await loadPlayRevisionV4(stored.teamId, id, expiring, tx);

    // Identity and history fields always come from the stored play, never from the editor.
    const next: PlayDocV4 = { ...structuredClone(play), teamId: stored.teamId, provenance: stored.provenance, revision };
    if (stored.createdBy === undefined) delete next.createdBy;
    else next.createdBy = stored.createdBy;
    const record: PlayRevisionRecord = { teamId: next.teamId, playId: id, revision, savedBy: uid, savedAt, play: next };
    tx.set(playRef(id), { ...next, updatedAt: savedAt });
    tx.set(revisionRef(id, revision), record);
    if (expiring >= 1) tx.delete(revisionRef(id, expiring));
    return { id, revision };
  });
}

/** Plays read per request. Bounds cost and memory for any team, however many plays it has. */
export const PLAY_PAGE_SIZE = 100;

export type ListedPlayDocV4 = PlayDocV4 & { id: string; sourceSchemaVersion: 2 | 3 | 4 };

/**
 * Loads a team's plays. v4 plays are returned as stored; v2 and v3 plays are converted in memory (nothing is
 * written) and flagged by `sourceSchemaVersion` so the editor saves them as NEW v4 plays. Version-1 and damaged
 * plays are counted in `skipped`, never guessed at.
 * Reads one page, ordered by document id (stable while plays are being edited). Pass `nextCursor` back for the next
 * page; `null` means there are no more.
 */
export async function loadPlayDocsV4(
  teamId: string,
  cursor: string | null = null,
): Promise<{ plays: ListedPlayDocV4[]; skipped: number; nextCursor: string | null }> {
  if (!teamId) throw new Error('Select a team to open its playbook.');
  checkId(teamId);
  // One extra document tells us whether another page exists.
  const snap = await getDocsFromServer(query(
    collection(db, 'plays'),
    where('teamId', '==', teamId),
    orderBy(documentId()),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(PLAY_PAGE_SIZE + 1),
  ));
  const page = snap.docs.slice(0, PLAY_PAGE_SIZE);
  const plays: ListedPlayDocV4[] = [];
  let skipped = 0;
  for (const d of page) {
    const r = readPlayDocumentV4(playFields(d.data()), d.id);
    if (r.status === 'ok' && r.sourceSchemaVersion && r.value.teamId === teamId) plays.push({ ...r.value, id: d.id, sourceSchemaVersion: r.sourceSchemaVersion });
    else skipped++;
  }
  return { plays, skipped, nextCursor: snap.docs.length > PLAY_PAGE_SIZE ? page[page.length - 1].id : null };
}

/** Conflict recovery must fetch the server version, never silently reopen a stale cache entry. */
export async function loadPlayDocV4(playId: string, expectedTeamId: string): Promise<ListedPlayDocV4 | null> {
  checkId(playId);
  checkId(expectedTeamId);
  const snap = await getDocFromServer(playRef(playId));
  if (!snap.exists()) return null;
  checkTeam(snap.data().teamId, expectedTeamId);
  const r = readPlayDocumentV4(playFields(snap.data()), playId);
  if (r.status !== 'ok' || !r.sourceSchemaVersion) throw new Error('The saved play cannot be read.');
  return { ...r.value, id: playId, sourceSchemaVersion: r.sourceSchemaVersion };
}

/** The saved history of one play, newest first. */
export async function loadPlayRevisions(teamId: string, playId: string): Promise<PlayRevisionRecord[]> {
  checkId(teamId);
  checkId(playId);
  // A collection query could expose expired legacy copies. Read only the deterministic
  // window at the server head. If a concurrent prune removes a copy, fail closed.
  const parent = await loadPlayDocV4(playId, teamId);
  if (!parent || parent.sourceSchemaVersion !== 4 || !Number.isSafeInteger(parent.revision) || parent.revision < 1) {
    throw new Error('Could not verify the saved play.');
  }
  const count = Math.min(parent.revision, REVISION_RETENTION);
  return Promise.all(Array.from({ length: count }, async (_, offset) => {
    const revision = parent.revision - offset;
    const copy = await getDocFromServer(revisionRef(playId, revision));
    if (!copy.exists() || copy.id !== String(revision)) {
      throw Object.assign(new Error('Missing or unexpected revision id in play history.'), { code: 'invalid-revision' });
    }
    const record = copy.data() as PlayRevisionRecord;
    checkedRevision(record, teamId, playId, revision);
    return record;
  }));
}

/** Delete only the revision the coach confirmed. A concurrent save retries the transaction and
 * fails the revision check. Published snapshots are separate records and are not touched. */
export async function deletePlayV4(teamId: string, playId: string, expectedRevision: number, uid: string): Promise<void> {
  checkId(teamId);
  await runTransaction(db, async tx => {
    await requireOwner(tx, teamId, uid);
    await currentPlay(tx, teamId, playId, expectedRevision);
    // The retained window is deterministic. Read every copy inside the same transaction and
    // stop on a damaged history rather than risk deleting a record from another team.
    const count = Math.min(expectedRevision, REVISION_RETENTION);
    const numbers = Array.from({ length: count }, (_, i) => expectedRevision - i);
    await Promise.all(numbers.map(revision => loadPlayRevisionV4(teamId, playId, revision, tx)));
    for (const revision of numbers) tx.delete(revisionRef(playId, revision));
    tx.set(doc(db, 'retiredPlayIds', playId), { retired: true });
    tx.delete(playRef(playId));
  });
}

/**
 * Publishes the revision the coach is looking at as an immutable snapshot. The snapshot id is derived from the play
 * id and revision, so the same revision cannot be published twice, and the security rules refuse any later change.
 */
export async function publishPlayV4(teamId: string, playId: string, expectedRevision: number, uid: string): Promise<{ snapshotId: string }> {
  checkId(teamId);
  checkId(playId);
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) throw new Error('Invalid play revision.');
  const snapshotId = publishedSnapshotId(playId, expectedRevision);
  await runTransaction(db, async tx => {
    await requireOwner(tx, teamId, uid);
    const snap = await tx.get(playRef(playId));
    if (!snap.exists()) throw conflict(null);
    checkTeam(snap.data().teamId, teamId);
    const r = readPlayDocumentV4(playFields(snap.data()));
    if (r.status !== 'ok' || r.sourceSchemaVersion !== 4) throw new Error('Only a saved v4 play can be published.');
    if (r.value.revision !== expectedRevision) throw conflict(r.value.revision);
    const record: PublishedPlayRecord = {
      schemaVersion: 4, kind: 'published-play', teamId: r.value.teamId, playId, revision: expectedRevision, publishedBy: uid,
      publishedAt: new Date(), play: r.value,
    };
    tx.set(doc(db, 'publishedPlays', snapshotId), record);
  });
  return { snapshotId };
}

function checkedSnapshot(raw: unknown, teamId: string, id: string): PublishedPlayRecord {
  const record = raw as PublishedPlayRecord | undefined;
  if (!record || record.schemaVersion !== 4 || record.kind !== 'published-play') throw new Error('Invalid published play.');
  checkId(record.playId);
  checkTeam(record.teamId, teamId);
  if (id !== publishedSnapshotId(record.playId, record.revision)) throw new Error('Invalid snapshot id.');
  checkedRevision(record, teamId, record.playId, record.revision);
  return record;
}

export async function loadPublishedPlays(teamId: string): Promise<Array<PublishedPlayRecord & { id: string }>> {
  checkId(teamId);
  const snap = await getDocsFromServer(query(collection(db, 'publishedPlays'), where('teamId', '==', teamId)));
  return snap.docs.map(d => ({ ...checkedSnapshot(d.data(), teamId, d.id), id: d.id }));
}

/** Validate the independent snapshot, even after its source play has been deleted. */
export async function unpublishPlayV4(teamId: string, snapshotId: string, uid: string): Promise<void> {
  checkId(teamId);
  checkId(snapshotId);
  const ref = doc(db, 'publishedPlays', snapshotId);
  await runTransaction(db, async tx => {
    await requireOwner(tx, teamId, uid);
    checkedSnapshot((await tx.get(ref)).data(), teamId, snapshotId);
    tx.delete(ref);
  });
}
