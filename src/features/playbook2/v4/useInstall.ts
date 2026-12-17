import { useMemo, useSyncExternalStore } from 'react';
import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import { STATUS_BADGE } from '../../../football-core/verification';
import { installCheck, isPaused, resolveStaffPlay, type GateFinding, type Output } from '../../../football-core/installCheck';
import { jurisdictionForPlay } from '../../../football-core/jurisdiction';
import { answerGate, createStaffRulebook, exportStaffRulebook, importStaffRulebook } from '../../../football-core/staffRulebook';

// This rehearsal notebook is private to the current tab. No network or team write.
const changed = 'coachcore:install-changed';
function subscribe(notify: () => void) {
  window.addEventListener(changed, notify);
  return () => window.removeEventListener(changed, notify);
}
function keyFor(play: PlayDocV4) {
  return 'cc.staff.v1.' + JSON.stringify([play.teamId, jurisdictionForPlay(play).id]);
}
function snapshot(play: PlayDocV4) {
  try { return window.sessionStorage.getItem(keyFor(play)); } catch { return null; }
}
function staffFor(play: PlayDocV4, raw: string | null) {
  const jurisdiction = jurisdictionForPlay(play);
  if (raw) {
    try {
      const rb = importStaffRulebook(raw);
      if (rb.teamId === play.teamId && rb.jurisdictionId === jurisdiction.id) return rb;
    } catch { /* Invalid or incompatible choices must be answered again. */ }
  }
  return createStaffRulebook(play.teamId, jurisdiction.id);
}
function save(play: PlayDocV4, data: string) {
  try {
    window.sessionStorage.setItem(keyFor(play), data);
    window.dispatchEvent(new Event(changed));
    return true;
  } catch { return false; }
}
export function readInstall(play: PlayDocV4, raw = snapshot(play)) {
  const staff = staffFor(play, raw);
  const check = installCheck(play, { staff, jurisdiction: jurisdictionForPlay(play) });
  const projected = resolveStaffPlay(play, staff);
  return {
    check, staff, projected, badge: STATUS_BADGE[check.weakest],
    paused: (output: Output) => output !== '2d' && (check.weakest === 'rejected' || isPaused(check, output)),
    answer(finding: GateFinding, option: string) {
      if (!check.findings.includes(finding) || !finding.options?.includes(option) || raw !== snapshot(play)) return false;
      const next = answerGate(staff, finding, option);
      return next !== staff && save(play, exportStaffRulebook(next));
    },
    reconsider(nodeId: string) {
      if (!Object.hasOwn(staff.decisions, nodeId) || raw !== snapshot(play)) return false;
      const decisions = { ...staff.decisions };
      delete decisions[nodeId];
      const version = staff.version + 1;
      return save(play, exportStaffRulebook({ ...staff, decisions, version, id: 'staff-' + staff.teamId + '@' + version }));
    },
  };
}

export function useInstall(play: PlayDocV4): ReturnType<typeof readInstall>;
export function useInstall(play?: PlayDocV4): ReturnType<typeof readInstall> | undefined;
export function useInstall(play?: PlayDocV4) {
  const raw = useSyncExternalStore(subscribe, () => play ? snapshot(play) : null, () => null);
  return useMemo(() => play && readInstall(play, raw), [play, raw]);
}
