// Versioned staff examples. These do not publish, rate or mutate the curated
// concept library. Slots are resolved once when the coach applies the call.
// On reopen, compare the complete stored routes before offering any read.
import { calledCoverage } from './calledCoverage';
import { deepKeys, isDeepPair } from './deepPair';
import { filmChoice } from './filmInstall';
import { isLineSlot, LINE_SLOTS } from './model';
import { alignPlayDefense } from './defense';
import { passCountCue, passFrontIssue } from './passFront';
import { FIELD_PROFILES, type AssignmentV4, type PlayDocV4, type PlayPlayerV4 } from './playDocumentV4';
import { jurisdictionFindings, jurisdictionForPlay } from './jurisdiction';
import { fieldCenterX, spreadSplits, treyReceivers } from './receiverSplits';
import { ROUTE_LIBRARY_VERSION, templatePoints, refitFieldGeometry } from './playEditsV4';
import { ROUTES } from './routes';
import type { CoverageId, RouteId } from './types';

type Route = Extract<AssignmentV4, { kind: 'route' }>;
type SetName = 'doubles' | 'trips' | 'trey';
type Call = readonly [RouteId, number?];
type Install = {
  id: string; name: string; formation: SetName;
  // Strong side outside-in, then weak side outside-in.
  jobs: readonly [Call, Call, Call, Call];
};

export const PASS_INSTALLS = [
  { id: 'smash', name: 'Smash', formation: 'doubles', jobs: [['hitch'], ['corner'], ['hitch'], ['corner']] },
  { id: 'curl-flat', name: 'Curl-flat', formation: 'doubles', jobs: [['curl'], ['flat'], ['curl'], ['flat']] },
  { id: 'slant-flat', name: 'Slant-flat', formation: 'doubles', jobs: [['slant'], ['flat'], ['slant'], ['flat']] },
  { id: 'concept-dagger', name: 'Dagger', formation: 'doubles', jobs: [['dig', 16], ['seam'], ['go'], ['drag', 5]] },
  { id: 'scissors', name: 'Scissors', formation: 'doubles', jobs: [['deep-post', 19], ['switch-corner', 16], ['hitch'], ['flat']] },
  { id: 'double-post', name: 'Double Post', formation: 'trips', jobs: [['hitch'], ['deep-post', 21], ['deep-post', 14], ['go']] },
  { id: 'mesh', name: 'Mesh', formation: 'doubles', jobs: [['corner'], ['drag', 7.5], ['go'], ['drag', 6]] },
  { id: 'four-verticals', name: 'Four verticals', formation: 'doubles', jobs: [['go'], ['seam'], ['go'], ['seam']] },
  { id: 'dragon-over', name: 'Dragon Over', formation: 'trey', jobs: [['slant'], ['arrow', 3], ['sit-over'], ['hitch']] },
  { id: 'flood', name: 'Flood', formation: 'trips', jobs: [['go'], ['sail'], ['flat'], ['dig']] },
  { id: 'stick', name: 'Stick', formation: 'trips', jobs: [['go'], ['flat'], ['stick', 7], ['hitch']] },
] as const satisfies readonly Install[];

type Package = (typeof PASS_INSTALLS)[number];
type ReceiverSet = { formation: SetName; receivers: PlayPlayerV4[] };
type Preview = { call: Package; routes: Route[]; receivers: PlayPlayerV4[] };
export type GeometryFinding = {
  gate: 'G-geometry'; landmark: 'sideline-buffer'; hash: PlayDocV4['ball']['hash'];
  callId: string; message: string;
};
type Options = { reason?: string; choices: Preview[]; findings?: GeometryFinding[] };

// Use actual spacing and eligibility, never the formation title. These examples
// cover a spread 10 personnel set with two uncovered outside receivers.
function alignment(play: PlayDocV4): ReceiverSet | undefined {
  const roles = new Map(play.players.map(p => [p.role, p]));
  const trey = play.formation.sourceId === 'trey-right';
  if (play.players.length !== 11 || roles.size !== 11 || (!trey && play.formation.personnel !== '10') ||
      new Set(play.players.map(p => p.id)).size !== 11) return;
  const validLine = LINE_SLOTS.every((role, i) => {
    const p = roles.get(role);
    return p?.onLine && p.at.y >= -1 && p.at.y <= 0 && (!i || roles.get(LINE_SLOTS[i - 1])!.at.x < p.at.x);
  });
  if (!validLine) return;
  for (const role of ['QB', 'RB'] as const) {
    const p = roles.get(role);
    if (!p || p.onLine || Math.abs(p.at.x) > 4 || p.at.y > -3) return;
  }
  if (trey) {
    const receivers=treyReceivers(play);
    return receivers && {formation:'trey',receivers};
  }
  const sign = play.formation.strength === 'right' ? 1 : -1;
  const group = (s: number) => play.players
    .filter(p => !isLineSlot(p.role) && p.role !== 'QB' && p.role !== 'RB' && p.at.x * s > 0)
    .sort((a,b) => s * (b.at.x - a.at.x));
  const strong = group(sign), weak = group(-sign);
  if (strong.length + weak.length !== 4 || (strong.length !== 2 && strong.length !== 3)) return;
  for (const side of [strong, weak]) {
    if (side.some((p,i) => {
      const edge = roles.get(p.at.x > 0 ? 'RT' : 'LT')!;
      return Math.abs(p.at.x) <= Math.abs(edge.at.x) || p.onLine !== (i === 0) ||
        (p.onLine ? p.at.y < -1 || p.at.y > 0 : p.at.y > -1 || p.at.y < -3) ||
        (i > 0 && Math.abs(side[i - 1].at.x - p.at.x) < 3);
    })) return;
  }
  return { formation: strong.length === 2 ? 'doubles' : 'trips', receivers: [...strong, ...weak] };
}

function paths(call: Install, receivers: PlayPlayerV4[]): Route[] {
  return call.jobs.map(([routeId, depth], i) => {
    const p = receivers[i];
    const side = p.at.x > 0 ? 'right' : 'left';
    return {
      kind: 'route', playerId: p.id, points: templatePoints(routeId, side, depth),
      template: { routeId, side, interpretation: ROUTE_LIBRARY_VERSION, ...(depth === undefined ? {} : { depth }) },
    };
  });
}

function fits(play: PlayDocV4, {call, routes, receivers}: Preview) {
  const field = FIELD_PROFILES[play.fieldProfileId];
  if (!Object.hasOwn(FIELD_PROFILES, play.fieldProfileId)) return false;
  const hash = -fieldCenterX(field, play.ball.hash);
  const outside = (x: number) => Math.abs(x + hash) >= field.widthYd / 2;
  if (play.players.some(p => outside(p.at.x)) || play.defense?.defenders.some(d => outside(d.at.x)) || routes.some((a,i) => a.points.some(pt => outside(receivers[i].at.x + pt.x)))) return false;
  if (call.id === 'dragon-over') {
    // A split edit cannot silently move the sit outside the middle window.
    return Math.abs(receivers[2].at.x + routes[2].points.at(-1)!.x) <= .5;
  }
  if (call.id === 'mesh') {
    // Both drag stems must finish before the ball, both crossers must clear it,
    // and the strong slot must pass over the weak slot even at unequal splits.
    const depth = (i: number) => receivers[i].at.y + routes[i].points[0].y;
    return [1,3].every(i => Math.abs(receivers[i].at.x) <= 16 && Math.abs(receivers[i].at.x) >= 6) &&
      depth(1) - depth(3) >= 1;
  }
  return true;
}

function forInstall(play: PlayDocV4) {
  // Preview the exact same prospective drawing as installPass, even when
  // an older blank template only stored the ball hash.
  if (play.ball.hash !== 'middle' && play.assignments.every(a => a.kind === 'protect') &&
      !spreadSplits(play, FIELD_PROFILES[play.fieldProfileId], play.ball.hash)) {
    return refitFieldGeometry(play, play.fieldProfileId);
  }
  return play;
}

export function passOptions(source: PlayDocV4): Options {
  const play = forInstall(source);
  const closed = (reason: string) => ({ reason, choices: [] });
  if (play.concept?.family === 'run' || play.unresolved.length || play.releases?.length) {
    return closed('Resolve the run or unassigned jobs before applying a pass.');
  }
  const set = alignment(play);
  if (!set && play.formation.sourceId==='trey-right')
    return closed('Use Trey with the attached TE and X on the line. Keep H and Z off the line.');
  if (!set) return closed('Use spread Doubles or Trips with four split receivers, the outside pair on the line and the back in the backfield.');
  const { receivers, formation } = set;
  const ids = new Set(receivers.map(p => p.id));
  const jobs = play.assignments.filter(a => !(a.kind === 'motion' && a.path));
  const valid = jobs.every(a => {
    const player = play.players.find(p => p.id === a.playerId);
    if (!player) return false;
    if (player.role === 'RB' && play.protection?.kind === 'big-on-big') return a.kind === 'route';
    return ids.has(player.id) ? a.kind === 'route' :
      (isLineSlot(player.role) || player.role === 'RB') && a.kind === 'protect';
  });
  if (!valid || new Set(jobs.map(a => a.playerId)).size !== jobs.length) {
    return closed('Check existing jobs. These calls replace receiver routes only. Leave the line and back free or in protection and finish drawing any motion.');
  }
  // Keep blocked calls visible to an installer even if a different concept fits.
  const options = PASS_INSTALLS.filter(c => c.formation === formation)
    .map(call => ({ call, receivers, routes: paths(call, receivers) }));
  const choices = options.filter(option => fits(play, option));
  const findings = options.filter(option => !choices.includes(option)).map(({ call }): GeometryFinding => ({
    gate: 'G-geometry', landmark: 'sideline-buffer', hash: play.ball.hash, callId: call.id,
    message: call.id === 'stick' && play.ball.hash === play.formation.strength
      ? 'Stick needs room for the slot’s 10-yard flat. Use the opposite hash or the middle.'
      : call.name + ' on the ' + play.ball.hash + ' hash. Check the sideline buffer and receiver splits' +
        (call.id === 'mesh' ? ' and separate the crossing stems.' : '.'),
  }));
  return { choices, findings, ...(!choices.length && { reason: findings[0]?.message }) };
}

// Atomic, explicitly selected replacement. Never erase the line, the back,
// custom labels, a saved name, or unrelated play data.
export function installPass(play: PlayDocV4, id: string): PlayDocV4 {
  const option = passOptions(play).choices.find(o => o.call.id === id);
  if (!option) return play;
  const {call, routes} = option;
  const next = {...forInstall(play)};
  delete next.hot;
  if(call.id!=='slant-flat')delete next.installPolicy;
  return {
    ...next, name: !play.name.trim() || play.name === 'New play' ? call.name : play.name,
    concept: {id, family:'pass'}, install: {id, version:1}, read: [],
    assignments: [...play.assignments.filter(a => a.kind === 'motion' || !routes.some(r => r.playerId === a.playerId)), ...routes],
  };
}

function sameRoutes(play: PlayDocV4, expected: Route[]) {
  return expected.every(e => {
    const stored = play.assignments.find(a => a.kind !== 'motion' && a.playerId === e.playerId);
    if (stored?.kind !== 'route' || !stored.template || !e.template) return false;
    const t = stored.template, ref = e.template;
    return t.interpretation === ref.interpretation && t.routeId === ref.routeId && t.side === ref.side &&
      (t.depth ?? ROUTES[t.routeId].defaultDepth) === (ref.depth ?? ROUTES[ref.routeId].defaultDepth) &&
      stored.points.length === e.points.length && e.points.every((p,i) => p.x === stored.points[i].x && p.y === stored.points[i].y);
  });
}

// Keys for this staff's spot-drop example only. Match the assignments in passPocket.
// The inside check is a responsibility, not a prediction of the closest player at release.
export function slantFlatKeys(shell: CoverageId,frontId?:string) {
  if(frontId&&frontId!=='43-over'){
    const overhang=frontId==='nickel-425'?'NICKEL':'SAM';
    if(frontId==='goal-line-62')return {key:'MIKE',help:'FS',flat:'strong underneath linebacker'};
    if(shell==='cover-2')return {key:'CB-S',help:overhang,flat:'strong corner'};
    return {key:overhang,help:'MIKE',flat:overhang==='NICKEL'?'nickel defender':'strong linebacker'};
  }
  switch (shell) {
    case 'cover-2': return { key: 'CB-S', help: 'SAM', flat: 'strong corner' };
    case 'cover-3': return { key: 'SS', help: 'SAM', flat: 'rotating safety' };
    case 'cover-4': return { key: 'SAM', help: 'MIKE', flat: 'outside linebacker' };
    default: return { key: 'CB-S', help: undefined, flat: 'strong corner' };
  }
}

function slantFlatCue(shell: CoverageId | undefined,frontId?:string) {
  if (!shell) return 'Confirm the coverage and inside help before selecting a window.';
  const { key, help, flat } = slantFlatKeys(shell,frontId);
  if (!help) return 'Read the strong corner (CB-S) for inside separation. Check the flat against its man if the slant closes.';
  const first = 'Cover ' + shell.slice(-1) + ' example. Key the ' + flat + ' (' + key + '). ';
  if(frontId==='goal-line-62')return first+'Only two underneath. Check FS deep. If MIKE expands, check the slant. If he sits inside, check the flat.';
  if (shell === 'cover-2') return first + 'If he sits on the flat, check ' + help +
    ' inside before throwing the slant. If the corner squeezes the slant, look outside.';
  if (shell === 'cover-3') return first + 'If he widens with the flat, check ' + help +
    ' inside before throwing behind him. If he sits in the slant lane, check the flat.';
  return first + 'If he expands, check ' + help +
    ' inside and the safety over the slot. If the slant closes, check the flat.';
}

// This staff's Dagger example stretches the hook player underneath the
// strong seam. If there is no hook player, read the strong flat instead.
// A named pressure replaces this pair through calledCoverage().keys().
export function daggerKeys(shell:CoverageId,frontId?:string) {
  if(shell==='cover-0'||shell==='cover-1')return {key:'WILL',help:'CB-S'};
  const slot=frontId==='nickel-425'?'NICKEL':'SAM';
  const over=!frontId||frontId==='43-over';
  const key=shell==='cover-2'||(over&&shell==='cover-3')?slot:'MIKE';
  return {key,help:shell==='cover-3'?'FS':'SS'};
}

// Keep the teaching sheet and the live QB cue on the same defender pair.
export function daggerCue(key:string,help:string,shell:CoverageId) {
  const check=shell==='cover-0'||shell==='cover-1'?' on the dig':' for deep help';
  return 'Key '+key+'. Check '+help+check+'. ';
}

function keys({call, receivers}: Preview, coverage: CoverageId | undefined,frontId?:string): string[] {
  const [one,two,third,last] = receivers.map(p => p.role);
  const strong = receivers[0].at.x > 0 ? 'right' : 'left';
  const weak = strong === 'left' ? 'right' : 'left';
  const pair = strong + ' ' + one + '/' + two + ' · ' + weak + ' ' + third + '/' + last;
  const man = coverage === 'cover-0' || coverage === 'cover-1';
  const twoHigh = coverage === 'cover-2' || coverage === 'cover-4';
  const cue = coverage ? {
    'cover-0':'Check the rush count and your immediate man answer before the snap.',
    'cover-1':'Confirm man leverage. Check for a low robber under the middle safety.',
    'cover-2':'Watch for a squatting corner with deep-half help.',
    'cover-3':frontId==='goal-line-62'?'Confirm one high with two underneath.':
      frontId==='youth-53'?'Confirm one high with three underneath.':
      frontId&&frontId!=='43-over'?'Confirm one high and the weak safety in the flat.':
      'Verify the rotation to one high. Locate the curl-flat defender.',
    'cover-4':'Check whether the safety matches the inside release. Watch the underneath help.',
  }[coverage] : 'Confirm man or zone and locate safety help before choosing a window.';
  switch (call.id) {
    case 'dragon-over': {
      const flat=coverage==='cover-2'?'CB-S':'SS';
      return ['Trey '+strong+' · TE settles over the ball. Z slants, H runs the quick flat. X has the backside hitch.',cue,
        'Read MIKE over the ball. Throw to TE if the middle opens. If MIKE takes TE, key '+flat+
        '. When '+flat+' widens, check Z inside and clear SAM. When '+flat+' squeezes, look to H in the flat. The RB protects.'];
    }
    case 'smash':
      return [pair + ' · outside hitch, inside corner.', cue, man ?
        'Check cushion on the hitch. Look to the corner only with separation and time.' :
        'If the flat defender drives the hitch, check the corner under the safety. If he sinks, check the hitch.'];
    case 'curl-flat':
      return [pair + ' · outside curl, inside flat.', cue, man ?
        'Check the flat for a clean release. Only come back to the curl if the receiver wins the stop.' :
        'If the flat defender widens, check the curl inside him. If he sits under the curl, check the flat.'];
    case 'slant-flat':
      return [pair + ' · outside slant, inside flat.', cue, slantFlatCue(coverage,frontId)];
    case 'scissors':
      return [strong+' · '+one+' bends inside at 9 yd. '+two+' steps wide and runs the 16 yd corner under the post. '+
        weak+' · '+third+' hitches and '+last+' runs the flat.',cue,man?
        'Check '+one+' on the post against man, then '+two+' on the corner. If both are tight, reset to the hitch or flat.':
        'If the safety caps '+one+' on the post, check '+two+' outside. If the safety widens, check the post inside. Reset to the hitch or flat if both are covered.'];
    case 'double-post':
      return ['Trips '+strong+' · '+third+' breaks first to 14 yd. '+two+' follows on the 21 yd post. '+
        one+' hitches and '+last+' clears the backside.',cue,man?
        'Check separation on '+third+' first, then '+two+' behind him. Use '+one+' underneath if both lose leverage.':
        'If the safety can close on '+third+' inside, check '+two+' bending behind him. If the safety stays over '+two+', take '+third+' underneath. Check '+one+' on the hitch if both posts close.'];
    case 'concept-dagger':
      return [strong+' · '+two+' clears on the seam, '+one+' breaks in at 16 yd. '+
        weak+' · '+last+' runs the shallow drag, '+third+' clears outside.',cue,man?
          'Check '+last+' on the drag for separation. Come back to '+one+' on the dig only if he wins inside.' :
          'Watch '+two+' clear the seam. Throw '+one+' on the dig behind the underneath defender and below deep help. If the window closes, take '+last+' on the drag.'];
    case 'mesh':
      return [strong + ' ' + two + ' crosses over ' + weak + ' ' + last + '. ' + one + ' runs the corner opposite ' + third + ' on the go.',
        cue, man ? 'Track the first crosser to separate. Check for a switch or a defender cutting the route.' :
        'Look for a crosser clearing the hook defenders. Check the corner only with space below deep help.'];
    case 'four-verticals':
      return [pair + ' · outside go, inside seam.', cue, man ?
        (coverage==='cover-0'?'No deep safety in this look. Check for separation and confirm the rush.':
            'Check the best release away from the high safety.')+' Use a quick answer only if the coach has called one.' : twoHigh ?
        'Check the seam against the near safety. If he carries it, look outside only if the go wins cleanly.' :
        'Against one high, check the seam away from the safety’s break. Confirm underneath carry before throwing.'];
    case 'flood':
      return ['Trips ' + strong + ' · ' + one + ' clears deep, ' + two + ' sails over ' + third + ' in the flat. ' + last + ' runs the backside dig.',
        cue, man ? 'Check outside separation in the flat. Look to the sail if it wins away from help.' :
        'If the flat defender drives ' + third + ', check ' + two + ' below the deep defender. If he sinks, check ' + third + '.'];
    case 'stick':
      return ['Trips ' + strong + ' · ' + one + ' clears deep, ' + two + ' runs flat and ' + third + ' runs stick. ' + last + ' has the backside hitch.',
        cue, man ? 'Check the hitch against cushion or the flat with outside leverage. Confirm separation at the stick break.' :
        'If the apex widens with ' + two + ', check ' + third + ' inside. If he sits on ' + third + ', check ' + two + ' outside.'];
  }
}

export function installedRead(play: PlayDocV4): { title:string; reason:string; lines:string[] } | undefined {
  if (!play.install || play.install.version !== 1 || play.concept?.family !== 'pass' ||
      play.concept.id !== play.install.id || play.read.length) return;
  // Reapplying a route package cannot confirm a changed release for a coach.
  if (play.assignments.some(a => a.kind === 'motion')) return;
  if (jurisdictionFindings(play, jurisdictionForPlay(play)).length) return;
  const option = passOptions(play).choices.find(o => o.call.id === play.install?.id);
  if (!option || !sameRoutes(play,option.routes)) return;
  const d = play.defense;
  const coverage = d?.rotation ?? d?.coverageId;
  const rushers: string[] = [];
  if (d) {
    if (!d.coverageId || !/^cover-[0-4]$/.test(d.coverageId) || passFrontIssue(play) ||
        !coverage || !/^cover-[0-4]$/.test(coverage) || d.defenders.length !== 11 ||
        new Set(d.defenders.map(p => p.id)).size !== 11 || new Set(d.defenders.map(p => p.role)).size !== 11) return;
    if (!alignPlayDefense(play,d.coverageId).every(expected => d.defenders.some(p =>
      p.role === expected.role && p.at.x === expected.at.x && p.at.y === expected.at.y && p.deep === expected.deep))) return;
    for (const id of d.pressureIds ?? []) {
      const defender = d.defenders.find(p => p.id === id);
      if (!defender || !['SAM', 'MIKE', 'WILL'].includes(defender.role) || rushers.includes(defender.role)) return;
      rushers.push(defender.role);
    }
  }
  if(option.call.id==='dragon-over' && !coverage)return;
  const look = coverage ? 'Cover ' + coverage.slice(-1) : 'No look set';
  const warning = (option.call.id==='concept-dagger'||isDeepPair(option.call.id))&&!d?.packageId&&rushers.length ?
    'Check '+rushers.join(' + ')+' pressure. Confirm the pickup and choose a defensive call or set the QB order.' :
    d?.packageId&&rushers.length ? 'Confirm the pickup on '+rushers.join(' and ')+'. No automatic hot throw.' : rushers.length ? 'Check ' + rushers.join(' + ') + ' pressure and confirm the hot answer.' : 'Verify after the snap.';
  const extra = play.assignments.filter(a => a.kind === 'route').length > 4 ? ' Review the RB route separately.' : '';
  const lines=keys(option,coverage,d?.frontId);
  const deepPair=deepKeys(play);
  const call=d&&calledCoverage(d);
  if(call&&d?.frontId){
    const {key,help}=deepPair??call.keys(option.call.id);
    const show=d.rotation?'Show Cover '+d.coverageId?.slice(-1)+', play '+look+'. ':'';
    lines[1]=passCountCue(d.frontId,rushers.length)+' '+show+(call.one?'Match releases with one high safety.':
      call.two?'Corners play the flats. '+call.strongHigh+' takes the strong deep half.':
      call.quarters?'Four deep. Check whether the safety matches the inside release.':
      call.post+' protects the middle. '+call.strongFlat+' and '+call.weakFlat+' widen underneath.');
    const pressure=rushers.length===2?'MIKE and WILL rush. ':rushers.length?rushers[0]+' rushes. ':'';
    const deep=call.two||call.quarters?help===call.strongHigh:help===call.post;
    const check=deep?' for deep help':call.one?' for man leverage':call.inside===help?' inside':' for help';
    const read=deepPair?deepPair.cue:option.call.id==='concept-dagger'&&coverage?daggerCue(key,help,coverage):
      'Key '+key+'. Check '+help+check+'. ';
    const slant=call.one?'Check the slant for inside separation, then the flat against its man.':
      (call.noHook?'Only two underneath. ':'')+'If '+key+' widens, check the slant window'+
      (call.quarters?' under '+call.strongHigh:'')+'. If he squeezes it, check the flat.';
    lines[2]=show+pressure+read+(option.call.id==='slant-flat'?slant:lines[2]);
  }else if(d?.frontId&&d.frontId!=='43-over'&&coverage){
    lines[1]=passCountCue(d.frontId)+' '+lines[1];
    if(!deepPair&&option.call.id!=='slant-flat'&&option.call.id!=='concept-dagger'){
      const flat=slantFlatKeys(coverage,d.frontId);
      const high=coverage==='cover-3'?'FS':'SS';
      const [key,help]=option.call.id==='four-verticals'?[high,'MIKE']:
        option.call.id==='smash'?['CB-S',coverage==='cover-2'?high:flat.key]:
        option.call.id==='mesh'?['MIKE','WILL']:[flat.key,flat.help];
      lines[2]='Key '+key+'. Check '+help+' for help. '+lines[2];
    }
  }
  if(deepPair&&!call)lines[2]=deepPair.cue+lines[2];
  if(option.call.id==='concept-dagger'&&coverage&&!call){
    const {key,help}=daggerKeys(coverage,d?.frontId);
    lines[2]=daggerCue(key,help,coverage)+lines[2];
  }
  if(option.call.id==='slant-flat' && play.installPolicy?.kind==='slant-flat' && (!d||d.frontId==='43-over')) {
    const lion=filmChoice(play,'sf_concept_variant')==='dragon_lion_split';
    const answer=filmChoice(play,'sf_mfo_and_inside_help_rule');
    const full=play.protection?.kind==='full-slide';
    const back=filmChoice(play,'sf_protection_package');
    if(lion)lines[0]=lines[0].split(' · outside')[0]+' · Dragon strong, double slants weak.';
    if(full)lines[1]+=' RB stays in. No checkdown.';
    else if(back==='five_man_free_rb_release')lines[1]+=' RB releases immediately.';
    else if(back==='six_man_half_slide_check_release')lines[1]+=' RB scans first. Release only when clear and eligible.';
    if(answer && coverage){
      const keys=slantFlatKeys(coverage);
      const help=coverage==='cover-4'?'MIKE and SS':keys.help;
      const read='Key '+keys.key+(help?', then check '+help+' inside. ':'. ');
      const rule=answer==='throwaway_protect_ball'?'Protect the ball if the slant closes.':
        answer==='checkdown_to_rb'?(full?'Choose a replacement outlet.':'If the slant closes, look for the releasing back.'):
        answer==='switch_to_lion_side_vs_2high'&&lion?'Work the Lion side against two high.':
        answer==='reset_backside_slant_flat'?'If the slant closes, reset to the opposite pair.':
        'If the slant closes, check the flat'+(back&&!full?' or an eligible outlet.':'.');
      lines[2]=read+rule;
    }
  }
  if (!call && rushers.length) lines[2] = warning;
  return { title:option.call.name, reason:'Staff example · ' + look + ' · ' + warning + extra, lines };
}
