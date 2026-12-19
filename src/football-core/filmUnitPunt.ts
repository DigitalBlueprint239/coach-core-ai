import { JURISDICTIONS, puntRushPermission } from './jurisdiction';
import { Walkthrough, transfer, type Mark } from './filmUnitMotion';
import type { UnitModel, UnitRole } from './filmUnits';

const kick=2.08, caught=5.94, end=6.95;
const id=(prefix:string,i:number)=>prefix+String(i).padStart(2,'0');

// A formation-only draft check, not a legality determination. No player
// numbers are loaded by the synthetic rehearsal.
export function twoEachSide(players:{x:number;y:number;number?:number}[]){
  const line=players.filter(p=>Math.abs(p.y)<1);
  return line.filter(p=>p.x<0).length>=2&&line.filter(p=>p.x>0).length>=2||
    line.filter(p=>p.number!==undefined&&p.number>=50&&p.number<=79).length>=5;
}

function stationary(rep:UnitModel,message:string):UnitModel{
  return {...rep, warnings:[message],moments:[{time:0,label:'Alignment only'}],
    roles:rep.roles.map(({id,label,side}):UnitRole=>({id,label,side,job:'Alignment only',
      key:'Competition format',first:'Hold your spot.',trigger:'Wait for a permitted format.',
      next:'Confirm the format with the coach.',finish:'No live rep.'})),
    sample:()=>rep.sample(0)};
}

export function puntExample(kind:'punt-block'|'punt-coverage', c:Record<string,string>, mirrored:boolean, delayed:boolean):UnitModel {
  const coverage=kind==='punt-coverage';
  const safety=c.punt_unit_safety_mode;
  const profile=c.jurisdictionId?JURISDICTIONS[c.jurisdictionId]:undefined;
  const teamProfile=c.teamJurisdictionId?JURISDICTIONS[c.teamJurisdictionId]:undefined;
  // Separate staff choice (punt_unit_safety_mode) from competition restriction (puntRushPermission).
  // Live rush requires BOTH explicit competition permission and explicit staff selection.
  const perm=puntRushPermission(c.jurisdictionId,c.teamJurisdictionId);
  const rush=safety==='live_rush_and_block'&&perm.status==='allowed';
  const stop=coverage?end:kick+.55;
  const walk=new Walkthrough(stop,mirrored);
  const add=walk.role.bind(walk);
  if(coverage)lanes(walk,c,rush,delayed);
  else shield(walk,c,rush);
  const lateral=!coverage&&c.punt_protection_overload_rule==='shield_red_black_mirror'?.7:0;
  add('K-P','P','Receive and punt','Snap and protection','Catch the snap at depth.','Control the ball.',
    lateral?'Step to the called A-gap landmark.':'Step straight into the kick.',
    coverage?'Stay deep for the last return lane.':'Finish the swing behind the shield.',
    [[0,0,-13.7],[.79,0,-13.7],[kick,lateral,-11.15],[stop,lateral,coverage?-3.25:-10.68]]);
  const rep=walk.build([
    {time:0,label:'Snap'},{time:1.18,label:coverage?(delayed?'Delayed release':'Clean release'):'Protect'},
    {time:kick,label:'Kick'},...(coverage?[{time:4.64,label:'Sort lanes'},{time:caught,label:'Return'}]:[]),
    {time:stop,label:coverage?'Whistle':'Clear the punter'},
  ],(t,p)=>{
    if(t<.79)return {...transfer({x:0,y:0},p['K-P'],t/.79,.95),z:.29+.66*t/.79};
    if(t<kick)return {...p['K-P'],z:.95};
    if(t<caught)return transfer({x:lateral,y:-11.15},{x:-7,y:26},(t-kick)/(caught-kick),.95,14);
    return {...p['R-RET'],z:.95};
  });
  if(safety==='special_teams_disabled'||perm.status==='disabled')
    return stationary(rep,'Special teams disabled. No punt rep for this format.');
  if(perm.status==='unknown-profile')
    return stationary(rep,'Coach Choice Needed · '+perm.reason);
  if(safety==='live_rush_and_block'&&perm.status==='prohibited')
    return stationary(rep,'Competition restriction · '+perm.reason+' Live rush override is blocked on both kicking and receiving units.');
  if(safety==='live_rush_and_block'&&perm.status==='unverified')
    return stationary(rep,'Official check needed · '+perm.reason);
  if(!coverage&&!rush){
    return stationary(rep,perm.status==='prohibited'
      ? 'Competition restriction · '+perm.reason+' Punt block is off.'
      : 'No rush. Punt block is off until the competition allows it and staff selects live rush.');
  }
  if(!rush&&safety!=='protected_no_rush_punt')rep.warnings.push('Coach Choice Needed · Confirm the competition format. Preview has no rush.');
  if(profile?.governingBody==='NCAA'||teamProfile?.governingBody==='NCAA'){
    const {positions}=rep.sample(0);
    if(!twoEachSide(rep.roles.filter(r=>r.side==='offense').map(r=>positions[r.id])))
      return stationary(rep,'Official check needed · Verify scrimmage kick alignment and numbering.');
    rep.warnings.push('Official check needed · Confirm the numbering exception for this two-sided alignment.');
  }
  return rep;
}

// R011 ends at the kick. The later delayed-side handoff explicitly combines
// a synthetic return with either R008 or R009. The opposite unit is invariant.
function lanes(walk:Walkthrough,c:Record<string,string>,rush:boolean,delayed:boolean) {
  const add=walk.role.bind(walk);
  const rule=c.punt_coverage_contain_model;
  const tie=c.punt_arrival_tie_break;
  const tied=delayed&&c.punt_arrival_tie==='yes';
  const unresolved=tied&&!['outside_leverage_takes_contain','vocal_point_call'].includes(tie);
  const named=rule==='designated_role_contain';
  const missing=!named&&!['arrival_2nd_man_outside_stop','arrival_3rd_man_contain'].includes(rule);
  if(missing)walk.warnings.push('Coach Choice Needed · Choose second arrival, third arrival or the designated gunner.');
  if(unresolved&&!named)walk.warnings.push('Coach Choice Needed · The arrivals are tied. Confirm contain before grading.');
  const exchange=delayed&&!missing&&!named&&!unresolved;
  const second=exchange&&(tied?tie==='outside_leverage_takes_contain':rule==='arrival_2nd_man_outside_stop');
  const owner=exchange?(second?'K-02':'K-03'):'K-G-L';
  const gunner=(left:boolean)=>{
    const sign=left?-1:1;
    const late=left&&delayed;
    const transfer=left&&exchange;
    const delay=late&&rush?'double vice':'late release';
    add(left?'K-G-L':'K-G-R',left?'GL':'GR',transfer?'Fold under contain':late?'Recover outside':'Outside release',
      rush?'Jammer leverage':'Kick signal',!rush?'Wait for the kick.':late?'Work free of the vice.':'Beat the single jammer.',
      late?'Confirm the '+delay+'.':'The ball is kicked.',
      transfer?'Pass outside to '+owner+' and fold in behind.':'Keep the returner inside.',
      transfer?'Trail the first wave.':'Hold the edge.',
      [[0,sign*16,-.35],[.81,sign*(late?16.4:15.3),rush?(late?.4:2.2):-.35],
        [kick,sign*15.25,rush?(late?2.5:8.5):-.35],
        [3.6,sign*14,late?7:rush?12:9.38],[caught,left?(transfer?-13:-14):6,late?17.8:23.8],
        [end,left?(transfer?-9.9:-12.8):2,late&&transfer?19.24:23.4]],transfer?owner:undefined);
  };
  gunner(true);gunner(false);
  const line=(x:number,fx:number,fy:number,arrival:number):Mark[]=>[
    [0,x,-.35],[.56,x,rush?-1.26:-.35],[kick,x,rush?-1.63:-.35],
    [3.42,x+(fx-x)*.13,5.2+(x<0?-x*.42:0)],[arrival,fx,fy-1.7],[end,fx,fy],
  ];
  for(let i=1;i<=3;i++){
    const player=id('K-',i);
    const outside=player===owner;
    const job=!exchange?['First lane','Second lane','Third lane'][i-1]:
      second?['Cut off','Stop outside','Fit the alley'][i-1]:['Heavy','Force','Edge contain'][i-1];
    const finish=outside?'Keep the outside arm free.':i===1?'Close to the returner.':'Fit inside the edge.';
    const target=!exchange?[[-7.15,21.84],[-5.38,20.7],[-3.84,20.32]][i-1]:
      second?[[-7.34,21.82],[-11.2,22.85],[-8,20.48]][i-1]:[[-7.46,22.19],[-8.96,21.37],[-11.8,22.48]][i-1];
    add(player,'K'+i,job,'Gunner release and arrival order','Protect your gap through the kick.',
      delayed?'The near gunner trails.':'The near gunner is free.',
      outside?(tied&&tie==='vocal_point_call'?'Point and call the edge.':'Take over outside contain.'):
        exchange?'Work inside '+owner+'.':'Stay inside the gunner.',finish,
      line(-6.6+i*1.65,target[0],target[1],i===1?5.64:tied?6:5.54+i*.24),
      outside?'K-G-L':exchange?owner:undefined);
  }
  add('K-LS','LS','Snap and cover','Punter','Deliver the snap.','The punt clears protection.',
    'Release through the middle.','Close the cutback.',line(0,-2,19.23,6.08));
  for(let i=1;i<=3;i++)add(id('K-',i+6),'K'+(i+6),'Far coverage lane '+i,'Returner inside shoulder',
    'Secure your gap.','The punt clears protection.','Spread into your coverage lane.','Protect the reverse.',
    line(i*1.65, -1+i*1.85,18.8+i,6.1));
  add('K-PP','PP','Personal protector','Inside gap','Set behind the line.','Kick is away.',
    'Follow the middle lane.','Stay behind the coverage wave.',[[0,0,-4.3],[kick,0,-5.3],[end,-2.3,13.7]]);
  for(let i=1;i<=3;i++){
    const far=i===3;
    const pin=rush&&delayed&&!far;
    const x=far?16:i===1?-16.96:-14.96;
    add(id('R-',i),'R'+i,!rush?'Return support':pin?'Double vice':i===2?'Peel to return':'Single jam',
      'Near gunner',!rush?'Wait until the kick.':pin?'Close the two-man bracket.':'Match the outside release.',
      'The gunner releases.','Recover downfield with space.','Screen the return lane.',
      [[0,x,1.16],[.81,x,rush?(pin?1.3:3.36):1.16],[kick,x,rush?(pin?3.36:9.66):1.16],
        [3.6,far?16:i===1?-17:-14.95,pin?8.65:rush?14:9.25],
        [end,far?5.12:i===1?-16.86:-14.61,far?24.82:i===1?24.15:25.95]]);
  }
  for(let i=4;i<=10;i++){
    const x=(i-7)*1.7;
    const retreat=i===7||i===10;
    const pressure=rush&&!retreat;
    add(id('R-',i),'R'+i,pressure?'Occupy the protector':'Peel into the return',
      'Punt release',pressure?'Show pressure in your lane.':'Stay clear of the kick team.',
      'The ball clears the line.','Turn toward your return lane.','Screen the coverage wave.',
      [[0,x,retreat?4:1.03],[1.25,x,pressure?-.59:retreat?5.1:1.03],[kick,x,pressure?2.82:retreat?7:2.18],
        [4,x-2.75,i<=6?14.35:11.88],[end,-7+(i-7)*1.76,23.74+(i%2)]]);
  }
  add('R-RET','RET','Field the punt','Ball flight','Track the kick.','The ball descends.',
    'Secure the catch before turning.','Press the boundary lane.',
    [[0,-3.6,31],[kick,-4.15,30.25],[caught,-7,26],[end,-8.32,22.77]]);
}

// R002 crease threat. No coverage-lane calls enter this protection drill.
function shield(walk:Walkthrough,c:Record<string,string>,rush:boolean){
  const add=walk.role.bind(walk);
  const call=c.punt_protection_overload_rule;
  const man=call==='pro_style_man_slide';
  const finish=kick+.55;
  if(!man&&call!=='shield_red_black_mirror')
    walk.warnings.push('Coach Choice Needed · Confirm overload protection and the kicking landmark.');
  add('K-LS','LS','Snap and anchor','Interior gap','Snap to the punter.','Interior pressure shows.',
    'Set the inside wall.','Hold through the kick.',
    [[0,0,-.35],[.76,man?-.07:.18,-1.43],[kick,man?-.15:.22,-1.84],[finish,0,-1.22]]);
  for(const sign of [-1,1]){
    const side=sign<0?'L':'R';
    for(let i=1;i<=3;i++){
      const x=sign*i*1.85;
      const bx=x+(man?-.61:sign*.21);
      add(id('K-'+side+'-',i),side+i,man?'Match the near man':'Secure gap '+i,'Near rusher',
        'Set at the snap.','The overload declares.',man?'Match inside and slide the open gap.':'Keep your assigned gap intact.',
        'Stay in protection through kick.',[[0,x,-.35],[.71,bx,-1.16],[kick,bx,-1.86],[finish,bx,-1.21]]);
    }
  }
  for(const sign of [-1,0,1]){
    const side=sign<0?'L':sign>0?'R':'M';
    const x=sign*1.62;
    const bx=x+(man?-.57:.55);
    add('K-PP-'+side,'P'+side,man?'Slide to overload':'Three-man shield','Interior rush seam',
      'Set at shield depth.','The interior rusher declares.',
      man?'Step across and close the overload.':'Stay square on the called landmark.',
      'Protect until the ball leaves the foot.',
      [[0,x,-6.78],[.88,bx,-6.94],[kick,bx,-7.22],[finish,bx,-6.39]]);
  }
  for(let i=1;i<=8;i++){
    const crease=i===4;
    const x=(i-4.5)*1.85;
    const bx=man?x-.6:x;
    const path:Mark[]=crease
      ? [[0,x,1.04],[.7,x,-1.46],[1.51,man?-.64:-.31,-5.88],
        [kick,man?-.63:-.34,man?-6.31:-8.76],[finish,-1.18,man?-5.76:-8.45]]
      : [[0,x,1.06],[.74,bx,-.12],[kick,bx,-.93],[finish,bx,.27]];
    add(id('R-',i),'R'+i,crease?'Pressure the shield seam':'Occupy lane '+i,'Near blocker',
      'Release on the snap.','The wall forms.',
      crease?(man?'Recognize the closed slide.':'Press the interior seam.'): 'Occupy the blocker in your lane.',
      'Break off clear of the punter.',rush?path:[[0,x,1.04],[finish,x,1.04]]);
  }
  for(let i=9;i<=11;i++){
    const x=(i-10)*12;
    add(id('R-',i),'R'+i,'Stay over the top','Ball flight','Hold your depth.','The punt clears the line.',
      'Read the ball.','Stay clear of the rush.',
      [[0,x,i===10?29:7],[kick,x-1,i===10?28.6:9],[finish,x-1.75,i===10?28:10]]);
  }
}
