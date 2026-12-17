import { SPREAD_FORMATIONS } from '../../football-core/content/formations.spread';
import { defenses } from './catalogDefense';

export type DiagramPlayer = {role:string; x:number; y:number; onLine:boolean};
export type DiagramFormation = {
  id:string; name:string; family:string; players:DiagramPlayer[]; aliases:string[];
};

// V4 geometry wins. Legacy IDs are discovery terms, never redirects for a
// saved play. Offset tags and opposite-side versions are not extra schemes.
const alternate:Record<string,string[]> = {
  doubles:['2x2','gun_doubles_right','gun_doubles_left','off-sg-doubles'],
  'trips-right':['3x1','gun_trips_right','gun_trips_left','off-sg-trips-right'],
  'trey-right':['attached trips','off-sg-ace-3x1','off-sg-trey'],
  empty:['3x2','gun_empty_3x2','gun_empty_3x2_left','off-sg-empty-spread'],
};
const spread:DiagramFormation[] = SPREAD_FORMATIONS.map(({id,name,players})=>({
  id,name, family:'Spread',aliases:alternate[id]??[],
  players:players.map(({role,at,onLine})=>({role,...at,onLine})),
}));

// Adapted from the MVP and Smart Playbook shells. The center of the ball
// is (0,0). Depth and splits are schematic. See docs/research/playbook.md.
type Spot = [role:string,x:number,y?:number];
const core:Spot[]=[['LT',-4],['LG',-2],['C',0],['RG',2],['RT',4]];
const under:Spot=['QB',0,-1.7], gun:Spot=['QB',0,-5], pistol:Spot=['QB',0,-3.5];
const x:Spot=['X',-18], z:Spot=['Z',18], flanker:Spot=['Z',18,-1.6];
const y:Spot=['Y',6], h:Spot=['H',-9,-1.6], tail:Spot=['RB',0,-6.5];
const offset:Spot=['RB',-2.7,-5], fb:Spot=['FB',0,-3.8];
const pro='Under center', option='Option', gunSet='Shotgun', heavy='Heavy', pistolSet='Pistol';
function alignment(id:string,name:string,family:string,spots:Spot[],...aliases:string[]):DiagramFormation {
  return {id,name,family,aliases,players:[...core,...spots].map(([role,x,y])=>({role,x,y:y??-.5,onLine:y===undefined}))};
}

export const formations:DiagramFormation[]=[
  ...spread,
  alignment('pro_right','Pro Right',pro,[under,['FB',-2,-4.5],['RB',2,-4.5],x,y,flanker],'pro_left','off-uc-pro-right','off-uc-pro-left','split backs'),
  alignment('i_right','I Right',pro,[under,fb,tail,x,y,flanker],'i_left','off-uc-i-strong','off-uc-i-weak','I formation'),
  alignment('strong_right','Strong I',pro,[under,['FB',2,-3.6],tail,x,y,flanker],'strong_left','offset I'),
  alignment('weak_right','Weak I',pro,[under,['FB',-2,-3.6],tail,x,y,flanker],'weak_left','offset I'),
  alignment('off-uc-i-twins','I Twins',pro,[under,fb,tail,['Y',-6],['X',12,-1.6],z]),
  alignment('ace_right','Singleback Ace',pro,[under,tail,['H',-6],y,['X',-18,-1.6],flanker],'ace_left','off-sb-ace','12 personnel'),
  alignment('off-sb-deuce-close','Deuce Close',pro,[under,tail,['H',-6],y,['X',-10,-1.6],['Z',10,-1.6]]),
  alignment('off-sb-big-twins','Big Twins',pro,[under,tail,['H',-8,-1.6],['Y',-6],['X',12,-1.6],z]),
  alignment('off-uc-wing-t','Wing T',pro,[under,fb,['RB',-3,-4],['WB',8,-1.6],y,x],'Delaware'),
  alignment('off-uc-wishbone','Wishbone',option,[under,fb,['HB',-3,-5.5],['RB',3,-5.5],x,z],'off-uc-full-house'),
  alignment('off-uc-flexbone','Flexbone',option,[under,fb,['A',-6.5,-1.6],['B',6.5,-1.6],x,z],'double slot'),
  alignment('off-uc-power-i','Power I',heavy,[under,fb,['H',3,-3.8],tail,x,y]),
  alignment('off-spec-jumbo','Goal Line',heavy,[under,fb,tail,['H',-6],y,['W',8,-1.6]],'jumbo'),
  alignment('off-spec-wildcat','Wildcat Spread',option,[['WC',0,-5],['RB',-8,-4],x,h,['Y',9,-1.6],z],'direct snap'),
  alignment('gun_bunch_right','Gun Bunch',gunSet,[gun,offset,x,['H',9,-2],['Y',11],['Z',13,-2]],'gun_bunch_left','off-sg-bunch-right'),
  alignment('gun_stack_right','Gun Stack',gunSet,[gun,offset,x,h,['Y',16],['Z',16,-2.4]],'gun_stack_left'),
  alignment('pro_gun_right','Gun Split Backs',gunSet,[gun,['FB',-2.5,-5],['RB',2.5,-5],x,y,flanker],'pro_gun_left'),
  alignment('off-sg-ace-2x2','Gun Ace',gunSet,[gun,['RB',2.6,-5],x,h,y,flanker]),
  alignment('off-sg-trips-te-wing','Trips Wing',gunSet,[gun,offset,x,y,['H',8,-2],flanker]),
  alignment('off-sg-empty-quads','Empty Quads',gunSet,[gun,x,['Y',6,-1.6],['F',11,-1.6],['H',16,-1.6],['Z',21]],'4x1'),
  alignment('off-sg-y-off','Gun Y-Off',gunSet,[gun,offset,x,h,['Y',5.6,-2.3],z],'sniffer'),
  alignment('off-sg-heavy','Gun Heavy',heavy,[gun,['RB',2.6,-5],['H',-6],y,['X',-18,-1.6],flanker]),
  alignment('pistol_right','Pistol Ace',pistolSet,[pistol,tail,x,h,y,flanker],'pistol_left','off-pistol-ace'),
  alignment('off-pistol-doubles','Pistol Doubles',pistolSet,[pistol,tail,x,h,['Y',9,-1.6],z]),
  alignment('off-pistol-trips','Pistol Trips',pistolSet,[pistol,tail,x,['Y',7,-1.6],['H',12,-1.6],z]),
  alignment('off-pistol-strong','Pistol Strong Slot',pistolSet,[pistol,tail,['FB',3,-3.5],x,h,z]),
  alignment('off-pistol-diamond','Pistol Diamond',pistolSet,[pistol,tail,['HB',-3,-4.5],['FB',3,-4.5],x,z]),
  alignment('beast','Beast Base',heavy,[['RB',0,-5],['FB',2,-2.5],['HB',4,-2.5],['WB',6,-2.5],['H',-6],y],'tank'),
  alignment('straight-t','Straight T',pro,[under,['FB',0,-4],['HB',-3,-4],['RB',3,-4],['H',-6],y],'T formation'),
  ...defenses,
  alignment('st-punt-shield','Punt Shield','Special teams',[['W1',-8],['W2',8],['S1',-2,-5],['S2',0,-5],['S3',2,-5],['P',0,-14]],'shield punt'),
  alignment('st-fg-base','Field Goal','Special teams',[['TE1',-6],['TE2',6],['W1',-8,-1.7],['W2',8,-1.7],['H',0,-7],['K',-3,-10]],'PAT'),
];
