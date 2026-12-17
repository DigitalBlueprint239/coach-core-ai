// Draft split landmarks for the two spread examples. A split is always measured
// from the ball. Only an explicit field/spot change or install can apply it.
import { SPREAD_FORMATIONS } from './content/formations.spread';
import { FIELD_PROFILES, type FieldProfile, type PlayDocV4 } from './playDocumentV4';
import type { OffenseRole } from './types';

type Hash = PlayDocV4['ball']['hash'];
export const fieldCenterX = (field: FieldProfile, hash: Hash) =>
  (hash === 'left' ? 1 : hash === 'right' ? -1 : 0) * field.hashFromCenterYd;

// Round inward to the editor grid. Leave one yard beyond the full flat (10)
// and corner (6) on Doubles. On a run keep the slot outside the box so the
// overhang's fit doesn't become a new box assignment. Do not stretch the field pair.
function landmark(available: number, slot: number, run: boolean, trips: boolean) {
  // Leave three yards between the Trips slots. Where the boundary is too
  // short for a ten-yard flat from #2, keep valid spacing for Flood and
  // flag Stick instead of rewriting its flat, stem or read.
  const tripInsets = available >= 19.5 ? [3, 11, 14] : [3, 8, 11.5];
  const inset = run ? [2.5, 8] : trips ? tripInsets : [7, 11];
  return Math.floor((available - inset[slot]) * 2) / 2;
}

const wide: OffenseRole[] = ['X','H','Y','Z'];
type Split = { id: string; role: OffenseRole; x: number; original: number };

// Match the named template by actual role, order, split, depth and eligibility.
// A team drawing copied from a template is still a team drawing after an edit.
export function spreadSplits(play: PlayDocV4, field: FieldProfile, hash: Hash): Split[] | undefined {
  const trips = play.formation.sourceId === 'trips-right';
  if ((!trips && play.formation.sourceId !== 'doubles') || play.formation.personnel !== '10' ||
      play.players.length !== 11 || play.players.filter(p => wide.includes(p.role)).length !== 4 ||
      play.unresolved.length || play.assignments.some(a => a.kind === 'motion')) return;
  const source = SPREAD_FORMATIONS.find(f => f.id === play.formation.sourceId)!;
  const dir = play.formation.strength === source.strength ? 1 : -1;
  const run = play.concept?.id === 'inside-zone@1' && play.concept.family === 'run';
  if ((run && trips) || (!run && play.concept?.family === 'run')) return;
  // Never move a receiver into an edited tackle split. A mirrored line
  // still has LT/LG on the left. The weak run can flip the back independently.
  for (const stock of source.players.filter(p => !wide.includes(p.role))) {
    const player = play.players.find(p => p.role === stock.role);
    const x = stock.role === 'RB' ? dir * stock.at.x : stock.at.x;
    if (!player || player.onLine !== stock.onLine || player.at.y !== stock.at.y ||
        (player.at.x !== x && !(run && stock.role === 'RB' && player.at.x === -x))) return;
  }
  const from = FIELD_PROFILES[play.fieldProfileId];
  if (!from || !Object.hasOwn(FIELD_PROFILES, play.fieldProfileId)) return;
  const splits: Split[] = [];
  for (const side of [-1,1]) {
    const pair = source.players.filter(p => wide.includes(p.role) && p.at.x * side > 0)
      .sort((a,b) => Math.abs(b.at.x) - Math.abs(a.at.x));
    for (const [i, stock] of pair.entries()) {
      const player = play.players.find(p => p.role === stock.role);
      if (!player || player.onLine !== stock.onLine || player.at.y !== stock.at.y) return;
      const original = stock.at.x * dir;
      const split = (profile: FieldProfile, spot: Hash) => {
        if (spot === 'middle') return original;
        const available = profile.widthYd / 2 + side * dir * fieldCenterX(profile, spot);
        return side * dir * Math.min(Math.abs(original), landmark(available, i, run, trips));
      };
      if (player.at.x !== split(from, play.ball.hash)) return;
      splits.push({id: player.id, role: player.role, x: split(field, hash), original});
    }
  }
  return splits;
}
