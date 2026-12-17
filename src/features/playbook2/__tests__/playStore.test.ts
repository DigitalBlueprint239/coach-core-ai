import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDoc, getDocFromServer, getDocsFromServer, runTransaction, updateDoc, where } from 'firebase/firestore';
import { auth } from '../../../firebase';
import { fullLibrary } from '../../../football-core';
import { newBlankPlay, type TeamPlaybookSettings } from '../playModel';
import { listPlaysV2, loadTeamSettings, savePlayV2, saveTeamSettings, type StoreError } from '../playStore';

const doubles = fullLibrary().formations.find(f => f.id === 'doubles')!;
const firebaseError = (code: string) => Object.assign(new Error(code), { code, name: 'FirebaseError' });

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(auth, { currentUser: { uid: 'coach1', isAnonymous: false } });
});

describe('listPlaysV2', () => {
  it("queries the team's plays and returns only version-2 plays", async () => {
    const v2 = { ...newBlankPlay('t1', doubles), name: 'Smash' };
    vi.mocked(getDocsFromServer).mockResolvedValueOnce({
      docs: [
        { id: 'p0', data: () => ({ ...v2, teamId: 'other-team' }) },
        { id: 'p1', data: () => ({ name: 'Old Mesh', teamId: 't1', players: [], routes: [] }) },
        { id: 'p2', data: () => ({ ...v2, updatedAt: { toDate: () => new Date('2026-11-01T00:00:00Z') } }) },
      ],
    } as never);
    const plays = await listPlaysV2('t1');
    expect(where).toHaveBeenCalledWith('teamId', '==', 't1');
    expect(plays.map(p => p.name)).toEqual(['Smash']);
    expect(plays[0].id).toBe('p2');
    expect(plays[0].updatedAt).toEqual(new Date('2026-11-01T00:00:00Z'));
  });

  it('asks for a team when none is given', async () => {
    await expect(listPlaysV2('')).rejects.toMatchObject({ kind: 'no-team' });
  });
});

describe('savePlayV2', () => {
  it('creates a play with createdBy, schemaVersion 2 and timestamps', async () => {
    vi.mocked(addDoc).mockResolvedValueOnce({ id: 'new-id' } as never);
    const id = await savePlayV2(newBlankPlay('t1', doubles), 'coach1');
    expect(id).toBe('new-id');
    const sent = vi.mocked(addDoc).mock.calls[0][1] as Record<string, unknown>;
    expect(sent).toMatchObject({ teamId: 't1', createdBy: 'coach1', schemaVersion: 2, coordinateProfile: 'cc-yards-v1' });
    expect(sent.createdAt).toBeInstanceOf(Date);
    expect(sent.updatedAt).toBeInstanceOf(Date);
    expect(Object.values(sent)).not.toContain(undefined);
  });

  it('updating a play sends neither teamId nor createdBy', async () => {
    const play = { ...newBlankPlay('t1', doubles), id: 'p9', createdBy: 'coach1', name: 'Renamed' };
    const writes = storedPlay(play);
    const id = await savePlayV2(play, 'coach1');
    expect(id).toBe('p9');
    expect(addDoc).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
    expect(writes).toHaveLength(1);
    const sent = writes[0];
    expect(sent).not.toHaveProperty('teamId');
    expect(sent).not.toHaveProperty('createdBy');
    expect(sent).not.toHaveProperty('createdAt');
    expect(sent).not.toHaveProperty('id');
    expect(sent).toMatchObject({ name: 'Renamed', schemaVersion: 2 });
    expect(sent.updatedAt).toBeInstanceOf(Date);
  });

  function storedPlay(value: unknown) {
    const written: Record<string, unknown>[] = [];
    vi.mocked(runTransaction).mockImplementationOnce((async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        get: async () => ({ data: () => value }),
        update: (_ref: unknown, patch: Record<string, unknown>) => { written.push(patch); },
      })) as never);
    return written;
  }

  it.each([undefined, { schemaVersion: 2, teamId: 't2', createdBy: 'coach1' }, { schemaVersion: 3, teamId: 't1' }])(
    'rejects a removed, cross-team or newer target before applying a recovered play %#', async stored => {
      const written = storedPlay(stored);
      await expect(savePlayV2({ ...newBlankPlay('t1', doubles), id: 'other' }, 'coach1')).rejects.toMatchObject({ kind: 'permission' });
      expect(written).toEqual([]);
      expect(addDoc).not.toHaveBeenCalled();
    },
  );

  it('rejects a draft with a nested path or changed session before requesting a write', async () => {
    await expect(savePlayV2({ ...newBlankPlay('t1', doubles), id: 'p/revisions/1' }, 'coach1')).rejects.toMatchObject({ kind: 'permission' });
    await expect(savePlayV2(newBlankPlay('t1', doubles), 'coach2')).rejects.toMatchObject({ kind: 'signed-out' });
    expect(runTransaction).not.toHaveBeenCalled();
    expect(addDoc).not.toHaveBeenCalled();
  });

  it('a signed-out coach gets a plain-language error and nothing is written', async () => {
    await expect(savePlayV2(newBlankPlay('t1', doubles), '')).rejects.toMatchObject({ kind: 'signed-out' });
    expect(addDoc).not.toHaveBeenCalled();
  });

  it('permission-denied becomes a plain-language StoreError', async () => {
    vi.mocked(addDoc).mockRejectedValueOnce(firebaseError('permission-denied'));
    const err = (await savePlayV2(newBlankPlay('t1', doubles), 'coach1').catch(e => e)) as StoreError;
    expect(err).toEqual({ kind: 'permission', message: "Couldn't save: only the team's coach can edit plays." });
  });

  it('a network failure becomes a plain-language StoreError', async () => {
    vi.mocked(addDoc).mockRejectedValueOnce(firebaseError('unavailable'));
    await expect(savePlayV2(newBlankPlay('t1', doubles), 'coach1')).rejects.toMatchObject({ kind: 'network' });
  });
});

/** Runs saveTeamSettings' transaction against one stored value and records what it writes. */
function storedSettings(playbook: unknown, team: Record<string, unknown> = {}) {
  const written: unknown[] = [];
  vi.mocked(runTransaction).mockImplementationOnce((async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      get: async () => ({ exists: () => true, data: () => ({ ownerId: 'coach1', name: 'Eagles', playbook, ...team }) }),
      update: (_ref: unknown, patch: unknown) => { written.push(patch); },
    })) as never);
  return written;
}
const own = (id: string, name: string) => ({ ...doubles, id: `team:${id}`, name });
const settings = (over: Partial<TeamPlaybookSettings> = {}): TeamPlaybookSettings => ({ terminology: {}, level: 'jv', formations: [], ...over });

describe('team settings from two devices', () => {
  it('keeps both devices’ terms, level and formations', async () => {
    const base = settings({ terminology: { H: 'F', Z: 'Zebra' }, formations: [own('a', 'A')] });
    const written = storedSettings(settings({ terminology: { H: 'F', Z: 'Zebra', X: 'Xray' }, level: 'varsity', formations: [own('a', 'A'), own('b', 'B')] }));
    const merged = await saveTeamSettings('t1', { ...base, terminology: { H: 'Fox' }, formations: [own('a', 'A'), own('c', 'C')] }, base, 'coach1');
    expect(merged).toEqual({ terminology: { H: 'Fox', X: 'Xray' }, level: 'varsity', formations: [own('a', 'A'), own('b', 'B'), own('c', 'C')] });
    expect(written).toEqual([{ playbook: JSON.parse(JSON.stringify(merged)) }]);
  });

  it('two different edits of one formation are a conflict and nothing is written', async () => {
    const base = settings({ formations: [own('a', 'A')] });
    const written = storedSettings(settings({ formations: [own('a', 'A tablet')] }));
    await expect(saveTeamSettings('t1', { ...base, formations: [own('a', 'A phone')] }, base, 'coach1')).rejects.toMatchObject({ kind: 'conflict' });
    expect(written).toEqual([]);
  });

  it('deleting a formation someone else edited is a conflict; deleting an unchanged one is not', async () => {
    const base = settings({ formations: [own('a', 'A')] });
    storedSettings(settings({ formations: [own('a', 'A tablet')] }));
    await expect(saveTeamSettings('t1', settings(), base, 'coach1')).rejects.toMatchObject({ kind: 'conflict' });
    storedSettings(base);
    expect((await saveTeamSettings('t1', settings(), base, 'coach1')).formations).toEqual([]);
  });

  it('a different key order in the database is not a difference', async () => {
    const base = settings({ formations: [own('a', 'A')] });
    const reordered = Object.fromEntries(Object.entries(own('a', 'A')).reverse());
    storedSettings({ ...settings(), formations: [reordered] });
    expect((await saveTeamSettings('t1', { ...base, formations: [own('a', 'A2')] }, base, 'coach1')).formations).toEqual([own('a', 'A2')]);
  });
});

describe('settings conflicts and permissions', () => {
  it.each([
    ['rename', { H: 'Falcon' }],
    ['remove', {}],
  ] as const)('does not overwrite a concurrently edited word on %s', async (_, terminology) => {
    const base = settings({ terminology: { H: 'Hawk' } });
    const stored = settings({ terminology: { H: 'Hunter' } });
    const written = storedSettings(stored);
    await expect(saveTeamSettings('t1', settings({ terminology }), base, 'coach1')).rejects.toMatchObject({
      kind: 'conflict', current: stored, message: expect.stringMatching(/same word/),
    });
    expect(written).toEqual([]);
  });

  it('rejects an entire conflicting save, even if one of the changes was independent', async () => {
    const written = storedSettings(settings({ level: 'varsity' }));
    await expect(saveTeamSettings('t1', settings({ level: 'youth', terminology: { H: 'Fox' } }), settings(), 'coach1'))
      .rejects.toMatchObject({ kind: 'conflict', message: expect.stringMatching(/same level/) });
    expect(written).toEqual([]);
  });

  it('accepts identical edits by two coaches', async () => {
    const next = settings({ terminology: { H: 'Hunter' }, level: 'varsity' });
    storedSettings(next);
    await expect(saveTeamSettings('t1', next, settings(), 'coach1')).resolves.toEqual(next);
  });

  it('aborts an in-flight retry when the signed-in account changes', async () => {
    const update = vi.fn();
    vi.mocked(runTransaction).mockImplementationOnce((async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      Object.assign(auth, { currentUser: { uid: 'coach2' } });
      return fn({ update, get: vi.fn() });
    }) as never);
    await expect(saveTeamSettings('t1', settings(), settings(), 'coach1')).rejects.toMatchObject({ kind: 'signed-out' });
    expect(update).not.toHaveBeenCalled();
  });

  it.each([{ ownerId: 'another' }, { archived: true }])('denies a stale team selection %#', async team => {
    const written = storedSettings(settings(), team);
    await expect(saveTeamSettings('t1', settings(), settings(), 'coach1')).rejects.toMatchObject({ kind: 'permission' });
    expect(written).toEqual([]);
  });

  it('does not load cached settings for an unrelated user or missing team', async () => {
    await expect(loadTeamSettings('t1', 'coach2')).rejects.toMatchObject({ kind: 'signed-out' });
    expect(getDocFromServer).not.toHaveBeenCalled();
    vi.mocked(getDocFromServer).mockResolvedValueOnce({ data: () => undefined } as never);
    await expect(loadTeamSettings('t1', 'coach1')).rejects.toMatchObject({ kind: 'permission' });
  });

  it.each([
    { formations: [own('a', 'A'), own('a', 'Duplicate')] },
    { formations: [null] },
    { terminology: { H: 5 } },
    { futureVersionField: true },
  ])('refuses to overwrite ambiguous team data %#', async stored => {
    const written = storedSettings(stored);
    await expect(saveTeamSettings('t1', settings(), settings(), 'coach1')).rejects.toMatchObject({ kind: 'invalid' });
    expect(written).toEqual([]);
  });

  it('checks capacity after merging, without truncating stored entries', async () => {
    const terminology = Object.fromEntries(Array.from({ length: 256 }, (_, i) => ['word' + i, 'term']));
    const written = storedSettings(settings({ terminology }));
    await expect(saveTeamSettings('t1', settings({ terminology: { H: 'More' } }), settings(), 'coach1'))
      .rejects.toMatchObject({ kind: 'invalid' });
    expect(written).toEqual([]);
  });
});

describe('team settings', () => {
  it('loadTeamSettings defaults when the team has no playbook field', async () => {
    vi.mocked(getDocFromServer).mockResolvedValueOnce({ exists: () => true, data: () => ({ ownerId: 'coach1', name: 'Eagles' }) } as never);
    await expect(loadTeamSettings('t1', 'coach1')).resolves.toEqual({ terminology: {}, level: 'jv', formations: [] });
  });

  it('loadTeamSettings reads the stored playbook field', async () => {
    vi.mocked(getDocFromServer).mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ ownerId: 'coach1', playbook: { terminology: { H: 'F' }, level: 'varsity', formations: [] } }),
    } as never);
    await expect(loadTeamSettings('t1', 'coach1')).resolves.toEqual({ terminology: { H: 'F' }, level: 'varsity', formations: [] });
  });

  it('saveTeamSettings writes only the playbook field', async () => {
    const s = { terminology: { H: 'F' }, level: 'jv' as const, formations: [] };
    const written = storedSettings(undefined);
    await saveTeamSettings('t1', s, { terminology: {}, level: 'jv', formations: [] }, 'coach1');
    expect(written).toEqual([{ playbook: s }]);
  });

  it('a permission error on settings is plain language too', async () => {
    vi.mocked(runTransaction).mockRejectedValueOnce(firebaseError('permission-denied'));
    await expect(saveTeamSettings('t1', settings(), settings(), 'coach1')).rejects.toMatchObject({
      kind: 'permission',
    });
  });
});
