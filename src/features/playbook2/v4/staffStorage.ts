import { createContext, useContext, useSyncExternalStore } from 'react';
import { JURISDICTIONS } from '../../../football-core/jurisdiction';

// Use a separate space for the synthetic demo and for each signed-in coach.
// No play, roster, athlete, student response or authentication credential belongs here.
export const StaffAccount = createContext<string | null>(null);
const eventName = 'coachcore:staff-change';
const prefix = (account: string | null, teamId: string) =>
  'cc.staff.v2.' + JSON.stringify([account, teamId]) + '.';
export const bookKey = (account: string | null, teamId: string, jurisdictionId: string) =>
  prefix(account, teamId) + 'book.' + jurisdictionId;
export const lessonLanguageKey = (account: string | null, teamId: string) =>
  prefix(account, teamId) + 'lesson-language';
export const defaultKey = (account: string | null, teamId: string) => prefix(account, teamId) + 'default';
const legacyKey = (teamId: string, jurisdictionId: string) => 'cc.staff.v1.' + JSON.stringify([teamId, jurisdictionId]);

export function subscribeStaff(notify: () => void) {
  window.addEventListener(eventName, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(eventName, notify);
    window.removeEventListener('storage', notify);
  };
}
export function readStored(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
export function writeStored(key: string, data: string | null) {
  try {
    if (data === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, data);
    if (readStored(key) !== data) return false;
    window.dispatchEvent(new Event(eventName));
    return true;
  } catch { return false; }
}

// A v1 notebook has no account identifier. Only the synthetic workspace may
// offer it for explicit adoption. Do not silently trust it in a signed-in team.
export function legacyDemoBook(teamId: string, id: string): string | null {
  if (teamId !== 'local-example') return null;
  try { return sessionStorage.getItem(legacyKey(teamId, id)); } catch { return null; }
}
export function clearDemoStaff() {
  const team = 'local-example';
  const root = prefix(null, team);
  try {
    const keys = Object.keys(localStorage).filter(key => key.startsWith(root));
    for (const key of keys) localStorage.removeItem(key);
    for (const id of Object.keys(JURISDICTIONS)) sessionStorage.removeItem(legacyKey(team, id));
    return true;
  } catch { return false; }
  finally { window.dispatchEvent(new Event(eventName)); }
}

export function useTeamProfile(teamId: string) {
  const account = useContext(StaffAccount);
  const key = defaultKey(account, teamId);
  const current = useSyncExternalStore(subscribeStaff, () => readStored(key), () => null);
  const valid = (id: string) => JURISDICTIONS[id]?.playersPerSide === 11;
  return {
    id: current && valid(current) ? current : undefined,
    unavailable: current !== null && !valid(current),
    save: (id:string) => valid(id) && writeStored(key, id),
    reset: () => writeStored(key, null),
  };
}
