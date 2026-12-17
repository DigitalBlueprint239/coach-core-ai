// Exercise the real planner, hook, Firestore service, revision reader and play card. Only the
// Firebase transport and account/team providers are simulated. This is not a rules test.
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlayDocV4 } from '../../../football-core';
import { SPREAD_FORMATIONS } from '../../../football-core/content/formations.spread';
import PracticePlanner from '../PracticePlanner';

const env = vi.hoisted(() => ({
  team: { id: 't1', name: 'Hawks', ownerId: 'coach1' },
  records: new Map<string, Record<string, unknown>>(),
  reads: [] as string[],
  writes: [] as string[],
  deny: false,
  cache: false,
  notify: () => {},
  fail: () => {},
}));

vi.mock('../../../components/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'coach1' } }) }));
vi.mock('../../../contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: env.team }) }));
vi.mock('../../../ai-brain/AIContext', () => ({ useAI: () => ({}) }));
vi.mock('../../../firebase', () => ({ auth: { currentUser: { uid: 'coach1', isAnonymous: false } }, db: {} }));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, callback: (u: object) => void) => callback({ uid: 'coach1' }),
}));
vi.mock('firebase/firestore', () => {
  type Ref = { path: string; id: string };
  const read = async (ref: Ref) => {
    env.reads.push(ref.path);
    if (env.deny) throw Object.assign(new Error('unavailable'), { code: 'permission-denied' });
    const data = structuredClone(env.records.get(ref.path));
    return { exists: () => data !== undefined, data: () => data };
  };
  return {
    collection: (_db: unknown, path: string) => ({ path }),
    doc: (root: { path: string }, ...parts: string[]) => {
      const path = parts.length ? parts.join('/') : `${root.path}/plan1`;
      return { path, id: path.split('/').at(-1) };
    },
    where: (_field: string, _op: string, teamId: string) => teamId,
    orderBy: vi.fn(),
    query: (_collection: unknown, teamId: string) => teamId,
    getDocFromServer: read,
    onSnapshot: (teamId: string, _options: object, next: (snap: object) => void, error: (reason: object) => void) => {
      env.fail = () => error({ code: 'permission-denied' });
      env.notify = () => next({
        metadata: { fromCache: env.cache },
        docs: [...env.records].filter(([path, value]) => path.startsWith('practicePlans/') && value.teamId === teamId)
          .map(([path, data]) => ({ id: path.split('/')[1], data: () => structuredClone(data), metadata: { hasPendingWrites: false } })),
      });
      env.notify();
      return vi.fn();
    },
    runTransaction: async (_db: unknown, callback: (tx: object) => Promise<void>) => {
      const staged = new Map<string, Record<string, unknown>>();
      await callback({ get: read, set: (ref: Ref, data: Record<string, unknown>) => staged.set(ref.path, structuredClone(data)) });
      for (const [path, data] of staged) {
        env.writes.push(path);
        env.records.set(path, data);
      }
      env.notify();
    },
  };
});

const focus = { teamId: 't1', playId: 'run', playName: 'Inside Zone', schemaVersion: 4 as const, revision: 3 };
const revisionPath = 'plays/run/revisions/3';
const newerPath = 'plays/run/revisions/4';
const planPath = 'practicePlans/plan1';
const storedLink = { playId: 'run', playName: 'Inside Zone', schemaVersion: 4, revision: 3 };
const storedPlan = { teamId: 't1', name: 'Wednesday', goals: [], periods: [], focusPlay: storedLink };

beforeEach(() => {
  env.team = { id: 't1', name: 'Hawks', ownerId: 'coach1' };
  env.records.clear();
  env.reads.length = 0;
  env.writes.length = 0;
  env.deny = false;
  env.cache = false;
  const play = { ...createPlayDocV4('t1', SPREAD_FORMATIONS[0], 'Inside Zone'), revision: 3, notes: 'Original teaching point' };
  play.assignments.push({ kind: 'block', rule: 'combo', playerId: play.players[0].id });
  env.records.set(revisionPath, { playId: 'run', revision: 3, teamId: 't1', play });
  env.records.set('plays/run', { ...play, revision: 4, notes: 'Do not substitute the new edition' });
  vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V4', 'true');
  vi.stubEnv('REACT_APP_AI_ENABLED', 'false');
});
afterEach(() => vi.unstubAllEnvs());

const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));

async function openSavedPin() {
  env.records.set(planPath, storedPlan);
  const newer = { ...env.records.get('plays/run')!, name: 'Inside Zone revised', assignments: [] };
  env.records.set('plays/run', { ...newer, updatedAt: new Date() });
  // The SDK does not promise identical map key order for separate snapshots.
  const play = Object.fromEntries(Object.entries(newer).reverse());
  env.records.set(newerPath, { playId: 'run', revision: 4, teamId: 't1', play });
  render(<PracticePlanner />);
  await click('Open saved plan Wednesday');
  return screen.findByRole('region', { name: 'Pinned play revision 3' });
}

describe('Practice links to saved revisions', () => {
  it('fits long labels and limits notes while saving the exact 120-character play reference', async () => {
    const playName = 'Z'.repeat(88) + '🏈' + 'X'.repeat(30);
    expect(playName).toHaveLength(120);
    const record = env.records.get(revisionPath)!;
    env.records.set(revisionPath, { ...record, play: { ...(record.play as object), name: playName } });
    render(<PracticePlanner focusPlay={{ ...focus, playName }} />);
    expect(screen.getByLabelText('Practice name')).toHaveValue('Practice: ' + 'Z'.repeat(88) + '…');
    expect(screen.getByLabelText('First practice period')).toHaveValue('Rehearse ' + 'Z'.repeat(88) + '🏈…');
    await click('Game Prep');
    const notes = screen.getByLabelText('Coaching notes');
    expect(notes).toHaveAttribute('maxlength', '10000');
    fireEvent.change(notes, { target: { value: 'x'.repeat(10_001) } });
    expect(screen.getByRole('button', { name: 'Save practice plan' })).toBeDisabled();
    expect(env.writes).toEqual([]);
    fireEvent.change(notes, { target: { value: 'x'.repeat(10_000) } });
    await click('Save practice plan');
    expect(await screen.findByText('Plan saved to Hawks with revision 3.')).toBeInTheDocument();
    expect(env.records.get(planPath)?.focusPlay).toEqual({ ...storedLink, playName });
    expect(env.records.get(planPath)?.notes).toHaveLength(10_000);
  });

  it('verifies and stores the reference only, then reopens the original card without writing or reading the latest play', async () => {
    const planner = render(<PracticePlanner focusPlay={focus} />);
    expect(screen.getByLabelText('First practice period')).toHaveValue('Rehearse Inside Zone');
    await click('Game Prep');
    await click('Save practice plan');
    expect(await screen.findByText('Plan saved to Hawks with revision 3.')).toBeInTheDocument();
    expect(env.records.get(planPath)?.focusPlay).toEqual(storedLink);
    expect(JSON.stringify(env.records.get(planPath))).not.toContain('Original teaching point');
    planner.unmount();
    render(<PracticePlanner />);
    await click('Open saved plan Practice: Inside Zone');
    const card = await screen.findByRole('region', { name: 'Pinned play revision 3' });
    expect(card).toHaveTextContent('Original teaching point');
    expect(card).toHaveTextContent('Block: combo');
    expect(within(card).queryAllByRole('button')).toHaveLength(0);
    expect(env.reads).toEqual([revisionPath, revisionPath]);
    expect(env.writes).toEqual([planPath]);
  });

  it('retains form inputs when the revision expires before save, then permits a deliberate retry', async () => {
    const copy = env.records.get(revisionPath)!;
    env.records.delete(revisionPath);
    render(<PracticePlanner focusPlay={focus} />);
    await click('Game Prep');
    await userEvent.type(screen.getByLabelText('Coaching notes'), 'Rehearse the exchange');
    await click('Save practice plan');
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer available');
    expect(screen.getByLabelText('Coaching notes')).toHaveValue('Rehearse the exchange');
    expect(env.writes).toEqual([]);
    env.records.set(revisionPath, copy);
    await click('Save practice plan');
    expect(await screen.findByText('Plan saved to Hawks with revision 3.')).toBeInTheDocument();
    expect(env.writes).toEqual([planPath]);
  });

  it('reports a denied or pruned pin and retries only that revision', async () => {
    env.records.set(planPath, storedPlan);
    env.deny = true;
    render(<PracticePlanner />);
    await click('Open saved plan Wednesday');
    expect(await screen.findByRole('alert')).toHaveTextContent('Access could not be verified');
    env.deny = false;
    env.records.delete(revisionPath);
    await click('Retry revision 3');
    expect(await screen.findByRole('alert')).toHaveTextContent('expired');
    expect(screen.queryByText('Do not substitute the new edition')).not.toBeInTheDocument();
    expect(env.reads).toEqual([revisionPath, revisionPath]);
    expect(env.writes).toEqual([]);
  });

  it('rehearses the pin without fetching a newer revision and compares only on explicit request', async () => {
    const card = await openSavedPin();
    expect(within(card).queryAllByRole('button')).toHaveLength(0);
    await click('Rehearse practice play');
    let dialog = within(await screen.findByRole('dialog', { name: 'Play rehearsal' }));
    expect(dialog.getByRole('heading', { name: 'Inside Zone' })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /Playbook · Rev/ })).toBeNull();
    await click('Close rehearsal');
    expect(env.reads).toEqual([revisionPath]);

    await click('Compare with playbook');
    dialog = within(await screen.findByRole('dialog', { name: 'Play rehearsal' }));
    expect(dialog.getByRole('button', { name: 'Practice · Rev 3' })).toHaveAttribute('aria-pressed', 'true');
    expect(dialog.getByText('1 position changed')).toBeInTheDocument();
    await click('Playbook · Rev 4');
    expect(dialog.getByRole('heading', { name: 'Inside Zone revised' })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /save|publish|replace/i })).toBeNull();
    await click('Practice · Rev 3');
    expect(dialog.getByRole('heading', { name: 'Inside Zone' })).toBeInTheDocument();
    await click('Close rehearsal');
    expect(card).toHaveTextContent('Original teaching point');
    expect(card).not.toHaveTextContent('Inside Zone revised');
    expect(env.reads).toEqual([revisionPath, 'plays/run', revisionPath, newerPath]);
    expect(env.records.get(planPath)?.focusPlay).toEqual(storedLink);
    expect(env.writes).toEqual([]);
  });

  it('reports an already current pin only after rechecking the stored revision', async () => {
    await openSavedPin();
    env.records.set('plays/run', env.records.get(revisionPath)!.play as Record<string, unknown>);
    await click('Compare with playbook');
    expect(await screen.findByText(/playbook is still on revision 3/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(env.reads).toEqual([revisionPath, 'plays/run', revisionPath]);
    expect(env.writes).toEqual([]);
  });

  it.each([
    ['access is denied', () => { env.deny = true; }],
    ['the play was deleted', () => { env.records.delete('plays/run'); }],
    ['the original was pruned', () => { env.records.delete(revisionPath); }],
    ['the latest revision is missing', () => { env.records.delete(newerPath); }],
    ['the play changed teams', () => { env.records.get('plays/run')!.teamId = 'other'; }],
    ['the new revision belongs to another play', () => { env.records.get(newerPath)!.playId = 'other'; }],
    ['the recorded number is wrong', () => { env.records.get(newerPath)!.revision = 5; }],
    ['the original changed in place', () => { Object.assign(env.records.get(revisionPath)!.play as object, { notes: 'Altered' }); }],
    ['the new history differs from the master', () => { env.records.get('plays/run')!.name = 'Altered'; }],
  ] as const)('keeps the link unchanged and rejects comparison when %s', async (_, change) => {
    const card = await openSavedPin();
    change();
    await click('Compare with playbook');
    expect(await screen.findByText(/Couldn’t compare revisions/)).toHaveTextContent('practice link is unchanged');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(card).toHaveTextContent('Original teaching point');
    expect(screen.queryByText('Inside Zone revised')).not.toBeInTheDocument();
    expect(env.records.get(planPath)?.focusPlay).toEqual(storedLink);
    expect(env.writes).toEqual([]);
  });

  it('clears the open card when access fails and does not show a cached plan as confirmed', async () => {
    env.cache = true;
    env.records.set(planPath, storedPlan);
    render(<PracticePlanner />);
    expect(screen.getByRole('alert')).toHaveTextContent('Waiting for the server');
    expect(screen.queryByText(/Wednesday/)).not.toBeInTheDocument();
    env.cache = false;
    await click('Retry saved plans');
    await click('Open saved plan Wednesday');
    expect(await screen.findByText('Original teaching point')).toBeInTheDocument();
    act(() => env.fail());
    expect(screen.getByRole('alert')).toHaveTextContent('owner access');
    expect(screen.queryByText('Original teaching point')).not.toBeInTheDocument();
    expect(screen.queryByText(/Wednesday/)).not.toBeInTheDocument();
  });

  it('rejects invalid, foreign, disabled and non-owner links without a play read', () => {
    const view = render(<PracticePlanner focusPlay={{ ...focus, teamId: 't2' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('unavailable');
    view.rerender(<PracticePlanner focusPlay={{ ...focus, revision: -1 }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('unavailable');
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V4', 'false');
    view.rerender(<PracticePlanner focusPlay={focus} />);
    expect(screen.getByRole('alert')).toHaveTextContent('unavailable');
    env.team.ownerId = 'other';
    view.rerender(<PracticePlanner focusPlay={focus} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Only the team owner');
    expect(screen.queryByText(/Inside Zone/)).not.toBeInTheDocument();
    expect(env.reads).toEqual([]);
    expect(env.writes).toEqual([]);
  });
});
