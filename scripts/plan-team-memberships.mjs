// Dry run only. The trusted caller must supply every page from one consistent
// snapshot of teams [{id, data}] and membership entries [{uid, teamId, data}].
// Set complete.teams and complete.entries only after exhausting both scans.
// Revalidate before applying any changes. Sets replace documents in full,
// deletes are paths, and reviewTeamIds require separate legacy retention review.
function checkId(value, limit) {
  if (typeof value !== 'string' || value.length > limit || !/^[A-Za-z0-9_.-]+$/.test(value) ||
      value === '.' || value === '..' || /^__.*__$/.test(value)) {
    throw new Error('Unsafe document ID');
  }
}

function entryPath(uid, teamId) {
  checkId(uid, 128);
  checkId(teamId, 1500);
  return 'teamMemberships/' + uid + '/entries/' + teamId;
}

export function planTeamMemberships({ teams, entries, complete }) {
  if (complete?.teams !== true || complete?.entries !== true ||
      !Array.isArray(teams) || !Array.isArray(entries)) {
    throw new Error('Complete snapshots required');
  }
  const seen = new Set();
  const desired = new Map();
  const current = new Map();
  const reviewTeamIds = [];
  for (const { id, data } of teams) {
    checkId(id, 1500);
    if (seen.has(id)) throw new Error('Duplicate team');
    seen.add(id);
    const { ownerId, memberIds, name } = data;
    checkId(ownerId, 128);
    if (!Array.isArray(memberIds) || !memberIds.includes(ownerId) ||
        new Set(memberIds).size !== memberIds.length) throw new Error('Invalid membership list');
    if (typeof name !== 'string' || !name.trim() || name.length > 120 ||
        /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>@]/u.test(name)) throw new Error('Unsafe team name');
    if (Object.hasOwn(data, 'memberDetails')) reviewTeamIds.push(id);
    // Archived teams still permit members to leave.
    for (const uid of memberIds) {
      if (uid !== ownerId) desired.set(entryPath(uid, id), { name: name.trim(), ownerId });
    }
  }
  for (const { uid, teamId, data } of entries) {
    const path = entryPath(uid, teamId);
    if (current.has(path)) throw new Error('Duplicate entry');
    current.set(path, data);
  }
  const sets = [];
  for (const path of [...desired.keys()].sort()) {
    const data = desired.get(path);
    const old = current.get(path);
    if (old?.name !== data.name || old.ownerId !== data.ownerId ||
        Object.keys(old).length !== 2 || !Object.hasOwn(old, 'name') || !Object.hasOwn(old, 'ownerId')) {
      sets.push({ path, data });
    }
    current.delete(path);
  }
  return { sets, deletes: [...current.keys()].sort(), reviewTeamIds: reviewTeamIds.sort() };
}
