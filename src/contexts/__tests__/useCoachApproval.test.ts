import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useCoachApproval } from '../useCoachApproval';

type Session = { uid: string; isAnonymous?: boolean; getIdTokenResult: ReturnType<typeof vi.fn> };
const state = vi.hoisted(() => ({
  auth: { currentUser: null as Session | null },
  send: null as unknown as (user: Session | null) => void,
  stop: vi.fn(),
}));
vi.mock('../../services/firebase', () => ({ auth: state.auth }));
vi.mock('firebase/auth', () => ({
  onIdTokenChanged: (_auth: unknown, cb: typeof state.send) => {
    state.send = cb;
    return state.stop;
  },
}));

const approved = { claims: { email_verified: true, coachApproved: true } };
beforeEach(() => {
  vi.clearAllMocks();
  state.auth.currentUser = { uid: 'owner', getIdTokenResult: vi.fn() };
});

it('keeps the newest token decision when an older approved token resolves late', async () => {
  const owner = state.auth.currentUser!;
  let finish!: (value: typeof approved) => void;
  owner.getIdTokenResult.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ claims: { email_verified: true, coachApproved: false } });
  const { result } = renderHook(() => useCoachApproval('owner'));
  act(() => state.send(owner));
  expect(result.current).toBe('checking');
  await act(async () => state.send(owner));
  expect(result.current).toBe('member-only');
  await act(async () => finish(approved));
  expect(result.current).toBe('member-only');
});

it('discards approval on identity changes and requires a fresh verified token', async () => {
  const owner = state.auth.currentUser!;
  owner.getIdTokenResult.mockResolvedValueOnce(approved);
  const { result, rerender, unmount } = renderHook((uid: string) => useCoachApproval(uid), { initialProps: 'owner' });
  await act(async () => state.send(owner));
  expect(result.current).toBe('owner-eligible');
  const next = { uid: 'next', getIdTokenResult: vi.fn().mockRejectedValueOnce(new Error('offline')) };
  state.auth.currentUser = next;
  rerender('next');
  expect(result.current).toBe('checking');
  await act(async () => state.send(next));
  expect(result.current).toBe('unavailable');
  unmount();
  expect(state.stop).toHaveBeenCalledTimes(2);
});
