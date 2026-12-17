// Test fixture for the local Firebase Auth emulator. No host or project overrides.
import assert from 'node:assert/strict';

const base = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-coach-core/accounts:';
const post = async (op, data) => {
  const response = await fetch(base + op, {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify(data),
  });
  assert.ok(response.ok, 'Local demo account ' + op + ' failed (' + response.status + ')');
  return response.json();
};

export async function demoIdentity(email) {
  assert.match(email, /^[a-z0-9._+-]+@example\.test$/i, 'Use a fictional @example.test account');
  const { users } = await post('lookup', { email: [email] });
  assert.equal(users?.length, 1, 'Register the fictional account in the local demo first');
  assert.equal(users[0].email, email);
  return users[0].localId;
}

export async function revokeDemoCoach(email) {
  const localId = await demoIdentity(email);
  await post('update', { localId, customAttributes: JSON.stringify({ coachApproved: false }) });
}

export async function approveDemoCoach(email) {
  const localId = await demoIdentity(email);
  await post('update', { localId, emailVerified: true, customAttributes: JSON.stringify({ coachApproved: true }) });
  return localId;
}
