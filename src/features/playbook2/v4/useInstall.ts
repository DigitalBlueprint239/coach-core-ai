import { useContext, useMemo, useSyncExternalStore } from 'react';
import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import { STATUS_BADGE } from '../../../football-core/verification';
import { installCheck, isPaused, resolveStaffPlay, type GateFinding, type Output } from '../../../football-core/installCheck';
import { jurisdictionForPlay } from '../../../football-core/jurisdiction';
import { answerGate, createStaffRulebook, exportStaffRulebook, importStaffRulebook,
  setStaffDecision, restoreStaffRulebook, type StaffRulebook } from '../../../football-core/staffRulebook';
import { StaffAccount, bookKey, readStored, subscribeStaff, writeStored } from './staffStorage';

function resolveInstall(play: PlayDocV4, key: string, raw: string | null) {
  const jurisdiction = jurisdictionForPlay(play);
  const scope = {teamId: play.teamId, jurisdictionId: jurisdiction.id};
  let staff = createStaffRulebook(scope.teamId, scope.jurisdictionId);
  let damaged = false;
  if (raw !== null) {
    try { staff = importStaffRulebook(raw, scope); }
    catch { damaged = true; }
  }
  const check = installCheck(play, { staff, jurisdiction });
  if (damaged) check.findings.unshift({
    gate: 'G-variation-undecided', playerIds: [],
    message: 'The saved Staff Rulebook could not be validated.',
    question: 'Restore a matching rulebook or clear the damaged copy in Staff Rulebook.',
    pauses: ['3d', 'player-check', 'print', 'wristband', 'belt-card'],
  });
  const projected = resolveStaffPlay(play, staff, jurisdiction);
  function commit(next: StaffRulebook, restoring = false) {
    if (raw !== readStored(key) || (damaged && !restoring) || next.version <= staff.version ||
        next.teamId !== scope.teamId || next.jurisdictionId !== scope.jurisdictionId) return false;
    const data = exportStaffRulebook(next);
    importStaffRulebook(data, scope);
    return writeStored(key, data);
  }
  return {
    check, staff, projected, jurisdiction, badge: STATUS_BADGE[check.weakest], damaged,
    saved: raw !== null && !damaged,
    paused: (output: Output) => isPaused(check, output),
    answer(finding: GateFinding, option: string) {
      if (!check.findings.includes(finding) || !finding.options?.includes(option)) return false;
      return commit(answerGate(staff, finding, option));
    },
    reconsider: (nodeId: string) => Object.hasOwn(staff.decisions,nodeId) && commit(setStaffDecision(staff,nodeId)),
    saveBook(next: StaffRulebook) {
      if (next !== staff) return commit(next);
      // A setter returns the original object for an unchanged choice. Confirm
      // both snapshots before acknowledging it, without writing or notifying.
      // A refused gate answer still goes through the stricter commit path.
      if (damaged) return false;
      try {
        // readStored conflates an unavailable browser store with a missing book.
        if (window.localStorage.getItem(key) !== raw) return false;
        const original = raw === null ? createStaffRulebook(scope.teamId,scope.jurisdictionId) : JSON.parse(raw);
        return exportStaffRulebook(next) === exportStaffRulebook(original);
      } catch { return false; }
    },
    restore: (json: string) => commit(restoreStaffRulebook(staff,json), true),
    clearDamaged: () => damaged && raw === readStored(key) && writeStored(key, null),
  };
}

export function readInstall(play: PlayDocV4, account: string | null = null) {
  const key = bookKey(account, play.teamId, play.ruleProfileId);
  return resolveInstall(play, key, readStored(key));
}

export function useInstall(play: PlayDocV4): ReturnType<typeof readInstall>;
export function useInstall(play?: PlayDocV4): ReturnType<typeof readInstall> | undefined;
export function useInstall(play?: PlayDocV4) {
  const account = useContext(StaffAccount);
  const key = play && bookKey(account, play.teamId, play.ruleProfileId);
  const raw = useSyncExternalStore(subscribeStaff, () => key ? readStored(key) : null, () => null);
  return useMemo(() => play && key ? resolveInstall(play, key, raw) : undefined, [play, key, raw]);
}
