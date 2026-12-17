import type { FirebaseOptions } from 'firebase/app';

export class FirebaseSetupError extends Error {}

// These are the four required web fields checked by scripts/check-stack-consistency.mjs.
// This is a local shape check. Only Firebase can establish whether a key is authorized.
export function checkFirebaseSetup(
  { apiKey, projectId, appId, authDomain, storageBucket }: FirebaseOptions,
  environment?: string, existing?: FirebaseOptions,
) {
  const invalid = [apiKey, projectId, appId, authDomain].some(value =>
    !value || /[\s<>{}]/.test(value) || /^(?:undefined|null|replace[_-]?me|your[_-].*)$/i.test(value),
  );
  if (invalid || !/^[a-z0-9][a-z0-9-]*$/i.test(projectId ?? '') ||
      !/^[a-z0-9.-]+(?::\d+)?$/i.test(authDomain ?? '') || !/^\d+:\d+:web:[\w-]+$/.test(appId ?? '')) {
    throw new FirebaseSetupError('Firebase web configuration is missing or malformed.');
  }
  if (existing && (existing.projectId !== projectId || existing.appId !== appId ||
      existing.authDomain !== authDomain || existing.storageBucket !== storageBucket || existing.apiKey !== apiKey)) {
    throw new FirebaseSetupError('Existing Firebase app does not match this workspace.');
  }
  if (!environment) return;
  if (environment !== 'preview' && environment !== 'staging' && environment !== 'production') {
    throw new FirebaseSetupError('Unrecognized Firebase deployment environment.');
  }
  const production = environment === 'production';
  if (production !== (projectId === 'coach-core-ai') ||
      authDomain !== projectId + '.firebaseapp.com' ||
      ![projectId + '.firebasestorage.app', projectId + '.appspot.com'].includes(storageBucket ?? '')) {
    throw new FirebaseSetupError('Firebase project, domain or bucket does not match the deployment environment.');
  }
}
