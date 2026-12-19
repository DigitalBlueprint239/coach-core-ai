import type { PlayDocV4 } from '../../../football-core/playDocumentV4';
import {planReaction} from '../../../football-core/reactionPlan';
import { motionPaths, type MotionPath as Move } from '../../../football-core/preSnapPath';

const seconds = (t: number) => Math.abs(t) + ' s';

export function pauseLabel(time: number) {
  return Math.abs(time).toFixed(2) + (time < 0 ? ' s before snap' : ' s');
}

function direction({ path }: Move) {
  // Name the first lateral move for a return, even when its start and
  // snap coordinates coincide. Direction is always from the offense.
  const first = path[0];
  const lateral = path.find(point => Math.abs(point.x - first.x) > .01);
  if (lateral) return lateral.x < first.x ? 'left' : 'right';
  return path[path.length - 1].y < first.y ? 'back' : 'up';
}

function label(move: Move) {
  const name = move.kind[0].toUpperCase() + move.kind.slice(1);
  return name + ' ' + direction(move);
}

function byStart(play: PlayDocV4) {
  return motionPaths(play).sort((a, b) => a.timing.startsAt - b.timing.startsAt);
}

// Compact and safe for a wristband. Never use private staff cues or a QB answer.
export function preSnapCall(play: PlayDocV4, includeDefense=true) {
  const moves=byStart(play).map(move =>
    play.players.find(p => p.id === move.playerId)!.role + ' ' + label(move)
  ).join(' · ');
  if(!play.reaction||!includeDefense)return moves;
  const plan=planReaction(play);
  return moves+' · Defense · '+(plan.status==='ready'?plan.message:'Review the response');
}

export function responseCue(play: PlayDocV4, defenderId?:string) {
  if(!play.reaction||!defenderId)return '';
  const plan=planReaction(play);
  if(plan.status!=='ready'||!plan.ids.includes(defenderId))return '';
  return 'Before the snap · '+plan.message+' Get to your called alignment by the snap.';
}

function landmarks({ path, kind }: Move) {
  const snap = path[path.length - 1];
  const yards = (n: number) => Math.round(Math.abs(n) * 100) / 100 + ' yd';
  const position = (point: typeof snap) => {
    const x = point.x - snap.x, y = point.y - snap.y;
    const across = Math.abs(x) > .01 ? yards(x) + (x < 0 ? ' left' : ' right') + ' of snap spot' : '';
    if (Math.abs(y) <= .01) return across || 'at snap spot';
    if (!across) return yards(y) + (y < 0 ? ' behind' : ' ahead of') + ' snap spot';
    return across + ' and ' + yards(y) + (y < 0 ? ' deeper' : ' upfield');
  };
  const start = 'Start ' + position(path[0]);
  if (kind === 'return') {
    const turn = path.reduce((a, b) => Math.abs(a.x - snap.x) > Math.abs(b.x - snap.x) ? a : b);
    return start + '. Turn ' + position(turn);
  }
  if (kind === 'orbit') {
    const depth = snap.y - Math.min(...path.map(p => p.y));
    if (depth > .01) return start + '. Arc ' + yards(depth) + ' deeper';
  }
  return start;
}

export function movementCue(move: Move) {
  const { startsAt, endsAt, inMotionAtSnap } = move.timing;
  const end = inMotionAtSnap ? 'moving at snap' : 'set ' + seconds(endsAt) + ' before snap';
  return label(move) + ' · ' + landmarks(move) + ' · ' + seconds(startsAt) + ' before snap, ' + end + '.';
}

export function preSnapLesson(play: PlayDocV4, selected: string) {
  const moves = byStart(play);
  const own = moves.find(m => m.playerId === selected);
  if (own) return movementCue(own);
  if (!moves.length || !play.players.some(p => p.id === selected && p.role === 'QB')) return '';
  return 'Before the snap · ' + moves.map(move => {
    const role = play.players.find(p => p.id === move.playerId)!.role;
    return role + ' ' + movementCue(move);
  }).join(' ');
}
