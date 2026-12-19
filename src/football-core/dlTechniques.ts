import type { DefenderV4, PlayDocV4, PlayPlayerV4 } from './playDocumentV4';

export type TechniqueStyle = 'classic' | 'sequential';
export type DlTechnique = {
  id: string;
  role: string;
  code: string;
  description: string;
  side: 'left' | 'right' | 'middle';
  /** A space on the drawing, never a run fit or a rush assignment. */
  gap?: string;
  ambiguous?: boolean;
};

const down = new Set(['NT', 'NG-S', 'NG-W', 'DT-S', 'DT-W', 'DE-S', 'DE-W']);
const ends = {
  classic: ['7', '6', '9'],
  sequential: ['6i', '6', '7'],
} as const;

// A wing is a teaching reference only. V4 does not identify an attached wing,
// and a receiver's display label is never evidence of alignment.
export function techniqueGuide(style: TechniqueStyle = 'classic'): { code: string; description: string }[] {
  const [inside, head, outside] = ends[style];
  return [
    { code: '0', description: 'Head up on the center' },
    { code: '1', description: 'Shade on either shoulder of the center' },
    { code: '2i', description: 'Inside shoulder of a guard' },
    { code: '2', description: 'Head up on a guard' },
    { code: '3', description: 'Outside shoulder of a guard' },
    { code: '4i', description: 'Inside shoulder of a tackle' },
    { code: '4', description: 'Head up on a tackle' },
    { code: '5', description: 'Outside shoulder of a tackle' },
    { code: inside, description: 'Inside shoulder of an attached tight end' },
    { code: head, description: 'Head up on an attached tight end' },
    { code: outside, description: 'Outside shoulder of an attached tight end' },
    ...(style === 'classic'
      ? [{ code: '8', description: 'Head up on a wing in some systems' }]
      : [
          { code: '8i', description: 'Inside shoulder of a wing' },
          { code: '8', description: 'Head up on a wing' },
          { code: '9', description: 'Outside shoulder of a wing' },
        ]),
    { code: 'Wide 9', description: 'Wide rush alignment beyond the tight end' },
  ];
}

// Tolerances are for the yard grid, not a measurement of pads or helmet
// position. A 0.2 yd offset on the stock odd front is still head up. A
// half-yard step toward a shoulder must be visible to the coach.
const HEAD_UP = 0.35;
const SHOULDER = 1.25;
const MIDPOINT = 0.1;
const onLine = (p: PlayPlayerV4) =>
  p.onLine && Number.isFinite(p.at.x) && p.at.y >= -1 && p.at.y <= 0;

type Anchor = { x: number; name: string; codes: readonly [string, string, string] };

function classify(d: DefenderV4, center: number, anchors: Anchor[]): DlTechnique {
  const x = Math.abs(d.at.x - center);
  const side = d.at.x < center ? 'left' : 'right';
  const item = { id: d.id, role: d.role, side } as const;
  // Work out from the center on the actual side of the ball. Tight splits
  // change where one blocker's outside shoulder gives way to the next inside.
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const delta = x - a.x;
    if (Math.abs(delta) <= HEAD_UP) {
      if (i === 0) return { ...item, side: 'middle', code: '0', description: 'Head up on center' };
      return { ...item, code: a.codes[1], description: 'Head up on ' + side + ' ' + a.name };
    }
    if (delta < 0) {
      return { ...item, code: a.codes[0], description: 'Inside shoulder of ' + side + ' ' + a.name };
    }
    const next = anchors[i + 1];
    if (next) {
      if (x >= next.x) continue;
      const remaining = next.x - x;
      if (Math.abs(remaining - delta) <= 2 * MIDPOINT || Math.min(delta, remaining) > SHOULDER) {
        const gap = ['A', 'B', 'C'][i];
        return { ...item, code: gap, gap, ambiguous: true,
          description: (side === 'left' ? 'Left ' : 'Right ') + gap + ' gap between ' + a.name + ' and ' + next.name };
      }
      if (remaining < delta) continue;
    } else if (delta > SHOULDER) {
      return i === 3
        ? { ...item, code: 'Wide 9', description: 'Wide outside ' + side + ' ' + a.name }
        : { ...item, code: 'Edge', ambiguous: true, description: 'Wide outside ' + side + ' tackle, no attached tight end' };
    }
    return i === 0
      ? { ...item, code: '1', description: (side === 'left' ? 'Left' : 'Right') + ' shoulder of center' }
      : { ...item, code: a.codes[2], description: 'Outside shoulder of ' + side + ' ' + a.name };
  }
  throw new Error('Missing line landmarks');
}

/** Read the stored pre-snap drawing from the offense's left to right.
 * Never re-fit the front or use animated positions, pressure paths or jobs. */
export function dlTechniques(play: PlayDocV4, style: TechniqueStyle = 'classic'): DlTechnique[] {
  if (!play.defense) return [];
  const roles = ['LT', 'LG', 'C', 'RG', 'RT'];
  const line = play.players.filter(p => roles.includes(p.role)).sort((a, b) => a.at.x - b.at.x);
  if (line.length !== roles.length || new Set(line.map(p => p.id)).size !== line.length ||
      line.some((p, i) => !onLine(p) || p.role !== roles[i] || (i > 0 && p.at.x - line[i-1].at.x < 1))) return [];

  const center = line[2].at.x;
  const anchors = (sign: number) => {
    const guard = sign * (line[2 + sign].at.x - center);
    const tackle = sign * (line[2 + 2 * sign].at.x - center);
    const landmarks: Anchor[] = [
      { x: 0, name: 'center', codes: ['1', '0', '1'] },
      { x: guard, name: 'guard', codes: ['2i', '2', '3'] },
      { x: tackle, name: 'tackle', codes: ['4i', '4', '5'] },
    ];
    const attached = play.players.filter(p => {
      const split = sign * (p.at.x - center) - tackle;
      if (!onLine(p) || split < 1 || split > 3.5) return false;
      if (p.role === 'TE') return true;
      // A Y can be the attached end in a spread set. Require the actual
      // outermost line position, never a jersey label or a detached slot.
      return p.role === 'Y' && !play.players.some(q =>
        q.id !== p.id && onLine(q) && sign * (q.at.x - p.at.x) > 0);
    });
    if (attached.length === 1) {
      landmarks.push({ x: sign * (attached[0].at.x - center), name: attached[0].role === 'Y' ? 'attached Y' : 'tight end', codes: ends[style] });
    }
    return landmarks;
  };
  const left = anchors(-1), right = anchors(1);
  const defenders = play.defense.defenders;
  if (new Set(defenders.map(d => d.id)).size !== defenders.length) return [];
  return defenders.filter(d => down.has(d.role) && !d.deep && Number.isFinite(d.at.x) && d.at.y > 0 && d.at.y <= 2)
    .sort((a, b) => a.at.x - b.at.x)
    .map(d => classify(d, center, d.at.x < center ? left : right));
}
