import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deletePlay, deletePracticePlan, updatePlay, updatePracticePlan, subscribeToPlays } from '../firestore';

const f = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'owner', isAnonymous: false } },
  tx: { get: vi.fn(), update: vi.fn(), delete: vi.fn() },
  watch: vi.fn(),
}));
vi.mock('../../firebase', () => ({ db: {}, auth: f.auth }));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, cb: (user: unknown) => void) => cb(f.auth.currentUser),
}));
vi.mock('firebase/firestore', () => ({
  runTransaction: (_db: unknown, fn: (transaction: typeof f.tx) => Promise<void>) => fn(f.tx),
  doc: (_db: unknown, kind: string, id: string) => kind + '/' + id,
  onSnapshot: f.watch, query: vi.fn(), where: vi.fn(), orderBy: vi.fn(), collection: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  f.auth.currentUser = { uid: 'owner', isAnonymous: false };
  f.tx.get.mockResolvedValue({ data: () => ({ teamId: 'a', createdBy: 'owner' }) });
});
describe('one coach with two teams', () => {
  it('rejects edits and removals aimed at another team even for its owner', async () => {
    await expect(updatePlay('b', 'one', { name: 'test' })).rejects.toThrow(/selected team/);
    await expect(deletePlay('b', 'one')).rejects.toThrow(/selected team/);
    await expect(updatePracticePlan('b', 'two', { name: 'test' })).rejects.toThrow(/selected team/);
    await expect(deletePracticePlan('b', 'two')).rejects.toThrow(/selected team/);
    expect(f.tx.update).not.toHaveBeenCalled();
    expect(f.tx.delete).not.toHaveBeenCalled();
  });
  it('keeps identifiers, pin and timestamps out of arbitrary patch data', async () => {
    await updatePracticePlan('a', 'one', { teamId: 'b', createdBy: 'other', id: 'x', name: 'Valid',
      focusPlay: { playId: 'other', playName: 'Changed', schemaVersion: 4, revision: 4 } });
    expect(f.tx.update).toHaveBeenCalledWith('practicePlans/one', { name: 'Valid', updatedAt: expect.any(Date) });
    await deletePracticePlan('a', 'one');
    expect(f.tx.delete).toHaveBeenCalledWith('practicePlans/one');
  });
  it('does not delete versioned plays from the legacy editor', async () => {
    f.tx.get.mockResolvedValueOnce({ data: () => ({ teamId: 'a', createdBy: 'owner', schemaVersion: 4 }) });
    await expect(deletePlay('a', 'one')).rejects.toThrow(/selected team/);
    await expect(deletePlay('a', 'one/revisions/1')).rejects.toThrow(/Invalid/);
    expect(f.tx.delete).not.toHaveBeenCalled();
  });
  it('checks identity after transaction reads', async () => {
    f.tx.get.mockImplementationOnce(async () => {
      f.auth.currentUser = { uid: 'next', isAnonymous: false };
      return { data: () => ({ teamId: 'a', createdBy: 'owner' }) };
    });
    await expect(deletePlay('a', 'one')).rejects.toThrow(/account changed/);
    expect(f.tx.delete).not.toHaveBeenCalled();
  });
  it('rejects stale rows and honors the real document ID on subscription', () => {
    const stop = vi.fn(), send = vi.fn(), unavailable = vi.fn();
    f.watch.mockReturnValue(stop);
    const cancel = subscribeToPlays('a', send, unavailable);
    const next = f.watch.mock.calls[0][2];
    const row = (teamId: string, pending = false) => ({ id: 'real', data: () => ({ id: 'fake', teamId }),
      metadata: { hasPendingWrites: pending } });
    const docs = [row('a'), row('b'), row('a', true)];
    next({ docs, metadata: { fromCache: true } });
    expect(unavailable).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    next({ docs, metadata: { fromCache: false } });
    expect(send).toHaveBeenCalledWith([{ id: 'real', teamId: 'a' }]);
    cancel();
    next({ docs, metadata: { fromCache: false } });
    expect(send).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalled();
  });
});
