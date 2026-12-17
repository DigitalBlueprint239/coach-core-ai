import { PerspectiveCamera, Vector3 } from 'three';
import type { Yards } from '../../../../football-core';

// Size in vertical image fractions, independent of device pixel density.
// A small exit margin prevents level changes when an athlete rocks on a plant.
export const MAX_NEAR = 5;
// Retain the most recent detail mesh through small continuous movements.
// A completed lift or hard camera cut must resolve the same five people as
// opening that angle directly, regardless of the path the camera took.
const settled = new WeakSet<PerspectiveCamera>();
export function resetDetailSelection(camera: PerspectiveCamera) {
  settled.add(camera);
}

type Candidate = { id: string; at: Yards; firstPerson: boolean; selected: boolean };

export function closePlayers(camera: PerspectiveCamera, players: Candidate[], last: Set<string>) {
  const reset = settled.delete(camera);
  const ranked: { id: string; score: number }[] = [];
  const p = new Vector3();
  camera.updateMatrixWorld();
  const slope = Math.tan(camera.fov * Math.PI / 360);
  for (const { id, at, firstPerson, selected } of players) {
    if (firstPerson) {
      ranked.push({ id, score: -100 });
      continue;
    }
    p.set(at.x, .95, -at.y).applyMatrix4(camera.matrixWorldInverse);
    const half = -p.z * slope;
    if (p.z >= -.1 || Math.abs(p.x) > half * camera.aspect + .6 || Math.abs(p.y) > half + 1) continue;
    const retained = !reset && last.has(id);
    if (.95 / half < (retained ? .14 : .17)) continue;
    const edge = Math.hypot(p.x / camera.aspect, p.y) / half;
    ranked.push({ id, score: (selected ? -50 : 0) - p.z + 2.8 * edge - (retained ? .65 : 0) });
  }
  ranked.sort((a,b) => a.score - b.score);
  return new Set(ranked.slice(0, MAX_NEAR).map(p => p.id));
}
