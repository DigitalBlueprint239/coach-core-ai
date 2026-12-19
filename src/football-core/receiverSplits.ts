// Draft split landmarks for spread examples. A split is always measured
// from the ball. Only an explicit field/spot change or install can apply it.
import { SPREAD_FORMATIONS } from './content/formations.spread';
import { FIELD_PROFILES, type FieldProfile, type PlayDocV4, type PlayPlayerV4 } from './playDocumentV4';
import type { OffenseRole } from './types';
import { isZoneExample } from './zoneFronts';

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

// Trey has an eligible, attached #3. The two receivers outside him must
// stay off the line. A flipped call preserves player IDs and exchanges tackles.
export function treyReceivers(play: PlayDocV4): PlayPlayerV4[] | undefined {
  if (play.formation.sourceId !== 'trey-right' || play.formation.personnel !== '11' ||
      play.players.length !== 11 || new Set(play.players.map(p => p.id)).size !== 11 ||
      play.players.filter(p => p.onLine).length !== 7) return;
  const roles = new Map(play.players.map(p => [p.role, p]));
  const s = play.formation.strength === 'right' ? 1 : -1;
  const z = roles.get('Z'), h = roles.get('H'), te = roles.get('TE'), x = roles.get('X');
  const strong = roles.get(s > 0 ? 'RT' : 'LT'), weak = roles.get(s > 0 ? 'LT' : 'RT');
  if (roles.size !== 11 || !z || !h || !te || !x || !strong || !weak ||
      roles.get('QB')?.onLine !== false || roles.get('RB')?.onLine !== false) return;
  const line = (p?: PlayPlayerV4) => p?.onLine && p.at.y >= -1 && p.at.y <= 0;
  if (![weak, roles.get('LG'), roles.get('C'), roles.get('RG'), strong].every(line)) return;
  const split = (p: PlayPlayerV4) => !p.onLine && p.at.y < -1 && p.at.y >= -3;
  const attached = s * (te.at.x - strong.at.x);
  if (!line(te) || !line(x) || !split(z) || !split(h) ||
      !(attached >= 1 && attached <= 3.5 && s * (z.at.x - h.at.x) >= 2.5 &&
        s * (h.at.x - te.at.x) >= 2.5 && s * (weak.at.x - x.at.x) >= 2.5)) return;
  return [z, h, te, x];
}

// Match the named template by actual role, order, split, depth and eligibility.
// A team drawing copied from a template is still a team drawing after an edit.
export function spreadSplits(play: PlayDocV4, field: FieldProfile, hash: Hash): Split[] | undefined {
  if(play.concept?.id==='custom-pass@1'){
    // Keep the full route, edited splits and receiver identity. Only a
    // generated landmark can follow a new spot. Leave a lane for the corner.
    const source=SPREAD_FORMATIONS.find(f=>f.id===play.formation.sourceId);
    const from=FIELD_PROFILES[play.fieldProfileId];
    if(!source||!from)return;
    const sign=source.strength===play.formation.strength?1:-1;
    const rows:Split[]=[];
    for(const s of [-1,1]){
      const side=s*sign;
      const flank=source.players.filter(p=>p.at.x*s>0&&(wide.includes(p.role)||
        (source.id==='empty'&&p.role==='RB'))).sort((a,b)=>Math.abs(b.at.x)-Math.abs(a.at.x));
      for(const [i,slot] of flank.entries()){
        const player=play.players.find(p=>p.role===slot.role);
        if(!player||player.onLine!==slot.onLine||player.at.y!==slot.at.y)return;
        const original=slot.at.x*sign;
        const split=(profile:FieldProfile,spot:Hash)=>side*Math.min(Math.abs(original),
          Math.floor((profile.widthYd/2+side*fieldCenterX(profile,spot)-2.5-3.5*i)*2)/2);
        if(player.at.x!==split(from,play.ball.hash))return;
        rows.push({id:player.id,role:player.role,original,x:split(field,hash)});
      }
    }
    return rows;
  }
  const trips = play.formation.sourceId === 'trips-right';
  const trey = play.formation.sourceId === 'trey-right';
  const receivers = play.players.filter(p => wide.includes(p.role));
  if (trey && !treyReceivers(play)) return;
  if ((!trips && !trey && play.formation.sourceId !== 'doubles') || play.formation.personnel !== (trey ? '11' : '10') ||
      play.players.length !== 11 || receivers.length !== (trey ? 3 : 4) ||
      play.unresolved.length || play.assignments.some(a => a.kind === 'motion' && !a.path)) return;
  const source = SPREAD_FORMATIONS.find(f => f.id === play.formation.sourceId)!;
  const dir = play.formation.strength === source.strength ? 1 : -1;
  const run = play.concept?.id === 'inside-zone@1' && play.concept.family === 'run';
  // Only these staff examples refit the apex defender and corner after
  // an edit. Other templates continue to require exact saved landmarks.
  const adjust = run && (isZoneExample(play.defense?.frontId) ||
    (play.defense?.frontId==='43-over' && !!play.defense.packageId)) &&
    play.assignments.some(a => a.kind === 'run-track' && a.track.side === 'strong') &&
    !play.assignments.some(a => a.kind === 'route' || (a.kind !== 'motion' && receivers.some(p => p.id === a.playerId)));
  if ((run && (trips || trey)) || (!run && play.concept?.family === 'run')) return;
  // Never move a receiver into an edited tackle split. A mirrored line
  // still has LT/LG on the left. The weak run can flip the back independently.
  for (const stock of source.players.filter(p => !wide.includes(p.role))) {
    const player = play.players.find(p => p.role === stock.role);
    const x = stock.role === 'RB' || stock.role === 'TE' ? dir * stock.at.x : stock.at.x;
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
      if (!player || player.onLine !== stock.onLine) return;
      // Dragging snaps both axes to the half-yard grid, even when the
      // coach only moved horizontally. Keep the original line status.
      const {x,y} = player.at;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const depthOK = Math.abs(y - stock.at.y) <= 1 && (stock.onLine ? y >= -1 && y <= 0 : y < -1);
      if (adjust ? !depthOK : y !== stock.at.y) return;
      const original = stock.at.x * dir;
      const split = (profile: FieldProfile, spot: Hash) => {
        if (spot === 'middle') return original;
        const available = profile.widthYd / 2 + side * dir * fieldCenterX(profile, spot);
        // Trey leaves TE attached at 6.9. The short arrow runs seven yards
        // from H, leaving a yard at the boundary. Keep both corners in bounds.
        if (trey) return side * dir * Math.min(Math.abs(original), Math.floor((available - (i ? 8 : 3)) * 2) / 2);
        return side * dir * Math.min(Math.abs(original), landmark(available, i, run, trips));
      };
      const correction = x - split(from, play.ball.hash);
      if (Math.abs(correction) > (adjust ? 1 : 0)) return;
      const next = split(field, hash) + correction;
      if (adjust) {
        const inside = (pos:number, turf:FieldProfile, spot:Hash) =>
          Math.abs(pos + (i === 0 ? side * dir : 0) - fieldCenterX(turf, spot)) < turf.widthYd / 2;
        // The outside corner aligns a yard beyond #1. Both must fit before
        // the hash change. Keep #2 out of the original box on both looks.
        if (!inside(x,from,play.ball.hash) || !inside(next,field,hash) ||
            (i === 1 && Math.min(Math.abs(x),Math.abs(next)) <= 7)) return;
      }
      splits.push({id:player.id,role:player.role,x:next,original:original+correction});
    }
  }
  return splits;
}
