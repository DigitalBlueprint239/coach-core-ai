// Staff conventions for a four-down Over look. Rushers are projected straight
// from their stored alignments. A stunt, twist or a delayed insert needs staff review.
// Man, slide and combination principles: Richard Johnson with Louie Addazio,
// https://www.washingtonpost.com/sports/2020/10/16/understanding-pass-blocking-schemes-football/
import { LINE_SLOTS, isLineSlot, type ProtectionRule } from './model';
import { jobOf, setProtect } from './playEditsV4';
import type { DefenderV4, PlayDocV4, PlayPlayerV4 } from './playDocumentV4';

export type ProtectionCall = NonNullable<PlayDocV4['protection']>;
type Side = ProtectionCall['side'];
type Job = { title: string; detail: string; targetId?: string };
export type ProtectionReview = {
  title: string;
  valid: boolean;
  jobs: Record<string, Job>;
  warnings: string[];
  freeIds: string[];
};

const other = (side: Side) => side === 'left' ? 'right' : 'left';
const sideOf = (x: number) => x < 0 ? 'left' : 'right';
const frontRoles = ['DE-S', 'DT-S', 'NT', 'DE-W'];
const backers = ['MIKE', 'WILL', 'SAM'];
const isFive = (call: ProtectionCall) => call.kind === 'big-on-big';
const ordered = (a: DefenderV4, b: DefenderV4) => a.at.x - b.at.x;
const byRole = (play: PlayDocV4, role: string) => play.players.find(p => p.role === role)!;

export function pointOptions(play: PlayDocV4) {
  const lt = byRole(play, 'LT'), rt = byRole(play, 'RT');
  if (!lt || !rt) return [];
  return (play.defense?.defenders ?? []).filter(d => backers.includes(d.role) &&
    d.at.x > lt.at.x && d.at.x < rt.at.x && !d.deep && d.at.y >= 0 && d.at.y <= 7)
    .sort((a, b) => backers.indexOf(a.role) - backers.indexOf(b.role));
}

function ruleFor(call: ProtectionCall, role: string): ProtectionRule | undefined {
  if (role === 'RB') return isFive(call) ? undefined : 'man';
  if (!isLineSlot(role)) return undefined;
  if (isFive(call)) return 'big-on-big';
  const slide = role === 'C' || role.startsWith(call.side === 'left' ? 'L' : 'R');
  return slide || call.kind === 'full-slide' ? 'slide' : 'man';
}

// Restrict inference to a front we know how to teach. Validate the geometry,
// including the *current* guard and tackle splits, even for an imported record.
function inspectFront(play: PlayDocV4, call: ProtectionCall): string | undefined {
  if (!['half-slide', 'full-slide', 'big-on-big'].includes(call.kind) || !['left', 'right'].includes(call.side))
    return 'Choose a supported protection call.';
  if (play.concept?.family === 'run' || play.assignments.some(a => a.kind === 'run-track') || play.releases?.length)
    return 'Use pass protection on a pass play.';
  if (play.unresolved.length || play.players.length !== 11 || new Set(play.players.map(p => p.id)).size !== 11 ||
    new Set(play.players.map(p => p.role)).size !== 11 || !byRole(play, 'QB'))
    return 'Resolve the lineup and unmatched jobs first.';
  const line = LINE_SLOTS.map(role => byRole(play, role));
  if (line.some(p => !p || !p.onLine || p.at.y < -1 || p.at.y > 0) || line[2].at.x !== 0 ||
    line.some((p, i) => i && (p.at.x - line[i - 1].at.x < 1 || p.at.x - line[i - 1].at.x > 3.5)))
    return 'Set LT, LG, C, RG and RT in order on the line with C over the ball.';
  const rb = byRole(play, 'RB');
  if (!isFive(call) && (!rb || rb.onLine || rb.at.y > -2 || rb.at.y < -9 ||
    rb.at.x <= line[0].at.x || rb.at.x >= line[4].at.x))
    return 'A six-man call needs the RB in the backfield. Use five-man protection for empty.';
  const look = play.defense;
  if (!look) return 'Add a defensive look to set the protection.';
  const all = look.defenders;
  if (look.frontId !== '43-over' || all.length !== 11 || new Set(all.map(d => d.role)).size !== 11 ||
    new Set(all.map(d => d.id)).size !== 11)
    return 'Check all eleven defenders against the 4–3 Over look.';
  const front = frontRoles.map(role => all.find(d => d.role === role)!);
  const [end, tackle, nose, weakEnd] = front;
  const [lt, lg, , rg, rt] = line.map(p => p.at.x);
  const strongRight = play.formation.strength === 'right';
  const [backEdge, backGuard, guard, edge] = strongRight ? [lt, lg, rg, rt] : [-rt, -rg, -lg, -lt];
  const x = (d: DefenderV4) => d.at.x * (strongRight ? 1 : -1);
  if (front.some(d => !d || d.deep || d.at.y < 0 || d.at.y > 2.5) ||
    !(x(end) > edge && x(end) < edge + 3 && x(weakEnd) < backEdge && x(weakEnd) > backEdge - 3 &&
      x(nose) < 0 && x(nose) > backGuard && x(tackle) > guard && x(tackle) < edge))
    return 'Check the 4–3 Over alignment. This protection needs two outside ends, a weak A shade and a strong B tackle.';
  const rush = look.pressureIds ?? [];
  if (new Set(rush).size !== rush.length || rush.some(id => !all.some(d => d.id === id && backers.includes(d.role) && !d.deep && d.at.y >= 0)))
    return 'Check each added linebacker against the current look.';
  if (isFive(call)) {
    const point = pointOptions(play).find(d => d.id === call.pointId);
    if (!point || front.some(d => d.at.x === point.at.x)) return 'Choose a distinct inside linebacker as the fifth count.';
  } else if (call.pointId !== undefined) return 'Only the five-man call uses a point linebacker.';
}

function jobsProblem(play: PlayDocV4, call: ProtectionCall, installing: boolean) {
  for (const p of play.players) {
    const rule = ruleFor(call, p.role);
    const rbOut = p.role === 'RB' && isFive(call);
    if (!rule && !rbOut) continue;
    const assigned = play.assignments.filter(a => a.playerId === p.id);
    if (rbOut && !assigned.some(a => a.kind === 'protect' || a.kind === 'block')) continue;
    const saved = jobOf(play, p.id);
    if (installing && !assigned.length) continue;
    if (assigned.length !== 1 || saved?.kind !== 'protect')
      return p.role + ' has a conflicting or missing job. Review it before setting protection.';
    if (installing) {
      if (saved.rule !== 'unspecified' && (!play.protection || saved.rule !== ruleFor(play.protection, p.role)))
        return p.role + ' has a manual protection. Clear that job first.';
    } else if (saved.rule !== rule) return p.role + ' changed jobs. Review the protection call.';
  }
}

export function canApplyProtection(play: PlayDocV4, call: ProtectionCall) {
  return inspectFront(play, call) ?? jobsProblem(play, call, true);
}

function removeCall(play: PlayDocV4) {
  const next = { ...play };
  delete next.protection;
  delete next.hot;
  // Preserve library metadata for the concept checker. A coach order must
  // always be confirmed against the new call, even when just the point changes.
  if (play.read.some(s => s.focus.startsWith('Target '))) next.read = [];
  return next;
}

export function applyProtection(play: PlayDocV4, call: ProtectionCall): PlayDocV4 {
  if (canApplyProtection(play, call)) return play;
  const before = play.protection;
  if (before?.kind === call.kind && before.side === call.side && before.pointId === call.pointId &&
    !jobsProblem(play, call, false)) return play;
  let result = removeCall(play);
  const read = result.read;
  if (isFive(call)) {
    const rb = byRole(play, 'RB');
    result.assignments = result.assignments.filter(a => a.playerId !== rb?.id || a.kind !== 'protect');
  }
  for (const p of play.players) {
    const rule = ruleFor(call, p.role);
    if (rule) result = setProtect(result, p.id, rule);
  }
  return { ...result, read, protection: { ...call } };
}

export function clearProtection(play: PlayDocV4): PlayDocV4 {
  const call = play.protection;
  if (!call) return play;
  const assignments = play.assignments.filter(a => {
    const player = play.players.find(p => p.id === a.playerId);
    return !player || a.kind !== 'protect' || a.rule !== ruleFor(call, player.role);
  });
  return { ...removeCall(play), assignments };
}

export function protectionReview(play: PlayDocV4): ProtectionReview | undefined {
  const call = play.protection;
  if (!call) return;
  const issue = inspectFront(play, call) ?? jobsProblem(play, call, false);
  const jobs: Record<string, Job> = {};
  if (issue) return { valid: false, title: 'Protection needs review', jobs, warnings: [issue], freeIds: [] };

  const { side } = call;
  const away = other(side);
  const defense = play.defense!;
  const front = defense.defenders.filter(d => frontRoles.includes(d.role)).sort(ordered);
  const extras = defense.defenders.filter(d => defense.pressureIds?.includes(d.id))
    .sort((a, b) => Math.abs(a.at.x) - Math.abs(b.at.x) || backers.indexOf(a.role) - backers.indexOf(b.role));
  const rush = [...front, ...extras];
  const line = LINE_SLOTS.map(role => byRole(play, role));
  const rb = byRole(play, 'RB');
  const warnings: string[] = [];
  const assign = (p: PlayPlayerV4, title: string, detail: string, d?: DefenderV4) => {
    jobs[p.id] = d ? { title: title + ' · ' + d.role, detail, targetId: d.id } : { title, detail };
  };

  let title;
  if (isFive(call)) {
    const point = defense.defenders.find(d => d.id === call.pointId)!;
    title = 'Big on big · 5 · Point ' + point.role;
    const count = [...front, point].sort(ordered);
    line.forEach((p, i) => assign(p, count[i] === point ? 'Read' : 'Man',
      count[i] === point ? 'Take the point if he comes. If he drops, help inside.' : 'Stay on the assigned down lineman.', count[i]));
    if (rb && !jobOf(play, rb.id)) warnings.push('RB is out of the count. Set the RB route.');
  } else {
    const half = call.kind === 'half-slide';
    title = (half ? 'Half slide ' : 'Full slide ') + side + ' · 6';
    // A through C on each side, indexed by the spaces around the five linemen.
    const gaps = ['Left C', 'Left B', 'Left A', 'Right A', 'Right B', 'Right C'];
    const inGap = (i: number) => rush.find(d => (i === 0 || d.at.x > line[i - 1].at.x) &&
      (i === 5 || d.at.x < line[i].at.x));
    line.forEach((p, i) => {
      if (ruleFor(call, p.role) === 'man') {
        assign(p, 'Man', 'Stay on the assigned down lineman.', front[i < 2 ? i : i - 1]);
      } else {
        const gap = i + Number(side === 'right');
        assign(p, gaps[gap] + ' gap', 'Take the first threat through the gap. Pass off movement.', inGap(gap));
      }
    });
    if (half) {
      const blitzer = extras.find(d => d.at.x !== 0 && sideOf(d.at.x) === away);
      assign(rb, 'Scan ' + away, 'Check the man side inside out, starting in A and working to the edge.', blitzer);
    } else {
      const gap = side === 'right' ? 0 : 5;
      assign(rb, gaps[gap] + ' gap', 'Take the edge opposite the slide. Confirm the matchup with the end.', inGap(gap));
    }
    if (rb.at.x && sideOf(rb.at.x) !== away) warnings.push('RB must cross the formation. Check the path and timing.');
  }
  const picked = new Set(Object.values(jobs).map(job => job.targetId));
  const free = rush.filter(d => !picked.has(d.id));
  if (free.length) warnings.unshift('Unaccounted for · ' + free.map(d => d.role).join(', ') + '. Check the hot answer or change protection.');
  return { valid: true, title, jobs, warnings, freeIds: free.map(d => d.id) };
}
