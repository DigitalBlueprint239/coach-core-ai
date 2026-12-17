/**
 * Firestore security rules — the access each coach should and should not have.
 * Users: alice owns team t1, bob owns team t2. Runs against the emulator (npm run test:rules).
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  addDoc,
  arrayRemove,
  writeBatch,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

let env: RulesTestEnvironment;

const alice = () => env.authenticatedContext('alice', { coachApproved: true, email_verified: true }).firestore();
const bob = () => env.authenticatedContext('bob', { coachApproved: true, email_verified: true }).firestore();
const carol = () => env.authenticatedContext('carol').firestore(); // a listed member of t1, not its owner
const anonymous = () => env.unauthenticatedContext().firestore();
const admin = (verified: boolean) =>
  env.authenticatedContext('admin', { email: 'digitalblueprint239@gmail.com', email_verified: verified }).firestore();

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
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'teams/t1'), { name: 'Eagles', ownerId: 'alice', memberIds: ['alice', 'carol'] });
    await setDoc(doc(db, 'teams/t2'), { name: 'Hawks', ownerId: 'bob', memberIds: ['bob'] });
    await setDoc(doc(db, 'plays/p1'), { name: 'Mesh', teamId: 't1', createdBy: 'alice' });
    await setDoc(doc(db, 'practicePlans/pp1'), { name: 'Tuesday', teamId: 't1', createdBy: 'alice' });
    await setDoc(doc(db, 'users/alice'), { displayName: 'Alice' });
    await setDoc(doc(db, 'waitlist/w1'), { email: 'coach@example.com', createdAt: new Date() });
    await setDoc(doc(db, 'cspViolations/c1'), { blockedUri: 'x' });
  });
});

describe('teams', () => {
  it.each(['guest', 'bob', 'parent', 'player'])('keeps restricted records private from %s', async uid => {
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      await updateDoc(doc(db, 'teams/t1'), { memberIds: ['alice', 'parent', 'player'] });
      for (const path of ['plays/p1/revisions/1', 'publishedPlays/p1_r1']) {
        await setDoc(doc(db, path), { teamId: 't1', playId: 'p1', revision: 1 });
      }
    });
    const db = uid === 'guest' ? anonymous() : uid === 'bob' ? bob()
      : env.authenticatedContext(uid, { role: uid, email_verified: true }).firestore();
    for (const path of ['teams/t1', 'users/alice', 'plays/p1', 'practicePlans/pp1',
      'plays/p1/revisions/1', 'publishedPlays/p1_r1']) {
      const record = doc(db, path);
      await assertFails(getDoc(record));
      await assertFails(updateDoc(record, { name: 'replacement' }));
      await assertFails(deleteDoc(record));
    }
  });

  it('the owner can read and update but must archive instead of orphaning records', async () => {
    const history = ['plays/p1/revisions/1', 'publishedPlays/p1_r1'];
    await env.withSecurityRulesDisabled(async context => {
      await updateDoc(doc(context.firestore(), 'plays/p1'), { schemaVersion: 4, revision: 1 });
      for (const path of history) {
        await setDoc(doc(context.firestore(), path), { teamId: 't1', playId: 'p1', revision: 1 });
      }
    });
    await assertSucceeds(getDoc(doc(alice(), 'teams/t1')));
    await assertSucceeds(updateDoc(doc(alice(), 'teams/t1'), { name: 'Eagles 2' }));
    await assertFails(deleteDoc(doc(alice(), 'teams/t1')));
    await assertSucceeds(updateDoc(doc(alice(), 'teams/t1'), { archived: true }));
    await assertFails(getDoc(doc(alice(), 'practicePlans/pp1')));
    await assertFails(getDoc(doc(alice(), 'plays/p1')));
    await assertFails(deleteDoc(doc(alice(), 'plays/p1')));
    for (const path of history) {
      await assertFails(getDoc(doc(alice(), path)));
      await assertFails(deleteDoc(doc(alice(), path)));
    }
    await assertFails(updateDoc(doc(alice(), 'teams/t1'), { archived: false, name: 'changed' }));
    await assertFails(updateDoc(doc(bob(), 'teams/t1'), { archived: false }));
    await assertSucceeds(updateDoc(doc(alice(), 'teams/t1'), { archived: false }));
    expect((await getDoc(doc(alice(), 'practicePlans/pp1'))).data()?.name).toBe('Tuesday');
    expect((await getDoc(doc(alice(), 'plays/p1'))).data()?.name).toBe('Mesh');
    for (const path of history) expect((await getDoc(doc(alice(), path))).data()?.revision).toBe(1);
  });

  it("another coach cannot read someone else's team", async () => {
    await assertFails(getDoc(doc(bob(), 'teams/t1')));
  });

  it('signed-out visitors cannot read a team', async () => {
    await assertFails(getDoc(doc(anonymous(), 'teams/t1')));
  });

  it('a coach can create a team only with themselves as owner and only member', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'teams/t3'), { name: 'New', ownerId: 'alice', memberIds: ['alice'] }));
    await assertFails(setDoc(doc(alice(), 'teams/t4'), { name: 'New', ownerId: 'bob', memberIds: ['bob'] }));
    await assertFails(setDoc(doc(alice(), 'teams/t5'), { name: 'New', ownerId: 'alice', memberIds: ['alice', 'bob'] }));
  });

  it("the app's create call (addDoc with server timestamps) succeeds", async () => {
    await assertSucceeds(
      addDoc(collection(alice(), 'teams'), {
        name: 'Created in app',
        code: 'ABCD2345',
        ownerId: 'alice',
        memberIds: ['alice'],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('only owners can query the full team documents', async () => {
    await assertSucceeds(getDocs(query(collection(alice(), 'teams'), where('ownerId', '==', 'alice'))));
    await assertFails(getDocs(query(collection(carol(), 'teams'), where('memberIds', 'array-contains', 'carol'))));
    await assertFails(getDocs(query(collection(bob(), 'teams'), where('memberIds', 'array-contains', 'alice'))));
  });

  it('F19: a listed member can read only their own membership, never the owner document', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await updateDoc(doc(db, 'teams/t1'), {
        memberDetails: [{ id: 'alice', email: 'owner@example.test' }],
        playbook: { terminology: { smash: 'private' } },
      });
      await setDoc(doc(db, 'teamMemberships/carol/entries/t1'), { name: 'Eagles', ownerId: 'alice' });
    });
    const mine = collection(carol(), 'teamMemberships/carol/entries');
    expect((await assertSucceeds(getDocs(mine))).docs.map(row => row.data())).toEqual([{ name: 'Eagles', ownerId: 'alice' }]);
    await assertFails(getDocs(collection(bob(), 'teamMemberships/carol/entries')));
    await assertFails(setDoc(doc(carol(), 'teamMemberships/carol/entries/t2'), { name: 'spoof', ownerId: 'carol' }));
    await assertFails(getDoc(doc(carol(), 'teams/t1')));
    await assertFails(updateDoc(doc(carol(), 'teams/t1'), { name: 'Carol FC' }));
  });

  it('F20: self-leave removes exactly one membership and its projection in one commit', async () => {
    const path = 'teamMemberships/carol/entries/t1';
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await updateDoc(doc(db, 'teams/t1'), { memberIds: ['alice', 'bob', 'carol'] });
      await setDoc(doc(db, path), { name: 'Eagles', ownerId: 'alice' });
    });
    const db = carol();
    const team = doc(db, 'teams/t1');
    const row = doc(db, path);
    await assertFails(deleteDoc(row));
    await assertFails(updateDoc(team, { memberIds: arrayRemove('carol') }));
    await assertFails(updateDoc(doc(alice(), 'teams/t1'), { memberIds: arrayRemove('carol') }));
    for (const change of [
      { memberIds: ['alice'] }, { memberIds: ['alice', 'bob', 'extra'] },
      { memberIds: ['alice', 'bob'], ownerId: 'bob' }, { memberIds: ['alice', 'bob'], name: 'spoof' },
      { memberIds: ['alice', 'bob'], playbook: {} }, { memberIds: ['bob', 'alice'] },
    ]) {
      await assertFails(writeBatch(db).update(team, change).delete(row).commit());
    }
    await assertSucceeds(writeBatch(db).update(team, { memberIds: arrayRemove('carol') }).delete(row).commit());
    expect((await getDoc(doc(alice(), 'teams/t1'))).data()?.memberIds).toEqual(['alice','bob']);
    expect((await getDoc(row)).exists()).toBe(false);
    await assertFails(getDoc(team));
    await assertFails(getDoc(doc(db, 'plays/p1')));
    await assertFails(updateDoc(team, { memberIds: ['alice','bob','carol'] }));
  });

  it('F21: neither registration, verified email alone, nor an unverified coach can create a team', async () => {
    await assertFails(setDoc(doc(bob(), 'users/bob'), { coachApproved: true }));
    await assertFails(updateDoc(doc(alice(), 'users/alice'), { coachApproved: true }));
    for (const claims of [{}, { email_verified: true }, { coachApproved: true, email_verified: false },
      { email_verified: true, coachApproved: 'true' }, { email_verified: true, role: 'coach' }]) {
      const db = env.authenticatedContext('new', claims).firestore();
      await assertFails(setDoc(doc(db, 'teams/t3'), { name: 'New', memberIds: ['new'], ownerId: 'new' }));
    }
    await assertFails(setDoc(doc(alice(), 'teams/t3'), {
      name: 'Invalid', memberIds: ['alice'], ownerId: 'alice', memberDetails: [{ email: 'x@example.test' }],
    }));
  });

  it('an owner removes a member and their directory row together, without changing owners', async () => {
    const path = 'teamMemberships/carol/entries/t1';
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), path), { name: 'Eagles', ownerId: 'alice' });
    });
    const db = alice();
    const team = doc(db, 'teams/t1');
    await assertFails(updateDoc(team, { memberIds: ['alice', 'carol', 'bob'] }));
    await assertSucceeds(writeBatch(db).update(team, { memberIds: arrayRemove('carol') })
      .delete(doc(db, path)).commit());
    expect((await getDoc(doc(carol(), path))).exists()).toBe(false);
    await assertFails(getDoc(doc(carol(), 'plays/p1')));
  });

  it('searching every team by join code is denied (the app no longer does this)', async () => {
    await assertFails(getDocs(query(collection(alice(), 'teams'), where('code', '==', 'ABCD2345'))));
  });

  it('the owner can save playbook settings on the team document', async () => {
    await assertSucceeds(updateDoc(doc(alice(), 'teams/t1'), { playbook: { level: 'jv', terminology: {}, formations: [] } }));
  });

  it('the owner cannot hand the team to someone else by changing ownerId', async () => {
    await assertFails(updateDoc(doc(alice(), 'teams/t1'), { ownerId: 'bob' }));
  });

  it('the owner cannot accidentally remove themselves from the team member list', async () => {
    await assertFails(updateDoc(doc(alice(), 'teams/t1'), { memberIds: ['carol'] }));
    await assertSucceeds(updateDoc(doc(alice(), 'teams/t1'), { memberIds: ['alice'] }));
  });

  it('the owner cannot replace memberIds with a value of the wrong type', async () => {
    await assertFails(updateDoc(doc(alice(), 'teams/t1'), { memberIds: 'alice' }));
  });

  it("another coach cannot update or delete someone else's team", async () => {
    await assertFails(updateDoc(doc(bob(), 'teams/t1'), { name: 'Mine now' }));
    await assertFails(deleteDoc(doc(bob(), 'teams/t1')));
  });
});

// Plays and practice plans share the same rules shape.
describe.each([
  ['plays', 'p1'],
  ['practicePlans', 'pp1'],
])('%s', (collectionName, existingId) => {
  const path = (id: string) => `${collectionName}/${id}`;

  it("the coach can create one in their own team, as themselves", async () => {
    await assertSucceeds(setDoc(doc(alice(), path('new1')), { name: 'x', teamId: 't1', createdBy: 'alice' }));
  });

  it("the coach cannot create one in someone else's team", async () => {
    await assertFails(setDoc(doc(alice(), path('new2')), { name: 'x', teamId: 't2', createdBy: 'alice' }));
  });

  it('the coach cannot create one as somebody else', async () => {
    await assertFails(setDoc(doc(alice(), path('new3')), { name: 'x', teamId: 't1', createdBy: 'bob' }));
  });

  it('the coach can read and rename their own', async () => {
    await assertSucceeds(getDoc(doc(alice(), path(existingId))));
    await assertSucceeds(updateDoc(doc(alice(), path(existingId)), { name: 'renamed' }));
  });

  it("the coach cannot move one into a team they don't own", async () => {
    await assertFails(updateDoc(doc(alice(), path(existingId)), { teamId: 't2' }));
  });

  it('the coach cannot rewrite who created it', async () => {
    await assertFails(updateDoc(doc(alice(), path(existingId)), { createdBy: 'bob' }));
  });

  it("another coach cannot read, update or delete it", async () => {
    await assertFails(getDoc(doc(bob(), path(existingId))));
    await assertFails(updateDoc(doc(bob(), path(existingId)), { name: 'mine' }));
    await assertFails(deleteDoc(doc(bob(), path(existingId))));
  });

  it('the coach can delete their own', async () => {
    await assertSucceeds(deleteDoc(doc(alice(), path(existingId))));
  });

  it('reading a document that does not exist is denied, not a rules crash', async () => {
    await assertFails(getDoc(doc(alice(), path('missing'))));
  });

  it("the app's team query (where teamId == mine) is allowed for the owner only", async () => {
    await assertSucceeds(getDocs(query(collection(alice(), collectionName), where('teamId', '==', 't1'))));
    await assertFails(getDocs(query(collection(bob(), collectionName), where('teamId', '==', 't1'))));
  });
});

describe('users', () => {
  it('a user reads and writes only their own profile', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'users/alice')));
    await assertSucceeds(setDoc(doc(alice(), 'users/alice'), { displayName: 'Alice J' }));
    await assertFails(getDoc(doc(bob(), 'users/alice')));
    await assertFails(setDoc(doc(bob(), 'users/alice'), { displayName: 'hacked' }));
  });

  it('rejects user-created fake admin/approval entitlements while allowing ordinary profile fields', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'users/alice'), { displayName: 'Alice Profile', bio: 'OL coach' }));
    await assertFails(setDoc(doc(alice(), 'users/alice'), { displayName: 'Alice', isAdmin: true }));
    await assertFails(setDoc(doc(alice(), 'users/alice'), { displayName: 'Alice', role: 'administrator' }));
    await assertFails(updateDoc(doc(alice(), 'users/alice'), { entitlements: ['premium'] }));
    await assertFails(updateDoc(doc(alice(), 'users/alice'), { coachCoreVerified: true }));
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice'), { displayName: 'Coach Alice' }));
  });

  it('an admin with a verified email can read profiles; the same email unverified cannot', async () => {
    await assertSucceeds(getDoc(doc(admin(true), 'users/alice')));
    await assertFails(getDoc(doc(admin(false), 'users/alice')));
    await assertFails(setDoc(doc(admin(true), 'users/alice'), { displayName: 'admin edit' }));
  });
});

describe('waitlist', () => {
  const entry = { email: 'new.coach@example.com', source: 'landing', createdAt: new Date(), utmSource: 'x' };

  it('a signed-out visitor can join the waitlist with a valid entry', async () => {
    await assertSucceeds(addDoc(collection(anonymous(), 'waitlist'), entry));
  });

  it('invalid entries are refused: unknown field, bad email, missing time', async () => {
    await assertFails(addDoc(collection(anonymous(), 'waitlist'), { ...entry, isAdmin: true }));
    await assertFails(addDoc(collection(anonymous(), 'waitlist'), { ...entry, email: 'not-an-email' }));
    const noTime = { email: entry.email, source: entry.source };
    await assertFails(addDoc(collection(anonymous(), 'waitlist'), noTime));
  });

  it('accepts the legacy public sign-up status only when it is pending', async () => {
    // Live landing page compatibility: a signed-out visitor sends status='pending'.
    // Clients cannot choose approved, invited, or processing states.
    await assertSucceeds(addDoc(collection(anonymous(), 'waitlist'), { ...entry, status: 'pending' }));
    for (const status of ['approved', 'invited', 'processed', 'rejected', '']) {
      await assertFails(addDoc(collection(anonymous(), 'waitlist'), { ...entry, status }));
    }
    await assertFails(addDoc(collection(anonymous(), 'waitlist'), { ...entry, status: null }));
  });

  it('visitors cannot write admin-controlled waitlist access or processing fields', async () => {
    await assertFails(addDoc(collection(anonymous(), 'waitlist'), { ...entry, immediateAccess: true }));
    await assertFails(addDoc(collection(anonymous(), 'waitlist'), { ...entry, status: 'approved' }));
    await assertFails(addDoc(collection(anonymous(), 'waitlist'), { ...entry, batchProcessed: true }));
    await assertFails(addDoc(collection(anonymous(), 'waitlist'), { ...entry, metadata: { granted: true } }));
    await assertFails(addDoc(collection(anonymous(), 'waitlist'), { ...entry, ipAddress: '1.2.3.4' }));
    await assertSucceeds(addDoc(collection(anonymous(), 'waitlist'), {
      ...entry, name: 'Coach Test', utmCampaign: 'youth-2026',
    }));
  });

  it('only a verified admin can read the waitlist; nobody can edit or delete it', async () => {
    await assertFails(getDoc(doc(anonymous(), 'waitlist/w1')));
    await assertFails(getDoc(doc(alice(), 'waitlist/w1')));
    await assertFails(getDoc(doc(admin(false), 'waitlist/w1')));
    await assertSucceeds(getDoc(doc(admin(true), 'waitlist/w1')));
    await assertFails(updateDoc(doc(admin(true), 'waitlist/w1'), { status: 'invited' }));
    await assertFails(deleteDoc(doc(admin(true), 'waitlist/w1')));
  });
});

describe('everything else is closed to the app', () => {
  it('server-only and unlisted collections cannot be read or written', async () => {
    await assertFails(getDoc(doc(admin(true), 'cspViolations/c1')));
    await assertFails(setDoc(doc(alice(), 'staging_feedback/f1'), { text: 'hi' }));
    await assertFails(setDoc(doc(alice(), 'games/g1'), { teamId: 't1', createdBy: 'alice' }));
  });
});

// Smart Playbook v2 (phase 2) relies on these existing rules; it adds no rule changes.
// (Its list-query and playbook-settings cases are covered above, in the plays/practicePlans and teams blocks.)
describe('Smart Playbook v2 access (no rule changes)', () => {
  it('an unfiltered list of every play is denied', async () => {
    await assertFails(getDocs(collection(alice(), 'plays')));
  });

  it("another coach cannot write t1's playbook settings", async () => {
    await assertFails(updateDoc(doc(bob(), 'teams/t1'), { playbook: { terminology: {}, level: 'jv', formations: [] } }));
  });
});

// Canonical v3 plays: optimistic concurrency (T-109). Each save must move the revision forward by exactly one.
describe('v3 play revisions', () => {
  const v3 = (revision: number) => ({ schemaVersion: 3, name: 'IZ', teamId: 't1', createdBy: 'alice', revision, status: 'draft' });

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'plays/v3a'), v3(4));
    });
  });

  it('a coach cannot self-publish or forge a verified saved play in client writes', async () => {
    await assertFails(setDoc(doc(alice(), 'plays/forged-published'), { ...v3(1), status: 'published' }));
    await assertFails(updateDoc(doc(alice(), 'plays/v3a'), { status: 'published', revision: 5 }));
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'plays/published-v3'), { ...v3(3), status: 'published' });
    });
    await assertFails(updateDoc(doc(alice(), 'plays/published-v3'), { name: 'tamper', revision: 4 }));
    await assertSucceeds(getDoc(doc(alice(), 'plays/published-v3')));
  });

  it('a published v3 play cannot be deleted from the client, while a draft can', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'plays/published-immutable'), {
        ...v3(3), status: 'published',
      });
    });
    await assertFails(deleteDoc(doc(alice(), 'plays/published-immutable')));
    await assertFails(deleteDoc(doc(bob(), 'plays/published-immutable')));
    await assertSucceeds(deleteDoc(doc(alice(), 'plays/v3a')));
  });

  it('a new v3 play must start at revision 1', async () => {
    await assertSucceeds(setDoc(doc(alice(), 'plays/v3new'), v3(1)));
    await assertFails(setDoc(doc(alice(), 'plays/v3bad'), v3(2)));
  });

  it('an update must set revision to exactly the stored revision + 1', async () => {
    await assertSucceeds(updateDoc(doc(alice(), 'plays/v3a'), { name: 'IZ 2', revision: 5 }));
  });

  it('a stale editor (same revision) or a skipped revision is denied', async () => {
    await assertFails(updateDoc(doc(alice(), 'plays/v3a'), { name: 'stale', revision: 4 }));
    await assertFails(updateDoc(doc(alice(), 'plays/v3a'), { name: 'skip', revision: 6 }));
    await assertFails(updateDoc(doc(alice(), 'plays/v3a'), { name: 'no revision' }));
  });

  it('a v3 play cannot be downgraded to an older schema', async () => {
    await assertFails(updateDoc(doc(alice(), 'plays/v3a'), { schemaVersion: 2, revision: 5 }));
  });

  it('rejects overwriting a legacy v2 play as v3 at the same document ID', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'plays/old-v2'), {
        schemaVersion: 2, teamId: 't1', createdBy: 'alice', name: 'Old v2',
      });
    });
    await assertFails(updateDoc(doc(alice(), 'plays/old-v2'), { schemaVersion: 3, revision: 1 }));
    // Ordinary edits to the original v2 are still possible without version promotion.
    await assertSucceeds(updateDoc(doc(alice(), 'plays/old-v2'), { name: 'Renamed v2' }));
  });

  it('rejects promoting a legacy version-one play to v3 in place', async () => {
    await assertFails(updateDoc(doc(alice(), 'plays/p1'), { schemaVersion: 3, revision: 1 }));
  });

  it('allows a new, separately identified v3 play to be created without overwriting the v2 source', async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'plays/old-v2'), {
        schemaVersion: 2, teamId: 't1', createdBy: 'alice', name: 'Source',
      });
    });
    await assertSucceeds(setDoc(doc(alice(), 'plays/new-v3-copy'), {
      ...v3(1), provenance: { origin: 'migrated', fromSchemaVersion: 2, sourceId: 'old-v2' },
    }));
    await assertSucceeds(getDoc(doc(alice(), 'plays/old-v2')));
  });

  it('older plays without a schema version keep their existing rules', async () => {
    await assertSucceeds(updateDoc(doc(alice(), 'plays/p1'), { name: 'renamed again' }));
  });
});

describe('verified ownership and bounded team edits', () => {
  it.each([{}, { email_verified: false, coachApproved: true }, { email_verified: true },
    { email_verified: true, coachApproved: false }, { email_verified: true, coachApproved: 'true' }])(
    'a token without both current approvals cannot read or mutate an existing private team (%j)', async claims => {
      const db = env.authenticatedContext('alice', claims).firestore();
      await assertFails(getDocs(query(collection(db, 'teams'), where('ownerId','==','alice'))));
      for (const path of ['teams/t1','plays/p1','practicePlans/pp1']) {
        await assertFails(getDoc(doc(db, path)));
        await assertFails(updateDoc(doc(db, path), { name: 'No change' }));
      }
      await assertFails(deleteDoc(doc(db, 'plays/p1')));
      await assertFails(deleteDoc(doc(db, 'practicePlans/pp1')));
    });

  it('prevents profile promotion, invalid settings and identity drift in team edits', async () => {
    const db = alice(), team = doc(db, 'teams/t1');
    const settings = { level: 'youth', terminology: { H: 'Fox' }, formations: [] };
    await assertSucceeds(updateDoc(team, { playbook: settings }));
    for (const invalid of [{ level: 'college' }, { terminology: [] }, { formations: {} },
      { formations: Array(257).fill('x') }, { ownerId: 'alice' }]) {
      await assertFails(updateDoc(team, { playbook: { ...settings, ...invalid } }));
    }
    for (const invalid of [{ code: 'NOTVALID' }, { updatedAt: new Date(1) },
      { name: '   ' }, { name: 123 }, { name: 'x'.repeat(121) }, { coachApproved: true }, { admin: false }]) {
      await assertFails(updateDoc(team, invalid));
    }
    await assertSucceeds(updateDoc(team, { archived: true, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(team, { playbook: { ...settings, level: 'jv' } }));
    await assertFails(updateDoc(team, { archived: false, playbook: { ...settings, level: 'jv' } }));
    await assertSucceeds(updateDoc(team, { archived: false, updatedAt: serverTimestamp() }));
    expect((await getDoc(team)).data()?.playbook).toEqual(settings);
  });

  it('validates new team codes and timestamps without granting self-approval', async () => {
    const db = alice();
    const base = { ownerId: 'alice', memberIds: ['alice'], name: 'Test' };
    for (const invalid of [{ code: 'short' }, { code: 7 }, { name: ' ' }, { createdAt: new Date(1) },
      { memberIds: ['alice', 'other'] }, { updatedAt: new Date(1) }]) {
      await assertFails(setDoc(doc(db, 'teams/t3'), { ...base, ...invalid }));
    }
  });
});
