/**
 * Firestore security rules for schema v4 (docs/smart-playbook/SCHEMA_V4.md): revision history, optimistic
 * concurrency and immutable published snapshots.
 * Users: alice owns team t1, bob owns team t2, carol is a listed member of t1. Runs against the emulator.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, documentId, getDoc, getDocs, limit, orderBy, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';

let env: RulesTestEnvironment;

type Db = ReturnType<ReturnType<RulesTestEnvironment['authenticatedContext']>['firestore']>;
const alice = () => env.authenticatedContext('alice', { coachApproved: true, email_verified: true }).firestore();
const bob = () => env.authenticatedContext('bob', { coachApproved: true, email_verified: true }).firestore();
const carol = () => env.authenticatedContext('carol').firestore();
const anonymous = () => env.unauthenticatedContext().firestore();

const playV4 = (revision: number, over: Record<string, unknown> = {}) => ({
  schemaVersion: 4,
  teamId: 't1',
  createdBy: 'alice',
  name: 'Smash',
  notes: '',
  coordinateProfile: 'cc-yards-v1',
  fieldProfileId: 'hs-11@1',
  ruleProfileId: 'eleven-player@1',
  ball: { hash: 'middle' },
  formation: { name: 'Doubles', personnel: '10', strength: 'right' },
  players: [
    { id: 'p1', role: 'QB', at: { x: 0, y: -5 }, onLine: false },
    { id: 'p2', role: 'X', at: { x: -18, y: 0 }, onLine: true },
  ],
  playerSeq: 2,
  assignments: [{ kind: 'route', playerId: 'p2', points: [{ x: 0, y: 5 }, { x: 0, y: 4 }] }],
  unresolved: [],
  read: [],
  tags: [],
  level: 'jv',
  provenance: { origin: 'created' },
  revision,
  ...over,
});
type Play = ReturnType<typeof playV4>;

const copyOf = (playId: string, play: Play, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  teamId: play.teamId, playId, revision: play.revision, savedBy: 'alice', savedAt: new Date(), play, ...over,
});

/** The app's save: the play and its revision copy in one atomic commit. Pass `null` to leave the copy out. */
function saveV4(db: Db, playId: string, play: Play, copy: Record<string, unknown> | null = copyOf(playId, play)) {
  const batch = writeBatch(db);
  batch.set(doc(db, `plays/${playId}`), play);
  if (copy) batch.set(doc(db, `plays/${playId}/revisions/${String(copy.revision)}`), copy);
  return batch.commit();
}

const snapshot = (playId: string, play: Play, over: Record<string, unknown> = {}) => ({
  schemaVersion: 4, kind: 'published-play', teamId: play.teamId, playId, revision: play.revision, publishedBy: 'alice',
  publishedAt: new Date(), play, ...over,
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-coach-core',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'teams/t1'), { name: 'Eagles', ownerId: 'alice', memberIds: ['alice', 'carol'] });
    await setDoc(doc(db, 'teams/t2'), { name: 'Hawks', ownerId: 'bob', memberIds: ['bob'] });
    await setDoc(doc(db, 'plays/p1'), { name: 'Mesh', teamId: 't1', createdBy: 'alice' });
    await setDoc(doc(db, 'plays/old-v2'), { schemaVersion: 2, teamId: 't1', createdBy: 'alice', name: 'Old v2' });
    await setDoc(doc(db, 'plays/old-v3'), { schemaVersion: 3, teamId: 't1', createdBy: 'alice', name: 'Old v3', revision: 3 });
    await setDoc(doc(db, 'plays/v4a'), playV4(3));
    await setDoc(doc(db, 'plays/v4a/revisions/3'), copyOf('v4a', playV4(3)));
    await setDoc(doc(db, 'plays/v4a/revisions/2'), copyOf('v4a', playV4(2)));
    await setDoc(doc(db, 'plays/v4b'), playV4(1, { teamId: 't2', createdBy: 'bob' }));
    await setDoc(doc(db, 'publishedPlays/v4a_r2'), snapshot('v4a', playV4(2)));
  });
});

describe('v4 plays and their revision history', () => {
  it('the coach creates a v4 play together with revision copy 1', async () => {
    await assertSucceeds(saveV4(alice(), 'new1', playV4(1)));
  });

  it('a v4 play cannot be created without its revision copy, or a copy without its play', async () => {
    await assertFails(saveV4(alice(), 'new2', playV4(1), null));
    await assertFails(setDoc(doc(alice(), 'plays/ghost/revisions/1'), copyOf('ghost', playV4(1))));
  });

  it("the app's paged play query is allowed for the owner only", async () => {
    const paged = (db: Db) => getDocs(query(collection(db, 'plays'), where('teamId', '==', 't1'), orderBy(documentId()), limit(101)));
    await assertSucceeds(paged(alice()));
    await assertFails(paged(bob()));
    await assertFails(paged(carol()));
    await assertFails(paged(anonymous()));
  });

  it('a new v4 play must start at revision 1', async () => {
    await assertFails(saveV4(alice(), 'new3', playV4(2)));
  });

  it('a malformed v4 play is refused', async () => {
    for (const over of [
      { status: 'published' },
      { coordinateProfile: 'pixels' },
      { players: [] },
      { playerSeq: 1 },
      { name: 'x'.repeat(121) },
      { assignments: 'none' },
    ]) {
      await assertFails(saveV4(alice(), 'bad', playV4(1, over)));
    }
  });

  it('the revision copy must match the play it is saved with', async () => {
    const play = playV4(1);
    await assertFails(saveV4(alice(), 'm1', play, copyOf('m1', playV4(1, { name: 'Different' }))));
    await assertFails(saveV4(alice(), 'm2', play, copyOf('m2', playV4(1, { assignments: [] }))));
    await assertFails(saveV4(alice(), 'm3', play, copyOf('m3', playV4(1, { players: [play.players[0]], playerSeq: 2 }))));
    await assertFails(saveV4(alice(), 'm4', play, copyOf('m4', play, { savedBy: 'bob' })));
    await assertFails(saveV4(alice(), 'm5', play, copyOf('m5', play, { playId: 'other' })));
    await assertFails(saveV4(alice(), 'm6', play, copyOf('m6', play, { teamId: 't2' })));
  });

  it('an update moves exactly one revision forward and writes the next copy', async () => {
    await assertSucceeds(saveV4(alice(), 'v4a', playV4(4, { name: 'Smash 2' })));
    await assertSucceeds(getDoc(doc(alice(), 'plays/v4a/revisions/4')));
  });

  it('a stale editor, a skipped revision, or an update without a copy is denied (concurrency)', async () => {
    await assertFails(saveV4(alice(), 'v4a', playV4(3, { name: 'stale' })));
    await assertFails(saveV4(alice(), 'v4a', playV4(5, { name: 'skip' })));
    await assertFails(saveV4(alice(), 'v4a', playV4(4, { name: 'no copy' }), null));
    await assertFails(updateDoc(doc(alice(), 'plays/v4a'), { name: 'quiet rename' }));
    // Two editors opened revision 3: the first save wins, the second is refused and nothing is overwritten.
    await assertSucceeds(saveV4(alice(), 'v4a', playV4(4, { name: 'Tablet' })));
    await assertFails(saveV4(alice(), 'v4a', playV4(4, { name: 'Phone' })));
  });

  it('identity and provenance cannot be rewritten by an update', async () => {
    await assertFails(saveV4(alice(), 'v4a', playV4(4, { provenance: { origin: 'duplicated', sourceId: 'x', sourceRevision: 1 } })));
    await assertFails(saveV4(alice(), 'v4a', playV4(4, { createdBy: 'bob' })));
    await assertFails(saveV4(alice(), 'v4a', playV4(4, { teamId: 't2' })));
  });

  it('a version 1, 2 or 3 play can never be rewritten as v4 in place', async () => {
    await assertFails(saveV4(alice(), 'old-v2', playV4(1)));
    await assertFails(saveV4(alice(), 'old-v3', playV4(4)));
    await assertFails(saveV4(alice(), 'p1', playV4(1)));
    // The converted play is saved as a new document; the original is still there.
    const provenance = { origin: 'migrated', fromSchemaVersion: 2, sourceId: 'old-v2', interpretation: 'cc-interp@1', migration: 'v4-migrate@1' };
    await assertSucceeds(saveV4(alice(), 'converted', playV4(1, { provenance })));
    await assertSucceeds(getDoc(doc(alice(), 'plays/old-v2')));
  });

  it('revision copies are immutable', async () => {
    await assertFails(updateDoc(doc(alice(), 'plays/v4a/revisions/3'), { 'play.name': 'rewritten history' }));
    await assertFails(setDoc(doc(alice(), 'plays/v4a/revisions/3'), copyOf('v4a', playV4(3))));
    await assertFails(setDoc(doc(alice(), 'plays/v4a/revisions/2'), copyOf('v4a', playV4(2, { name: 'forged' }))));
  });

  it('a copy cannot be filed under a different revision number', async () => {
    const db = alice();
    const batch = writeBatch(db);
    batch.set(doc(db, 'plays/v4a'), playV4(4));
    batch.set(doc(db, 'plays/v4a/revisions/9'), copyOf('v4a', playV4(4)));
    await assertFails(batch.commit());
  });

  it('only the coach can read retained history by ID, and no client can list or remove recent copies', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'plays/v4a/revisions/3')));
    const history = query(collection(alice(), 'plays/v4a/revisions'), where('teamId', '==', 't1'));
    await assertSucceeds(getDoc(doc(alice(), 'plays/v4a/revisions/2')));
    await assertFails(getDocs(query(history, limit(25))));
    await assertFails(getDocs(history));
    await assertFails(getDocs(query(history, limit(26))));
    await assertFails(getDoc(doc(bob(), 'plays/v4a/revisions/3')));
    await assertFails(getDoc(doc(carol(), 'plays/v4a/revisions/3')));
    await assertFails(getDoc(doc(anonymous(), 'plays/v4a/revisions/3')));
    await assertFails(getDocs(collection(alice(), 'plays/v4a/revisions')));
    await assertFails(deleteDoc(doc(bob(), 'plays/v4a/revisions/2')));
    await assertFails(deleteDoc(doc(alice(), 'plays/v4a/revisions/2')));
  });

  it("another coach or a team member cannot save into someone else's team or play", async () => {
    const theirs = playV4(1, { createdBy: 'bob' });
    await assertFails(saveV4(bob(), 'theirs', theirs, copyOf('theirs', theirs, { savedBy: 'bob' })));
    await assertFails(saveV4(bob(), 'v4a', playV4(4), copyOf('v4a', playV4(4), { savedBy: 'bob' })));
    await assertFails(saveV4(carol(), 'v4a', playV4(4), copyOf('v4a', playV4(4), { savedBy: 'carol' })));
  });

  it('the coach deletes a play and its history in one commit', async () => {
    const db = alice();
    const batch = writeBatch(db);
    batch.delete(doc(db, 'plays/v4a/revisions/2'));
    batch.delete(doc(db, 'plays/v4a/revisions/3'));
    batch.set(doc(db, 'retiredPlayIds/v4a'), { retired: true });
    batch.delete(doc(db, 'plays/v4a'));
    await assertSucceeds(batch.commit());
  });
});

describe('published play snapshots', () => {
  it('the coach publishes the current revision as a snapshot', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'publishedPlays/v4a_r3'), snapshot('v4a', playV4(3))));
  });

  it('a snapshot can never be changed, by anyone, including its coach', async () => {
    await assertFails(updateDoc(doc(alice(), 'publishedPlays/v4a_r2'), { 'play.name': 'edited after publishing' }));
    await assertFails(setDoc(doc(alice(), 'publishedPlays/v4a_r2'), snapshot('v4a', playV4(2))));
    await assertFails(updateDoc(doc(bob(), 'publishedPlays/v4a_r2'), { teamId: 't2' }));
  });

  it('a snapshot must be a faithful copy of the stored revision under its derived id', async () => {
    await assertFails(setDoc(doc(alice(), 'publishedPlays/anything'), snapshot('v4a', playV4(3))));
    await assertFails(setDoc(doc(alice(), 'publishedPlays/v4a_r4'), snapshot('v4a', playV4(4)))); // not saved yet
    await assertFails(setDoc(doc(alice(), 'publishedPlays/v4a_r3'), snapshot('v4a', playV4(3, { name: 'Not what was saved' }))));
    await assertFails(setDoc(doc(alice(), 'publishedPlays/v4a_r3'), snapshot('v4a', playV4(3, { assignments: [] }))));
    await assertFails(setDoc(doc(alice(), 'publishedPlays/v4a_r3'), snapshot('v4a', playV4(3), { publishedBy: 'bob' })));
    await assertFails(setDoc(doc(alice(), 'publishedPlays/v4a_r3'), snapshot('v4a', playV4(3), { kind: 'something-else' })));
  });

  it('only a v4 play can be published, and a missing play cannot', async () => {
    await assertFails(setDoc(doc(alice(), 'publishedPlays/old-v3_r3'), snapshot('old-v3', playV4(3))));
    await assertFails(setDoc(doc(alice(), 'publishedPlays/nope_r1'), snapshot('nope', playV4(1))));
  });

  it("a coach cannot publish another team's play, or publish into another team", async () => {
    const bobsPlay = playV4(1, { teamId: 't2', createdBy: 'bob' });
    await assertFails(setDoc(doc(bob(), 'publishedPlays/v4a_r3'), snapshot('v4a', playV4(3), { publishedBy: 'bob' })));
    await assertFails(setDoc(doc(bob(), 'publishedPlays/v4a_r3'), snapshot('v4a', playV4(3), { publishedBy: 'bob', teamId: 't2' })));
    await assertFails(setDoc(doc(alice(), 'publishedPlays/v4b_r1'), snapshot('v4b', bobsPlay, { teamId: 't1' })));
    await assertFails(setDoc(doc(carol(), 'publishedPlays/v4a_r3'), snapshot('v4a', playV4(3), { publishedBy: 'carol' })));
    // Bob can publish his own.
    await assertSucceeds(setDoc(doc(bob(), 'publishedPlays/v4b_r1'), snapshot('v4b', bobsPlay, { publishedBy: 'bob' })));
  });

  it('snapshots are readable by the coach only: no member, other coach or public access', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'publishedPlays/v4a_r2')));
    await assertSucceeds(getDocs(query(collection(alice(), 'publishedPlays'), where('teamId', '==', 't1'))));
    await assertFails(getDoc(doc(carol(), 'publishedPlays/v4a_r2')));
    await assertFails(getDoc(doc(bob(), 'publishedPlays/v4a_r2')));
    await assertFails(getDoc(doc(anonymous(), 'publishedPlays/v4a_r2')));
    await assertFails(getDocs(collection(alice(), 'publishedPlays')));
    await assertFails(getDocs(query(collection(bob(), 'publishedPlays'), where('teamId', '==', 't1'))));
  });

  it('the coach can withdraw a snapshot; nobody else can', async () => {
    await assertFails(deleteDoc(doc(bob(), 'publishedPlays/v4a_r2')));
    await assertFails(deleteDoc(doc(carol(), 'publishedPlays/v4a_r2')));
    await assertSucceeds(deleteDoc(doc(alice(), 'publishedPlays/v4a_r2')));
  });

  it('a snapshot outlives later edits and deletion of the play', async () => {
    await assertSucceeds(saveV4(alice(), 'v4a', playV4(4, { name: 'Changed later' })));
    const db = alice();
    await assertFails(deleteDoc(doc(db, 'plays/v4a')));
    await assertSucceeds(writeBatch(db).set(doc(db, 'retiredPlayIds/v4a'), { retired: true })
      .delete(doc(db, 'plays/v4a')).commit());
    await assertFails(getDoc(doc(db, 'plays/v4a/revisions/2')));
    await assertFails(getDoc(doc(db, 'retiredPlayIds/v4a')));
    await assertFails(deleteDoc(doc(db, 'retiredPlayIds/v4a')));
    await assertFails(saveV4(db, 'v4a', playV4(1)));
    await assertSucceeds(getDoc(doc(alice(), 'publishedPlays/v4a_r2')));
  });
});

// Every authoritative field of a play. A copy that differs in any one of them must be refused.
const ALTERATIONS: Array<[string, Record<string, unknown>]> = [
  ['name', { name: 'Renamed in the copy' }],
  ['notes', { notes: 'A note the coach never wrote' }],
  ['tags', { tags: ['goal line'] }],
  ['read progression', { read: [{ focus: 'corner', text: 'Throw it every time' }] }],
  ['ball location', { ball: { hash: 'left' } }],
  ['rule profile', { ruleProfileId: 'eight-player@1' }],
  ['field profile', { fieldProfileId: 'other-field@1' }],
  ['coordinate profile', { coordinateProfile: 'pixels' }],
  ['level', { level: 'varsity' }],
  ['formation', { formation: { name: 'Trips', personnel: '10', strength: 'left' } }],
  ['player position', { players: [{ id: 'p1', role: 'QB', at: { x: 0, y: -5 }, onLine: false }, { id: 'p2', role: 'X', at: { x: -17, y: 0 }, onLine: true }] }],
  ['player role', { players: [{ id: 'p1', role: 'QB', at: { x: 0, y: -5 }, onLine: false }, { id: 'p2', role: 'Z', at: { x: -18, y: 0 }, onLine: true }] }],
  ['player sequence', { playerSeq: 3 }],
  ['route geometry', { assignments: [{ kind: 'route', playerId: 'p2', points: [{ x: 0, y: 5 }, { x: 1, y: 4 }] }] }],
  ['route template', { assignments: [{ kind: 'route', playerId: 'p2', points: [{ x: 0, y: 5 }, { x: 0, y: 4 }], template: { routeId: 'hitch', side: 'left', interpretation: 'cc-interp@1' } }] }],
  ['concept', { concept: { id: 'flood', family: 'pass' } }],
  ['defensive look', { defense: { coverageId: 'cover-3', alignedBy: 'cc-align@1', defenders: [{ id: 'd1', role: 'FS', at: { x: 4, y: 13 }, deep: true }] } }],
  ['provenance', { provenance: { origin: 'duplicated', sourceId: 'x', sourceRevision: 1 } }],
  ['unresolved', { unresolved: [{ source: { slot: 'weak-3' }, reason: 'forged' }] }],
  ['creator', { createdBy: 'bob' }],
  ['unknown extra field', { coachOnlySecret: 'smuggled' }],
  ['bookkeeping timestamp inside the copy', { updatedAt: new Date() }],
];
const REMOVALS = ['notes', 'tags', 'read', 'ball', 'provenance', 'unresolved', 'level', 'createdBy', 'concept', 'defense'] as const;
const without = (play: Play, key: string): Play => {
  const copy: Record<string, unknown> = { ...play };
  delete copy[key];
  return copy as Play;
};
/** A stored play as the app writes it: with optional parts and the bookkeeping timestamp. */
const fullPlay = (revision: number) => playV4(revision, {
  updatedAt: new Date(), notes: 'Vs cover 3', tags: ['red zone'], read: [{ focus: 'corner', text: 'High to low' }],
  concept: { id: 'smash', family: 'pass' },
  defense: { coverageId: 'cover-3', alignedBy: 'cc-align@1', defenders: [{ id: 'd1', role: 'FS', at: { x: 0, y: 13 }, deep: true }] },
});
/** The copy the app writes for a stored play: everything except the bookkeeping timestamp. */
const faithful = (play: Play): Play => without(play, 'updatedAt');

describe('a revision copy must equal the complete play', () => {
  it('the app-shaped save (play with updatedAt, copy without) succeeds', async () => {
    const play = fullPlay(1);
    await assertSucceeds(saveV4(alice(), 'full1', play, copyOf('full1', faithful(play))));
    const next = fullPlay(4);
    await assertSucceeds(saveV4(alice(), 'v4a', next, copyOf('v4a', faithful(next))));
  });

  for (const [what, over] of ALTERATIONS) {
    it(`refuses a copy with an altered ${what}`, async () => {
      const play = fullPlay(1);
      await assertFails(saveV4(alice(), 'alt', play, copyOf('alt', { ...faithful(play), ...over } as Play)));
      const next = fullPlay(4);
      await assertFails(saveV4(alice(), 'v4a', next, copyOf('v4a', { ...faithful(next), ...over } as Play)));
    });
  }

  for (const key of REMOVALS) {
    it(`refuses a copy that drops ${key}`, async () => {
      const play = fullPlay(1);
      await assertFails(saveV4(alice(), 'drop', play, copyOf('drop', without(faithful(play), key))));
    });
  }

  it('refuses a copy envelope with unknown fields or a non-map play', async () => {
    const play = fullPlay(1);
    await assertFails(saveV4(alice(), 'env1', play, copyOf('env1', faithful(play), { note: 'extra' })));
    await assertFails(saveV4(alice(), 'env2', play, copyOf('env2', faithful(play), { play: 'not a play' })));
    await assertFails(saveV4(alice(), 'env3', play, copyOf('env3', faithful(play), { play: null })));
  });
});

describe('a published snapshot must equal the complete stored revision', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'plays/full'), fullPlay(5));
    });
  });

  it('a faithful snapshot of an app-shaped play succeeds', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'publishedPlays/full_r5'), snapshot('full', faithful(fullPlay(5)))));
  });

  for (const [what, over] of ALTERATIONS) {
    it(`refuses a snapshot with an altered ${what}`, async () => {
      // Seed and snapshot must share one timestamp-free base so only the alteration differs.
      const base = faithful(fullPlay(5));
      await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'plays/full'), base); });
      await assertFails(setDoc(doc(alice(), 'publishedPlays/full_r5'), snapshot('full', { ...base, ...over } as Play)));
    });
  }

  for (const key of REMOVALS) {
    it(`refuses a snapshot that drops ${key}`, async () => {
      const base = faithful(fullPlay(5));
      await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'plays/full'), base); });
      await assertFails(setDoc(doc(alice(), 'publishedPlays/full_r5'), snapshot('full', without(base, key))));
    });
  }

  it('refuses a snapshot envelope with unknown fields', async () => {
    await assertFails(setDoc(doc(alice(), 'publishedPlays/full_r5'), snapshot('full', faithful(fullPlay(5)), { audience: 'public' })));
  });
});

describe('retained revisions and practice integrity', () => {
  const pin = { schemaVersion: 4, playId: 'v4a', playName: 'Smash', revision: 2 };
  const plan = { name: 'Install', teamId: 't1', createdBy: 'alice', focusPlay: pin };

  it('binds a practice to the exact verified name, team and revision even when both teams are owned', async () => {
    const db = alice();
    await assertSucceeds(setDoc(doc(db, 'teams/second'), { ownerId: 'alice', memberIds: ['alice'], name: 'Second' }));
    await assertFails(setDoc(doc(db, 'practicePlans/wrong'), { ...plan, teamId: 'second' }));
    for (const change of [{ playName: 'Wrong' }, { revision: 1 }, { revision: 2.5 }, { revision: 4 },
      { extra: true }, { schemaVersion: 3 }, { playId: 'v4a/extra' }, { playId: 'v4b' }]) {
      await assertFails(setDoc(doc(db, 'practicePlans/wrong'), { ...plan, focusPlay: { ...pin, ...change } }));
    }
    const target = doc(db, 'practicePlans/linked');
    await assertSucceeds(setDoc(target, plan));
    await assertSucceeds(updateDoc(target, { name: 'Rehearse' }));
    await assertFails(updateDoc(target, { 'focusPlay.revision': 3 }));
    await assertFails(updateDoc(target, { teamId: 'second' }));
    await assertFails(updateDoc(target, { id: 'spoofed' }));
  });

  it('rejects a new plan and simultaneous deletion of its play', async () => {
    const db = alice();
    await assertFails(writeBatch(db).set(doc(db,'practicePlans/race'), plan)
      .set(doc(db, 'retiredPlayIds/v4a'), { retired: true })
      .delete(doc(db,'plays/v4a')).commit());
  });

  it('denies orphan and mismatched revision reads even to a coach owning both teams', async () => {
    const db = alice();
    await env.withSecurityRulesDisabled(async ctx => {
      const other = ctx.firestore();
      await setDoc(doc(other,'teams/t3'), { ownerId: 'alice', memberIds: ['alice'] });
      await setDoc(doc(other,'plays/v4a/revisions/1'), copyOf('v4a', playV4(1, { teamId: 't3' })));
      await setDoc(doc(other,'plays/orphan/revisions/2'), copyOf('orphan', playV4(2)));
    });
    await assertFails(getDoc(doc(db, 'plays/v4a/revisions/1')));
    await assertFails(getDoc(doc(db, 'plays/orphan/revisions/2')));
    await assertFails(getDocs(query(collection(db,'plays/orphan/revisions'), where('teamId','==','t1'),limit(25))));
    await assertFails(getDocs(query(collection(db,'plays/v4a/revisions'), where('teamId','==','t3'),limit(25))));
  });

  it('blocks a legacy copy outside the window even through a limited owner query', async () => {
    const db = alice();
    await env.withSecurityRulesDisabled(async ctx => {
      const other = ctx.firestore();
      await setDoc(doc(other, 'plays/old'), playV4(26));
      for (const n of [1, 2, 26]) {
        await setDoc(doc(other, 'plays/old/revisions/' + n), copyOf('old', playV4(n)));
      }
    });
    await assertSucceeds(getDoc(doc(db, 'plays/old/revisions/2')));
    await assertSucceeds(getDoc(doc(db, 'plays/old/revisions/26')));
    await assertFails(getDoc(doc(db, 'plays/old/revisions/1')));
    await assertFails(getDocs(query(collection(db, 'plays/old/revisions'), where('teamId', '==', 't1'), limit(1))));
  });

  it('permits only the exact retention boundary, then atomically removes a full window', async () => {
    const db = alice();
    await env.withSecurityRulesDisabled(async ctx => {
      const other = ctx.firestore();
      const seed = writeBatch(other).set(doc(other, 'plays/long'), playV4(25));
      for (let n = 1; n <= 25; n++) seed.set(doc(other, 'plays/long/revisions/' + n), copyOf('long', playV4(n)));
      await seed.commit();
    });
    const next = (expire: number) => writeBatch(db).set(doc(db, 'plays/long'), playV4(26))
      .set(doc(db, 'plays/long/revisions/26'), copyOf('long', playV4(26)))
      .delete(doc(db, 'plays/long/revisions/' + expire));
    await assertFails(saveV4(db, 'long', playV4(26)));
    await assertFails(next(2).commit());
    await assertFails(next(1).set(doc(db,'practicePlans/expired'), {
      ...plan, focusPlay: { ...pin, playId: 'long', revision: 1 },
    }).commit());
    await assertSucceeds(next(1).commit());
    const remove = writeBatch(db);
    for (let n = 2; n <= 26; n++) remove.delete(doc(db, 'plays/long/revisions/' + n));
    remove.set(doc(db, 'retiredPlayIds/long'), { retired: true });
    await assertSucceeds(remove.delete(doc(db,'plays/long')).commit());
  });
});
