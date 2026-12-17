import type { FirebaseOptions } from 'firebase/app';

export class FirebaseSetupError extends Error {}

// These are the four required web fields checked by scripts/check-stack-consistency.mjs.
// This is a local shape check. Only Firebase can establish whether a key is authorized.
export function checkFirebaseSetup({ apiKey, projectId, appId, authDomain }: FirebaseOptions) {
  const invalid = [apiKey, projectId, appId, authDomain].some(value =>
    !value || /[\s<>{}]/.test(value) || /^(?:undefined|null|replace[_-]?me|your[_-].*)$/i.test(value),
  );
  if (invalid || !/^[a-z0-9][a-z0-9-]*$/i.test(projectId ?? '') ||
      !/^[a-z0-9.-]+(?::\d+)?$/i.test(authDomain ?? '') || !/^\d+:\d+:web:[\w-]+$/.test(appId ?? '')) {
    throw new FirebaseSetupError('Firebase web configuration is missing or malformed.');
  }
}
