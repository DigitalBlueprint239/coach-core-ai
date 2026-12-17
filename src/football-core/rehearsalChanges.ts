import type { PlayDocV4, PlayPlayerV4 } from './playDocumentV4';
import { describeJob } from './playEditsV4';
import { resolveRehearsal } from './zoneRehearsal';

export type RoleChange = { id: string; name: string; changes: string[]; before: string; after: string };

// Firestore may reorder map keys. Assignment order is immaterial, route point order is essential.
function normalized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalized);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, normalized(v)]),
  );
  return value;
}
const fingerprint = (value: unknown) => JSON.stringify(normalized(value));
const differs = (a: unknown, b: unknown) => fingerprint(a) !== fingerprint(b);
const jobs = (p: PlayDocV4, id: string) => p.assignments.filter(a => a.playerId === id);
function describe(p: PlayDocV4, pos: PlayPlayerV4 | undefined, model: ReturnType<typeof resolveRehearsal>) {
  if (!pos) return 'Off the sheet';
  if ((p.protection || p.releases?.length) && model.jobs[pos.id]) return model.jobs[pos.id].title;
  // Compare the raw assignment fingerprints, but never give a player an
  // unchecked instruction from an old revision or a paused handoff.
  return jobs(p, pos.id).map(job => job.kind === 'read'
    ? (model.zone && pos.role === 'QB' && model.jobs[pos.id]?.title) || 'Read needs review'
    : describeJob(p, job)).join(' + ') || 'No assignment';
}
const shift = (n: number, positive: string, negative: string) =>
  Math.abs(Number(n.toFixed(3))) + ' yd ' + (n > 0 ? positive : negative);

/** Caller must verify both revisions refer to the same play path. Never match players by position name. */
export function compareRevisions(pin: PlayDocV4, next: PlayDocV4) {
  if (pin.teamId !== next.teamId || pin.revision >= next.revision) throw new Error('Expected a later revision on this team.');
  const before = resolveRehearsal(pin);
  const after = resolveRehearsal(next);
  const roles: RoleChange[] = [];
  const team: string[] = [];
  const ids = new Set([...pin.players, ...next.players].map(p => p.id));
  for (const id of ids) {
    const a = pin.players.find(p => p.id === id);
    const b = next.players.find(p => p.id === id);
    const changes: string[] = [];
    if (!a || !b) changes.push(a ? 'Removed' : 'Added');
    else {
      if (a.role !== b.role || a.label !== b.label) changes.push((a.label || a.role) + ' → ' + (b.label || b.role));
      if (b.at.x !== a.at.x) changes.push(shift(b.at.x - a.at.x, 'right', 'left'));
      if (b.at.y !== a.at.y) changes.push(shift(b.at.y - a.at.y, 'upfield', 'back'));
      if (a.onLine !== b.onLine) changes.push(b.onLine ? 'Now on the line' : 'Now off the line');
      if (differs(jobs(pin, id).map(fingerprint).sort(), jobs(next, id).map(fingerprint).sort())) {
        changes.push(!jobs(next, id).length ? 'Assignment removed' :
          describe(pin, a, before) === describe(next, b, after) ? 'Assignment detail changed' : 'New assignment');
      }
      if (before.jobs[id]?.target !== after.jobs[id]?.target) {
        changes.push('Target ' + (before.jobs[id]?.target ?? 'unresolved') + ' → ' + (after.jobs[id]?.target ?? 'unresolved'));
      }
      if (differs(before.jobs[id], after.jobs[id]) && !changes.length) changes.push('Teaching cue changed');
      if (differs(before.paths[id], after.paths[id]) && !changes.length) changes.push('Path changed');
    }
    if (changes.length) roles.push({ id, name: b?.label || b?.role || a!.label || a!.role, changes,
      before: describe(pin, a, before), after: describe(next, b, after) });
  }
  const fields: [keyof PlayDocV4, string][] = [
    ['defense', 'Defense'], ['ball', 'Ball spot'], ['read', 'Read order'], ['formation', 'Formation'],
    ['protection', 'Pass protection'], ['releases', 'Second-level blocking'], ['hot', 'Hot answer'], ['install', 'Passing concept'],
    ['concept', 'Concept'], ['notes', 'Coaching notes'], ['level', 'Level'], ['fieldProfileId', 'Field'],
    ['ruleProfileId', 'Rules'], ['name', 'Play name'], ['tags', 'Tags'], ['unresolved', 'Unmatched assignments'],
  ];
  for (const [key, label] of fields) if (differs(pin[key], next[key])) team.push(label);
  return { roles, team };
}
