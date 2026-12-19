import {calledCoverage} from './calledCoverage';
import {isPassRusher} from './passFront';
import type {PlayDocV4, PlayPlayerV4} from './playDocumentV4';
import type {Yards} from './types';

const distance=(a:Yards,b:Yards)=>Math.hypot(a.x-b.x,a.y-b.y);

// Use the same outside-in matches on either side of the snap, including
// a rotation into man-free and the extra inside release in Trips.
export function coverageMatchers(play:PlayDocV4,d:NonNullable<PlayDocV4['defense']>,routes:ReadonlySet<string>) {
  const strong=play.formation.strength==='right'?1:-1;
  const call=calledCoverage(d);
  const rushers=d.defenders.filter(p=>isPassRusher(d,p));
  const receivers=(side:number)=>play.players.filter(p=>routes.has(p.id)&&p.role!=='RB'&&side*p.at.x>0)
    .sort((a,b)=>Math.abs(b.at.x)-Math.abs(a.at.x));
  const wide=receivers(strong),weak=receivers(-strong);
  const manKey:Record<string,PlayPlayerV4|undefined>={
    'CB-S':wide[0],'CB-W':weak[0],SS:wide[1],SAM:wide[2],WILL:weak[1],
    MIKE:play.players.find(p=>p.role==='RB'&&routes.has(p.id)),
  };
  if(call?.one){
    // Work from actual outside-in releases. SS shows weak in the Odd and
    // Nickel shells, so he takes the weak slot instead of crossing the field.
    // The extra underneath help tracks an unbalanced release if a coach
    // moved a receiver without changing his role name.
    for(const role of Object.keys(manKey))delete manKey[role];
    const strongOrder=['CB-S',call.strongSlot,call.third];
    const weakOrder=['CB-W',call.weakSlot];
    // With six rushing, the weak #2 matcher bumps across for a third
    // strong release. An empty weak slot must not erase that match.
    strongOrder.forEach((role,i)=>{if(wide[i])manKey[role]=wide[i];});
    weakOrder.forEach((role,i)=>{if(weak[i])manKey[role]=weak[i];});
    const remaining=play.players.filter(p=>routes.has(p.id)&&!Object.values(manKey).includes(p));
    for(const receiver of remaining){
      const available=d.defenders.filter(p=>!rushers.includes(p)&&p.role!==call.post&&!manKey[p.role])
        .sort((a,b)=>distance(a.at,receiver.at)-distance(b.at,receiver.at));
      if(available[0])manKey[available[0].role]=receiver;
    }
  }
  return {wide,weak,manKey,call};
}
