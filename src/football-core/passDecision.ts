// Teaching decisions for a live rehearsal. Read the actual defensive movement up to
// the release decision. Only offensive route geometry may be sampled beyond it.
import { DEEP_CARRY_YD_PER_S, conflictAtBreak, deepBreak, deepKeys, isDeepPair } from './deepPair';
import { calledCoverage } from './calledCoverage';
import { projectSlantPolicy, slantPlan } from './slantPolicy';
import { inspectPlayV4 } from './checksV4';
import { daggerCue, daggerKeys, passOptions, slantFlatKeys } from './passInstall';
import { isPassRusher } from './passFront';
import type { PlayDocV4 } from './playDocumentV4';
import { hotAnswer } from './pressure';
import type {ReadStep} from './finishTypes';
import {customPassReview} from './customPass';
import {fiveStudyNames} from './fiveStudy';
import {fiveProgression} from './fiveProgression';
import {laneRoom,lead} from './throwWindows';
import { digWindow, receiverPath } from './passTarget';
import { teachingMotion } from './teachingMotion';
import { positionOnTrack, type TimelineTrack } from './timelineV4';
import type { Yards } from './types';
import type { Rehearsal } from './zoneRehearsal';

export type PassDecision = {
  readSteps?: ReadStep[];
  targetId: string;
  primaryId: string;
  keyId?: string;
  readAt: number;
  release: number;
  arrival: number;
  aim: Yards;
  hot: boolean;
  reason: string;
};

type Cover = { id: string; role: string; at: Yards; before: Yards };
const distance = (a: Yards, b: Yards) => Math.hypot(a.x - b.x, a.y - b.y);

function windowFor(route: TimelineTrack, path:(t:number)=>Yards, from: Yards, readAt: number, release: number, coverage: Cover[]) {
  const { arrival, aim } = lead(path, from, release);
  const receiver = positionOnTrack(route, readAt);
  const landmark = positionOnTrack(route,arrival);
  // On a crossing route still approaching its landmark at release, check
  // that first lane as well. A later opening must not erase a covered stem.
  // A short route already at its landmark is judged on separation and lead.
  const crossing = release < route.endsAt && arrival > route.endsAt && distance(aim,landmark)>.001;
  let stemRoom=Infinity;
  let room = Infinity, separation = Infinity, key: Cover | undefined;
  for (const defender of coverage) {
    const { at } = defender;
    separation = Math.min(separation, distance(receiver, at));
    if (crossing) stemRoom=Math.min(stemRoom,laneRoom(at,from,landmark));
    const gap = laneRoom(at,from,aim);
    if (gap < room) { room = gap; key = defender; }
  }
  return { id: route.playerId, arrival, aim, room, key, separation, landmark, stemRoom };
}

type Window = ReturnType<typeof windowFor>;

// Prefer the first unobstructed option in the progression. If every window
// is contested, preserve the best available matchup for the contest resolver.
function progression(options: Window[]) {
  return options.find(w => w.room >= 1.35 && w.separation >= .95) ??
    options.reduce((best, w) => w.room > best.room ? w : best);
}

export function passDecision(play: PlayDocV4, model: Rehearsal, onHold?: (reason:string, staffNoThrow?:boolean,steps?:ReadStep[])=>void): PassDecision | undefined {
  play = projectSlantPolicy(play);
  const pocket = model.pass, defense = play.defense;
  const shell = defense?.rotation ?? defense?.coverageId;
  const qb = play.players.find(p => p.role === 'QB');
  if (!pocket || !defense || !shell || !qb || !model.routes.length) return;
  const { qb: read, protection } = inspectPlayV4(play);
  if (!protection?.valid || !['install', 'coach'].includes(read.kind)) return;
  const plan = read.kind==='install' ? slantPlan(play) : undefined;
  if(isDeepPair(play.concept?.id)){
    const pair=conflictAtBreak(model.routes);
    if(pair){
      const roles=pair.map(id=>play.players.find(p=>p.id===id)!.role);
      onHold?.(roles.join(' and ')+' share a lane at the same time. Separate the stems or adjust the route depths.');
      return;
    }
  }
  const free = protection.freeIds;
  const hot = free.length > 0;
  // The saved hot answer is keyed to one exact drawing and pressure threat.
  if (hot && (free.length !== 1 || play.hot?.defenderId !== free[0] || !hotAnswer(play, read))) return;

  const drawn=customPassReview(play);
  if(drawn.status==='hold'){onHold?.(drawn.message);return;}
  if(!hot&&read.kind==='coach'&&read.orderedIds.length>0&&(drawn.status==='ready'||fiveStudyNames(play))){
    const scan=fiveProgression(play,model,read.orderedIds,qb.id);
    if(scan.hold)onHold?.(scan.hold,scan.steps.length>0,scan.steps);
    return scan.decision;
  }

  const readAt = hot ? Math.min(pocket.decision, pocket.plant + .05) : pocket.decision;
  const release = readAt + .18;
  const now = teachingMotion(play, model, readAt, true).defense;
  const before = teachingMotion(play, model, Math.max(.25, readAt - .32), true).defense;
  const coverage = defense.defenders
    .filter(d => !isPassRusher(defense,d))
    .map(d => ({ id: d.id, role: d.role, at: now[d.id], before: before[d.id] }));
  const from = model.sample(readAt).positions[qb.id];
  const windows = model.routes.map(r => windowFor(r, receiverPath(play,r,model.jobs[r.playerId]?.title??'',release),
    from, readAt, release, coverage));
  const find = (id: string) => windows.find(w => w.id === id);
  const finish = (primary: Window, pick: Window, key: {id: string} | undefined, reason: string): PassDecision | undefined => {
    if (!(pick.aim.y > from.y) || !Number.isFinite(pick.arrival)) return;
    const track=model.routes.find(r=>r.playerId===pick.id);
    const bend=track&&deepBreak(play,track);
    if(bend&&pick.arrival<bend.time){
      onHold?.('The ball would reach the post or corner before the break. Shorten the stem or confirm another first read.');
      return;
    }
    const dig=track&&digWindow(play,track);
    if(dig&&pick.arrival<dig.time){
      onHold?.('The throw would arrive before the dig clears its break. Shorten the stem or confirm another first read.');
      return;
    }
    const option = read.options.find(o => o.id === pick.id);
    // The checked release is conditional on a clear scan, so it is never a
    // stored hot answer. Only the rehearsal can supply this extra track.
    const name = plan && !hot && model.jobs[pick.id]?.title;
    if (!option && !name) return;
    const target = option?.role ?? 'RB';
    return { primaryId: primary.id, targetId: pick.id, keyId: key?.id, readAt, release,
      aim: pick.aim, arrival: pick.arrival, hot, reason: reason + ' · ' + target + ' ' + (name || option!.name) };
  };
  if (hot) {
    const target = find(play.hot!.playerId);
    const threat = defense.defenders.find(d => d.id === free[0])!;
    if (!target) return;
    return finish(target, target, threat, threat.role + ' comes free. Use the hot answer.');
  }
  // A custom order changes the sequence, not the space available over
  // the ball. MIKE can close a sit even when he is outside the throw line.
  const openSit=(hook:Cover,sit:Window)=>distance(hook.at,sit.aim)>=2.3 &&
    sit.room>=1.35 && sit.separation>=.95;
  if (read.kind === 'coach') {
    const order = read.orderedIds.map(find).filter((w): w is Window => !!w);
    if (!order.length || order.length !== read.orderedIds.length) return;
    const hook=play.concept?.id==='dragon-over'?coverage.find(d=>d.role==='MIKE'):undefined;
    const sit=hook&&play.assignments.find(a=>a.kind==='route'&&a.template?.routeId==='sit-over')?.playerId;
    const options=hook&&sit?order.filter(w=>w.id!==sit||openSit(hook,w)):order;
    if(!options.length){
      onHold?.('MIKE closes the sit. Confirm a second answer or change the route.');
      return;
    }
    const pick = progression(options);
    // Confirming an order does not name a defender. Never label the nearest
    // player in the passing lane as a staff teaching key.
    return finish(order[0], pick, undefined, pick === order[0] ?
      'Start with the coach’s first read.' : 'The first window is tight. Work through the coach’s order.');
  }

  const install = passOptions(play).choices.find(o => o.call.id === play.install?.id);
  if (!install) return;
  // Resolve outside-in from the actual formation. In Trips, three is the
  // innermost strong receiver, while Doubles uses the opposite outside receiver.
  const [one, two, three, four] = install.receivers.map(p => find(p.id));
  if (!one || !two || !three || !four) return;
  const sign = play.formation.strength === 'right' ? 1 : -1;
  const man = shell === 'cover-0' || shell === 'cover-1';
  const byRole = (role: string) => coverage.find(d => d.role === role);
  const corner = byRole('CB-S');
  const call=calledCoverage(defense);
  const named=call?.keys(install.call.id);
  // Reads use the same post-snap assignment map as the live drops, even
  // when a pressure replaces the usual inside linebacker or deep safety.
  const keys=named??slantFlatKeys(shell,defense.frontId);
  const flat = byRole(named?named.key:man?'SS':keys.key);
  const namedKey=named&&byRole(named.key);
  if(named&&(!namedKey||!byRole(named.help)))return;
  const outside = (p: Yards) => sign * p.x;
  const widening = !!flat && outside(flat.at) > outside(flat.before) + .3;

  // A man matchup can win even when the zone explanation for the same
  // target would be false. Use the live defender and the selected route.
  const routeFinish=(primary:Window,route:Window,key:Cover|undefined,zoneCue:string)=>{
    if(!man)return finish(primary,route,key,zoneCue);
    const marker=coverage.find(d=>pocket.fits[d.id]?.task==='man'&&pocket.fits[d.id].key?.id===route.id);
    const release=marker?'Check separation against '+marker.role+'.':'Check the release against man coverage.';
    const cue=release+(shell==='cover-0'?' No deep safety in this look. Confirm the rush before throwing.':
      ' Confirm the high safety’s leverage.');
    // A named package owns its progression key. Otherwise point the QB
    // at the same man defender named in this separation cue.
    return finish(primary,route,namedKey??marker??key,cue);
  };

  switch (install.call.id) {
    case 'slant-flat': {
      const key = byRole(keys.key);
      const help = keys.help && byRole(keys.help);
      // Picking up the blitz does not replace a vacated coverage assignment.
      // A current hot answer or coach progression has already been handled above.
      if (!key || (keys.help && !help)) return;
      const inside = man
        ? outside(key.at) > outside(one.aim)
        : widening && outside(key.at) >= outside(one.aim) - 1;
      if (plan) {
        const open = (w:Window) => w.room >= 1.35 && w.stemRoom >= 1.35 && w.separation >= .95;
        const rb = play.players.find(p=>p.role==='RB');
        const outlet = rb && plan.protection!=='full_slide_no_rb_checkdown' ? find(rb.id) : undefined;
        const lion = plan.twoHigh && plan.answer==='switch_to_lion_side_vs_2high';
        // The wall is a specific teaching reaction, not a universal quarters rule.
        // Measure its actual leverage relative to the lane at this read time.
        const wall = plan.twoHigh ? byRole(shell==='cover-2'?'SAM':'SS') : help;
        // A defender already walling the primary stem still triggers the
        // installed reset, even if the extrapolated catch is beyond the wall.
        const walled = !!wall && distance(wall.at,one.landmark)<2.35;
        const slant = open(one) && !walled;
        const cue = 'Key '+key.role+'. '+(wall?'Check '+(shell==='cover-4'&&byRole('MIKE')?'MIKE and ':'')+wall.role+' inside. ':'');
        if(plan.needsOutlet && !(slant && inside)) {
          onHold?.(cue+'The staff outlet is unavailable. Protect the ball and confirm a replacement.');
          return;
        }
        if (!lion && slant && (inside || !open(two))) return finish(one,one,key,cue+'The slant has space.');
        if (!lion && slant && open(two)) return finish(one,two,key,cue+'Take the open flat.');
        const fallback = 'The slant window is closed. ';
        let options: Window[] = [];
        let reason = fallback;
        if (lion && plan.lion) {
          options=[four,three];
          reason='Two high. Work the double slants on the Lion side.';
        } else if(plan.answer==='reset_backside_slant_flat') {
          // Evaluate the legal opposite pair for both Plain Doubles (X/H) and Dragon/Lion (H/X).
          // Still gated by open() below so an unsupported or covered reset holds cleanly.
          options=plan.lion?[four,three]:[three,four];
          reason+=plan.lion?'Reset to the weak Lion pair.':'Reset to the weak pair.';
        } else if(plan.answer==='checkdown_to_rb') {
          options=outlet?[outlet]:[];
          reason+='The back is clear of protection.';
        } else if(plan.answer==='work_flat_or_checkdown') {
          options=outlet?[two,outlet]:[two];
          reason+='Look underneath.';
        } else if(!plan.answer || plan.answer==='switch_to_lion_side_vs_2high'&&!plan.twoHigh) {
          options=[two];
          reason+='Look at the flat.';
        }
        const pick=options.find(open);
        if(pick)return finish(one,pick,key,cue+reason);
        onHold?.(cue+(lion?'No safe Lion throw. ':fallback)+
          (plan.answer==='throwaway_protect_ball'?'Protect the ball. Check the rules before attempting a throwaway.':
            'No clear staff outlet. Keep the ball secure and review the next answer.'),plan.answer==='throwaway_protect_ball');
        return;
      }
      const candidates=inside?[one,two]:[two,one];
      const pick=defense.frontId==='43-over'&&!call?progression(candidates):
        candidates.find(w=>w.room>=1.35&&w.stemRoom>=1.35&&w.separation>=.95);
      const cue = help ? 'Key ' + key.role + '. Check ' + help.role + (man?' on the flat. ':help.role===(call?.post??'FS')?' deep. ':' inside. ') : '';
      if(!pick){
        onHold?.(cue+'Both windows are tight. Protect the ball and confirm the next answer.');
        return;
      }
      return finish(one, pick, key, cue + (pick === one ?
        (man ? 'Check inside separation on the slant.' : 'Check the slant window.') :
        'Check the flat outside.'));
    }
    case 'smash': {
      const squat = !!corner && corner.at.y < one.aim.y + 3 && !man;
      const pick = progression(squat ? [two, one] : [one, two]);
      return routeFinish(one, pick, corner, pick === two ?
        'The hitch draws the corner. Check the window under the safety.' : 'Take the hitch underneath the coverage.');
    }
    case 'curl-flat': {
      const carriesFlat = !man && !!flat && (widening || outside(flat.at) > outside(one.aim) - 1);
      const pick = progression(carriesFlat ? [one, two] : [two, one]);
      return routeFinish(man ? two : one, pick, flat, pick === one ?
        'The underneath defender widens. Hit the curl coming back.' : 'The curl has inside help. Take the flat.');
    }
    case 'dragon-over': {
      const hook=byRole('MIKE'),inside=byRole('SAM');
      if(!hook||!inside||!flat||!['cover-2','cover-3'].includes(shell)) {
        onHold?.('Confirm who owns the middle, slant and flat before teaching Dragon Over.');
        return;
      }
      // Check the sit first. Read movements through decision time only.
      // If MIKE walls the sit, read the flat player and check the slant
      // against the inside hook before committing to Z.
      const middle=openSit(hook,three);
      const width=widening||outside(flat.at)>outside(one.aim);
      const slant=width&&laneRoom(inside.at,from,one.aim)>=1.35;
      const pick=middle?three:progression(slant?[one,two]:[two,one]);
      const cue='Check MIKE over TE, then '+flat.role+' in the flat and SAM inside. ';
      return finish(three,pick,hook,cue+(pick===three?'The middle window opens for TE.':
        pick===one?'Check Z on the slant away from inside help.':'Work H into the flat.'));
    }
    case 'stick': {
      const leverage = flat && outside(flat.at) > outside(three.aim) + 2;
      const pick = progression(!man && leverage ? [three, two, four] : [two, three, four]);
      return routeFinish(three, pick, namedKey??(man ? byRole('SAM') : flat), pick === three ?
        'The overhang widens. Throw to the inside stop.' : pick === two ?
        'The inside defender squeezes the stick. Throw outside.' : 'Both frontside windows tighten. Check the backside hitch.');
    }
    case 'flood': {
      const key = namedKey??(man ? byRole('SAM') : flat);
      const drives = !!key && key.at.y < three.aim.y + 3 && distance(key.at, three.aim) < 4.6;
      const pick = progression(drives ? [two, three] : [three, two]);
      return routeFinish(three, pick, key, pick === two ?
        'The low defender takes the flat. Lead the sail toward the sideline.' : 'The deeper window is capped. Take the flat underneath.');
    }
    case 'scissors':
    case 'double-post': {
      if(!defense.packageId&&defense.pressureIds?.length){
        onHold?.(read.lines[2]);
        return;
      }
      const pair=deepKeys(play);
      const key=pair&&byRole(pair.key),help=pair&&byRole(pair.help);
      if(!pair||!key||!help){
        onHold?.('Confirm the coverage assignment and the QB order for this look.');
        return;
      }
      const scissors=install.call.id==='scissors';
      const primary=scissors?one:three;
      const check=scissors?[three,four]:[one];
      // The outside post crosses the corner vertically. In trips the
      // first post is the inside receiver and the second bends behind it.
      const safetyInside=outside(key.at)<outside(one.aim)+1;
      // A high safety can still play downhill on the short post before
      // the catch. Read his leverage now without sampling future motion.
      const toShort=distance(key.at,three.aim);
      const overShort=toShort<distance(key.at,two.aim)&&toShort<=DEEP_CARRY_YD_PER_S*(three.arrival-readAt);
      const closing=distance(key.at,primary.aim)<3 || distance(help.at,primary.aim)<2;
      const next=!man&&(closing||(scissors?safetyInside:overShort));
      const order=next?[two,primary]:[primary,two];
      const pick=progression([...order,...check]);
      const reason=man?(pick===primary||pick===two?'Check who has separated from his man.':'Both deep routes are tight. Reset underneath.'):
        scissors?(pick===one?'Check the post inside the corner.':
          pick===two?'Check the corner outside the post.':'Both deep lanes are capped. Reset underneath.'):
        pick===three?'Check the shorter post underneath the safety.':
          pick===two?'Lead the longer post behind the first break.':'Both posts are covered. Take the hitch underneath.';
      return finish(primary,pick,key,pair.cue+reason);
    }
    case 'concept-dagger': {
      // Picking up a manually added rusher does not assign his coverage.
      // A named package, saved hot answer or coach order owns its own read.
      if(!defense.packageId&&defense.pressureIds?.length){
        onHold?.(read.lines[2]);
        return;
      }
      const pair=named??daggerKeys(shell,defense.frontId);
      const key=byRole(pair.key),help=byRole(pair.help);
      if(!key||!help){
        onHold?.('The called rush takes away a Dagger key. Confirm the replacement and the QB order.');
        return;
      }
      const cue=daggerCue(key.role,help.role,shell);
      // Against man, give the shallow receiver first chance. In zone,
      // hold the underneath player with the shallow and read the space
      // below the safety. Check live landmarks, not just shell labels.
      if(man){
        const pick=progression([four,one]);
        return finish(four,pick,key,cue+(pick===four?'Work the drag across against man.':
          'The drag is tight. Check inside leverage on the dig.'));
      }
      const sinking=key.at.y>one.aim.y-4.5&&distance(key.at,one.aim)<6;
      const capped=distance(help.at,one.aim)<3;
      const pick=progression(sinking||capped?[four,one]:[one,four]);
      return finish(one,pick,key,cue+(pick===one?'Check the dig behind the seam clear.':
        'The dig has help. Come down to the drag.'));
    }
    case 'mesh': {
      const middle = namedKey??byRole('MIKE');
      const deep = !man && middle && middle.at.y > two.aim.y + 3;
      const pick = progression(deep ? [two, four, one] : [four, two, one]);
      return routeFinish(four, pick, namedKey??(man ? four.key : middle), pick === one ?
        'Both crossers draw help. Check the corner route.' : 'Lead the crossing receiver away from underneath help.');
    }
    case 'four-verticals': {
      const safety = byRole(call?(call.two||call.quarters?call.strongHigh:call.post):shell === 'cover-3' || shell === 'cover-1' ? 'FS' : 'SS');
      const capped = safety && distance(safety.at, two.aim) < 3;
      const pick = progression(capped ? [one, two, four, three] : [two, one, four, three]);
      return routeFinish(two, pick, namedKey??(man ? two.key : safety), pick === one || pick === three ?
        'The seam draws help. Look for the outside release.' : 'Check the safety’s leverage. Lead the seam upfield.');
    }
  }
}
