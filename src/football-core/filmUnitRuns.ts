import type { UnitModel } from './filmUnits';
import { Walkthrough, transfer, type Mark } from './filmUnitMotion';

export function gapExample(kind:'counter'|'power'|'lead', c:Record<string,string>, mirrored:boolean):UnitModel {
  const counter=kind==='counter', lead=kind==='lead', power=kind==='power';
  const end=lead?3.5:counter?4.1:3.75;
  const walk=new Walkthrough(end,mirrored);
  const add=walk.role.bind(walk);
  const warn=(msg:string)=>walk.warnings.push(msg);
  // Every fork is explicit. Empty choices show only a draft rehearsal.
  const fit=c.def_single_high_run_fit;
  const resolvedFit=['uniform_box_force','split_counter_spill_vs_lead_lever','uniform_spill_overlap'].includes(fit);
  const split=fit==='split_counter_spill_vs_lead_lever';
  const spill=fit==='uniform_spill_overlap'||(split&&!lead);
  const answer=c.gap_edge_spill_response;
  const bounce=counter&&spill&&answer==='log_and_bounce';
  const bend=power&&c.power_edge_pressure_override==='allow_outside_bend_if_lb_sealed';
  const backside=c.backside_gap_protection_rule;
  const switchPull=!lead&&backside==='center_pull_switch_vs_over';
  const hingeOnly=power||backside==='c_back_lt_weak_b_flag_edge';
  const travel=!lead&&c.mirror_puller_convention==='traveling_puller_athlete';
  if(!resolvedFit)
    warn('Coach Choice Needed · Confirm the single-high run fit. Variation stays held until the staff technique is selected.');
  if(counter&&!['log_and_bounce','stay_tight_inside'].includes(answer))
    warn('Coach Choice Needed · What is the answer to a spill?');
  if(power&&!['strict_inside_insert_by_rule','allow_outside_bend_if_lb_sealed'].includes(c.power_edge_pressure_override))
    warn(c.power_edge_pressure_override==='qb_or_rpo_solves_edge'
      ? 'A QB or RPO answer needs a separate install. This Power rep shows the base insert only.'
      : 'Coach Choice Needed · Confirm the Power insert or pressure adjustment.');
  if(!lead){
    if(!switchPull&&!['c_back_lt_hinge_te_seal','c_back_lt_weak_b_flag_edge'].includes(backside))
      warn('Coach Choice Needed · Confirm who protects the vacated gaps.');
    if(power&&backside==='c_back_lt_hinge_te_seal')
      warn('11 personnel has no backside tight end. Choose a weak B and edge answer.');
    if(!travel&&c.mirror_puller_convention!=='fixed_ol_positions')
      warn('Coach Choice Needed · Choose the puller when mirrored.');
  }
  const weakGuard=mirrored&&!travel?'O-RG':'O-LG';
  const frontGuard=mirrored&&!travel?'O-LG':'O-RG';
  const weakTackle=mirrored?'O-RT':'O-LT';
  const frontTackle=mirrored?'O-LT':'O-RT';
  const puller=switchPull?'O-C':weakGuard;
  const side=mirrored?'left':'right';
  const line=(x:number,y:number,bx:number,by:number):Mark[]=>
    [[0,x,-.35],[.44,bx,by],[end,bx+.18*(bx-x),y]];
  const lock=(id:string,label:string,job:string,key:string,path:Mark[],replacement?:string)=>
    add(id,label,job,key,'Step into your assigned gap.','The defender crosses your face.',
      'Keep your feet moving and stay between him and the runner.','Hold your lane through the cut.',path,replacement);
  const olLabel=(id:string)=>id.slice(2);
  // R001 under-center GH Counter, R006 I-back Lead, R007 gun Power.
  if(lead){
    lock(weakGuard,olLabel(weakGuard),'Secure weak A','Weak inside tackle',line(-1.45,.6,-1.65,.1));
    lock('O-C','C','Snap and work to the middle backer','Inside shade to middle linebacker',
      [[0,0,-.35],[.55,-.15,.4],[1.55,-.12,2.2],[end,.55,3.15]]);
  }else{
    const inside=switchPull?weakGuard:'O-C';
    const pullX=switchPull?0:-1.45;
    const target=counter?(bounce?4.55:spill?5.72:6.2):(bend?5.5:.87);
    const pullPath:Mark[]=counter
      ? [[0,pullX,-.35],[.36,pullX+.65,-1.35],[1.25,3.2,-1.3],[1.9,target,-.1],[end,target+(bounce?-.55:.55),1.12]]
      : [[0,pullX,-.35],[.38,pullX+.63,-1.37],[.91,1.15,-1.34],
          [1.7,target,bend?-.8:1.8],[2.32,bend?5.62:1.66,bend?-.61:3.13],[end,bend?5.88:2.25,bend?.2:4.1]];
    add(puller,olLabel(puller),counter?(bounce?'Log the edge':spill?'Fit the spill inside':'Kick out the edge'):
      bend?'Bend to pressure':'Pull and insert',counter?'Play-side end':'Inside wall, then edge pressure',
      (switchPull?'Snap and pull ':'Open and pull ')+side+' at guard depth.',
      counter?(spill?'The edge attacks the inside shoulder.':'The edge stays square outside.'):
        'The tackle and tight end have the linebacker walled off.',
      counter?(bounce?'Seal the end inside so the H can wrap outside.':spill?'Fit the end and keep the wrap tight.':'Widen the box defender and clear the alley.'):
        bend?'Staff exception. Bend outside to meet the free rusher.':'Stay with the base call and climb through A.',
      counter?'Keep the wrap lane clear.':bend?'Close the edge.':'Fit the scraping linebacker.',pullPath,inside);
    lock(inside,olLabel(inside),switchPull?'Stay on weak tackle':'Snap and back-block weak A',
      switchPull?'Weak three-technique':'Weak inside shade',line(switchPull?-1.45:0,.52,switchPull?-1.8:-.95,.04),puller);
  }
  add(weakTackle,olLabel(weakTackle),lead?'Cut off weak pursuit':'Hinge through weak B','Inside threat before the end',
    'Close the inside window.',hingeOnly?'Weak B clears.':'The linebacker scrapes away.',
    hingeOnly?'Turn out to check the edge.':'Stay square across the vacated gap.',
    'Keep pursuit off the mesh.',[[0,-2.95,-.35],[.44,-2.62,.02],[1.13,hingeOnly?-3.52:-2.42,.4],
      [end,hingeOnly?-3.9:-2.5,1.55]]);
  lock(frontGuard,olLabel(frontGuard),lead?'Widen the tackle':'Down block','Play-side inside tackle',
    line(1.45,1.19,lead?2.32:power?1.94:1.62,.26));
  if(lead)lock(frontTackle,olLabel(frontTackle),'Wash the edge outside','Play-side end',line(2.95,1.4,3.65,.08));
  else add(frontTackle,olLabel(frontTackle),'Down to second level','Inside shade to play-side backer',
    'Step down beside the guard.','The guard secures the down lineman.','Climb inside the backer.',
    'Wall him off from the pull lane.',[[0,2.95,-.35],[.46,power?2.75:2.37,.38],[1.42,2.93,2.07],[end,3.25,3.6]]);
  if(!power){
    if(hingeOnly)add('O-TE-L','Y','Release to cutoff','Backside linebacker','Stem past the edge.',
      'The tackle hinges back.','Work up to the scrape path.','Keep the linebacker behind the runner.',
      [[0,-4.4,-.35],[.66,-4.97,1.25],[1.48,-3.6,3],[end,-.14,4.6]],weakTackle);
    else lock('O-TE-L','Y','Seal backside end','Backside edge',line(-4.4,.86,-4.53,.04),weakTackle);
  }
  if(!lead)lock('O-TE-R','TE',power?'Wall the linebacker':'Close down inside','Play-side linebacker',
    [[0,4.36,-.35],[.64,3.73,.65],[1.42,3.83,2.08],[end,4.1,3.51]]);
  if(counter)add('O-H','H',bounce?'Wrap outside':'Wrap through the alley','Puller on the edge',
    'Follow the puller under the line.','See the kick or log.',
    bounce?'Round the log outside.':'Turn tight behind the puller.','Lead up to the next linebacker.',
    [[0,-4.46,-1.96],[.65,-2,-2.01],[1.37,1.83,-2.14],[2.18,bounce?6.32:4.66,-1.08],
      [2.74,bounce?7.35:4.93,1.36],[end,bounce?8:5.46,5.49]]);
  if(lead)add('O-FB','FB','Lead through A/B','Play-side inside backer','Insert vertically from the I.',
    'The backer fills downhill.','Fit him head-up.','Keep a hip clear for the tailback.',
    [[0,0,-4.18],[.64,1.12,-2.34],[1.42,1.83,1.45],[2.38,2.02,1.93],[end,2.15,3.53]]);
  const wide=(id:string,label:string,x:number,sign:number)=>add(id,label,'Stalk the perimeter','Near support defender',
    'Release with vertical intent.','The corner settles.','Break down with outside leverage.',
    'Stay between the defender and the ball.',[[0,x,(power&&id==='O-WR-01')||(lead&&id==='O-WR-1')?-.35:-1.47],[.94,x-sign,2.42],[end,x-sign*2.84,6.1]]);
  if(counter)wide('O-WR-R','Z',15,1);
  if(lead){wide('O-WR-1','Z',16,1);wide('O-WR-2','X',10,1);}
  if(power){
    wide('O-WR-01','X',-17,-1);wide('O-WR-02','H',-10,-1);wide('O-WR-03','Z',16,1);
  }
  const mesh=power?.83:lead?1:1.12;
  const meshX=power?.85:lead?.1:-.61;
  const meshY=power?-4.1:lead?-3.24:-3.7;
  const lane=bounce?7.3:counter?4.87:lead?.95:.8;
  const finishX=bounce?8.25:counter?5.25:lead?1.55:1.03;
  const gain=counter?(bounce?4.46:4.14):lead?7.35:5.3;
  add('O-QB','QB','Give and carry out','Tailback pocket',
    power?'Secure the shotgun snap.':'Open away from the point of attack.',
    'The back reaches the mesh.','Put the ball in the near pocket. This is a called run.',
    'Carry the fake away from the run.',[[0,0,power?-4.88:-1.29],[mesh*.56,meshX-.8,meshY+(power?-.55:1)],
      [mesh,meshX-.46,meshY],[mesh+.66,-1.75,meshY-.86],[end,-4.8,-3.7]]);
  add('O-RB','RB',counter?(bounce?'Bounce off the log':'Counter behind the H'):lead?'Follow the fullback':'Press the A gap',
    counter?'H-back and edge':lead?'Fullback hip':'Puller and inside wall',
    counter?'Jab opposite, then cross the mesh.':'Stay downhill into the give.',
    'Secure the exchange.',bounce?'Bend outside behind the wrap.':lead?'Cut off the open hip.':'Get vertical through the crease.',
    'Cover the ball through the finish.',[[0,power?2:0,power?-5.65:-7],[mesh*.55,meshX+(counter?-.42:.72),meshY-(power?.86:2.14)],
      [mesh,meshX+.36,meshY-.25],...(counter?[[1.72,2.23,-3.45],[2.52,lane-.35,-1.86]] as Mark[]:[]),
      [counter?2.96:1.8,lane,.26],[end,finishX,gain]]);

  // Defensive reads and pursuit close on the same landmark as the ball.
  const dl=(id:string,label:string,x:number,bx:number,by:number,fx:number,fy:number,job:string)=>
    add(id,label,job,'Near blocker','Read the first step.','The line commits to the down block.',
      'Stay square and work through the near shoulder.','Close the cutback.',[[0,x,.78],[.54,bx,by],[end,fx,fy]]);
  dl('D-DE-L','E',power?-4.07:-5.12,hingeOnly?-3.81:-4.86,.88,hingeOnly?-4.15:-4.7,hingeOnly?2.44:1.8,'Set backside edge');
  dl(counter?'D-NT':'D-DT-L',counter?'N':'DT',switchPull?-2:-.75,switchPull||lead?-1.85:-.95,1.05,
    switchPull||lead?-1.94:-.98,1.45,'Anchor weak A');
  dl('D-DT-R','T',2.13,lead?2.61:power?1.98:1.59,1.23,lead?2.8:power?2.12:1.52,2.17,'Squeeze down blocks');
  const edgeX=power?5.33:spill?4.61:6.28;
  const lever=lead&&split;
  const leadUnresolved=lead&&!resolvedFit;
  if(leadUnresolved){
    add('D-DE-R','DE','Coach Choice Needed','Near blocker',
      'Hold base alignment until the Lead fit is selected.','The line commits to the down block.',
      'Confirm Box, Lever or Spill with the coach.','Wait for the staff fit call.',
      [[0,4,.78],[1.53,4,.78],[end,4,.78]]);
  }else if(lead)dl('D-DE-R','DE',4,spill?3.24:3.98,1,4.32,2.36,spill?'Squeeze the edge':'Box the edge');
  else add('D-DE-R','DE',power?'Edge pressure':spill?'Spill the kick':'Box the kick','Tight end and puller',
    power?'Rush outside the tight end.':'Read the down step.',
    power?'The puller turns up.':'The puller arrives.',
    power?'Attack the free edge.':spill?'Take the inside half and force the ball wider.':'Keep the outside shoulder clear.',
    power&&!bend?'Chase the mesh from behind.':'Maintain the edge fit.',
    power?[[0,5.44,.83],[1.57,edgeX,.28],[end,bend?5.87:2.44,bend?1.22:-.4]]:
      [[0,5.58,.82],[.98,edgeX,.8],[1.9,spill&&!bounce?5.71:edgeX,.91],[end,bounce?edgeX-.62:6.74,2.01]]);
  add('D-LB-R','LB',
    leadUnresolved?'Coach Choice Needed':lever?'Inside lever':spill?'Spill and replace':'Fill the front side',
    lead?'Fullback':'Near guard to puller',
    leadUnresolved?'Hold base alignment until the Lead fit is selected.':lever?'Attack the fullback’s inside hip.':'Step downhill.',
    lead?'The fullback inserts.':'The pull crosses the center.',
    leadUnresolved?'Confirm Box, Lever or Spill with the coach.':
      lever?'Hold inside leverage on the plug and force the ball to outside help.':
      spill?'Force the runner to your overlap.':'Close downhill on the crease.',
    leadUnresolved?'Wait for the staff fit call.':'Keep the runner in the fit.',
    leadUnresolved?[[0,2.89,4.74],[1.42,2.89,4.74],[end,2.89,4.74]]:
      lever?[[0,2.89,4.74],[1.42,1.58,2.55],[1.8,1.72,2.92],[end,2.15,4.72]]:
      [[0,2.89,4.74],[1.42,lead?1.9:3.45,lead?2.38:3.12],[end,lead?2.44:3.69,4.56]],
    lever?'D-S':spill?'D-LB-L':undefined);
  if(leadUnresolved){
    add('D-LB-L','W','Coach Choice Needed','Backside guard and back',
      'Hold base alignment until the Lead fit is selected.','The back commits to the run.',
      'Confirm Box, Lever or Spill with the coach.','Wait for the staff fit call.',
      [[0,-3.25,4.43],[1.53,-3.25,4.43],[end,-3.25,4.43]]);
  }else{
    add('D-LB-L','W',spill?'Overlap the spill':'Scrape for cutback','Backside guard and back',
      'Read across the backfield.','The back commits to the run.',
      spill?'Work over the top of the fit.':'Stay inside the runner.',
      'Close down the near hip.',[[0,-3.25,4.43],[1.6,-.18,4.62],[end,finishX-.85,gain+(counter&&!bounce?1.28:.38)]]);
  }
  if(lead)add('D-LB-M','M',
    leadUnresolved?'Coach Choice Needed':lever?'Scrape behind inside lever':spill?'Plug inside the spill':'Fit inside-out',
    'Fullback track',
    leadUnresolved?'Hold base alignment until the Lead fit is selected.':
      lever?'Read the fullback insert and stay square behind inside lever.':'Stay square to the insert.',
    'The ball declares.',
    leadUnresolved?'Confirm Box, Lever or Spill with the coach.':
      lever?'Scrape over the top behind D-LB-R to close the crease and cutback.':
      spill?'Plug the inside crease while the edge spills outside.':'Stay square inside the fullback and close cutback.',
    leadUnresolved?'Wait for the staff fit call.':'Close the cutback.',
    leadUnresolved?[[0,-.6,4.8],[1.58,-.6,4.8],[end,-.6,4.8]]:
      lever?[[0,-.6,4.8],[1.53,.12,3.72],[1.8,.28,3.92],[end,.72,5.25]]:
      [[0,-.6,4.8],[1.58,-.34,3.17],[end,.25,4.19]],
    lever?'D-LB-R':undefined);
  const support=(id:string,label:string,x:number,y:number,fx:number,fy:number,job:string)=>
    add(id,label,job,'Receiver release to ball','Hold leverage.','The back clears the mesh.',
      'Take an inside-out pursuit angle.','Stay on the runner’s near hip.',
      [[0,x,y],[1.1,x*.94,y-.57],[end,fx,fy]]);
  if(counter||power)support(counter?'D-SS':'D-OVH-L','SS',-8,8,-1.65,6.68,'Hold cutback support');
  if(lead&&lever){
    add('D-S','S','Outside lever','Fullback insert and play-side edge',
      'Trigger downhill with outside leverage.','D-LB-R holds inside lever on the plug.',
      'Cap the outside hip and force any bounce back inside.','Keep the runner inside your outside shoulder.',
      [[0,8,8.4],[1.1,6.45,6.35],[1.53,5.65,5.35],[1.8,5.15,4.85],[end,finishX+2.35,gain-.35]],'D-LB-R');
  }else if(leadUnresolved){
    add('D-S','S','Coach Choice Needed','Receiver release to ball',
      'Hold base alignment until the Lead fit is selected.','The back clears the mesh.',
      'Confirm Box, Lever or Spill with the coach.','Wait for the staff fit call.',
      [[0,8,8.4],[1.53,8,8.4],[end,8,8.4]]);
  }else{
    support(counter?'D-S2':power?'D-OVH-R':'D-S','S',8,8.4,finishX+1.22,gain+.44,
      spill?'Close the bounce':'Fit the alley');
  }
  if(leadUnresolved){
    add('D-FS','FS','Coach Choice Needed','Receiver release to ball',
      'Hold base alignment until the Lead fit is selected.','The back clears the mesh.',
      'Confirm Box, Lever or Spill with the coach.','Wait for the staff fit call.',
      [[0,0,14],[1.53,0,14],[end,0,14]]);
  }else{
    support(power?'D-DB-02':'D-FS','FS',0,14,spill?finishX:finishX-.45,gain+(spill?2.29:2.73),
      spill?'Clean up the spill':'Cap the middle');
  }
  support(power?'D-DB-01':'D-CB-L','CB',-15,6.2,power?-13.55:-6.41,7.2,'Protect the reverse');
  support(power?'D-DB-03':'D-CB-R','C',15,6.45,counter?12.11:13.26,7.19,'Play outside-in');

  const snap=power?.36:.18;
  return walk.build([{time:0,label:'Snap'},{time:mesh,label:'Give'},
    {time:counter?1.9:1.53,label:counter?(spill?'Spill':'Box'):lead?'Insert':bend?'Bend outside':'Base insert'},
    {time:counter?2.96:1.8,label:'Crease'},{time:end,label:'Whistle'}],(t,p)=>{
    if(t<snap)return {...transfer({x:0,y:0},p['O-QB'],t/snap,.95),z:.26+.69*t/snap};
    return transfer(p['O-QB'],p['O-RB'],(t-mesh+.15)/.3);
  });
}
