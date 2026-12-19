// A staff-declared rush and post-snap coverage are teaching scenarios. Keep the
// saved pre-snap coordinates fixed. Never infer a hot throw from a free rusher.
import { callName } from './callRules';
import { inspectPlayV4 } from './checksV4';
import { resetDefensiveTeaching, routeOf } from './playEditsV4';
import type { PlayDocV4 } from './playDocumentV4';
import { drawingKey, type Quarterback } from './quarterback';
import type { CoverageId } from './types';

export const lookName = (id?: CoverageId) => id ? 'Cover ' + id.slice(-1) : 'No defense';
export const pressureBackers = (p: PlayDocV4) => (p.defense?.defenders ?? [])
  .filter(d => ['MIKE','WILL','SAM'].includes(d.role)).sort((a,b) => a.at.x - b.at.x);
export const rushers = (p: PlayDocV4) => pressureBackers(p).filter(d => p.defense?.pressureIds?.includes(d.id));
export function pressureLook(play: PlayDocV4) {
  const d = play.defense;
  if(d?.packageId)return (d.rotation?'':lookName(d.coverageId)+' · ')+callName(d.packageId);
  const extras = rushers(play);
  return lookName(d?.coverageId) + (d?.rotation ? ' → ' + lookName(d.rotation) : '') +
    (extras.length ? ' · Rush ' + extras.map(x => x.role).join(' + ') : '');
}

function change(play: PlayDocV4, defense: NonNullable<PlayDocV4['defense']>) {
  const next = { ...play, defense, read: play.read.some(r => r.focus.startsWith('Target ')) ? [] : play.read };
  delete next.hot;
  return resetDefensiveTeaching(next);
}

export function setRotation(play: PlayDocV4, rotation?: CoverageId): PlayDocV4 {
  if(play.defense?.frontId!=='43-over'||play.defense.packageId)return play;
  if (!play.defense?.coverageId || play.concept?.family === 'run' || (rotation && !/^cover-[0-4]$/.test(rotation))) return play;
  const d = { ...play.defense };
  if (!rotation || rotation === d.coverageId) delete d.rotation;
  else d.rotation = rotation;
  return d.rotation === play.defense.rotation ? play : change(play, d);
}

export function togglePressure(play: PlayDocV4, id: string): PlayDocV4 {
  if(play.defense?.frontId!=='43-over'||play.defense.packageId)return play;
  if (!play.defense?.coverageId || play.concept?.family === 'run' || !pressureBackers(play).some(d => d.id === id)) return play;
  const d = { ...play.defense };
  const chosen = new Set(d.pressureIds);
  if (chosen.has(id)) chosen.delete(id);
  else chosen.add(id);
  if (chosen.size) d.pressureIds = [...chosen].sort();
  else delete d.pressureIds;
  return change(play, d);
}

// This is a short-route filter, not a timing model. A coach confirms leverage,
// availability, and whether the rush really triggers the answer.
export function shortOptions(play: PlayDocV4, qb: Quarterback) {
  return qb.options.filter(option => {
    const route = routeOf(play,option.id);
    return route?.template && ['slant','flat','arrow','swing','out','hitch','stick','snag'].includes(route.template.routeId)
      && route.points.every(pt => pt.y <= 7);
  });
}
export function setHot(play: PlayDocV4, defenderId?: string, playerId?: string): PlayDocV4 {
  if (!defenderId && !playerId) {
    if (!play.hot) return play;
    const next = { ...play };
    delete next.hot;
    return next;
  }
  if (play.defense?.packageId || !playerId || !defenderId || !rushers(play).some(d => d.id === defenderId) ||
    !shortOptions(play,inspectPlayV4(play).qb).some(o => o.id === playerId)) return play;
  return { ...play, hot: { defenderId, playerId, key: drawingKey(play) } };
}
export function hotAnswer(play: PlayDocV4, qb?: Quarterback) {
  const hot = play.hot;
  if (!hot || hot.key !== drawingKey(play)) return;
  const threat = rushers(play).find(d => d.id === hot.defenderId);
  const target = shortOptions(play,qb ?? inspectPlayV4(play).qb).find(o => o.id === hot.playerId);
  if (threat && target) return 'If ' + threat.role + ' comes free, check ' + target.role + ' · ' + target.name + ' · ' + target.side + '. Confirm the lane.';
}
