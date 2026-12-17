// Test-only Vite entry. Never import from the client or use a real Firebase project.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const project = 'demo-coach-core';
assert.equal(process.env.GCLOUD_PROJECT, project, 'Use the demo-coach-core emulator project only');
for (const [name, port] of [['FIREBASE_AUTH_EMULATOR_HOST', 9099], ['FIRESTORE_EMULATOR_HOST', 8080]]) {
  assert.ok(['127.0.0.1:' + port, 'localhost:' + port].includes(process.env[name]), name + ' must be loopback');
}
for (const key of Object.keys(process.env)) {
  if (/^(REACT_APP_|SENTRY_|VITE_)/.test(key)) delete process.env[key];
}
// The team terminology editor still uses V2. Opt in only for its isolated browser test.
if (process.env.CC_SETTINGS_BROWSER_TEST === 'true') process.env.REACT_APP_ENABLE_PLAYBOOK_V2 = 'true';
else process.env.REACT_APP_ENABLE_PLAYBOOK_V4 = 'true';
process.env.REACT_APP_AI_ENABLED = 'false';

const port = process.env.CC_PARALLEL_BROWSER_TEST === 'true' ? 4188 : 4187;
export const app = 'http://127.0.0.1:' + port;
export const emulators = ['http://127.0.0.1:9099', 'http://127.0.0.1:8080'];
export const server = await createServer({
  envDir: false,
  server: {
    host: '127.0.0.1', port, strictPort: true, open: false, hmr: false,
    // The SDK's WebChannel transport can attempt an external connectivity image after a
    // disconnect. Prevent that image at the browser boundary as well as blocking routing.
    headers: { 'Content-Security-Policy': "img-src 'self' data: blob:; form-action 'self'; frame-ancestors 'none'; connect-src 'self' " + emulators.join(' ') },
  },
  plugins: [{
    name: 'v4-emulator-only', enforce: 'pre', apply: 'serve',
    transformIndexHtml() {
      return [{
        tag: 'aside', injectTo: 'body-prepend',
        attrs: { style: 'padding:6px 12px;background:#fff3df;color:#593008;text-align:center;font:600 13px/1.4 system-ui' },
        children: 'Local demo · Use a fictional email and password. Team records reset on restart. Browser drafts may remain.',
      }];
    },
    transform(code, id) {
      if (!id.replaceAll('\\', '/').split('?')[0].endsWith('/src/firebase.ts')) return null;
      assert.ok(/const firebaseConfig = \{[\s\S]*?\};/.test(code) && code.includes('getAuth(app);') && code.includes('getFirestore(app);'));
      return `
        import { connectAuthEmulator } from 'firebase/auth';
        import { connectFirestoreEmulator } from 'firebase/firestore';
        ${code.replace(/const firebaseConfig = \{[\s\S]*?\};/, `const firebaseConfig = {
          projectId: 'demo-coach-core', apiKey: 'local-emulator-only', appId: '1:123456:web:abcdef',
          authDomain: '127.0.0.1', storageBucket: 'demo-coach-core.appspot.com'
        };`).replace('getAuth(app);', `
          getAuth(app);
          connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
        `).replace('getFirestore(app);', `
          getFirestore(app);
          connectFirestoreEmulator(db, '127.0.0.1', 8080);
        `)}
      `;
    },
  }],
});
