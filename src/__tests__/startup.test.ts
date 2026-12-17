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
