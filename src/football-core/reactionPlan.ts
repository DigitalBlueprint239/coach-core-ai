// A pre-snap response shades existing leverage. The installed drawing owns
// every snap landmark and post-snap responsibility. A flip never calls a check.
import {defensiveCallIssue} from './callRules';
import {supportsFrontCoverage} from './content/fronts';
import {coverageMatchers} from './coverageMatchers';
import {isPassRusher} from './passFront';
import {FIELD_PROFILES,type DefenderV4,type DefensiveReaction,type PlayDocV4} from './playDocumentV4';
import {motionIssues,motionPaths,sampleMotion,type MotionPath} from './preSnapPath';
import {fieldCenterX} from './receiverSplits';
import type {Yards} from './types';

type Defense=NonNullable<PlayDocV4['defense']>;
export type ReactionPlan={
  status:'hold'|'ready'|'blocked';
  message:string;
  ids:string[];
  /** Samples over the named player's move in equal time steps. */
  trails:Record<string,Yards[]>;
  sample:(time:number)=>Record<string,Yards>;
};
type Context={
  defense:Defense;
  move:MotionPath;
  mover:string;
  allowed:DefensiveReaction[];
  low:number;
  high:number;
  speed:number;
  steps:number;
  center:number;
  halfWidth:number;
};

function prepare(play:PlayDocV4,moverId:string):Context|string {
  const d=play.defense,field=FIELD_PROFILES[play.fieldProfileId];
  const shell=d?.rotation??d?.coverageId;
  if(!d||!field||!Object.hasOwn(FIELD_PROFILES,play.fieldProfileId)||!shell||!supportsFrontCoverage(d.frontId,d.coverageId)||
     (!d.packageId&&!supportsFrontCoverage(d.frontId,shell))||play.players.length!==11||d.defenders.length!==11||
     new Set(play.players.map(p=>p.id)).size!==11||new Set(d.defenders.map(p=>p.id)).size!==11||
     new Set(d.defenders.map(p=>p.role)).size!==11||
     d.defenders.some(p=>!Number.isFinite(p.at.x)||!Number.isFinite(p.at.y)||p.at.y<1))
    return 'Set all 22 players and choose a supported defense first.';
  // A named disguise may rotate into man even when that front cannot show it pre-snap.
  const issue=defensiveCallIssue(play);
  if(issue)return issue;
  const center=fieldCenterX(field,play.ball.hash),halfWidth=field.widthYd/2;
  for(const p of d.defenders){
    if(Math.abs(p.at.x-center)>=halfWidth)return 'Move '+p.role+' inside the sideline before adding a response.';
    for(const q of d.defenders){
      if(q!==p&&Math.hypot(p.at.x-q.at.x,p.at.y-q.at.y)<.65)
        return 'Separate '+p.role+' and '+q.role+' in the snap alignment.';
    }
  }
  const move=motionPaths(play).find(m=>m.playerId===moverId);
  const player=play.players.find(p=>p.id===moverId);
  if(!move||!player)return 'Pick a player with a complete motion or shift.';
  const motionIssue=motionIssues(play)[0];
  if(motionIssue)return motionIssue.message;

  // The motion sampler stays between knots on each axis. Include the full
  // turn, even on a return with no net displacement.
  const dx=move.path.map(p=>p.x-player.at.x);
  const low=Math.min(...dx),high=Math.max(...dx);
  if(high-low<.25)return 'Choose a move with lateral travel across the field.';
  const {startsAt,endsAt}=move.timing;
  const steps=Math.max(12,Math.ceil((endsAt-startsAt)*60));
  let speed=0,prev=move.path[0].x;
  for(let i=1;i<=steps;i++){
    const x=sampleMotion(move,startsAt+(endsAt-startsAt)*i/steps).x;
    speed=Math.max(speed,Math.abs(x-prev)*steps/(endsAt-startsAt));
    prev=x;
  }
  const allowed:DefensiveReaction[]=[];
  const options=d.defenders.filter(p=>!isPassRusher(d,p))
    .sort((a,b)=>Math.abs(a.at.x-player.at.x)-Math.abs(b.at.x-player.at.x));
  const routes=new Set(play.assignments.filter(a=>a.kind==='route').map(a=>a.playerId));
  const {call,manKey}=coverageMatchers(play,d,routes);
  if(shell==='cover-1'||shell==='cover-0'){
    // Only the defender who carries this receiver after the snap may travel.
    if(play.concept?.family!=='run')for(const p of options){
      if(manKey[p.role]?.id===moverId)allowed.push({kind:'travel',moverId,defenderId:p.id});
    }
  }else{
    const post=call?.post??'FS';
    const under=options.filter(p=>['SAM','WILL','MIKE','NICKEL'].includes(p.role)||
      (shell==='cover-3'&&['SS','FS'].includes(p.role)&&p.role!==post));
    const safeties=options.filter(p=>p.role==='SS'||p.role==='FS');
    for(const [kind,pool] of [['bump',under],['rock',safeties]] as const){
      for(const first of pool)for(const next of pool){
        if(next!==first)allowed.push({kind,moverId,defenderId:first.id,partnerId:next.id});
      }
    }
  }
  return {defense:d,move,mover:player.role,allowed,low,high,speed,steps,center,halfWidth};
}

type Response={players:DefenderV4[];gains:Map<string,number>};
function response(c:Context,choice:DefensiveReaction):Response|string {
  const {defense,low,high,center,halfWidth,speed}=c;
  const {kind,defenderId,partnerId}=choice;
  const defenders=defense.defenders;
  const first=defenders.find(p=>p.id===defenderId);
  const second=defenders.find(p=>p.id===partnerId);
  if(!first||kind!=='travel'&&(!second||second===first))
    return 'Choose a different defender for each job.';
  const players=second?[first,second]:[first];
  if(players.some(p=>isPassRusher(defense,p)))return 'Keep rushers on their call. Choose a coverage defender.';
  if(!c.allowed.some(a=>a.kind===kind&&a.defenderId===defenderId&&a.partnerId===partnerId))
    return kind==='travel'?'Choose the defender assigned to this receiver in man coverage.':
      kind==='rock'?'Choose both safeties in a zone call.':'Choose two underneath defenders in a zone call.';

  // Draft teaching pace and distance caps. A bump shades the underneath
  // pair. Rock tilts the safeties. Neither replaces a called rotation.
  const [ratio,limit,pace]=kind==='travel'?[1,18,6.8]:kind==='bump'?[.55,2.5,4.5]:[.4,3.25,5];
  const gain=Math.min(ratio,limit/Math.max(-low,high),pace/speed);
  if(!Number.isFinite(gain)||gain<ratio*.15||kind==='travel'&&gain<.5)
    return 'Shorten or slow this move so the defender can carry it.';
  const gains=new Map([[first.id,gain]]);
  if(second)gains.set(second.id,gain*.72);

  // Positions are affine in the same lateral offset. Minimize relative x
  // separation over the continuous range to catch between-frame crossings.
  for(const p of players){
    const factor=gains.get(p.id)!;
    if(p.at.x+low*factor<center-halfWidth+.25||p.at.x+high*factor>center+halfWidth-.25)
      return p.role+' would cross the sideline. Shorten the move or change the response.';
    for(const q of defenders){
      if(q===p)continue;
      const margin=isPassRusher(defense,q)?.85:.65;
      const dy=p.at.y-q.at.y;
      if(Math.abs(dy)>=margin)continue;
      const delta=factor-(gains.get(q.id)??0);
      const a=p.at.x-q.at.x+low*delta,b=p.at.x-q.at.x+high*delta;
      const dx=a*b<=0?0:Math.min(Math.abs(a),Math.abs(b));
      if(Math.hypot(dx,dy)<margin)
        return p.role+' would cross '+q.role+'. Change the path or response.';
    }
  }
  return {players,gains};
}

export function reactionOptions(play:PlayDocV4,moverId:string):DefensiveReaction[]{
  const c=prepare(play,moverId);
  if(typeof c==='string')return [];
  return c.allowed.filter(a=>typeof response(c,a)!=='string');
}

/** Explain why this mover has no selectable response, without changing the call. */
export function reactionUnavailable(play:PlayDocV4,moverId:string):string {
  const c=prepare(play,moverId);
  if(typeof c==='string')return c;
  const shell=c.defense.rotation??c.defense.coverageId;
  let reason='';
  for(const choice of c.allowed){
    const check=response(c,choice);
    if(typeof check!=='string')return '';
    if(!reason)reason=check;
  }
  if(reason)return reason;
  if(shell==='cover-0'||shell==='cover-1')
    return 'No defender has a man assignment on '+c.mover+'. Choose a matched receiver or keep the defense set.';
  return 'This look has no available pair. Keep the defense set or change the call.';
}

export function planReaction(play:PlayDocV4,call=play.reaction):ReactionPlan {
  const defenders=play.defense?.defenders??[];
  const set=()=>Object.fromEntries(defenders.map(p=>[p.id,{...p.at}]));
  const hold=(message:string,status:'blocked'|'hold'='blocked'):ReactionPlan=>({
    status,message,ids:[],trails:{},sample:set,
  });
  if(call===undefined)return hold('Defense stays set until the snap.','hold');
  if(!call)return hold('Choose a defensive response again.');
  const c=prepare(play,call.moverId);
  if(typeof c==='string')return hold(c);
  const result=response(c,call);
  if(typeof result==='string')return hold(result);
  const {players,gains}=result;
  const {move,steps}=c;
  const {startsAt,endsAt}=move.timing;
  const finish=move.path[move.path.length-1].x;
  const offset=(t:number)=>sampleMotion(move,t).x-finish;
  const point=(p:DefenderV4,dx:number)=>({x:p.at.x+dx*gains.get(p.id)!,y:p.at.y});
  const sample=(time:number)=>{
    const at=set();
    if(Number.isFinite(time)&&time<endsAt){
      const dx=offset(time);
      for(const p of players)at[p.id]=point(p,dx);
    }
    return at;
  };
  const trails:ReactionPlan['trails']={};
  for(const p of players)trails[p.id]=[];
  for(let i=0;i<=steps;i++){
    const dx=i===steps?0:offset(startsAt+(endsAt-startsAt)*i/steps);
    for(const p of players)trails[p.id].push(point(p,dx));
  }
  const names=players.map(p=>p.role).join(' and ');
  const label=call.kind==='travel'?' travels with ':call.kind==='bump'?' bump with ':' rock with ';
  return {status:'ready',message:names+label+c.mover+' on the '+move.kind+'.',
    ids:players.map(p=>p.id),trails,sample};
}
