import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ArrowRight, CircleUserRound, ClipboardList, LayoutDashboard, ListChecks, LogOut, NotebookPen, UsersRound } from 'lucide-react';
import './dashboard.css';
import { focusBelongsToTeam, type PracticePlayFocus } from '../coach-workflow/practiceFocus';
import { useAuth } from './AuthProvider';
import { useTeam } from '../contexts/TeamContext';
import { TeamManagement } from './TeamManagement';
import { LoadingSpinner } from './index';
import PracticePlanner from '../features/practice-planner/PracticePlanner';
import ErrorBoundary from './common/ErrorBoundary';
import { LegacyOfflineDataNotice } from './LegacyOfflineDataNotice';
import { SignInScreen } from './auth/SignInScreen';
import { isContentReviewEnabled, isPlaybookV2Enabled, isPlaybookV4Enabled } from '../features/playbook2/flags';

// The new Smart Playbook (behind REACT_APP_ENABLE_PLAYBOOK_V2) loads only when the flag is on.
const PlaybookScreen = lazy(() => import('../features/playbook2/PlaybookScreen'));
const SmartPlaybook = lazy(() => import('./SmartPlaybook/SmartPlaybook'));
const PlaybookV4Screen = lazy(() => import('../features/playbook2/v4/PlaybookV4Screen'));
// The owner's content review queue (behind REACT_APP_ENABLE_CONTENT_REVIEW; dev and preview builds only).
const ContentReview = lazy(() => import('../features/playbook2/review/ContentReview'));

const Dashboard: React.FC = () => {
  const { user, loading: authLoading, signOut } = useAuth();
  if (authLoading) return <LoadingSpinner text="Loading your coaching dashboard..." />;
  if (!user || user.isAnonymous) return <SignInScreen />;

  return <CoachingWorkspace key={user.uid} user={user} signOut={signOut} />;
};

type CoachingProps = {
  user: NonNullable<ReturnType<typeof useAuth>['user']>;
  signOut: () => Promise<void>;
};

const CoachingWorkspace: React.FC<CoachingProps> = ({ user, signOut }) => {
  const { currentTeam: selectedTeam, loading, error, archivedTeams } = useTeam();
  // A remembered selection is useful only after the current session verifies access.
  const currentTeam = loading || error ? null : selectedTeam;
  const owner = currentTeam?.ownerId === user.uid;
  const ownedTeamId = owner ? currentTeam?.id : undefined;
  const [activeTab, setActiveTab] = useState('overview');
  const volatileDraft = useRef(false);
  const mayLeave = () => !volatileDraft.current || window.confirm('Your latest play edits are only in memory. Leave and lose those edits?');
  const navigate = (id: string) => {
    if (activeTab === id || !mayLeave()) return;
    setPracticeFocus(null);
    setActiveTab(id);
  };
  const [practiceFocus, setPracticeFocus] = useState<PracticePlayFocus | null>(null);
  // A role change can invalidate the pin even when the team ID stays the same.
  useEffect(() => { setPracticeFocus(null); }, [ownedTeamId]);
  const focusForCurrentTeam = focusBelongsToTeam(practiceFocus, ownedTeamId) ? practiceFocus : null;
  const planPractice = (focus: PracticePlayFocus) => {
    if (!ownedTeamId || !focusBelongsToTeam(focus, ownedTeamId)) return;
    setPracticeFocus(focus);
    setActiveTab('practice');
  };

  const tabs = [
    { id: 'overview', name: 'Overview', short: 'Overview', icon: LayoutDashboard },
    { id: 'teams', name: 'Teams', short: 'Teams', icon: UsersRound },
    { id: 'practice', name: 'Practice Plans', short: 'Practice', icon: ClipboardList },
    { id: 'playbook', name: 'Smart Playbook', short: 'Playbook', icon: NotebookPen },
    ...(isContentReviewEnabled() ? [{ id: 'review', name: 'Content review', short: 'Review', icon: ListChecks }] : []),
  ];
  const account = user.email || user.displayName || 'Coach';
  const canRestore = !loading && !error && archivedTeams?.length > 0;
  const shortcuts = [
    ...(owner ? [
      { id: 'playbook', title: 'Open playbook', detail: 'Design a play or review one you saved.', icon: NotebookPen },
      { id: 'practice', title: 'Plan a practice', detail: 'Set a goal, choose a date and organize your first period.', icon: ClipboardList },
    ] : []),
    { id: 'teams', title: currentTeam ? 'Manage teams' : canRestore ? 'Restore a team' : 'Set up a team',
      detail: currentTeam ? 'View team details or switch teams.' : canRestore
        ? 'Open Teams to restore an archived team and its saved work.'
        : 'To create a team, verify your email and ask your program administrator for coach approval.', icon: UsersRound },
  ];
  const needsOwner = activeTab === 'practice' || activeTab === 'playbook';
  const memberOnly = currentTeam && !owner && needsOwner;
  const visibleTab = loading || error || memberOnly ? null : activeTab;

  return (
    <div className="cc-shell">
      <header className="cc-header">
        <div className="cc-width cc-header-row">
          <h1 className="cc-brand">
            <svg viewBox="0 0 36 38" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              <path d="M18 2 33 7v11q0 11-15 18Q3 29 3 18V7Z" />
              <circle cx="12" cy="23" r="2.5" />
              <path d="M12 20v-6h12m-4-4 4 4-4 4" />
            </svg>
            Coach Core AI
          </h1>
          <span className="cc-team" title={currentTeam?.name}>
            {currentTeam?.name ?? (loading ? 'Checking access…' : error ? 'Access unavailable' : 'No team selected')}
          </span>
          <div className="cc-account" title={account}>
            <CircleUserRound aria-hidden="true" size={18} />
            <span className="cc-full-label">Welcome, {account}</span>
            <span className="cc-short-label">{account}</span>
          </div>
          <button type="button" className="cc-sign-out" onClick={() => { if (mayLeave()) void signOut(); }}>
            <LogOut aria-hidden="true" size={16} /> Sign out
          </button>
        </div>
      </header>

      <nav className="cc-nav" aria-label="Coaching workspace">
        <div className="cc-width cc-nav-row">
          {tabs.map(({ id, name, short, icon: Icon }) => (
            <button key={id} type="button" onClick={() => navigate(id)} aria-label={name}
              aria-current={activeTab === id ? 'page' : undefined}>
              <Icon aria-hidden="true" size={18} />
              <span className="cc-full-label">{name}</span>
              <span className="cc-short-label">{short}</span>
            </button>
          ))}
        </div>
      </nav>

      <LegacyOfflineDataNotice />

      <main className="cc-width cc-main" aria-label={tabs.find(tab => tab.id === activeTab)?.name}>
        {loading && <p role="status">Checking team access…</p>}
        {!loading && error && <p role="alert">Could not verify team access. Reconnect and reload.</p>}
        {memberOnly && (
          <section className="cc-overview">
            <p role="alert">Only the team owner can open plays and practice plans. Choose a team you own in Teams.</p>
            <button type="button" className="mt-3 min-h-11 font-semibold text-blue-800 underline" onClick={() => navigate('teams')}>
              Manage teams
            </button>
          </section>
        )}
        {visibleTab === 'overview' && (
          <section className="cc-overview">
            <h2>{currentTeam?.name ?? 'Your coaching workspace'}</h2>
            {currentTeam && !owner && <p>Only the team owner can open plays and practice plans. Select a team you own to continue.</p>}
            <div className="cc-shortcuts">
              {shortcuts.map(({ id, title, detail, icon: Icon }) => (
                <button key={id} type="button" onClick={() => navigate(id)}>
                  <Icon aria-hidden="true" size={24} />
                  <span><strong>{title}</strong>{detail}</span>
                  <ArrowRight aria-hidden="true" size={20} />
                </button>
              ))}
            </div>
          </section>
        )}

        {visibleTab === 'teams' && <TeamManagement />}
        {visibleTab === 'practice' && <PracticePlanner focusPlay={focusForCurrentTeam} onOpenPlaybook={() => navigate('playbook')} />}
        {visibleTab === 'playbook' && (
          <ErrorBoundary key={ownedTeamId}>
            {isPlaybookV4Enabled() ? (
              <Suspense fallback={<LoadingSpinner text="Loading your playbook..." />}>
                <PlaybookV4Screen onPlanPractice={planPractice} volatileDraft={volatileDraft} />
              </Suspense>
            ) : isPlaybookV2Enabled() ? (
              <Suspense fallback={<LoadingSpinner text="Loading your playbook..." />}>
                <PlaybookScreen onPlanPractice={planPractice} />
              </Suspense>
            ) : currentTeam && owner ? (
              <Suspense fallback={<LoadingSpinner text="Loading your playbook..." />}>
                <SmartPlaybook scope={{ uid: user.uid, teamId: currentTeam.id }} />
              </Suspense>
            ) : <p role="status">Choose a team you own in Teams to open its playbook.</p>}
          </ErrorBoundary>
        )}
        {visibleTab === 'review' && isContentReviewEnabled() && (
          <ErrorBoundary>
            <Suspense fallback={<LoadingSpinner text="Loading the review queue..." />}>
              <ContentReview reviewer={user.displayName?.trim() || 'Owner'} />
            </Suspense>
          </ErrorBoundary>
        )}
      </main>
    </div>
  );
};

export default Dashboard;
