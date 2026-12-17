import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Dashboard from '../Dashboard';

const authState = vi.hoisted(() => ({
  user: null as unknown, team: null as unknown, signOut: vi.fn(),
}));
vi.mock('../AuthProvider', () => ({
  useAuth: () => ({
    user: authState.user,
    loading: false,
    isAuthenticated: !!authState.user,
    signInWithGoogle: vi.fn(),
    signInWithEmail: vi.fn(),
    signUpWithEmail: vi.fn(),
    sendPasswordReset: vi.fn(),
    signOut: authState.signOut,
  }),
}));
vi.mock('../../contexts/TeamContext', () => ({ useTeam: () => ({ currentTeam: authState.team }) }));
vi.mock('../TeamManagement', () => ({ TeamManagement: () => null }));
vi.mock('../../features/practice-planner/PracticePlanner', () => ({
  default: ({ focusPlay }: { focusPlay: { revision: number } | null }) => (
    <div>{focusPlay ? `Pinned revision ${focusPlay.revision}` : 'New plan'}</div>
  ),
}));
vi.mock('../../features/playbook2/v4/PlaybookV4Screen', () => ({
  default: ({ onPlanPractice }: { onPlanPractice: (focus: unknown) => void }) => (
    <button type="button" onClick={() => onPlanPractice({
      schemaVersion: 4, playId: 'play1', playName: 'Doubles', revision: 3, teamId: 'team1',
    })}>Plan practice</button>
  ),
}));
vi.mock('../SmartPlaybook/SmartPlaybook', () => ({ default: () => null }));

afterEach(() => {
  authState.team = null;
  vi.unstubAllEnvs();
});

describe('Dashboard sign-in gate', () => {
  it('shows the sign-in screen when nobody is signed in', () => {
    authState.user = null;
    render(<Dashboard />);
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
  });

  it('shows the sign-in screen to a leftover anonymous session, so it can be linked to a real account', () => {
    authState.user = { uid: 'anon1', isAnonymous: true, email: null };
    render(<Dashboard />);
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
    expect(screen.queryByText(/Welcome,/)).not.toBeInTheDocument();
  });

  it('shows the dashboard to a coach with a real account', () => {
    authState.user = { uid: 'c1', isAnonymous: false, email: 'coach@example.com' };
    render(<Dashboard />);
    expect(screen.getByText('Welcome, coach@example.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('offers team setup without invented stats or unsupported tools, and keeps sign-out reachable', async () => {
    authState.user = { uid: 'c1', isAnonymous: false, email: 'coach@example.com' };
    render(<Dashboard />);
    expect(screen.getByRole('navigation', { name: 'Coaching workspace' })).toBeInTheDocument();
    expect(screen.queryByText(/Analytics|AI-powered|Plays Created|Active Teams/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Set up a team/ }));
    expect(screen.getByRole('button', { name: 'Teams' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(authState.signOut).toHaveBeenCalledTimes(1);
  });

  it('offers play and practice shortcuts only for an owned team and clears a pinned play on team change', async () => {
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V4', 'true');
    authState.user = { uid: 'c1', isAnonymous: false, email: 'coach@example.com' };
    authState.team = { id: 'team1', name: 'Falcons', ownerId: 'other' };
    const { rerender } = render(<Dashboard />);
    expect(screen.queryByRole('button', { name: /Open playbook|Plan a practice/ })).not.toBeInTheDocument();
    authState.team = { id: 'team1', name: 'Falcons', ownerId: 'c1' };
    rerender(<Dashboard />);
    await userEvent.click(screen.getByRole('button', { name: /Open playbook/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Plan practice' }));
    expect(screen.getByRole('button', { name: 'Practice Plans' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Pinned revision 3')).toBeInTheDocument();
    authState.team = { id: 'team2', name: 'Hawks', ownerId: 'c1' };
    rerender(<Dashboard />);
    expect(screen.getByText('New plan')).toBeInTheDocument();
  });
});
