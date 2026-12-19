import { confirmProgression, inspectPlayV4 } from './checksV4';
import { fiveRoles, fiveShape, fiveStudyNames, reverseHash, type FiveId } from './fiveStudy';
import { createPlayDocV4, validatePlayDocV4, type PlayDocV4 } from './playDocumentV4';
import { assignRoute, flipPlay, refitFieldGeometry, setAlignmentAxis, setDefense, setProtect } from './playEditsV4';
import { applyProtection } from './protection';

export type FiveInput = {
  id: FiveId;
  profile: 'hs-11@1' | 'ncaa-11@1';
  hash: PlayDocV4['ball']['hash'];
  look: 'cover-2' | 'cover-3';
  flip?: boolean;
  teamId?: string;
  approveBoundary?: boolean;
  approveHankRelease?: boolean;
  order?: readonly string[];
};

// Create a staff example only. Never rebuild a saved or edited document here.
// A preview can show adjusted landmarks but has no confirmed read until accepted.
export function buildFiveStudy(input: FiveInput) {
  const {id, profile, look, order} = input;
  if ((id !== 'hank' && id !== 'air-96') || !['hs-11@1','ncaa-11@1'].includes(profile) ||
      !['left','middle','right'].includes(input.hash) || !['cover-2','cover-3'].includes(look))
    throw new Error('Choose a supported play, field, hash and look.');
  const hash = input.flip ? reverseHash(input.hash) : input.hash;
  const {source, splits, paths} = fiveShape(id, profile, hash);
  const holds: string[] = [], details: string[] = [];
  const name = id === 'hank' ? 'Hank' : 'Air Raid 96';
  let p = refitFieldGeometry(createPlayDocV4(input.teamId ?? 'local-example', source, name), profile, hash);
  for (const slot of source.players) {
    const x = splits[slot.role];
    if (x === undefined || slot.at.x === x) continue;
    const current = p.players.find(player => player.role === slot.role)!;
    if (current.at.x !== x) p = setAlignmentAxis(p, current.id, 'x', x);
    details.push(slot.role + ' split from ' + Math.abs(slot.at.x) + ' to ' + Math.abs(x) + ' yd.');
  }
  if (hash !== 'middle' && input.approveBoundary !== true)
    holds.push('Review the boundary splits and route endpoints.');
  if (id === 'hank') {
    details.push('TE releases around the strong end, then sits over the ball at 7 yd.');
    if (input.approveHankRelease !== true) holds.push('Review the tight end release around the strong end.');
  }
  p = {...p, concept:{id, family:'pass'}};
  const playerId = (role: string) => p.players.find(v => v.role === role)!.id;
  for (const spec of paths) {
    const owner = playerId(spec.role);
    if (spec.template) p = assignRoute(p, owner, spec.template, spec.depth);
    else {
      const points = spec.offsets.map(([x,y]) => ({x,y}));
      p = {...p, assignments:[...p.assignments, {kind:'route',playerId:owner,points}]};
      if (hash !== 'middle' && (spec.role === 'H' || spec.role === 'Y' || (spec.role === 'RB' && id === 'hank' && hash === 'left')))
        details.push(spec.role + ' finishes ' + Math.abs(p.players.find(v=>v.id===owner)!.at.x + points.at(-1)!.x) + ' yd from the ball.');
    }
  }
  for (const role of ['LT','LG','C','RG','RT']) p = setProtect(p, playerId(role), 'unspecified');
  p = setDefense(p, look);
  p = applyProtection(p, {kind:'big-on-big',side:'right',pointId:p.defense!.defenders.find(d=>d.role==='MIKE')!.id});
  if (input.flip) p = flipPlay(p);
  if (!fiveStudyNames(p)) holds.push('Review the formation, routes, protection and defensive alignment.');
  const choices = fiveRoles(id);
  if (!order || order.length !== 5 || new Set(order).size !== 5 || order.some(role=>!choices.includes(role)))
    holds.push('Choose all five receivers in the order you teach.');
  else if (!holds.length) {
    p = confirmProgression(p, order.map(playerId));
    const check = inspectPlayV4(p);
    if (check.qb.kind !== 'coach' || check.qb.orderedIds.length !== 5 || !check.protection?.valid)
      holds.push('Review all five routes and confirm the quarterback order.');
  }
  holds.push(...validatePlayDocV4(p));
  return {play:p, holds, details};
}
