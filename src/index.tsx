import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { FirebaseSetupError } from './startup';
import { initMonitoring } from './monitoring/sentry';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);

// A static App import would initialize Firebase before React could display a failure.
async function start() {
  try {
    const { default: App } = await import('./App');
    initMonitoring();
    root.render(<React.StrictMode><App /></React.StrictMode>);
  } catch (error) {
    const setup = error instanceof FirebaseSetupError ||
      (typeof error === 'object' && error !== null && 'code' in error && error.code === 'auth/invalid-api-key');
    root.render(
      <main className="grid min-h-screen place-items-center bg-slate-50 p-5 text-slate-900">
        <section role="alert" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <p className="mb-6 border-l-4 border-orange-500 pl-3 text-sm font-bold tracking-wider text-blue-900">COACH CORE</p>
          <h1 className="mb-3 text-2xl font-bold">{setup ? 'Team sign-in needs setup' : 'Coach Core couldn’t start'}</h1>
          <p className="mb-6 leading-relaxed text-slate-600">
            {setup
              ? 'Ask your administrator to check the Firebase web settings and rebuild the app. Reload once setup is complete.'
              : 'Check your connection and reload. If this keeps happening, contact your administrator.'}
          </p>
          <button type="button" className="rounded-lg bg-blue-900 px-5 py-3 font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-4"
            onClick={() => window.location.reload()}>Reload Coach Core</button>
        </section>
      </main>,
    );
  }
}

void start();
