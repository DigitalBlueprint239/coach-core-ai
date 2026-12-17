import type { DiagramFormation } from './catalogFormations';

// Reorient the archived Smart Playbook depth axis so defenders play
// toward the bottom of the screen. The offensive strength is on the right.
type Spot = [role: string, x: number, y: number];
function defense(id: string, name: string, spots: Spot[], ...aliases: string[]): DiagramFormation {
  return {
    id, name, family: 'Defense', aliases,
    players: spots.map(([role, x, y]) => ({ role, x, y, onLine: false })),
  };
}

export const defenses: DiagramFormation[] = [
  defense('def-43-over', '4-3 Over', [
    ['DE1',-5,1],['DT1',-1,1],['DT2',3,1],['DE2',7,1],['SLB',7,5],['MLB',0,5],
    ['WLB',-5,5],['CB1',-18,1],['CB2',18,1],['SS',10,12],['FS',-5,15],
  ]),
  defense('def-43-under', '4-3 Under', [
    ['DE1',-7,1],['DT1',-3,1],['DT2',1,1],['DE2',5,1],['SLB',9,1],['MLB',0,5],
    ['WLB',-5,5],['CB1',-18,1],['CB2',18,1],['SS',10,12],['FS',-5,15],
  ]),
  defense('def-43-stack', '4-3 Stack', [
    ['DE1',-5,1],['DT1',-2,1],['DT2',2,1],['DE2',5,1],['SLB',5,5],['MLB',0,5],
    ['WLB',-5,5],['CB1',-18,1],['CB2',18,1],['SS',10,12],['FS',-5,15],
  ]),
  defense('def-43-cover2', '4-3 Two High', [
    ['DE1',-7,1],['DT1',-2,1],['DT2',2,1],['DE2',7,1],['SLB',7,5],['MLB',0,5],
    ['WLB',-7,5],['CB1',-20,1],['CB2',20,1],['SS',10,14],['FS',-10,14],
  ], '4-3 Cover 2'),
  defense('def-34-base', '3-4 Base', [
    ['NT',0,1],['DE1',-4,1],['DE2',4,1],['OLB1',-7,2],['ILB1',-2,5],['ILB2',2,5],
    ['OLB2',7,2],['CB1',-18,1],['CB2',18,1],['SS',10,12],['FS',-5,15],
  ]),
  defense('def-34-okie', '3-4 Okie', [
    ['NT',0,0.5],['DE1',-4,1],['DE2',4,1],['OLB1',-7,5],['ILB1',-2.5,5],['ILB2',2.5,5],
    ['OLB2',7,5],['CB1',-18,1],['CB2',18,1],['SS',10,12],['FS',-5,15],
  ]),
  defense('def-34-eagle', '3-4 Eagle', [
    ['NT',1,1],['DE1',-3,1],['DE2',3,1],['OLB1',-6,1],['ILB1',-2,5],['ILB2',4,5],
    ['OLB2',7,5],['CB1',-18,1],['CB2',18,1],['SS',10,12],['FS',-5,15],
  ]),
  defense('def-nickel-425', 'Nickel 4-2-5', [
    ['DE1',-7,1],['DT1',-2,1],['DT2',2,1],['DE2',7,1],['LB1',-4,5],['LB2',4,5],
    ['CB1',-18,1],['CB2',18,1],['N',-8,5],['SS',10,12],['FS',-5,15],
  ]),
  defense('def-nickel-335', 'Nickel 3-3-5', [
    ['NT',0,1],['DE1',-4.5,1],['DE2',4.5,1],['MLB',0,5],['SLB',4.5,5],['WLB',-4.5,5],
    ['CB1',-20,1],['CB2',20,1],['S1',-12,8],['S2',12,8],['S3',0,12],
  ]),
  defense('def-nickel-245', 'Nickel 2-4-5', [
    ['DT1',-2.5,1],['DT2',2.5,1],['OLB1',-7,1],['ILB1',-2,5],['ILB2',2,5],['OLB2',7,1],
    ['CB1',-18,1],['CB2',18,1],['N',8,5],['SS',10,12],['FS',-10,15],
  ]),
  defense('def-dime-416', 'Dime 4-1-6', [
    ['DE1',-7,1],['DT1',-2.5,1],['DT2',2.5,1],['DE2',7,1],['LB',0,5],['CB1',-20,1],
    ['CB2',20,1],['N1',-10,5],['N2',10,5],['S1',-12,14],['S2',12,14],
  ]),
  defense('def-dime-326', 'Dime 3-2-6', [
    ['NT',0,1],['DE1',-5,1],['DE2',5,1],['LB1',-3,5],['LB2',3,5],['CB1',-20,1],
    ['CB2',20,1],['N1',-10,5],['N2',10,5],['S1',-12,14],['S2',12,14],
  ]),
  defense('def-spec-46-bear', '46 Bear Front', [
    ['NT',0,1],['DT1',-2,1],['DT2',2,1],['DE1',-4,1],['DE2',4,1],['OLB1',-6,1],
    ['MLB',0,5],['SS',7,5],['CB1',-15,1],['CB2',15,1],['FS',0,15],
  ]),
  defense('def-spec-52-bear', '5-2 Bear', [
    ['NT',0,1],['DT1',-2,1],['DT2',2,1],['DE1',-5,1],['DE2',5,1],['LB1',-3.5,5],
    ['LB2',3.5,5],['CB1',-18,1],['CB2',18,1],['SS',10,12],['FS',-5,15],
  ]),
  defense('def-spec-tite', 'Tite Front', [
    ['NT',0,1],['DE1',-3.5,1],['DE2',3.5,1],['OLB1',-7,5],['ILB1',-2,5],['ILB2',2,5],
    ['OLB2',7,5],['CB1',-18,1],['CB2',18,1],['S1',-10,12],['S2',10,12],
  ]),
  defense('def-spec-goal-line-62', 'Goal Line 6-2', [
    ['NT1',-1,1],['NT2',1,1],['DT1',-3,1],['DT2',3,1],['DE1',-5,1],['DE2',5,1],
    ['LB1',-3,4],['LB2',3,4],['CB1',-8,1],['CB2',8,1],['S',0,8],
  ]),
];
