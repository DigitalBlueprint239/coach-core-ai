/// <reference types="vitest/config" />
import { defineConfig, transformWithOxc, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { sentryVitePlugin } from '@sentry/vite-plugin';

// The Smart Playbook v1 files are .js files that contain JSX (CRA allowed that). Vite only parses JSX in
// .jsx/.tsx, so compile those .js files as JSX before Vite's own transform sees them.
function jsxInJsFiles(): Plugin {
  return {
    name: 'coach-core:jsx-in-js',
    enforce: 'pre',
    async transform(code, id) {
      const [file] = id.split('?');
      if (!/\/src\/.*\.js$/.test(file) || file.includes('/node_modules/')) return null;
      return transformWithOxc(code, file, { lang: 'jsx', jsx: { runtime: 'automatic' } });
    },
  };
}

// Vite replaced Create React App on 2026-11-01. Two things are kept on purpose so hosting and repo variables
// keep working unchanged: the REACT_APP_ env prefix and the build/ output folder (firebase.json hosting.public).
// Source maps go to Sentry only when CI provides the auth token (a GitHub secret, never in the bundle).
// After upload they are deleted from build/ so they are not served publicly.
function sentrySourceMaps(): Plugin[] {
  const authToken = process.env.SENTRY_AUTH_TOKEN;
  if (!authToken) return [];
  return sentryVitePlugin({
    authToken,
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    release: { name: process.env.REACT_APP_RELEASE },
    sourcemaps: { filesToDeleteAfterUpload: ['build/**/*.map'] },
    telemetry: false,
  }) as Plugin[];
}

export default defineConfig({
  // The Sentry plugin must come last.
  plugins: [jsxInJsFiles(), react(), ...sentrySourceMaps()],
  envPrefix: 'REACT_APP_',
  build: {
    outDir: 'build',
    // Source maps only when they go to Sentry ('hidden': no sourceMappingURL in the bundle, and the files are
    // deleted after upload). Without the token, no maps are built, so the original source is never served.
    sourcemap: process.env.SENTRY_AUTH_TOKEN ? 'hidden' : false,
  },
  server: {
    port: 3000,
  },
  optimizeDeps: {
    // Warm both imports together so loading the lazy 3D field never triggers a dev-server reload.
    include: ['three', 'three/examples/jsm/loaders/GLTFLoader.js'],
    // Only the app's real entry (the repo root also holds old demo .html files), and let the dev-time
    // dependency scan read JSX in the Smart Playbook v1 .js files.
    entries: ['index.html'],
    rolldownOptions: {
      moduleTypes: { '.js': 'jsx' },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/setupTests.ts'],
    include: ['src/**/*.test.{js,jsx,ts,tsx}'],
    exclude: ['src/_archived/**', 'src/components/SmartPlaybook/src/**', 'node_modules/**'],
  },
});
