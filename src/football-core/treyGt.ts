import {applyGtGroundFinish} from './gtGroundFinish';
import type {PlayDocV4} from './playDocumentV4';
import type {Rehearsal} from './zoneRehearsal';

import {policyFrom} from './filmInstall';
import {flipPlay} from './playEditsV4';
import {newCounterTreyGtPlay, type CounterTreyGtDecisions} from './counterTreyGtRules';
import {resolveCounterTreyGtRehearsal} from './counterTreyGtRehearsal';

export const isTreyGt=(p:PlayDocV4)=>p.concept?.id==='counter-gt@1';
export const gtNames={
  box:'Kick out the end',bounce:'Log and bounce',tight:'Stay tight against spill',
  center:'Pull the center',solo:'Solo down block',boot:'Hold the end with a boot fake',
};
export type GtCall=keyof typeof gtNames;
export function exampleGt(look:'cover-2'|'cover-3',spot:PlayDocV4['ball']['hash'],left:boolean,action:GtCall='box'){
  const spill=action==='bounce'||action==='tight';
  const p=newCounterTreyGtPlay('local-example',{name:'Counter Trey GT · '+gtNames[action],coverageId:look,
    hash:left&&spot!=='middle'?spot==='right'?'left':'right':spot,
    decisions:{
      backsideFit:action==='center'?'center-pull-switch-vs-over':'flag-unblocked-backside-edge',
      playsideFront:action==='solo'?'solo-down-wall':'psg-and-pst-combo-to-will',
      backsideEdgeOwner:action==='boot'?'qb-boot-fake-holds-edge':'backside-te-seals-edge'
    }});
  p.installPolicy=policyFrom('counter',{
    gap_edge_spill_response:action==='bounce'?'log_and_bounce':'stay_tight_inside',
    backside_gap_protection_rule:action==='center'?'center_pull_switch_vs_over':'c_back_lt_weak_b_flag_edge',
    mirror_puller_convention:'fixed_ol_positions',def_single_high_run_fit:spill?'uniform_spill_overlap':'uniform_box_force',
  });
  return left?flipPlay(p):p;
}
// Limited to the demo's explicit GT calls. Recover all variable decisions from
// the validated saved document. Missing choices require staff confirmation.
export function readGt(p:PlayDocV4):CounterTreyGtDecisions|undefined{
 if(p?.concept?.id!=='counter-gt@1'||p.concept.family!=='run'||p.install!==undefined||
    p.formation?.sourceId!=='off-sb-deuce-close'||p.formation.personnel!=='12'||p.installPolicy?.kind!=='counter')return;
 const o=p.installPolicy.install_options;
 const edge=o?.def_single_high_run_fit?.selected, spill=o?.gap_edge_spill_response?.selected, back=o?.backside_gap_protection_rule?.selected;
 if(!['uniform_box_force','uniform_spill_overlap'].includes(edge??'')||
    !['stay_tight_inside','log_and_bounce'].includes(spill??'')||
    !['c_back_lt_weak_b_flag_edge','center_pull_switch_vs_over'].includes(back??'')||
    o?.mirror_puller_convention?.selected!=='fixed_ol_positions')return;
 const job=(role:string)=>{
  const players=p.players.filter(u=>u.role===role);
  if(players.length!==1)return;
  const a=p.assignments.filter(j=>j.playerId===players[0].id&&j.kind==='block');
  if(a.length===1&&a[0].kind==='block')return a[0].rule;
 };
 if(!['left','right'].includes(p.formation.strength))return;
 const side=p.formation.strength==='right'?'R':'L', weak=side==='R'?'L':'R';
 const wall=job(side+'G'), h=job('H'), switchCenter=back==='center_pull_switch_vs_over';
 if(!['down','combo'].includes(wall??'')||wall!==job(side+'T')||!['down','base'].includes(h??'')||
    job('C')!==(switchCenter?'pull-kick':'base')||job(weak+'G')!==(switchCenter?'base':'pull-kick')||
    job(weak+'T')!=='pull-lead')return;
 const box=edge==='uniform_box_force';
 return {kickOrLog:box?'kick-out-default':spill==='log_and_bounce'?'log-and-bounce-vs-spill':'fit-spill-tight-inside',
   playsideFront:wall==='combo'?'psg-and-pst-combo-to-will':'solo-down-wall',
   insertOwner:'bst-wraps',backsideFit:switchCenter?'center-pull-switch-vs-over':'flag-unblocked-backside-edge',
   defensiveEdgeRule:box?'box-force':'spill-overlap',
   backsideEdgeOwner:h==='base'?'backside-te-seals-edge':'qb-boot-fake-holds-edge',
   handoffMode:'called-handoff',mirrorPullerRule:'fixed-ol-positions'};
}

function paused(p:PlayDocV4,message:string):Rehearsal{
  return {duration:0,jobs:{},events:[],warnings:[message],routes:[],zone:false,paths:{},
    sample:()=>({positions:Object.fromEntries(p.players.map(u=>[u.id,u.at])),headings:{}})};
}
export function gtRehearsal(p:PlayDocV4):Rehearsal{
  const decisions=readGt(p);
  if(!decisions)return paused(p,'Restore the Counter Trey call. Check who kicks, who wraps and who holds the backside end.');
  const result=resolveCounterTreyGtRehearsal(p,decisions);
  if(result.status==='hold')return paused(p,result.holdReasons[0]??'Check the Counter Trey alignment.');
  return applyGtGroundFinish(result)??paused(p,'Check the block and tackle timing before running Counter Trey.');
}
