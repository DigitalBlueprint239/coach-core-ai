// Extends the three-way merge in #136 (40bd268) to terminology and level conflicts.
// Firestore may reorder object keys, but array order is significant for a formation.
import type { Formation } from '../../football-core';
import type { TeamPlaybookSettings } from './playModel';

export type SettingsConflict = 'formation' | 'word' | 'level';
export type SettingsMerge = { merged: TeamPlaybookSettings; conflicts: SettingsConflict[] };

const key = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) =>
    typeof x === 'object' && x !== null && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x);
const same = (a: unknown, b: unknown) => key(a ?? null) === key(b ?? null);

// Apply only local differences. A missing key on one side means deletion.
function mergeEntries<T>(base: Map<string, T>, mine: Map<string, T>, stored: Map<string, T>, conflict: () => void) {
  const result = new Map(stored);
  for (const id of new Set([...base.keys(), ...mine.keys()])) {
    const was = base.get(id);
    const next = mine.get(id);
    const current = stored.get(id);
    if (same(was, next) || same(next, current)) continue;
    if (!same(current, was)) conflict();
    else if (next === undefined) result.delete(id);
    else result.set(id, next);
  }
  return result;
}

export function mergeTeamSettings(base: TeamPlaybookSettings, mine: TeamPlaybookSettings, stored: TeamPlaybookSettings): SettingsMerge {
  const conflicts: SettingsConflict[] = [];
  const terms = (s: TeamPlaybookSettings) => new Map(Object.entries(s.terminology));
  const byId = (list: Formation[]) => new Map(list.map(f => [f.id, f]));
  const terminology = mergeEntries(terms(base), terms(mine), terms(stored), () => conflicts.push('word'));
  const formations = mergeEntries(byId(base.formations), byId(mine.formations), byId(stored.formations), () => conflicts.push('formation'));
  if (base.level !== mine.level && base.level !== stored.level && mine.level !== stored.level) conflicts.push('level');
  return {
    merged: {
      terminology: Object.fromEntries(terminology),
      level: base.level === mine.level ? stored.level : mine.level,
      formations: [...formations.values()],
    },
    conflicts,
  };
}
