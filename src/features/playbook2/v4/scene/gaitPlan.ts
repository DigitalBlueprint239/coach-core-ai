import type { PlayDocV4 } from '../../../../football-core';
import { ZONE_CLOCK } from '../../../../football-core/runGame';
import { positionOnTrack } from '../../../../football-core/timelineV4';
import { hipsFacing } from './body';
import { routeFacing, teachingMotion } from '../../../../football-core/teachingMotion';
import { resolveRehearsal } from '../../../../football-core/zoneRehearsal';
import { buildFootwork, type FootPose } from './footwork';
import { routeBreaks } from './filmMotion';

// Share the expensive rehearsal samples while the feet are being planned.
// Drop that temporary table before the first render. At runtime all players
// ask for the same time, even when the coach scrubs backwards.
export function gaitPlan(play: PlayDocV4, fit: boolean, model = resolveRehearsal(play)) {
  const sample = (time: number) => ({
    time, positions: model.sample(time).positions, motion: teachingMotion(play, model, time, fit),
  });
  let table: Map<number, ReturnType<typeof sample>> | undefined = new Map();
  let last: ReturnType<typeof sample> | undefined;
  function at(time: number) {
    if (last?.time === time) return last;
    last = table?.get(time) ?? sample(time);
    if (table && table.size < 300) table.set(time, last);
    return last;
  }
  const offense = new Map<string, (time: number) => FootPose>();
  const defense = new Map<string, (time: number) => FootPose>();
  const pass = !!at(0).motion.pass;
  const runEnd = pass || model.finish || model.liveMotion ? model.duration : Math.min(model.duration, ZONE_CLOCK.landmark);
  const contact = at(Math.min(runEnd,pass ? .95 : ZONE_CLOCK.combo)).motion.contacts;
  const engaged = {
    offense:new Set(contact.filter(c=>c.weight>.45).map(c=>c.offenseId)),
    defense:new Set(contact.filter(c=>c.weight>.45).map(c=>c.defenseId)),
  };
  for (const p of play.players) {
    const route = model.routes.find(r => r.playerId === p.id);
    if(route && model.finish){
      offense.set(p.id,buildFootwork(time=>{
        const pose=at(time);
        return {at:pose.positions[p.id],heading:pose.motion.facing[p.id]};
      },model.duration,p.role,false,routeBreaks(route.path),p.role==='RB'?'route':undefined,true));
      continue;
    }
    if (route) {
      // A long custom route needs only this player's samples. Don't retain
      // full 22-player scenes for every tick of a receiver's path.
      offense.set(p.id, buildFootwork(time => ({
        at: positionOnTrack(route,time), heading: routeFacing(route,time),
      }), route.endsAt, p.role, false, routeBreaks(route.path), pass && p.role === 'RB' ? 'route' : undefined));
      continue;
    }
    const job = !pass ? undefined : p.role === 'QB' ? 'drop' : p.role === 'RB' ? 'scan' :
      /^(LT|LG|C|RG|RT)$/.test(p.role) ? 'set' : undefined;
    offense.set(p.id, buildFootwork(time => {
      const { positions, motion } = at(time);
      const heading = hipsFacing(p.role, motion.facing[p.id] ?? 0, motion.available, pass ? time : undefined);
      return { at: positions[p.id] ?? p.at, heading };
    }, job || model.paths[p.id] || model.perimeter?.jobs[p.id] ? runEnd : 0,
    p.role, engaged.offense.has(p.id), undefined, job, !!model.finish));
  }
  for (const p of play.defense?.defenders ?? []) {
    defense.set(p.id, buildFootwork(time => {
      const { motion } = at(time);
      return { at: motion.defense[p.id] ?? p.at, heading: motion.facingDefense[p.id] ?? Math.PI };
    }, model.finish || fit || pass ? runEnd : 0, p.role, (!!model.finish || fit || pass) && engaged.defense.has(p.id), undefined,
    pass && /^(DE-S|DE-W|DT-S|NT)$/.test(p.role) ? 'rush' : undefined, !!model.finish));
  }
  table = undefined;
  return { play, fit, model, offense, defense, at };
}
