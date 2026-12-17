import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  deleteObject, getBytes, getMetadata, listAll, ref, updateMetadata, uploadBytes,
} from 'firebase/storage';

let env: RulesTestEnvironment;
const alice = () => env.authenticatedContext('alice', { coachApproved: true, email_verified: true }).storage('gs://demo-coach-core.appspot.com');
const bob = () => env.authenticatedContext('bob', { coachApproved: true, email_verified: true }).storage('gs://demo-coach-core.appspot.com');
const carol = () => env.authenticatedContext('carol').storage('gs://demo-coach-core.appspot.com');
const anonymous = () => env.unauthenticatedContext().storage('gs://demo-coach-core.appspot.com');
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

async function upload(storage: ReturnType<typeof alice>, path: string, contentType = 'image/png', teamId?: string) {
  return uploadBytes(ref(storage, path), png, { contentType, ...(teamId ? { customMetadata: { teamId } } : {}) });
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-coach-core',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearStorage();
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'teams/t1'), { ownerId: 'alice', memberIds: ['alice', 'carol'] });
    await setDoc(doc(db, 'teams/t2'), { ownerId: 'bob', memberIds: ['bob'] });
    await setDoc(doc(db, 'plays/p1'), { teamId: 't1', createdBy: 'alice', schemaVersion: 3, revision: 1, status: 'draft' });
    await setDoc(doc(db, 'plays/p2'), { teamId: 't2', createdBy: 'bob', schemaVersion: 3, revision: 1, status: 'draft' });
    await setDoc(doc(db, 'practicePlans/pp1'), { teamId: 't1', createdBy: 'alice' });
    await setDoc(doc(db, 'practicePlans/pp2'), { teamId: 't2', createdBy: 'bob' });
  });
});

describe('Storage owner-scoped authorization', () => {
  it.each(['guest', 'bob', 'parent', 'player'])('keeps file bytes and metadata private from %s', async uid => {
    await env.withSecurityRulesDisabled(async context => {
      await updateDoc(doc(context.firestore(), 'teams/t1'), { memberIds: ['alice', 'parent', 'player'] });
    });
    const source = alice();
    const reader = uid === 'guest' ? anonymous() : uid === 'bob' ? bob()
      : env.authenticatedContext(uid, { role: uid, email_verified: true }).storage('gs://demo-coach-core.appspot.com');
    for (const path of ['teams/t1/documents/file.png', 'plays/p1/media/file.png',
      'practice-plans/pp1/attachments/file.png', 'users/alice/profile/file.png']) {
      await assertSucceeds(upload(source, path, 'image/png', 't1'));
      await assertSucceeds(getBytes(ref(source, path)));
      await assertFails(getMetadata(ref(reader, path)));
      await assertFails(getBytes(ref(reader, path)));
      await assertFails(upload(reader, path, 'image/png', 't1'));
      await assertFails(deleteObject(ref(reader, path)));
    }
  });

  describe.each([
    { parent: 'plays/p1', folder: 'plays/p1/media' },
    { parent: 'practicePlans/pp1', folder: 'practice-plans/pp1/attachments' },
  ])('$parent media', ({ parent, folder }) => {
    const file = folder + '/original.png';

    it('cannot transfer an existing file to another team through parent ID reuse', async () => {
      const first = alice(), second = bob();
      await assertSucceeds(upload(first, file, 'image/png', 't1'));
      await assertSucceeds(deleteDoc(doc(env.authenticatedContext('alice', { coachApproved: true, email_verified: true }).firestore(), parent)));
      await assertFails(getMetadata(ref(first, file)));
      await assertSucceeds(setDoc(doc(env.authenticatedContext('bob', { coachApproved: true, email_verified: true }).firestore(), parent), {
        teamId: 't2', createdBy: 'bob', name: 'Second team record',
      }));
      await assertFails(getMetadata(ref(second, file)));
      await assertFails(getBytes(ref(second, file)));
      await assertFails(upload(second, file, 'image/png', 't2'));
      await assertFails(upload(second, file, 'image/png', 't1'));
      await assertFails(updateMetadata(ref(second, file), { customMetadata: { teamId: 't2' } }));
      await assertFails(deleteObject(ref(second, file)));
      await assertFails(getMetadata(ref(first, file)));
      await assertFails(upload(first, file, 'image/png', 't1'));
      await assertFails(deleteObject(ref(first, file)));
      await assertSucceeds(upload(second, folder + '/new.png', 'image/png', 't2'));
    });

    it('requires the parent team at creation and preserves it on overwrite and metadata edits', async () => {
      const storage = alice();
      await assertFails(upload(storage, file));
      await assertFails(upload(storage, file, 'image/png', 't2'));
      await assertSucceeds(upload(storage, file, 'image/png', 't1'));
      await assertSucceeds(getBytes(ref(storage, file)));
      await assertSucceeds(upload(storage, file, 'image/png', 't1'));
      await assertFails(upload(storage, file, 'image/png', 't2'));
      await assertFails(upload(storage, file));
      await assertFails(updateMetadata(ref(storage, file), { customMetadata: { teamId: 't2' } }));
      for (const other of [anonymous(), carol(), bob()]) {
        await assertFails(getBytes(ref(other, file)));
        await assertFails(upload(other, file, 'image/png', 't1'));
        await assertFails(deleteObject(ref(other, file)));
      }
      await assertSucceeds(deleteObject(ref(storage, file)));
    });

    it('quarantines unbound legacy objects even from the current parent owner', async () => {
      await env.withSecurityRulesDisabled(async context => {
        await upload(context.storage('gs://demo-coach-core.appspot.com'), file);
      });
      const storage = alice();
      await assertFails(getMetadata(ref(storage, file)));
      await assertFails(getBytes(ref(storage, file)));
      await assertFails(upload(storage, file, 'image/png', 't1'));
      await assertFails(updateMetadata(ref(storage, file), { customMetadata: { teamId: 't1' } }));
      await assertFails(deleteObject(ref(storage, file)));
    });
  });

  it('locks linked files on team archive and restores owner access without rewriting files', async () => {
    const db = env.authenticatedContext('alice', { coachApproved: true, email_verified: true }).firestore();
    const files = ['teams/t1/documents/file.png', 'practice-plans/pp1/attachments/file.png', 'plays/p1/media/file.png'];
    const storage = alice();
    for (const path of files) await assertSucceeds(upload(storage, path, 'image/png', 't1'));
    await assertSucceeds(updateDoc(doc(db, 'teams/t1'), { archived: true }));
    for (const path of files) {
      await assertFails(getMetadata(ref(storage, path)));
      await assertFails(upload(storage, path, 'image/png', 't1'));
      await assertFails(deleteObject(ref(storage, path)));
    }
    await assertSucceeds(updateDoc(doc(db, 'teams/t1'), { archived: false }));
    for (const path of files) await assertSucceeds(getMetadata(ref(storage, path)));
  });

  it('requires the exact profile owner for image create/read/delete', async () => {
    const file = 'users/alice/profile/avatar.png';
    await assertSucceeds(upload(alice(), file));
    await assertSucceeds(getMetadata(ref(alice(), file)));
    await assertFails(getMetadata(ref(bob(), file)));
    await assertFails(upload(bob(), file));
    await assertFails(getMetadata(ref(anonymous(), file)));
    await assertSucceeds(deleteObject(ref(alice(), file)));
  });

  it('refuses PDF, SVG, zero-size and oversized images in profile storage', async () => {
    await assertFails(upload(alice(), 'users/alice/profile/a.svg', 'image/svg+xml'));
    await assertFails(upload(alice(), 'users/alice/profile/a.pdf', 'application/pdf'));
    await assertFails(uploadBytes(ref(alice(), 'users/alice/profile/empty.png'), new Uint8Array(), { contentType: 'image/png' }));
    await assertFails(uploadBytes(ref(alice(), 'users/alice/profile/huge.png'), new Uint8Array(5 * 1024 * 1024 + 1), { contentType: 'image/png' }));
  });

  it('restricts team documents to the actual owner, not any signed-in member', async () => {
    const file = 'teams/t1/documents/install.pdf';
    await assertSucceeds(upload(alice(), file, 'application/pdf'));
    await assertSucceeds(getMetadata(ref(alice(), file)));
    await assertFails(getMetadata(ref(carol(), file)));
    await assertFails(upload(carol(), file, 'application/pdf'));
    await assertFails(getMetadata(ref(bob(), file)));
    await assertFails(upload(bob(), file, 'application/pdf'));
  });

  it('allows the other team owner only for their own team', async () => {
    await assertSucceeds(upload(bob(), 'teams/t2/documents/game-plan.pdf', 'application/pdf'));
    await assertFails(upload(alice(), 'teams/t2/documents/game-plan.pdf', 'application/pdf'));
  });

  it('checks both practice-plan ownership and team ownership', async () => {
    const file = 'practice-plans/pp1/attachments/periods.pdf';
    await assertSucceeds(upload(alice(), file, 'application/pdf', 't1'));
    await assertSucceeds(getMetadata(ref(alice(), file)));
    await assertFails(getMetadata(ref(carol(), file)));
    await assertFails(upload(bob(), file, 'application/pdf', 't1'));
    await assertFails(upload(alice(), 'practice-plans/pp2/attachments/other.pdf', 'application/pdf', 't2'));
    await assertFails(upload(alice(), 'practice-plans/missing/attachments/ghost.pdf', 'application/pdf', 't1'));
  });

  it('restricts play diagrams to the owner and rejects unsupported file types', async () => {
    const file = 'plays/p1/media/front.png';
    await assertSucceeds(upload(alice(), file, 'image/png', 't1'));
    await assertSucceeds(getMetadata(ref(alice(), file)));
    await assertFails(getMetadata(ref(bob(), file)));
    await assertFails(upload(carol(), file, 'image/png', 't1'));
    await assertFails(upload(alice(), 'plays/p1/media/malware.svg', 'image/svg+xml', 't1'));
    await assertFails(upload(alice(), 'plays/p1/media/clip.mp4', 'video/mp4', 't1'));
    await assertFails(upload(bob(), 'plays/missing/media/secret.png', 'image/png', 't2'));
  });

  it('keeps published v3 play media readable but prevents owner overwrite and deletion', async () => {
    const file = 'plays/p1/media/signed-off.png';
    await assertSucceeds(upload(alice(), file, 'image/png', 't1'));
    await env.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'plays/p1'), {
        teamId: 't1', createdBy: 'alice', schemaVersion: 3, revision: 4, status: 'published',
      });
    });
    await assertSucceeds(getMetadata(ref(alice(), file)));
    await assertFails(upload(alice(), file, 'image/png', 't1'));
    await assertFails(upload(alice(), 'plays/p1/media/new.png', 'image/png', 't1'));
    await assertFails(deleteObject(ref(alice(), file)));
    await assertFails(getMetadata(ref(bob(), file)));
  });

  it('does not allow folder enumeration or unrecognized path operations', async () => {
    await assertSucceeds(upload(alice(), 'teams/t1/documents/private.pdf', 'application/pdf'));
    await assertFails(listAll(ref(alice(), 'teams/t1/documents')));
    await assertFails(listAll(ref(anonymous(), 'teams/t1/documents')));
    await assertFails(upload(alice(), 'shared/team-public.pdf', 'application/pdf'));
  });

  it('does not let deleted parent documents keep granting access', async () => {
    // Missing parent documents cannot confer ownership, even with a known path.
    await assertFails(upload(alice(), 'plays/unknown/media/nope.png', 'image/png', 't1'));
    await assertFails(upload(alice(), 'practice-plans/unknown/attachments/nope.pdf', 'application/pdf', 't1'));
  });
});

describe('owner approval follows the same token policy as Firestore', () => {
  it.each([{}, { coachApproved: true, email_verified: false },
    { coachApproved: false, email_verified: true }, { coachApproved: 'true', email_verified: true }])(
    'denies an owner missing a verified approval (%j)', async claims => {
      const limited = env.authenticatedContext('alice', claims).storage('gs://demo-coach-core.appspot.com');
      for (const file of ['teams/t1/documents/proof.png', 'plays/p1/media/proof.png',
        'practice-plans/pp1/attachments/proof.png']) {
        await assertSucceeds(upload(alice(), file, 'image/png', 't1'));
        await assertFails(getBytes(ref(limited, file)));
        await assertFails(upload(limited, file, 'image/png', 't1'));
        await assertFails(deleteObject(ref(limited, file)));
      }
    });
});
