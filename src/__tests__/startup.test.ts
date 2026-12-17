import { describe, it, expect, vi } from 'vitest';
import { checkFirebaseSetup, FirebaseSetupError } from '../startup';

const setup = {
  apiKey: 'local-emulator-only', authDomain: '127.0.0.1',
  projectId: 'demo-coach-core', appId: '1:123:web:demo',
};

describe('Firebase startup', () => {
  it('accepts the effective loopback configuration without optional services', () => {
    expect(() => checkFirebaseSetup(setup)).not.toThrow();
  });

  it.each(Object.keys(setup))('requires a nonblank %s', field => {
    expect(() => checkFirebaseSetup({ ...setup, [field]: undefined })).toThrow(FirebaseSetupError);
    expect(() => checkFirebaseSetup({ ...setup, [field]: '  ' })).toThrow(FirebaseSetupError);
  });

  it.each([{ authDomain: 'https://example.test' }, { projectId: 'bad/project' },
    { apiKey: 'your_api_key' }, { appId: 'broken' }])('rejects malformed fields without reflecting values', invalid => {
    expect(() => checkFirebaseSetup({ ...setup, ...invalid })).toThrow('Firebase web configuration is missing or malformed.');
  });

  it('stops before starting any Firebase services when settings are incomplete', async () => {
    const { initializeApp } = await import('firebase/app');
    vi.stubEnv('REACT_APP_FIREBASE_PROJECT_ID', '');
    try {
      await expect(import('../firebase')).rejects.toThrow(FirebaseSetupError);
      expect(initializeApp).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('Firebase deployment isolation', () => {
  const config = (projectId: string) => ({ ...setup, projectId,
    authDomain: projectId + '.firebaseapp.com', storageBucket: projectId + '.firebasestorage.app' });
  it.each(['staging', 'preview'])('refuses production and mixed resources in %s', env => {
    const isolated = config('synthetic-staging');
    expect(() => checkFirebaseSetup(isolated, env)).not.toThrow();
    expect(() => checkFirebaseSetup(config('coach-core-ai'), env)).toThrow(FirebaseSetupError);
    expect(() => checkFirebaseSetup({ ...isolated, authDomain: 'other.firebaseapp.com' }, env)).toThrow(FirebaseSetupError);
    expect(() => checkFirebaseSetup({ ...isolated, storageBucket: 'other.appspot.com' }, env)).toThrow(FirebaseSetupError);
  });
  it('rejects wrong project, invalid environment and previously initialized mismatches', () => {
    expect(() => checkFirebaseSetup(config('demo-team'), 'production')).toThrow(FirebaseSetupError);
    expect(() => checkFirebaseSetup(setup, 'preveiw')).toThrow(FirebaseSetupError);
    expect(() => checkFirebaseSetup(setup, undefined, config('other'))).toThrow(FirebaseSetupError);
    expect(() => checkFirebaseSetup(setup, undefined, { ...setup, appId: '1:123:web:other' })).toThrow(FirebaseSetupError);
    expect(() => checkFirebaseSetup(setup, undefined, setup)).not.toThrow();
  });
});
