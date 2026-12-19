import { SPREAD_FORMATIONS } from './content/formations.spread';
import { alignPlayDefense } from './defense';
import { FIELD_PROFILES, type PlayDocV4 } from './playDocumentV4';
import { fieldCenterX } from './receiverSplits';

export type FiveId = 'hank' | 'air-96';
type Hash = PlayDocV4['ball']['hash'];
export const reverseHash = (h: Hash): Hash => h === 'middle' ? h : h === 'left' ? 'right' : 'left';
// Display order only. Never use it as the coach's progression.
export const fiveRoles = (id: FiveId): readonly string[] =>
  id === 'hank' ? ['X', 'RB', 'TE', 'H', 'Z'] : ['X', 'H', 'RB', 'Y', 'Z'];
export const isFiveStudy = (play: PlayDocV4) =>
  play.concept?.id === 'hank' || play.concept?.id === 'air-96';

type Path = {
  role: string;
  name: string;
  offsets: number[][];
  template?: 'curl' | 'flat' | 'arrow';
  depth?: number;
};
// One geometry definition drives both the new drawing and the exact-match check.
// Coordinates here are for strength right. The hash is relative to that drawing.
export function fiveShape(id: FiveId, profile: string, hash: Hash) {
  const hank = id === 'hank';
  const source = SPREAD_FORMATIONS.find(f => f.id === (hank ? 'trey-right' : 'empty'))!;
  const field = FIELD_PROFILES[profile];
  const center = fieldCenterX(field, hash);
  const limit = (dir: number) => Math.floor((field.widthYd / 2 + dir * center - 1) * 2) / 2;
  const strong = limit(1), weak = limit(-1);
  const x = -Math.min(19, weak - 2), z = Math.min(19, strong - 2);
  const h = hank ? Math.min(13.5, strong - 7) : -Math.min(13.5, weak - 7);
  const y = Math.min(13.5, Math.max(11, strong - 7));
  const splits: Record<string,number> = { X: x, Z: z, H: h, Y: y };
  const strongFlat = Math.min(10, strong - h);
  const shoot = Math.min(7, strong - y);
  const paths: Path[] = hank ? [
    {role:'TE', name:'Sit over the ball at 7 yd', offsets:[[-.6,2.25],[3-6.9,3.5],[-6.9,7.5]]},
    {role:'X', name:'Curl', offsets:[[0,12],[1.5,10.5]], template:'curl'},
    {role:'Z', name:'Curl', offsets:[[0,12],[-1.5,10.5]], template:'curl'},
    {role:'H', name:'Flat', offsets:[[2,2.5],[strongFlat,3]], template:strongFlat===10?'flat':undefined},
    {role:'RB', name:'Swing to the flat', offsets:[[-9+2.6,3],[x+2.6,6]]},
  ] : [
    {role:'X', name:'Curl at 14 yd', offsets:[[0,14],[1.5,12.5]], template:'curl', depth:14},
    {role:'Z', name:'Curl at 11 yd', offsets:[[0,11],[-1.5,9.5]], template:'curl', depth:11},
    {role:'RB', name:'Inside curl', offsets:[[1.5,3.6],[-.5,11.6],[-1.5,10.6]]},
    {role:'H', name:'Shoot', offsets:[[-7,4]], template:'arrow'},
    {role:'Y', name:'Shoot', offsets:[[shoot,4]], template:shoot===7?'arrow':undefined},
  ];
  return {source, splits, paths};
}

// Match actual landmarks, assignment owners and look. A concept ID alone
// cannot turn an imported or hand-drawn route into a teachable example.
export function fiveStudyNames(p: PlayDocV4): Map<string,string> | undefined {
  const id = p.concept?.id, d = p.defense;
  if ((id !== 'hank' && id !== 'air-96') || p.concept?.family !== 'pass' ||
      !['hs-11@1','ncaa-11@1'].includes(p.fieldProfileId) || p.players.length !== 11 ||
      !d || d.frontId !== '43-over' || (d.coverageId !== 'cover-2' && d.coverageId !== 'cover-3') ||
      d.rotation || d.packageId || d.defenders.length !== 11 || p.install || p.installPolicy ||
      p.assignments.length !== 10 || p.releases?.length || p.tags.length || p.unresolved.length ||
      p.protection?.kind !== 'big-on-big' || p.protection.side !== p.formation.strength ||
      p.protection.pointId !== d.defenders.find(v => v.role === 'MIKE')?.id) return;
  const mirror = p.formation.strength === 'left', side = mirror ? -1 : 1;
  const {source, splits, paths} = fiveShape(id, p.fieldProfileId, mirror ? reverseHash(p.ball.hash) : p.ball.hash);
  if (source.id !== p.formation.sourceId || source.personnel !== p.formation.personnel ||
      new Set(p.players.map(v => v.id)).size !== 11) return;
  const names = new Map<string,string>();
  for (const slot of source.players) {
    const player = p.players.find(v => v.role === slot.role);
    const x = splits[slot.role] ?? slot.at.x;
    const expected = /^(LT|LG|C|RG|RT)$/.test(slot.role) ? x : side*x;
    if (!player || player.at.x !== expected || player.at.y !== slot.at.y || player.onLine !== slot.onLine) return;
    if (slot.role === 'QB') continue;
    const spec = paths.find(r => r.role === slot.role);
    const a = p.assignments.find(r => r.playerId === player.id);
    if (!spec) {
      if (a?.kind !== 'protect' || a.rule !== 'big-on-big') return;
      continue;
    }
    if (a?.kind !== 'route' || a.points.length !== spec.offsets.length ||
        a.template?.routeId !== spec.template || a.template?.depth !== spec.depth ||
        (a.template && a.template.side !== (expected < 0 ? 'left' : 'right')) ||
        a.points.some((q,i) => q.x !== side*spec.offsets[i][0] || q.y !== spec.offsets[i][1])) return;
    names.set(player.id, spec.name);
  }
  if (alignPlayDefense(p, d.coverageId).some(a => !d.defenders.some(b =>
    a.role===b.role && a.deep===b.deep && a.at.x===b.at.x && a.at.y===b.at.y))) return;
  return names;
}
