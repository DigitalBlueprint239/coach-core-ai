// Synthetic six-man answers for the named pressures and two-man games.
// Staff pass-off convention, see https://scoutingacademy.com/glossary-entry-passing-off-twist-games/
import {callParts,fireGap,gamePairs} from './callRules';
import type {DefenderV4,PlayDocV4} from './playDocumentV4';
import type {ProtectionReview} from './protection';
import type {Yards} from './types';

type Jobs=ProtectionReview['jobs'];
type Pair={first:DefenderV4;loop:DefenderV4};
export function twistPairs(play:PlayDocV4):Pair[]{
  const d=play.defense;
  if(!d?.packageId)return [];
  return gamePairs(play).flatMap(roles=>{
    const first=d.defenders.find(p=>p.role===roles.first);
    const loop=d.defenders.find(p=>p.role===roles.loop);
    return first&&loop?[{first,loop}]:[];
  });
}

// The protection counts lanes relative to the play strength. Recompute the
// linebacker and all six jobs after a slide change, mirror or front refit.
export function protectionExchange(play:PlayDocV4,jobs:Jobs){
  const {pressure}=callParts(play.defense?.packageId);
  // Count the added threat first. The twist trades the two down rushers
  // between the owners of those lanes, never the extra LB or a helper.
  if(pressure)countPressure(play,jobs,pressure);
  for(const pair of twistPairs(play)){
    const owner=(defender:DefenderV4)=>play.players.find(p=>jobs[p.id]?.targetId===defender.id);
    const take=owner(pair.loop),wrap=owner(pair.first);
    if(!take||!wrap)return;
    jobs[take.id]={title:'Take the penetrator · '+pair.first.role,targetId:pair.first.id,
      detail:'Set to '+pair.loop.role+'. Call the exchange with '+wrap.role+' and take '+pair.first.role+' across your face.'};
    jobs[wrap.id]={title:'Catch the loop · '+pair.loop.role,targetId:pair.loop.id,
      detail:'Pass '+pair.first.role+' to '+take.role+'. Stay square and pick up '+pair.loop.role+' wrapping behind.'};
  }
}

function countPressure(play:PlayDocV4,jobs:Jobs,pressure:'mike-fire'|'will-fire'|'double-fire'){
  const d=play.defense!,call=play.protection!;
  const strong=play.formation.strength;
  const prefix=strong==='right'?'R':'L',weak=prefix==='R'?'L':'R';
  const [wt,wg,sg,st]=[weak+'T',weak+'G',prefix+'G',prefix+'T'];
  const half=call.kind==='half-slide',toStrong=strong===call.side;
  const odd=d.frontId==='34-base',five=d.frontId==='youth-53';
  const both=pressure==='double-fire',mike=pressure==='mike-fire';
  // Keys are ordered from the weak edge to the strong edge. An empty
  // lane creates a help responsibility, never a second owner for a threat.
  const lanes=odd?['JACK','DE-W','WILL','NT','MIKE','DE-S']:
    five?['DE-W','DT-W','NT','MIKE','DT-S','DE-S']:
    ['DE-W','WILL','NT','MIKE','DT-S','DE-S'];
  const owners=!half?(toStrong?['RB',wt,wg,'C',sg,st]:[wt,wg,'C',sg,st,'RB']):
    odd?(toStrong||!mike&&!both?['RB',wt,wg,'C',sg,st]:[wt,wg,'RB','C',sg,st]):
    five||!toStrong?[wt,wg,'C','RB',sg,st]:[wt,'RB',wg,'C',sg,st];
  const blitz=both?['MIKE','WILL']:[mike?'MIKE':'WILL'];
  const help=blitz.map(role=>owners[lanes.indexOf(role)]+' has '+role).join('. ')+'.';
  for(const [i,role] of owners.entries()){
    const p=play.players.find(a=>a.role===role)!;
    const key=lanes[i];
    const pickup=blitz.includes(key);
    const r=(key==='MIKE'||key==='WILL')&&!pickup?undefined:d.defenders.find(a=>a.role===key);
    const rb=role==='RB';
    const side=call.side==='right'?'left':'right';
    if(!r){
      jobs[p.id]={title:rb?'Scan '+side:'Inside help',
        detail:help+' '+(rb?'Check inside out and stay in protection.':'Close the inside gap. Help the adjacent blocker if it stays clean.')};
      continue;
    }
    const lane=fireGap(d.frontId,key==='MIKE'?'mike-fire':'will-fire');
    const man=half&&role.startsWith(toStrong?weak:prefix);
    const title=pickup?'Pick up '+lane:rb?'Protect the edge':man?'Man':'Slide '+call.side;
    const detail=pickup?'Meet '+key+' in the '+lane+' gap before he reaches the QB.':
      (rb?'Work to the outside shoulder of ':man?'Stay on ':'Take the lane of ')+key+'. '+help;
    jobs[p.id]={title:title+' · '+key,detail,targetId:r.id};
  }
}

// Linear middle with short acceleration and braking ramps. The two rushers
// change lanes at different depths. A lateral swap on one plane would put
// both bodies on the same spot halfway through the stunt.
function travel(t:number,start:number,end:number){
  const u=Math.min(1,Math.max(0,(t-start)/(end-start))),r=.17;
  return u<r?u*u/(2*r*(1-r)):u>1-r?1-(1-u)*(1-u)/(2*r*(1-r)):(u-r*.5)/(1-r);
}
export function exchangePath(
  p:DefenderV4,pair:Pair|undefined,t:number,aim:Yards,arrival:number,blitz:boolean,follow=false,
):Yards|undefined{
  const from=p.at;
  const dx=aim.x-from.x,dy=aim.y-from.y;
  if(pair&&(p===pair.first||p===pair.loop)){
    const pen=p===pair.first;
    const jack=p.role==='JACK',outer=arrival>1.1;
    // When the zero or weak shade joins the second game the rushers
    // have an extra gap to cover. Keep the wrap behind the first rusher.
    if(pair.first.role==='NT'||pair.loop.role==='NT'){
      const lateral=travel(t,pen?.015:.2,pen?1.24:1.57);
      const vertical=travel(t,pen?.015:.84,pen?1:1.65);
      const y=outer?from.y+(-.65-from.y)*vertical+
        (aim.y+.65)*travel(t,pen?1.1:1.44,Math.max(pen?1.62:1.89,arrival-.11)):from.y+dy*vertical;
      return {x:from.x+dx*lateral,y};
    }
    const horizontal=travel(t,pen?(jack?.33:.015):.18,pen?(jack?1.24:1):1.08);
    const vertical=travel(t,pen?.015:pair.first.role==='JACK'?.73:.55,pen?(jack?.81:.86):1.36);
    // JACK starts a yard deeper. He must close first, then cross. With
    // an edge pickup by the back, carry the rush past the tackle before
    // bending toward the back's set point.
    let y=from.y+dy*vertical;
    if(jack&&pen)y=from.y+(-.15-from.y)*vertical+(aim.y+.15)*travel(t,.79,1.19);
    else if(outer)y=from.y+(-.78-from.y)*vertical+
      (aim.y+.78)*travel(t,pen?.94:1.25,Math.max(pen?1.46:1.7,arrival));
    return {x:from.x+dx*horizontal,y};
  }
  if(blitz){
    if(follow){
      // Inside-out pressure. Step downhill, let the long wrap clear
      // the entry, then fit the uncovered lane behind the looper.
      const length=Math.hypot(dx,dy),approach=1.9,step=approach/Math.max(approach,length);
      const k=step*travel(t,.04,.49)+(1-step)*travel(t,.88,Math.max(arrival,1.49,.88+(length-approach)/5.2));
      return {x:from.x+dx*k,y:from.y+dy*k};
    }
    const k=travel(t,.04,Math.max(arrival,.04+Math.hypot(dx,dy)/5.2));
    return {x:from.x+dx*(from.x===0?travel(t,.04,1.06):k),y:from.y+dy*k};
  }
}

// A short boundary split can put an edge rusher on the slot's release.
// Give the rusher a shoulder to take before that release. All route vertices
// and all protection owners remain fixed. Cache only the first two seconds.
export function releaseLanes(rush:DefenderV4[],at:(t:number)=>{rush:Yards[],fixed:Yards[]}) {
  const hz=30, count=60;
  const steps=Array.from({length:count+1},(_,i)=>at(i/hz));
  const changed=new Set<DefenderV4>();
  for(let round=0;round<8;round++){
    let busy=false;
    for(const [j,p] of rush.entries()){
      let frame=0,worst=.93,moveX=0,moveY=0;
      for(let n=1;n<count;n++){
        const {fixed,rush:paths}=steps[n],here=paths[j];
        for(let i=-fixed.length;i<paths.length;i++){
          if(i===j)continue;
          const mark=i<0?fixed[-i-1]:paths[i];
          const dx=here.x-mark.x,dy=here.y-mark.y;
          if(Math.abs(dx)>=worst||Math.abs(dy)>=worst)continue;
          const gap=Math.hypot(dx,dy);
          if(gap>=worst)continue;
          frame=n;
          worst=gap;
          moveX=gap<.35?(Math.sign(dx)||-Math.sign(p.at.x)||1):dx/gap;
          moveY=gap<.35?0:dy/gap;
        }
      }
      if(!frame)continue;
      busy=true;
      changed.add(p);
      const push=1.01-worst;
      for(let n=1;n<=count;n++){
        const pos=steps[n].rush[j],prev=steps[n-1].rush[j];
        const w=push*travel(n,0,Math.min(10,frame))*(1-travel(Math.abs(n-frame),0,18));
        const x=pos.x+moveX*w-prev.x,y=pos.y+moveY*w-prev.y;
        const limit=Math.max(1,Math.hypot(x,y)*hz/6.6);
        steps[n].rush[j]={x:prev.x+x/limit,y:prev.y+y/limit};
      }
    }
    if(!busy)break;
  }
  return (p:DefenderV4,t:number)=>{
    if(t<=0||t>=count/hz||!changed.has(p))return;
    const j=rush.indexOf(p),tick=t*hz,n=Math.floor(tick);
    const a=steps[n].rush[j],b=steps[n+1].rush[j];
    return {x:a.x+(b.x-a.x)*(tick-n),y:a.y+(b.y-a.y)*(tick-n)};
  };
}
