import React, { useEffect, useRef, useState } from 'react';
import { CoachApprovalError, TEAM_JOIN_ENABLED, useTeam } from '../contexts/TeamContext';
import { sendEmailVerification } from 'firebase/auth';
import { Archive, ArchiveRestore, LogOut, ShieldCheck, UsersRound } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { useToast } from './ToastManager';

// Moves focus into a dialog's first field when it opens (the WAI-ARIA dialog pattern). Replaces autoFocus,
// which only fires on first mount and is flagged by jsx-a11y.
function useFocusOnOpen(isOpen: boolean) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (isOpen) ref.current?.focus();
  }, [isOpen]);
  return ref;
}

export const TeamSelector: React.FC = () => {
  const { currentTeam, userTeams, switchTeam, loading } = useTeam();
  const [showDropdown, setShowDropdown] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);

  if (loading) {
    return (
      <div className="flex items-center space-x-2 text-sm text-gray-600">
        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
        <span>Loading teams...</span>
      </div>
    );
  }

  if (userTeams.length === 0) {
    return (
      <div className="flex items-center space-x-2">
        <div className="text-sm text-gray-500 bg-gray-100 px-3 py-1 rounded-md">
          No teams available
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="flex items-center space-x-2">
        <div className="flex items-center space-x-2 bg-white border border-gray-300 rounded-lg px-3 py-2 shadow-sm hover:border-gray-400 transition-colors">
          <div className="w-2 h-2 bg-green-500 rounded-full"></div>
          <span className="text-sm font-medium text-gray-900">
            {currentTeam?.name || 'Select Team'}
          </span>
          <button
            onClick={() => setShowDropdown(!showDropdown)}
            className="ml-2 text-gray-400 hover:text-gray-600 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
      </div>

      {showDropdown && (
        <div className="absolute right-0 mt-2 w-72 bg-white border border-gray-200 rounded-lg shadow-lg z-50">
          <div className="p-2">
            <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2 px-2">
              Your Teams
            </div>
            {userTeams.map((team) => (
              <button
                key={team.id}
                onClick={() => {
                  switchTeam(team.id);
                  setShowDropdown(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${
                  currentTeam?.id === team.id
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'hover:bg-gray-50 text-gray-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium">{team.name}</span>
                  {currentTeam?.id === team.id && (
                    <svg className="w-4 h-4 text-blue-600" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                    </svg>
                  )}
                </div>
                <div className="text-xs text-gray-500 mt-1">
                  {team.code ? 'Team owner' : 'Member'}
                </div>
              </button>
            ))}

            <div className="border-t border-gray-200 mt-2 pt-2">
              <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2 px-2">
                Quick Actions
              </div>
              <button
                onClick={() => {
                  setShowCreateModal(true);
                  setShowDropdown(false);
                }}
                className="w-full text-left px-3 py-2 rounded-md text-sm text-blue-600 hover:bg-blue-50 transition-colors"
              >
                <div className="flex items-center space-x-2">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                  </svg>
                  <span>Create New Team</span>
                </div>
              </button>
              {TEAM_JOIN_ENABLED && (
              <button
                onClick={() => {
                  setShowJoinModal(true);
                  setShowDropdown(false);
                }}
                className="w-full text-left px-3 py-2 rounded-md text-sm text-green-600 hover:bg-green-50 transition-colors"
              >
                <div className="flex items-center space-x-2">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                  </svg>
                  <span>Join Team</span>
                </div>
              </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <CreateTeamModal isOpen={showCreateModal} onClose={() => setShowCreateModal(false)} />
      <JoinTeamModal isOpen={showJoinModal} onClose={() => setShowJoinModal(false)} />

      {/* Click outside to close dropdown */}
      {showDropdown && (
        <div
          role="presentation"
          aria-hidden="true"
          className="fixed inset-0 z-40"
          onClick={() => setShowDropdown(false)}
        />
      )}
    </div>
  );
};

export const CreateTeamModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose
}) => {
  const [teamName, setTeamName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const { createTeam } = useTeam();
  const { user } = useAuth();
  const [notice, setNotice] = useState('');
  const [mail, setMail] = useState<'ready' | 'sending' | 'sent'>('ready');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const modal = dialog.current;
    if (!isOpen || !modal) return;
    modal.showModal();
    return () => modal.close();
  }, [isOpen]);
  const verify = async () => {
    if (!user || mail !== 'ready') return;
    setMail('sending');
    try {
      await sendEmailVerification(user);
      setMail('sent');
    } catch {
      setNotice('Verification email unavailable. Wait a moment and try again.');
      setMail('ready');
    }
  };
  const { showToast } = useToast();
  const inputRef = useFocusOnOpen(isOpen);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) return;

    setNotice('');
    setIsCreating(true);
    try {
      await createTeam(teamName.trim());
      showToast('Team created successfully!', 'success');
      setTeamName('');
      onClose();
    } catch (error) {
      setNotice(error instanceof CoachApprovalError
        ? error.message : 'Unable to confirm team creation. Check your connection and coach approval.');
    } finally {
      setIsCreating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="create-team-title"
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl bg-white p-0 shadow-2xl backdrop:bg-slate-950/55">
      <div>
        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 id="create-team-title" className="text-xl font-semibold text-gray-900">Create New Team</h2>
            <button
              onClick={onClose}
              aria-label="Close team setup"
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="mb-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
            <strong className="flex items-center gap-2 text-slate-900"><ShieldCheck size={17} />Coach approval required</strong>
            {notice ? <p className="mt-2 font-semibold text-red-800" role="alert">{notice}</p> :
              <p className="mt-1">Only verified accounts approved by your program administrator can create teams.</p>}
            {user && !user.emailVerified && (
              <button type="button" className="mt-2 font-semibold text-blue-800 underline" onClick={verify} disabled={mail !== 'ready'}>
                {mail === 'sent' ? 'Verification email sent' : mail === 'sending' ? 'Sending…' : 'Send verification email'}
              </button>
            )}
          </div>
          <form onSubmit={handleSubmit}>
            <div className="mb-6">
              <label htmlFor="team-name" className="block text-sm font-medium text-gray-700 mb-2">
                Team Name
              </label>
              <input
                type="text"
                id="team-name"
                maxLength={120}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                placeholder="Enter your team name"
                required
                ref={inputRef}
              />
            </div>

            <div className="flex justify-end space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-gray-500 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreating || !teamName.trim()}
                className="px-6 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isCreating ? (
                  <div className="flex items-center space-x-2">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    <span>Creating...</span>
                  </div>
                ) : (
                  'Create Team'
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </dialog>
  );
};

export const JoinTeamModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose
}) => {
  const [teamCode, setTeamCode] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const { joinTeam } = useTeam();
  const { showToast } = useToast();
  const inputRef = useFocusOnOpen(isOpen);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamCode.trim()) return;

    setIsJoining(true);
    try {
      await joinTeam(teamCode.trim().toUpperCase());
      showToast('Successfully joined team!', 'success');
      setTeamCode('');
      onClose();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to join team', 'error');
    } finally {
      setIsJoining(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md transform transition-all duration-200 ease-out">
        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-gray-900">Join Team</h2>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="mb-6">
              <label htmlFor="team-code" className="block text-sm font-medium text-gray-700 mb-2">
                Team Code
              </label>
              <input
                type="text"
                id="team-code"
                value={teamCode}
                onChange={(e) => setTeamCode(e.target.value.toUpperCase())}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-green-500 text-center text-xl font-mono tracking-widest transition-colors"
                placeholder="ABC123"
                maxLength={6}
                required
                ref={inputRef}
              />
              <p className="text-xs text-gray-500 mt-2 text-center">
                Enter the 6-character team code provided by your coach
              </p>
            </div>

            <div className="flex justify-end space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-gray-500 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isJoining || !teamCode.trim()}
                className="px-6 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isJoining ? (
                  <div className="flex items-center space-x-2">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    <span>Joining...</span>
                  </div>
                ) : (
                  'Join Team'
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export const TeamManagement: React.FC = () => {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const { user } = useAuth();
  const { currentTeam, userTeams, archivedTeams, leaveTeam, switchTeam, setTeamArchived } = useTeam();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  const apply = async (id: string, action: 'leave' | 'archive' | 'restore') => {
    setBusy(true);
    try {
      if (action === 'leave') await leaveTeam(id);
      else await setTeamArchived(id, action === 'archive');
      showToast(action === 'leave' ? 'You left the team.' : action === 'archive' ? 'Team archived.' : 'Team restored.', 'success');
    } catch {
      showToast('Team access could not be updated. Reconnect and check your permissions.', 'error');
    } finally {
      setConfirmation(null);
      setBusy(false);
    }
  };
  const owner = !!currentTeam && currentTeam.ownerId === user?.uid;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="team-heading">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 id="team-heading" className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <UsersRound size={22} /> Team Management
        </h2>
        <button type="button" onClick={() => setShowCreateModal(true)}
          className="rounded-lg bg-[#123b6d] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900">
          Create Team
        </button>
      </div>
      {currentTeam ? (
        <div className="rounded-lg border border-blue-100 bg-slate-50 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Current team</p>
          <h3 className="mt-1 break-words text-lg font-bold">{currentTeam.name}</h3>
          <p className="mt-1 text-sm text-slate-600">{owner
            ? 'Owner · ' + currentTeam.memberIds.length + (currentTeam.memberIds.length === 1 ? ' member' : ' members')
            : 'Member · Only the owner can access the playbook and practice plans.'}</p>
          {confirmation === currentTeam.id ? (
            <div className="mt-4 rounded-lg border border-amber-200 bg-white p-3" role="group" aria-label="Confirm team change">
              <p className="text-sm">{owner
                ? 'Archive this team? Plays, practice plans and files will be locked until you restore the team. Saved browser drafts stay on this device.'
                : 'Leave this team? An administrator will need to restore your membership if you want to return.'}</p>
              <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold">
                <button type="button" disabled={busy} onClick={() => setConfirmation(null)}>Cancel</button>
                <button type="button" className="text-red-800" disabled={busy}
                  onClick={() => apply(currentTeam.id, owner ? 'archive' : 'leave')}>
                  {busy ? 'Saving…' : owner ? 'Confirm archive' : 'Confirm leave'}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" disabled={busy} onClick={() => setConfirmation(currentTeam.id)}
              className="mt-3 flex items-center gap-2 py-2 text-sm font-semibold text-red-800">
              {owner ? <><Archive size={16} /> Archive team</> : <><LogOut size={16} /> Leave Team</>}
            </button>
          )}
        </div>
      ) : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No active team. Create a team or ask your program administrator about access.</p>}
      {userTeams.filter(t => t.id !== currentTeam?.id).map(t => (
        <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 py-4">
          <span className="break-words font-semibold">{t.name}</span>
          <button type="button" disabled={busy} aria-label={'Switch to ' + t.name}
            className="py-2 text-sm font-semibold text-blue-800"
            onClick={() => { setConfirmation(null); switchTeam(t.id); }}>Switch to</button>
        </div>
      ))}
      {archivedTeams.length > 0 && <h3 className="mt-6 font-bold">Archived teams</h3>}
      {archivedTeams.map(t => (
        <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 py-3">
          <span className="break-words">{t.name}</span>
          <button type="button" disabled={busy} aria-label={'Restore ' + t.name}
            className="flex items-center gap-2 py-2 text-sm font-semibold text-blue-800" onClick={() => apply(t.id, 'restore')}>
            <ArchiveRestore size={16} /> Restore
          </button>
        </div>
      ))}
      {showCreateModal && <CreateTeamModal isOpen onClose={() => setShowCreateModal(false)} />}
    </section>
  );
};
