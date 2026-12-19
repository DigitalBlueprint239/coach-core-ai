import type { RouteId, Yards } from './types';

/** A route point relative to where the receiver starts: o toward his own sideline, d downfield. */
type Rel = { o: number; d: number };

type RouteDef = { name: string; plainName: string; defaultDepth: number; shape: (depth: number) => Rel[] };

export const ROUTES: Record<RouteId, RouteDef> = {
  // The Trey install attaches the end 6.9 yards from the ball. The
  // receiver gains depth before crossing the tackle's face.
  'sit-over': { name: 'Sit over ball', plainName: 'Cross inside and settle', defaultDepth: 5.5,
    shape: D => [{o:-.7,d:D*.48},{o:-4,d:D*.88},{o:-6.9,d:D}] },
  go: { name: 'Go', plainName: 'Straight up', defaultDepth: 20, shape: D => [{ o: 0.5, d: D }] },
  seam: { name: 'Seam', plainName: 'Up the seam', defaultDepth: 20, shape: D => [{ o: -2, d: D }] },
  sail: { name: 'Sail', plainName: 'Deep out', defaultDepth: 12, shape: D => [{ o: 0, d: D - 3 }, { o: 7, d: D }] },
  flat: { name: 'Flat', plainName: 'Out to the flat', defaultDepth: 3, shape: D => [{ o: 2, d: 2.5 }, { o: 10, d: D }] },
  arrow: { name: 'Arrow', plainName: 'Angled to the flat', defaultDepth: 4, shape: D => [{ o: 7, d: D }] },
  curl: { name: 'Curl', plainName: 'Curl back', defaultDepth: 12, shape: D => [{ o: 0, d: D }, { o: -1.5, d: D - 1.5 }] },
  hitch: { name: 'Hitch', plainName: 'Quick stop', defaultDepth: 5, shape: D => [{ o: 0, d: D }, { o: 0, d: D - 1 }] },
  corner: { name: 'Corner', plainName: 'Corner', defaultDepth: 12, shape: D => [{ o: 0, d: D - 5 }, { o: 6, d: D }] },
  stick: { name: 'Stick', plainName: 'Stop and sit', defaultDepth: 6, shape: D => [{ o: 0, d: D }, { o: -1, d: D }] },
  snag: { name: 'Snag', plainName: 'Stop inside', defaultDepth: 6, shape: D => [{ o: -3, d: D }] },
  drag: { name: 'Drag', plainName: 'Shallow across', defaultDepth: 2, shape: D => [{ o: -4, d: D }, { o: -18, d: D }] },
  out: { name: 'Out', plainName: 'Quick out', defaultDepth: 5, shape: D => [{ o: 0, d: D }, { o: 6, d: D }] },
  dig: { name: 'Dig', plainName: 'Deep in', defaultDepth: 12, shape: D => [{ o: 0, d: D }, { o: -11, d: D }] },
  // Added with library version cc-routes@2. Provisional shapes: see docs/smart-playbook/FOOTBALL_REVIEW.md.
  slant: { name: 'Slant', plainName: 'Quick in', defaultDepth: 6, shape: D => [{ o: 0, d: D - 3 }, { o: -5, d: D }] },
  // Keep the original Post unchanged for saved drawings. The long bend
  // exchanges lanes at staggered depths. A switch corner takes a width
  // step first so the outside post clears the crossing before the slot.
  'deep-post': { name: 'Deep post', plainName: 'Bend deep inside', defaultDepth: 19,
    shape: D => [{ o: 0, d: Math.floor((D - 1) / 2) }, { o: -10, d: D }] },
  'switch-corner': { name: 'Switch corner', plainName: 'Step wide, then break outside', defaultDepth: 16,
    shape: D => [{ o: 2.5, d: .5 }, { o: 0, d: D - 5 }, { o: 6, d: D }] },
  post: { name: 'Post', plainName: 'Deep to the middle', defaultDepth: 16, shape: D => [{ o: 0, d: D - 5 }, { o: -4, d: D }] },
  wheel: { name: 'Wheel', plainName: 'Out and up', defaultDepth: 15, shape: D => [{ o: 4, d: 1 }, { o: 6, d: 3 }, { o: 6.5, d: D }] },
  comeback: { name: 'Comeback', plainName: 'Deep, back outside', defaultDepth: 14, shape: D => [{ o: 0, d: D }, { o: 2.5, d: D - 2.5 }] },
  swing: { name: 'Swing', plainName: 'Swing out', defaultDepth: 1, shape: D => [{ o: 3, d: -0.5 }, { o: 9, d: D }] },
};

/**
 * Shortest template depth that preserves its shape on the editor's half-yard grid.
 * A break needs a forward stem and a comeback needs room to return. A Swing
 * deliberately starts behind the receiver. These limits are geometry, not play calls.
 * Stored paths (including older, shallower routes) must never be redrawn to fit.
 */
export function minimumRouteDepth(routeId: RouteId): number {
  switch (routeId) {
    case 'deep-post': return 10;
    case 'switch-corner': return 8;
    case 'corner':
    case 'post': return 5.5;
    case 'sail':
    case 'slant':
    case 'wheel': return 3.5;
    case 'comeback': return 3;
    case 'sit-over': return 4;
    case 'flat': return 2.5;
    case 'curl': return 2;
    case 'hitch': return 1.5;
    case 'swing': return 0;
    default: return 0.5;
  }
}

/** The route's points in field yards, starting at the receiver; "outside" follows the receiver's side. */
export function routePath(route: RouteId, from: Yards, side: 'left' | 'right', depth?: number): Yards[] {
  const def = ROUTES[route];
  const out = side === 'right' ? 1 : -1;
  return [from, ...def.shape(depth ?? def.defaultDepth).map(r => ({ x: from.x + r.o * out, y: from.y + r.d }))];
}
