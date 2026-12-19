import { DEFAULT_FIELD_PROFILE_ID, FIELD_PROFILES, formationOf, type FieldProfile, type PlayDocV4 } from './playDocumentV4';
import { callParts } from './callRules';
import { fieldCenterX } from './receiverSplits';
import { slotsFor, strengthOf } from './formations';
import type { CoverageId, Defender, DefenderRole, Formation, Yards } from './types';

/** Defenders at or beyond this depth (yd) count as deep. */
const DEEP_YD = 10;
/** Fallback x for a cornerback when the formation has no #1 on his side. */
const WIDE_YD = 18;

const CB_DEPTH: Record<CoverageId, number> = { 'cover-0': 1, 'cover-1': 1, 'cover-2': 5, 'cover-3': 7, 'cover-4': 7 };

import {supportsFrontCoverage} from './content/fronts';
export {frontName,isLiveFront,liveFronts,supportsFrontCoverage,type FrontId} from './content/fronts';

type BaseRole=Exclude<DefenderRole,'NICKEL'|'JACK'|'DT-W'|'NG-S'|'NG-W'>;
// A six-rusher pass must replace the weak inside backer before the snap.
// Use the same saved shell for authoring, hash changes and install checks.
export function alignPlayDefense(play:PlayDocV4,coverage:CoverageId):Defender[]{
  const formation=formationOf(play), d=play.defense;
  const defenders=alignDefense(coverage,formation,FIELD_PROFILES[play.fieldProfileId],play.ball.hash,d?.frontId);
  if(d?.coverageId!==coverage||play.concept?.family==='run')return defenders;
  const {pressure,disguise}=callParts(d.packageId);
  if(pressure!=='double-fire')return defenders;
  const s=strengthOf(formation)==='right'?1:-1, slots=slotsFor(formation);
  const weak=slots.get('weak-2'),third=slots.get('strong-3'),strong2=slots.get('strong-2');
  const shell=d.rotation??coverage;
  // Under double-fire on 4-3 Over with a three-deep shell (Cover 3 or roll-3),
  // SS vacates strong flat so SAM takes over strong flat and must clear 5-tech DE-S (5.6 yd).
  if(d.frontId==='43-over'&&shell==='cover-3'&&strong2){
    const sam=defenders.find(p=>p.role==='SAM');
    if(sam){
      const apex=(strong2.at.x+s*4.6)/2;
      sam.at={x:s*Math.max(5.7,Math.abs(apex)),y:sam.at.y};
    }
  }
  if(coverage!=='cover-3')return defenders;
  const safety=defenders.find(p=>p.role==='SS');
  if(safety){
    // In man against Trips the same safety bumps across to #3. Asking
    // him to carry that release from the far side leaves a false window.
    // On 3-4 Odd, weak-flat SS must clear weak-edge rusher JACK (6.6 yd).
    const weakEdgeFloor=d.frontId==='34-base'?6.7:5.7;
    safety.at=disguise==='man-free'&&third&&!weak?
      {x:third.at.x-s*1.5,y:6.5}:
      {x:-s*Math.max(weakEdgeFloor,((weak?Math.abs(weak.at.x):8)+4.6)/2),y:6};
  }
  return defenders;
}

/** All distances in yards from the ball. Field strength follows the play, even on a hash. */
export function alignDefense(coverage: CoverageId, f: Formation, field: FieldProfile = FIELD_PROFILES[DEFAULT_FIELD_PROFILE_ID],
  hash: 'middle' | 'left' | 'right' = 'middle', frontId:string = '43-over'): Defender[] {
  if(!supportsFrontCoverage(frontId,coverage))return [];
  const center = fieldCenterX(field, hash);
  const slots = slotsFor(f);
  const s = strengthOf(f) === 'right' ? 1 : -1;
  const x = (slot: Parameters<typeof slots.get>[0]) => slots.get(slot)?.at.x;
  const strong2 = x('strong-2');
  const weak2 = x('weak-2');
  const apex = strong2 === undefined ? s * 5 : (strong2 + s * 4.6) / 2;
  // An outside-flat defender aligned from apex must keep outside leverage on the 5-tech DE-S (5.6 yd).
  // Inside-hook SAM in Cover 0/1/2/3 keeps raw apex; only flat-responsible SAM (Cover 4) and SS (Cover 3) clear DE-S.
  const flatApex = strong2 === undefined ? apex : s * Math.max(5.7, Math.abs(apex));

  const at: Record<BaseRole, Yards> = {
    'DE-S': { x: s * 5.6, y: 1.3 },
    'DT-S': { x: s * 2.9, y: 1.3 },
    NT: { x: -s * 0.8, y: 1.3 },
    'DE-W': { x: -s * 5.6, y: 1.3 },
    SAM: { x: coverage === 'cover-4' ? flatApex : apex, y: 4.5 },
    MIKE: { x: s * 1.5, y: 4.5 },
    WILL: { x: -s * 3.5, y: 4.5 },
    'CB-S': { x: (x('strong-1') ?? s * WIDE_YD) + s, y: CB_DEPTH[coverage] },
    'CB-W': { x: (x('weak-1') ?? -s * WIDE_YD) - s, y: CB_DEPTH[coverage] },
    SS: { x: 0, y: 0 },
    FS: { x: 0, y: 0 },
  };

  switch (coverage) {
    case 'cover-0':
      at.SS = { x: strong2 ?? apex, y: 5 };
      at.FS = { x: x('back') ?? 0, y: 6 };
      break;
    case 'cover-1':
      at.SS = { x: strong2 ?? apex, y: 6 };
      at.FS = { x: 0, y: 13 };
      break;
    case 'cover-2':
      at.SS = { x: center + s * field.hashFromCenterYd, y: 12 };
      at.FS = { x: center - s * field.hashFromCenterYd, y: 12 };
      break;
    case 'cover-3':
      at.SS = { x: flatApex, y: 6 };
      at.FS = { x: 0, y: 13 };
      break;
    case 'cover-4':
      at.SS = { x: (strong2 ?? s * field.hashFromCenterYd) * 0.6, y: 10 };
      at.FS = { x: weak2 === undefined ? -s * field.hashFromCenterYd : weak2 * 0.6, y: 10 };
      break;
  }

  if(frontId!=='43-over'){
    const player=(role:DefenderRole,x:number,y:number):Defender=>({role,at:{x:x===0?0:x*s,y},deep:y>=DEEP_YD});
    const inherit=(role:BaseRole):Defender=>({role,at:at[role],deep:at[role].y>=DEEP_YD});
    // Never stack the overhang on the safety. In our three-deep call SS rotates
    // weak. On two-high calls both safeties keep their field landmarks.
    // Perimeter flat/force overhangs clear their side's edge rusher (5.6 yd DE-S in 4-2-5,
    // 6.7 yd DE-S/DE-W in 5-3 Youth, and 6.6 yd weak JACK in 3-4 Odd).
    const strongEdgeFloor = frontId === 'youth-53' ? 6.8 : 5.7;
    const weakEdgeFloor = frontId === 'youth-53' ? 6.8 : frontId === '34-base' ? 6.7 : 5.7;
    const strongApex=Math.max(strongEdgeFloor,(s*(strong2??s*8)+4.6)/2);
    const weakApex=Math.max(weakEdgeFloor,(-s*(weak2??-s*8)+4.6)/2);
    const corners=[inherit('CB-S'),inherit('CB-W')];
    const secondary=[...corners,coverage==='cover-3'?player('SS',-weakApex,6):inherit('SS'),inherit('FS')];
    if(frontId==='nickel-425')return [
      inherit('DE-S'),inherit('DT-S'),player('NT',-.9,1.3),inherit('DE-W'),
      player('NICKEL',strongApex,5),player('MIKE',1.8,4.5),player('WILL',-2.2,4.5),...secondary,
    ];
    if(frontId==='34-base')return [
      player('DE-S',4.8,1.3),player('JACK',-6.6,2.4),player('NT',0,1.3),player('DE-W',-4.8,1.3),
      player('SAM',strongApex,4.5),player('MIKE',2,4.5),player('WILL',-2,4.5),...secondary,
    ];
    if(frontId==='youth-53')return [
      player('DE-S',6.7,1.3),player('DT-S',2.9,1.3),player('NT',0,1.3),player('DE-W',-6.7,1.3),
      player('SAM',strongApex,4.5),player('MIKE',0,4.5),player('WILL',-weakApex,4.5),
      ...corners,player('DT-W',-2.9,1.3),inherit('FS'),
    ];
    return [
      player('DE-S',7,1.3),player('DT-S',3.5,1.3),player('NG-S',1.2,1.3),player('DE-W',-7,1.3),
      player('NG-W',-1.2,1.3),player('MIKE',3.1,4.5),player('WILL',-3.1,4.5),
      ...corners,player('DT-W',-3.5,1.3),inherit('FS'),
    ];
  }
  const order: BaseRole[] = ['DE-S', 'DT-S', 'NT', 'DE-W', 'SAM', 'MIKE', 'WILL', 'CB-S', 'CB-W', 'SS', 'FS'];
  return order.map(role => ({ role, at: at[role], deep: at[role].y >= DEEP_YD }));
}

/** Hash-relative drops are measured from field center, then converted to
 * ball-relative coordinates. Reject a missing landmark instead of snapping it. */
export function resolveZoneDrop(field: FieldProfile, landmark: 'inside-hash-2', depthYd: number,
  side: 'left' | 'right', ballHash: 'middle' | 'left' | 'right' = 'middle'): Yards | undefined {
  if (landmark !== 'inside-hash-2' || !Number.isFinite(depthYd) || depthYd < 0 ||
      !Number.isFinite(field.hashFromCenterYd) || field.hashFromCenterYd < 2 ||
      field.hashFromCenterYd >= field.widthYd / 2) return;
  const center = fieldCenterX(field, ballHash);
  return { x: (side === 'left' ? -1 : 1) * (field.hashFromCenterYd - 2) + center, y: depthYd };
}
