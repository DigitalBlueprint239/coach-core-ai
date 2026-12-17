import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import {
  collection,
  doc,
  addDoc,
  getDoc,
  arrayRemove,
  writeBatch,
  type Query,
  query,
  where,
  updateDoc,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore';
import { useAuth } from '../components/AuthProvider';
import { useCoachApproval, type CoachAccess } from './useCoachApproval';
import { db, auth } from '../services/firebase';

// Types
export interface Team {
  id: string;
  name: string;
  code: string;
  ownerId: string;
  memberIds: string[];
  memberDetails?: TeamMember[];
  archived?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface TeamMember {
  id: string;
  email: string;
  role: 'owner' | 'coach' | 'member';
  joinedAt: Date;
}

interface TeamContextType {
  currentTeam: Team | null;
  userTeams: Team[];
  archivedTeams: Team[];
  setTeamArchived: (teamId: string, archived: boolean) => Promise<void>;
  loading: boolean;
  error: string | null;
  createTeam: (name: string) => Promise<string>;
  joinTeam: (code: string) => Promise<void>;
  switchTeam: (teamId: string) => void;
  leaveTeam: (teamId: string) => Promise<void>;
  updateTeamMember: (teamId: string, memberId: string, updates: Partial<TeamMember>) => Promise<void>;
  removeTeamMember: (teamId: string, memberId: string) => Promise<void>;
}

const TeamContext = createContext<TeamContextType | undefined>(undefined);

export const useTeam = () => {
  const context = useContext(TeamContext);
  if (context === undefined) {
    throw new Error('useTeam must be used within a TeamProvider');
  }
  return context;
};

interface TeamProviderProps {
  children: ReactNode;
}

// Unambiguous characters only (no 0/O or 1/I), so codes are easy to read aloud and type.
const TEAM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TEAM_CODE_LENGTH = 8;

/** A random team code from a cryptographic source. */
export function generateTeamCode(): string {
  const bytes = new Uint8Array(TEAM_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  // 256 is a multiple of 32, so taking each byte modulo 32 is unbiased.
  return Array.from(bytes, (b) => TEAM_CODE_ALPHABET[b % TEAM_CODE_ALPHABET.length]).join('');
}

/**
 * Joining someone else's team by code is off: it needs to read and edit a team the user doesn't belong to,
 * which the security rules (correctly) refuse. Sharing a team with assistant coaches returns with its own design.
 */
export const TEAM_JOIN_ENABLED = false;

export class CoachApprovalError extends Error {}

function savedSelection(uid: string): string | null {
  try {
    return localStorage.getItem(`cc:currentTeam:${uid}`);
  } catch {
    return null;
  }
}

export const TeamProvider: React.FC<TeamProviderProps> = ({ children }) => {
  const { user } = useAuth();
  const uid = user && !user.isAnonymous && user.uid === auth.currentUser?.uid ? user.uid : null;
  const access = useCoachApproval(uid);
  return <TeamSession key={uid ? `user:${uid}` : 'signed-out'} uid={uid} access={access}>{children}</TeamSession>;
};

const TeamSession: React.FC<TeamProviderProps & { uid: string | null; access: CoachAccess }> = ({ uid, access, children }) => {
  const [userTeams, setUserTeams] = useState<Team[]>([]);
  const [archivedTeams, setArchivedTeams] = useState<Team[]>([]);
  const [selectedId, setSelectedId] = useState(() => uid ? savedSelection(uid) : null);
  const [loading, setLoading] = useState(!!uid && access !== 'unavailable');
  const [accessError, setAccessError] = useState<string | null>(
    access === 'unavailable' ? 'Could not verify coach access. Reconnect and reload.' : null);
  // Preserve the navigation shell when verification succeeds mid-form. Drop the old
  // permission scope before any child renders, including on loss of approval.
  const [sessionAccess, setSessionAccess] = useState(access);
  if (sessionAccess !== access) {
    setSessionAccess(access);
    setUserTeams([]);
    setArchivedTeams([]);
    setLoading(!!uid && access !== 'unavailable');
    setAccessError(access === 'unavailable' ? 'Could not verify coach access. Reconnect and reload.' : null);
  }
  // A saved preference never supplies team data or access. Membership and owner changes
  // take effect on the same render as the new list, even when the id didn't change.
  const currentTeam = userTeams.find(team => team.id === selectedId) ?? null;

  function requireUser() {
    const user = auth.currentUser;
    if (!user || user.isAnonymous || user.uid !== uid) throw new Error('User must be authenticated');
    return user;
  }

  useEffect(() => {
    if (!uid || loading || accessError || access !== 'owner-eligible') return;
    try {
      const key = `cc:currentTeam:${uid}`;
      if (selectedId) localStorage.setItem(key, selectedId);
      else localStorage.removeItem(key);
    } catch {
      // A storage restriction only prevents remembering the selection on the next visit.
    }
  }, [uid, access, loading, accessError, selectedId]);

  // Create a new team
  const createTeam = async (name: string): Promise<string> => {
    const user = requireUser();

    await user.reload();
    requireUser();
    const { claims } = await user.getIdTokenResult(true);
    requireUser();
    if (claims.email_verified !== true) {
      throw new CoachApprovalError('Verify your email and ask your administrator for coach approval before creating a team.');
    }
    if (claims.coachApproved !== true) {
      throw new CoachApprovalError('Your email is verified. Ask your program administrator for coach approval, then try again.');
    }

    // Security rules don't let a coach search other coaches' teams, so uniqueness isn't checked by query:
    // 8 characters from a 32-character alphabet (about 1 in a trillion per pair) makes a clash negligible.
    const code = generateTeamCode();

    const teamData = {
      name,
      code,
      ownerId: user.uid,
      memberIds: [user.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    const docRef = await addDoc(collection(db, 'teams'), teamData);
    requireUser();
    setSelectedId(docRef.id);
    return docRef.id;
  };

  // No client can search private teams or enroll itself.
  const joinTeam = async () => { throw new Error('Joining by code is unavailable'); };

  // Switch to a different team
  const switchTeam = (teamId: string) => {
    if (userTeams.some(team => team.id === teamId)) setSelectedId(teamId);
  };

  // The server checks the exact removal and the index deletion together. A member
  // must never fetch the full team to perform this operation.
  const leaveTeam = async (teamId: string) => {
    const user = requireUser();
    const team = userTeams.find(t => t.id === teamId);
    if (!team || team.ownerId === user.uid) throw new Error('Only a non-owner member can leave the team.');
    const batch = writeBatch(db);
    batch.update(doc(db, 'teams', teamId), { memberIds: arrayRemove(user.uid) });
    batch.delete(doc(db, 'teamMemberships', user.uid, 'entries', teamId));
    await batch.commit();
  };

  const setTeamArchived = async (teamId: string, archived: boolean) => {
    const user = requireUser();
    const team = (archived ? userTeams : archivedTeams).find(t => t.id === teamId);
    if (!team || team.ownerId !== user.uid) throw new Error('Only the team owner can change archive status.');
    await updateDoc(doc(db, 'teams', teamId), { archived, updatedAt: serverTimestamp() });
  };

  // Update team member
  const updateTeamMember = async (teamId: string, memberId: string, updates: Partial<TeamMember>): Promise<void> => {
    requireUser();
    const teamDoc = await getDoc(doc(db, 'teams', teamId));
    if (!teamDoc.exists()) {
      throw new Error('Team not found');
    }

    const teamData = teamDoc.data() as Team;
    if (teamData.ownerId !== requireUser().uid) throw new Error('Only the owner can update members');
    if (!teamData.memberIds.includes(memberId)) throw new Error('Membership is no longer active');
    const updatedMemberDetails = (teamData.memberDetails ?? []).map(member =>
      member.id === memberId ? { ...member, ...updates } : member
    );

    await updateDoc(doc(db, 'teams', teamId), {
      memberDetails: updatedMemberDetails,
      updatedAt: serverTimestamp()
    });
  };

  // Remove team member
  const removeTeamMember = async (teamId: string, memberId: string): Promise<void> => {
    requireUser();
    const teamDoc = await getDoc(doc(db, 'teams', teamId));
    if (!teamDoc.exists()) {
      throw new Error('Team not found');
    }

    const teamData = teamDoc.data() as Team;
    if (teamData.ownerId !== requireUser().uid) throw new Error('Only the owner can remove members');
    if (teamData.ownerId === memberId) throw new Error('The owner cannot be removed');
    const batch = writeBatch(db);
    batch.update(doc(db, 'teams', teamId), {
      memberIds: arrayRemove(memberId),
      memberDetails: (teamData.memberDetails ?? []).filter(member => member.id !== memberId),
      updatedAt: serverTimestamp()
    });
    batch.delete(doc(db, 'teamMemberships', memberId, 'entries', teamId));
    await batch.commit();
  };

  // Load user's teams
  useEffect(() => {
    if (!uid || access === 'checking' || access === 'unavailable') return;
    let active = true;
    const confirmed = new Map<'owned' | 'member', Map<string, Team>>();
    function fail() {
      if (!active || auth.currentUser?.uid !== uid) return;
      active = false;
      setUserTeams([]);
      setArchivedTeams([]);
      setSelectedId(null);
      setAccessError('Could not verify team access. Reload to try again.');
      setLoading(false);
    }

    const watch = (source: 'owned' | 'member', target: Query) => onSnapshot(
      target, { includeMetadataChanges: true }, snapshot => {
        if (!active || auth.currentUser?.uid !== uid) return;
        if (snapshot.metadata.fromCache) {
          // Never admit a team from cache. Preserve only previously confirmed owner
          // state for the local draft editor during a network interruption. Server
          // operations still require a fresh read and rules approval. Remove member
          // projections on disconnect until the directory confirms them again.
          if (!confirmed.has(source)) {
            setAccessError('Waiting for the server to verify team access. Reconnect if offline.');
            setLoading(false);
          } else if (source === 'member') {
            confirmed.set('member', new Map());
            setUserTeams(teams => teams.filter(team => team.ownerId === uid));
          }
          return;
        }

        const next = new Map<string, Team>();
        for (const entry of snapshot.docs) {
          if (entry.metadata.hasPendingWrites) {
            const previous = confirmed.get(source)?.get(entry.id);
            if (previous) next.set(entry.id, previous);
            continue;
          }
          const row = entry.data();
          if (source === 'owned') {
            if (row.ownerId !== uid || !Array.isArray(row.memberIds) || !row.memberIds.includes(uid)) continue;
            next.set(entry.id, { ...row, id: entry.id } as Team);
          } else if (typeof row.ownerId === 'string' && row.ownerId !== uid && typeof row.name === 'string') {
            // Whitelist the two fields. A projection can never grant owner status.
            next.set(entry.id, { id: entry.id, name: row.name, ownerId: row.ownerId, code: '', memberIds: [uid] });
          }
        }
        confirmed.set(source, next);
        const owned = confirmed.get('owned'), member = confirmed.get('member');
        if (!owned || !member) return;
        const teams = [...owned.values()].filter(t => !t.archived)
          .concat([...member.values()].filter(t => !owned.has(t.id)));
        setArchivedTeams([...owned.values()].filter(t => t.archived));
        setUserTeams(teams);
        setSelectedId(id => teams.some(team => team.id === id) ? id : teams[0]?.id ?? null);
        setAccessError(null);
        setLoading(false);
      }, fail
    );

    if (access === 'member-only') confirmed.set('owned', new Map());
    const stopOwned = access === 'owner-eligible'
      ? watch('owned', query(collection(db, 'teams'), where('ownerId', '==', uid)))
      : undefined;
    const stopMember = watch('member', collection(db, 'teamMemberships', uid, 'entries'));
    return () => {
      active = false;
      stopOwned?.();
      stopMember();
    };
  }, [uid, access]);

  const value: TeamContextType = {
    currentTeam,
    userTeams,
    archivedTeams,
    setTeamArchived,
    loading,
    error: accessError,
    createTeam,
    joinTeam,
    switchTeam,
    leaveTeam,
    updateTeamMember,
    removeTeamMember
  };

  return (
    <TeamContext.Provider value={value}>
      {children}
    </TeamContext.Provider>
  );
};
