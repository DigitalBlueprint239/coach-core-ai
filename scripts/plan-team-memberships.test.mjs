import test from 'node:test';
import assert from 'node:assert/strict';
import { planTeamMemberships } from './plan-team-memberships.mjs';

const complete = { teams: true, entries: true };
const team = { id: 't1', data: {
  name: ' Wolves ', ownerId: 'coach', memberIds: ['coach', 'amy', 'bob'],
  archived: true, memberDetails: [{ email: 'private@example.org' }], code: 'secret', playbook: [{}],
} };
const projected = { name: 'Wolves', ownerId: 'coach' };
const entry = (uid, data, teamId = 't1') => ({ uid, data, teamId });
const plan = (overrides = {}) => planTeamMemberships({ teams: [team], entries: [], complete, ...overrides });

test('creates missing entries and replaces overbroad rows without copying legacy fields', () => {
  assert.deepEqual(plan({ entries: [entry('bob', { ...projected, code: 'legacy' })] }), {
    sets: [
      { path: 'teamMemberships/amy/entries/t1', data: projected },
      { path: 'teamMemberships/bob/entries/t1', data: projected },
    ],
    deletes: [], reviewTeamIds: ['t1'],
  });
});

test('repairs malformed and incorrect rows, then plans no further writes', () => {
  const { sets } = plan({ entries: [entry('amy', null), entry('bob', { ...projected, ownerId: 'bob' })] });
  assert.equal(sets.length, 2);
  const entries = sets.map(({ path, data }) => entry(path.split('/')[1], data));
  assert.deepEqual(plan({ entries }), { sets: [], deletes: [], reviewTeamIds: ['t1'] });
});

test('removes revoked, orphaned and owner rows', () => {
  const entries = [entry('revoked', projected), entry('coach', projected), entry('amy', {}, 'gone')];
  assert.deepEqual(plan({ entries }).deletes, [
    'teamMemberships/amy/entries/gone', 'teamMemberships/coach/entries/t1', 'teamMemberships/revoked/entries/t1',
  ]);
});

test('requires explicit confirmation of both complete scans, rejects duplicates', () => {
  for (const flags of [undefined, { teams: true }, { entries: true }, { teams: 1, entries: true }]) {
    assert.throws(() => plan({ complete: flags }), /Complete/);
  }
  assert.throws(() => plan({ teams: [team, team] }), /Duplicate/);
  assert.throws(() => plan({ entries: [entry('amy'), entry('amy')] }), /Duplicate/);
});

test('rejects unsafe paths, names and ambiguous source memberships', () => {
  for (const id of ['', '.', '..', '__reserved__', 'a/b', 'x\n', 123]) {
    assert.throws(() => plan({ teams: [{ ...team, id }] }), /Unsafe/);
    assert.throws(() => plan({ entries: [entry(id)] }), /Unsafe/);
  }
  for (const patch of [
    { memberIds: ['amy'] }, { memberIds: ['coach', 'coach'] }, { memberIds: ['coach', 'a/b'] },
    { name: ' ' }, { name: 'x'.repeat(121) }, { name: 'a@b.com' }, { name: 'a\u202eb' },
  ]) {
    assert.throws(() => plan({ teams: [{ id: team.id, data: { ...team.data, ...patch } }] }));
  }
});
