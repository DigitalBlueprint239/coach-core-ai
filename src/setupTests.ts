import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// Keep the SDK mocks below behind the same startup checks as a configured browser.
vi.stubEnv('REACT_APP_FIREBASE_API_KEY', 'local-emulator-only');
vi.stubEnv('REACT_APP_FIREBASE_AUTH_DOMAIN', '127.0.0.1');
vi.stubEnv('REACT_APP_FIREBASE_PROJECT_ID', 'demo-coach-core');
vi.stubEnv('REACT_APP_FIREBASE_APP_ID', '1:123:web:demo');

// Mock firebase/app
vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

// Mock firebase/auth
vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({ currentUser: null, app: {} })),
  onAuthStateChanged: vi.fn((_auth: any, callback: (user: null) => void) => {
    callback(null);
    return vi.fn(); // unsubscribe
  }),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  connectAuthEmulator: vi.fn(),
  // A plain vi.fn() (no arrow implementation) so `new GoogleAuthProvider()` works.
  GoogleAuthProvider: Object.assign(vi.fn(), { credentialFromError: vi.fn() }),
  EmailAuthProvider: { credential: vi.fn() },
  signInWithPopup: vi.fn(),
  signInWithCredential: vi.fn(),
  linkWithPopup: vi.fn(),
  linkWithCredential: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInAnonymously: vi.fn(),
}));

// Mock firebase/firestore
vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn((_db: any, path: string) => ({ path })),
  doc: vi.fn((_db: any, path: string, id: string) => ({ path, id })),
  addDoc: vi.fn(() => Promise.resolve({ id: 'mock-doc-id' })),
  getDocs: vi.fn(() => Promise.resolve({ docs: [], forEach: vi.fn() })),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false, data: () => null, id: 'mock-id' })),
  getDocFromServer: vi.fn(),
  getDocsFromServer: vi.fn(),
  runTransaction: vi.fn(),
  updateDoc: vi.fn(() => Promise.resolve()),
  deleteDoc: vi.fn(() => Promise.resolve()),
  query: vi.fn((...args: any[]) => args[0]),
  where: vi.fn((_field: string, _op: string, _val: any) => ({})),
  orderBy: vi.fn((_field: string) => ({})),
  onSnapshot: vi.fn((_q: any, callback: (snap: any) => void) => {
    callback({ docs: [] });
    return vi.fn(); // unsubscribe
  }),
  connectFirestoreEmulator: vi.fn(),
  enableNetwork: vi.fn(() => Promise.resolve()),
  disableNetwork: vi.fn(() => Promise.resolve()),
}));

// Mock firebase/storage
vi.mock('firebase/storage', () => ({
  getStorage: vi.fn(() => ({})),
  ref: vi.fn(),
  uploadBytes: vi.fn(),
  getDownloadURL: vi.fn(),
}));

// Mock firebase/analytics
vi.mock('firebase/analytics', () => ({
  getAnalytics: vi.fn(() => ({})),
  logEvent: vi.fn(),
}));

// Mock navigator.onLine
Object.defineProperty(navigator, 'onLine', {
  configurable: true,
  get: () => true,
});

// Mock window.addEventListener for online/offline events (already defined in jsdom)

// Mock AbortSignal.timeout (not available in JSDOM / older environments)
if (typeof AbortSignal !== 'undefined' && !AbortSignal.timeout) {
  Object.defineProperty(AbortSignal, 'timeout', {
    value: (_ms: number) => new AbortController().signal,
    writable: true,
  });
}
