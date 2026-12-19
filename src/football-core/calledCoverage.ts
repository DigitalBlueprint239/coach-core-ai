// Draft pressure and late-rotation examples. The shell describes the
// number of deep zones. This table supplies the actual players in this call.
// Five-man fire zone reference: USA Football, Brady Grayvold, Jan 31 2019,
// https://blogs.usafootball.com/blog/6996/learn-how-manny-diaz-s-fire-zone-s-helped-miami-lead-the-country-in-tfl-s
import type {PlayDocV4} from './playDocumentV4';
import type {DefenderRole} from './types';
import {callParts} from './callRules';

type Defense=NonNullable<PlayDocV4['defense']>;

export function calledCoverage(d:Defense){
  if(!d.packageId)return;
  const shell=d.rotation??d.coverageId;
  const over=d.frontId==='43-over';
  const nickel=d.frontId==='nickel-425';
  const threeBackers=d.frontId==='youth-53';
  const sixDown=d.frontId==='goal-line-62';
  const {pressure,disguise}=callParts(d.packageId);
  const fire=!!pressure;
  const mike=pressure==='mike-fire';
  const double=pressure==='double-fire';
  // With five rushing only one of these two linebackers can drop. A twist
  // changes lanes up front, never the identities of the coverage players.
  const remaining:DefenderRole=mike?'WILL':'MIKE';
  const one=shell==='cover-1';
  const two=shell==='cover-2';
  const quarters=shell==='cover-4';
  const slot:DefenderRole=nickel?'NICKEL':'SAM';
  // On the alternate fronts SS shows weak underneath. When rolling to
  // halves keep him weak. When showing halves FS can rotate down weak
  // without exchanging sides with the opposite safety.
  const strongSafetyDown=over&&!double;
  const rollWeak=!strongSafetyDown&&disguise==='roll-3';
  const splitWeak=!strongSafetyDown&&disguise==='roll-2';
  const strongHigh:DefenderRole=splitWeak?'FS':'SS';
  const weakHigh:DefenderRole=splitWeak?'SS':'FS';
  const post:DefenderRole=rollWeak?'SS':'FS';
  const strongSlot:DefenderRole=strongSafetyDown?'SS':slot;
  // If WILL fires on Over, MIKE carries the weak slot. When MIKE fires
  // on Nickel or Odd, WILL takes #3 against Trips. Never key the blitzer.
  // With both inside backers committed, SS replaces weak #2 in Doubles
  // or bumps across to #3 in Trips. Neither blitzer can be a coverage key.
  const weakSlot:DefenderRole=strongSafetyDown?(fire?remaining:'WILL'):'SS';
  const third:DefenderRole=double?'SS':over?'SAM':remaining;
  const noHook=sixDown||(threeBackers&&mike)||(double&&shell==='cover-3');
  const strongFlat:DefenderRole=two?'CB-S':sixDown?'MIKE':strongSafetyDown&&!quarters?'SS':slot;
  const weakFlat:DefenderRole=two?'CB-W':rollWeak?'FS':double?'SS':over&&fire?remaining:
    over||threeBackers||sixDown||quarters?'WILL':'SS';
  const inside:DefenderRole=noHook||double&&one?post:two?slot:over&&!quarters?'SAM':remaining;

  function keys(concept:string):{key:DefenderRole;help:DefenderRole}{
    // Key the safety actually capping the posts after the rotation.
    // In man-free the second key is the matchup on the other deep route.
    if(concept==='scissors')return {key:two||quarters?strongHigh:post,help:'CB-S'};
    if(concept==='double-post')return {key:two||quarters?strongHigh:post,help:one?strongSlot:two?weakHigh:'CB-S'};
    if(one){
      switch(concept){
        case 'mesh':return {key:weakSlot,help:strongSlot};
        case 'four-verticals':return {key:strongSlot,help:post};
        case 'flood':case 'stick':return {key:third,help:strongSlot};
        case 'curl-flat':return {key:strongSlot,help:'CB-S'};
        case 'concept-dagger':return {key:weakSlot,help:'CB-S'};
        case 'smash':return {key:'CB-S',help:post};
        default:return {key:'CB-S',help:strongSlot};
      }
    }
    switch(concept){
      case 'mesh':return noHook?{key:strongFlat,help:weakFlat}:
        {key:fire?inside:'MIKE',help:fire?(two&&!double?remaining:weakFlat):'WILL'};
      case 'concept-dagger':return {key:noHook?strongFlat:inside,help:two||quarters?strongHigh:post};
      case 'four-verticals':return {key:two||quarters?strongHigh:post,help:noHook?strongFlat:inside};
      case 'smash':return {key:'CB-S',help:two?strongHigh:strongFlat};
      default:return {key:strongFlat,help:inside};
    }
  }
  return {shell,over,fire,double,one,two,quarters,post,strongHigh,weakHigh,strongSlot,weakSlot,
    third,strongFlat,weakFlat,inside,noHook,keys};
}
