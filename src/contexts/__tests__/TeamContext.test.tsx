import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TeamProvider, useTeam } from '../TeamContext';

const auth = vi.hoisted(() => ({ currentUser: null as { uid: string } | null }));
const access = vi.hoisted(() => ({ state: 'owner-eligible' }));
vi.mock('../useCoachApproval', () => ({ useCoachApproval: () => access.state }));
vi.mock('../../components/AuthProvider', () => ({ useAuth: () => ({ user: auth.currentUser }) }));
const db = vi.hoisted(() => ({
  onSnapshot: vi.fn(), where: vi.fn(), getDoc: vi.fn(), getDocs: vi.fn(), updateDoc: vi.fn(),
  deleteDoc: vi.fn(), writeBatch: vi.fn(), arrayRemove: vi.fn(), addDoc: vi.fn(), collection: vi.fn(), query: vi.fn(), doc: vi.fn(), serverTimestamp: vi.fn(),
}));
vi.mock('../../services/firebase', () => ({ auth, db: {} }));
vi.mock('firebase/firestore', () => db);

function entry(id: string, data: Record<string, unknown> = {}, pending = false) {
  return {
    id,
    metadata: { hasPendingWrites: pending },
    data: () => ({
      name: id, ownerId: 'coach', memberIds: ['coach'], memberDetails: [], ...data,
    }),
  };
}

function listener(index = 0) {
  const [, options, next, fail] = db.onSnapshot.mock.calls[index * 2];
  const [, memberOptions, memberNext, memberFail] = db.onSnapshot.mock.calls[index * 2 + 1];
  expect(memberOptions).toEqual({ includeMetadataChanges: true });
  const members = (docs: ReturnType<typeof entry>[], fromCache = false) =>
    act(() => memberNext({ docs, metadata: { fromCache } }));
  members([]);
  expect(options).toEqual({ includeMetadataChanges: true });
  return {
    emit: (docs: ReturnType<typeof entry>[], fromCache = false) =>
      act(() => next({ docs, metadata: { fromCache } })),
    members, memberFail: () => act(() => memberFail(new Error())),
    fail: () => act(() => fail(new Error('permission-denied'))),
  };
}

const mount = () => renderHook(useTeam, { wrapper: TeamProvider });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  access.state = 'owner-eligible';
  auth.currentUser = { uid: 'coach' };
  db.doc.mockImplementation((...parts) => parts);
  db.onSnapshot.mockImplementation(() => vi.fn());
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('team access and selection', () => {
  it('distinguishes approval from connectivity and stores no email for an approved coach', async () => {
    const getIdTokenResult = vi.fn()
      .mockResolvedValueOnce({ claims: { email_verified: true } })
      .mockResolvedValueOnce({ claims: { email_verified: true, coachApproved: true } });
    auth.currentUser = Object.assign({ uid: 'coach' }, {
      email: 'private@example.test', reload: vi.fn(), getIdTokenResult,
    });
    const { result } = mount();
    listener().emit([]);
    await act(async () => {
      await expect(result.current.createTeam('Falcons')).rejects.toThrow(/approval/);
    });
    expect(db.addDoc).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
    db.addDoc.mockResolvedValueOnce({ id: 'new' });
    await act(async () => { expect(await result.current.createTeam('Falcons')).toBe('new'); });
    expect(getIdTokenResult).toHaveBeenLastCalledWith(true);
    const data = db.addDoc.mock.calls[0][1];
    expect(data).toMatchObject({ name: 'Falcons', ownerId: 'coach', memberIds: ['coach'] });
    expect(data).not.toHaveProperty('memberDetails');
    expect(JSON.stringify(data)).not.toContain('private@example.test');
  });

  it('does not submit a pending team creation on behalf of another account', async () => {
    const getIdTokenResult = vi.fn().mockResolvedValue({ claims: { email_verified: true, coachApproved: true } });
    auth.currentUser = Object.assign({ uid: 'coach' }, { reload: vi.fn(), getIdTokenResult });
    const { result, rerender } = mount();
    await act(async () => {
      const pending = result.current.createTeam('First');
      auth.currentUser = { uid: 'second' };
      rerender();
      await expect(pending).rejects.toThrow(/authenticated/i);
    });
    expect(db.addDoc).not.toHaveBeenCalled();
    expect(getIdTokenResult).not.toHaveBeenCalled();
  });

  it('derives identity and current membership from the latest server list without resubscribing', () => {
    localStorage.setItem('currentTeamId', 'old-unscoped');
    const { result } = mount();
    expect(db.where).toHaveBeenCalledWith('ownerId', '==', 'coach');
    expect(db.collection).toHaveBeenCalledWith({}, 'teamMemberships', 'coach', 'entries');
    expect(result.current.loading).toBe(true);
    const stream = listener();
    stream.emit([entry('home', { id: 'spoof' }), entry('old-unscoped'), entry('other', { memberIds: ['x'] })]);
    expect(result.current.userTeams.map(t => t.id)).toEqual(['home', 'old-unscoped']);
    expect(result.current.currentTeam?.id).toBe('home');
    act(() => result.current.switchTeam('spoof'));
    expect(result.current.currentTeam?.id).toBe('home');
    stream.members([entry('home', { ownerId: 'new-owner', name: 'Updated' })]);
    stream.emit([entry('old-unscoped'), entry('home', { ownerId: 'new-owner', name: 'Updated' })]);
    expect(result.current.currentTeam).toMatchObject({ id: 'home', ownerId: 'new-owner', name: 'Updated' });
    expect(db.onSnapshot).toHaveBeenCalledTimes(2);
  });

  it('does not grant access or promote a member from cache or an unconfirmed write', () => {
    const { result } = mount();
    const stream = listener();
    stream.emit([entry('home')], true);
    expect(result.current.currentTeam).toBeNull();
    expect(result.current.error).toMatch(/verify team access/i);
    stream.members([entry('home', { ownerId: 'owner' })]);
    stream.emit([entry('home', { ownerId: 'owner' }), entry('pending', {}, true)]);
    expect(result.current.error).toBeNull();
    expect(result.current.userTeams.map(t => t.id)).toEqual(['home']);
    stream.emit([entry('home', {}, true)]);
    expect(result.current.currentTeam?.ownerId).toBe('owner');
    stream.emit([entry('home'), entry('cached')], true);
    expect(result.current.currentTeam?.ownerId).toBe('owner');
    expect(result.current.userTeams.map(t => t.id)).toEqual(['home']);
    stream.members([]);
    stream.emit([]);
    expect(result.current.currentTeam).toBeNull();
  });

  it('falls back only to remaining teams and clears the selection on access loss', async () => {
    localStorage.setItem('cc:currentTeam:coach', 'removed');
    const { result } = mount();
    const stream = listener();
    stream.emit([entry('a'), entry('b')]);
    expect(result.current.currentTeam?.id).toBe('a');
    act(() => result.current.switchTeam('b'));
    expect(localStorage.getItem('cc:currentTeam:coach')).toBe('b');
    stream.emit([entry('a')]);
    expect(result.current.currentTeam?.id).toBe('a');
    stream.emit([]);
    expect(result.current.currentTeam).toBeNull();
    expect(localStorage.getItem('cc:currentTeam:coach')).toBeNull();
    stream.emit([entry('a')]);
    stream.fail();
    stream.emit([entry('a')]);
    await act(async () => {
      await expect(result.current.joinTeam('abcd')).rejects.toThrow(/unavailable/i);
    });
    expect(result.current).toMatchObject({ currentTeam: null, userTeams: [], loading: false });
    expect(result.current.error).toMatch(/verify team access/i);
  });

  it('isolates shared-device preferences and ignores late callbacks across logout and return', () => {
    const { result, rerender } = mount();
    const old = listener();
    old.emit([entry('a'), entry('b')]);
    act(() => result.current.switchTeam('b'));
    auth.currentUser = null;
    rerender();
    expect(db.onSnapshot.mock.results[0].value).toHaveBeenCalled();
    expect(result.current).toMatchObject({ currentTeam: null, userTeams: [], loading: false });
    auth.currentUser = { uid: 'second' };
    rerender();
    expect(result.current).toMatchObject({ currentTeam: null, userTeams: [], loading: true });
    listener(1).emit([entry('a', { ownerId: 'second', memberIds: ['second'] }), entry('b', { ownerId: 'second', memberIds: ['second'] })]);
    expect(result.current.currentTeam?.id).toBe('a');
    auth.currentUser = { uid: 'coach' };
    rerender();
    old.emit([entry('late')]);
    expect(result.current.currentTeam).toBeNull();
    listener(2).emit([entry('a'), entry('b')]);
    expect(result.current.currentTeam?.id).toBe('b');
  });

  it('keeps the authenticated selection usable when device storage is blocked', () => {
    const blocked = () => { throw new Error('storage unavailable'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    const { result } = mount();
    listener().emit([entry('a'), entry('b')]);
    act(() => result.current.switchTeam('b'));
    expect(result.current.currentTeam?.id).toBe('b');
  });

  it('cannot turn Leave or Remove into team deletion, or bypass disabled joining', async () => {
    const { result } = mount();
    db.getDoc.mockResolvedValue({ exists: () => true, data: entry('a').data });
    await act(async () => {
      await expect(result.current.leaveTeam('a')).rejects.toThrow(/owner/i);
      await expect(result.current.removeTeamMember('a', 'coach')).rejects.toThrow(/owner/i);
      await expect(result.current.joinTeam('abcd')).rejects.toThrow(/unavailable/i);
    });
    expect(db.deleteDoc).not.toHaveBeenCalled();
    expect(db.updateDoc).not.toHaveBeenCalled();
    expect(db.getDocs).not.toHaveBeenCalled();
  });

  it('a projection cannot promote a member or leak private fields, and supports leaving the only team', async () => {
    const { result } = mount();
    const stream = listener();
    stream.emit([]);
    stream.members([entry('spoof'), entry('main', { ownerId: 'owner', code: 'hidden', memberDetails: [{ email: 'x' }], playbook: {} })]);
    expect(result.current.userTeams).toEqual([{ id: 'main', ownerId: 'owner', name: 'main', memberIds: ['coach'], code: '' }]);
    const batch = { update: vi.fn(), delete: vi.fn(), commit: vi.fn() };
    db.writeBatch.mockReturnValue(batch);
    db.arrayRemove.mockReturnValue('removeMyself');
    await act(() => result.current.leaveTeam('main'));
    expect(db.getDoc).not.toHaveBeenCalled();
    expect(batch.update).toHaveBeenCalledWith(expect.anything(), { memberIds: 'removeMyself' });
    expect(db.doc).toHaveBeenCalledWith({}, 'teamMemberships', 'coach', 'entries', 'main');
    expect(batch.delete).toHaveBeenCalledTimes(1);
    expect(batch.commit).toHaveBeenCalledTimes(1);
    stream.members([]);
    expect(result.current.currentTeam).toBeNull();
  });

  it('only confirmed teams appear as active, archive locks selection and restore uses the owner path', async () => {
    const { result } = mount();
    const stream = listener();
    stream.emit([entry('home'), entry('saved', { archived: true })]);
    expect(result.current.archivedTeams.map(t => t.id)).toEqual(['saved']);
    await act(() => result.current.setTeamArchived('home', true));
    expect(db.updateDoc).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ archived: true }));
    stream.emit([entry('home', { archived: true })]);
    expect(result.current.currentTeam).toBeNull();
    await act(() => result.current.setTeamArchived('home', false));
    expect(db.updateDoc).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ archived: false }));
    stream.emit([entry('home')]);
    expect(result.current.currentTeam?.id).toBe('home');
    stream.memberFail();
    expect(result.current.currentTeam).toBeNull();
  });

  it('does not complete an old account’s member edit after an identity switch', async () => {
    const { result, rerender } = mount();
    db.getDoc.mockResolvedValue({ exists: () => true, data: entry('a').data });
    await act(async () => {
      const pending = result.current.removeTeamMember('a', 'assistant');
      auth.currentUser = { uid: 'second' };
      rerender();
      await expect(pending).rejects.toThrow(/authenticated/i);
    });
    expect(db.updateDoc).not.toHaveBeenCalled();
  });
});

it('drops owned data and its listeners when a refreshed token no longer authorizes coaching', () => {
  const { result, rerender } = mount();
  const stream = listener();
  stream.emit([entry('home')]);
  expect(result.current.currentTeam?.id).toBe('home');
  access.state = 'member-only';
  rerender();
  expect(db.onSnapshot.mock.results[0].value).toHaveBeenCalled();
  expect(db.onSnapshot).toHaveBeenCalledTimes(3);
  stream.emit([entry('late')]);
  expect(result.current.userTeams).toEqual([]);
  act(() => db.onSnapshot.mock.calls[2][2]({ docs: [], metadata: { fromCache: false } }));
  expect(result.current.currentTeam).toBeNull();
  expect(result.current.loading).toBe(false);
});

it('does not listen to private collections for an anonymous session', () => {
  auth.currentUser = Object.assign({ uid: 'coach' }, { isAnonymous: true });
  const { result } = mount();
  expect(result.current.userTeams).toEqual([]);
  expect(db.onSnapshot).not.toHaveBeenCalled();
});

it('removes a confirmed member projection on disconnect until the server confirms it again', () => {
  access.state = 'member-only';
  const { result } = mount();
  const emit = (docs: ReturnType<typeof entry>[], fromCache: boolean) =>
    act(() => db.onSnapshot.mock.calls[0][2]({ docs, metadata: { fromCache } }));
  const row = entry('projected', { ownerId: 'other' });
  emit([row], false);
  expect(result.current.currentTeam?.id).toBe('projected');
  emit([row], true);
  expect(result.current.userTeams).toEqual([]);
  expect(result.current.currentTeam).toBeNull();
  emit([], false);
  expect(result.current.userTeams).toEqual([]);
});

it('preserves only previously confirmed owner state for a local draft while offline', () => {
  const { result } = mount();
  const stream = listener();
  stream.emit([entry('owned')]);
  stream.emit([entry('wrong')], true);
  stream.members([], true);
  expect(result.current.userTeams.map(t => t.id)).toEqual(['owned']);
  stream.fail();
  expect(result.current.userTeams).toEqual([]);
});
