// Synthetic staff examples for the installed Doubles give only. The assignments
// are choices against these four exact looks, never universal rules for a front.
// Covered/open-gap reference: https://blogs.usafootball.com/blog/590/here
import type {FrontId} from './defense';
import type {LineSlot} from './model';
import type {BlockAssignment,InsideZoneResolution,ZONE_CLOCK} from './runGame';
import type {Defender,DefenderRole} from './types';

export type ExampleFront=Exclude<FrontId,'43-over'>;
export const frontThreat:Record<ExampleFront,string>={
  'nickel-425':'DE-W is unblocked. The QB carries a fake away from the give. Check for backside chase.',
  '34-base':'JACK is unblocked outside the weak tackle. The QB carries a fake away from the give. Check for backside chase.',
  'youth-53':'All five down linemen are covered. MIKE is free inside. WILL can fold from the backside if H cannot reach him.',
  'goal-line-62':'Five linemen block the first five from the play side. DE-W is unblocked. The QB carries a fake away from the give. The slots may not reach MIKE or WILL.',
};

export function isZoneExample(id?:string):id is ExampleFront {
  return !!id && Object.hasOwn(frontThreat,id);
}

const threats:Record<ExampleFront,DefenderRole[]>={
  'nickel-425':['DE-W'],'34-base':['JACK'],'youth-53':['MIKE','WILL'],'goal-line-62':['DE-W','MIKE','WILL'],
};
const down:Record<ExampleFront,DefenderRole[]>={
  'nickel-425':['DE-S','DT-S','NT','DE-W'],
  '34-base':['DE-S','NT','DE-W'],
  'youth-53':['DE-S','DT-S','NT','DT-W','DE-W'],
  'goal-line-62':['DE-S','DT-S','NG-S','NG-W','DT-W','DE-W'],
};

export function frontZone(id:ExampleFront|'43-over',dir:1|-1,defenders:Defender[],
  meshDepth:number,clock:typeof ZONE_CLOCK):InsideZoneResolution|undefined{
  if(defenders.some(d=>!Number.isFinite(d.at.x)||!Number.isFinite(d.at.y)||d.at.y<=0))return;
  // In this Over staff answer the four down linemen and the two inside
  // linebackers use the same blocking count as Nickel. SAM stays on the perimeter.
  const front=id==='43-over'?'nickel-425':id;
  const first=defenders.filter(d=>d.at.y<=2).sort((a,b)=>dir*(b.at.x-a.at.x));
  const roles=new Set(defenders.map(d=>d.role));
  if(defenders.length!==11||roles.size!==11||first.length!==down[front].length||
    first.some((d,i)=>d.role!==down[front][i]||d.at.y<=0||Math.abs(d.at.x)>7||
      (i>0&&d.at.x===first[i-1].at.x))||
    !roles.has('MIKE')||!roles.has('WILL')||!roles.has('FS')||!roles.has('CB-S')||!roles.has('CB-W')||
    (front==='nickel-425'&&(!roles.has(id==='43-over'?'SAM':'NICKEL')||!roles.has('SS')))||
    (front==='34-base'&&(!roles.has('SAM')||!roles.has('JACK')||!roles.has('SS')))||
    (front==='youth-53'&&!roles.has('SAM')))return;
  const tackle=dir===1?'RT':'LT',guard=dir===1?'RG':'LG';
  const backGuard=dir===1?'LG':'RG',backTackle=dir===1?'LT':'RT';
  const blocks:BlockAssignment[]=[];
  const solo=(blocker:LineSlot,target:DefenderRole,rationale:string)=>
    blocks.push({blocker,target,rule:'zone-playside',rationale});
  function pair(holder:LineSlot,release:LineSlot,target:DefenderRole,climbTo:DefenderRole){
    const rationale=holder+' secures '+target+'. Only after control does '+release+' climb to '+climbTo+'.';
    blocks.push({blocker:holder,target,rule:'combo',rationale},{blocker:release,target,rule:'combo',climbTo,rationale});
  }
  solo(tackle,'DE-S','Step to the play side. Keep DE-S outside the run track and stay square.');
  switch(front){
    case 'nickel-425':
      pair(guard,'C','DT-S','MIKE');
      pair(backGuard,backTackle,'NT','WILL');
      break;
    case '34-base':
      blocks.push({blocker:guard,target:null,rule:'zone-playside',climbTo:'MIKE',
        rationale:'No down defender in the play-side gap. Climb directly to MIKE, square up and match his fit.'});
      pair('C',backGuard,'NT','WILL');
      solo(backTackle,'DE-W','Cut off the weak end. JACK stays outside your block.');
      break;
    case 'youth-53':
      solo(guard,'DT-S','Stay on the strong tackle. Control the outside shoulder without leaving for MIKE.');
      solo('C','NT','Snap and cover the head-up nose. Do not leave NT to climb to MIKE.');
      solo(backGuard,'DT-W','Protect the cutback lane against DT-W.');
      solo(backTackle,'DE-W','Stay square on DE-W. Keep backside pursuit out of the lane.');
      break;
    case 'goal-line-62':
      solo(guard,'DT-S','Widen the strong tackle and keep the B gap available.');
      solo('C','NG-S','Snap and take the strong A-gap guard. Keep him inside the press.');
      solo(backGuard,'NG-W','Reach the weak A-gap guard. Do not let him cross your face.');
      solo(backTackle,'DT-W','Step inside to DT-W. DE-W remains free outside.');
      break;
  }
  const tracked=new Set(blocks.flatMap(block=>[block.target,block.climbTo]));
  const unblocked=defenders.filter(d=>!tracked.has(d.role)).map(d=>({
    defender:d.role,reason:threats[front].includes(d.role)?frontThreat[front]:'Outside the line count. Check perimeter leverage.',
  }));
  const convention='Staff example · Draft — Coach Verify. '+frontThreat[front];
  const combos=blocks.some(b=>b.rule==='combo');
  return {
    concept:'inside-zone',front:id==='43-over'?'4-3-over':front,side:'strong',playSide:dir,blocks,unblocked,convention,
    runner:{role:'RB',track:{aimingPoint:'guard-outside-hip',side:'strong',read:'press-and-cut'}},
    ball:[{kind:'snap',to:'qb'},{kind:'handoff',from:'qb',to:'back',meshDepth}],
    timeline:[
      {t:0,event:'snap',detail:'Snap to the quarterback.'},
      {t:.1,event:'line-first-step',detail:'Take the first step on the assigned defender.'},
      {t:clock.mesh,event:'mesh',detail:'The back crosses the quarterback.'},
      {t:clock.combo,event:'combo-climb',detail:combos?'Secure the double team before releasing.':'Stay on the assigned first-level defender.'},
      {t:clock.handoff,event:'handoff',detail:'Called give to the running back.'},
      {t:1.1,event:'runner-press',detail:'Press the play-side guard. '+frontThreat[front]},
    ],
  };
}
