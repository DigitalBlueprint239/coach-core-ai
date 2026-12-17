import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isContentReviewEnabled, isPlaybookV2Enabled, isPlaybookV4Enabled } from '../flags';
import Dashboard from '../../../components/Dashboard';

vi.mock('../../../components/AuthProvider', () => ({
  useAuth: () => ({
    user: { uid: 'c1', isAnonymous: false, email: 'coach@example.com', displayName: 'Coach' },
    loading: false,
    isAuthenticated: true,
    signOut: vi.fn(),
  }),
}));
const team = vi.hoisted(() => ({ currentTeam: null as null | { id: string; ownerId: string; name: string } }));
vi.mock('../../../contexts/TeamContext', () => ({ useTeam: () => team }));
vi.mock('../../../components/TeamManagement', () => ({ TeamManagement: () => null }));
vi.mock('../../practice-planner/PracticePlanner', () => ({ default: () => null }));
vi.mock('../../../components/SmartPlaybook/SmartPlaybook', () => ({
  default: ({ scope }: { scope: { uid: string; teamId: string } }) => <div data-testid="old-playbook">{scope.uid}/{scope.teamId}</div>,
}));
vi.mock('../v4/PlaybookV4Screen', () => ({ default: () => <div data-testid="playbook-v4" /> }));
vi.mock('../PlaybookScreen', () => ({ default: () => <div data-testid="playbook-v2" /> }));
vi.mock('../review/ContentReview', () => ({
  default: ({ reviewer }: { reviewer: string }) => <div data-testid="content-review">{reviewer}</div>,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  team.currentTeam = null;
});

describe('feature flags', () => {
  it('are off by default', () => {
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V2', undefined);
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V4', undefined);
    expect(isPlaybookV4Enabled()).toBe(false);
    vi.stubEnv('REACT_APP_ENABLE_CONTENT_REVIEW', undefined);
    expect(isPlaybookV2Enabled()).toBe(false);
    expect(isContentReviewEnabled()).toBe(false);
  });

  it("turn on only for the exact string 'true'", () => {
    for (const off of ['1', 'TRUE', 'yes', '']) {
      vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V2', off);
      vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V4', off);
      expect(isPlaybookV4Enabled()).toBe(false);
      vi.stubEnv('REACT_APP_ENABLE_CONTENT_REVIEW', off);
      expect(isPlaybookV2Enabled()).toBe(false);
      expect(isContentReviewEnabled()).toBe(false);
    }
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V2', 'true');
    vi.stubEnv('REACT_APP_ENABLE_CONTENT_REVIEW', 'true');
    expect(isPlaybookV2Enabled()).toBe(true);
    expect(isContentReviewEnabled()).toBe(true);
  });
});

describe("the Dashboard's Smart Playbook tab", () => {
  it('renders the old Smart Playbook when the flag is off', async () => {
    team.currentTeam = { id: 't1', ownerId: 'c1', name: 'Falcons' };
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V4', 'false');
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V2', 'false');
    render(<Dashboard />);
    await userEvent.click(screen.getAllByRole('button', { name: /Smart Playbook/ })[0]);
    expect(await screen.findByTestId('old-playbook')).toBeInTheDocument();
    expect(screen.getByTestId('old-playbook')).toHaveTextContent('c1/t1');
    expect(screen.queryByTestId('playbook-v2')).not.toBeInTheDocument();
  });

  it('renders the new PlaybookScreen when the flag is on', async () => {
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V4', 'false');
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V2', 'true');
    render(<Dashboard />);
    await userEvent.click(screen.getAllByRole('button', { name: /Smart Playbook/ })[0]);
    expect(await screen.findByTestId('playbook-v2')).toBeInTheDocument();
    expect(screen.queryByTestId('old-playbook')).not.toBeInTheDocument();
  });

  it('keeps the old browser library closed without a verified team owner', async () => {
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V2', 'false');
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V4', 'false');
    const tab = render(<Dashboard />);
    await userEvent.click(screen.getByRole('button', { name: 'Smart Playbook' }));
    expect(screen.getByText(/Choose a team you own/)).toBeInTheDocument();
    expect(screen.queryByTestId('old-playbook')).not.toBeInTheDocument();
    team.currentTeam = { id: 't1', ownerId: 'other', name: 'Falcons' };
    tab.rerender(<Dashboard />);
    expect(screen.queryByTestId('old-playbook')).not.toBeInTheDocument();
  });

  it('uses only the v4 path when both editor flags are enabled', async () => {
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V2', 'true');
    vi.stubEnv('REACT_APP_ENABLE_PLAYBOOK_V4', 'true');
    render(<Dashboard />);
    await userEvent.click(screen.getByRole('button', { name: 'Smart Playbook' }));
    expect(await screen.findByTestId('playbook-v4')).toBeInTheDocument();
    expect(screen.queryByTestId('old-playbook')).not.toBeInTheDocument();
    expect(screen.queryByTestId('playbook-v2')).not.toBeInTheDocument();
  });
});

describe('the Content review tab', () => {
  it('is absent when its flag is off', () => {
    vi.stubEnv('REACT_APP_ENABLE_CONTENT_REVIEW', 'false');
    render(<Dashboard />);
    expect(screen.queryByRole('button', { name: /Content review/ })).not.toBeInTheDocument();
  });

  it('opens the review screen with the signed-in name as reviewer when its flag is on', async () => {
    vi.stubEnv('REACT_APP_ENABLE_CONTENT_REVIEW', 'true');
    render(<Dashboard />);
    await userEvent.click(screen.getByRole('button', { name: /Content review/ }));
    expect(await screen.findByTestId('content-review')).toHaveTextContent('Coach');
  });
});
