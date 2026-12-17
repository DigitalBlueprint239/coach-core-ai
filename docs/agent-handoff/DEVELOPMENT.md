# Development and validation

## Clean, offline review

Use a new directory. Install Node 24.24.0, npm 10.9.9 and Git. Local evidence uses Windows, Temurin 21.0.13.1, Chrome 159.0.8154.59 and Playwright Core 1.66.0. The repository locks application and Firebase CLI dependencies. GitHub uses its workflow-defined Node versions. Dependency and emulator downloads may need network access. The offline build needs no account or environment secrets. Set `CC_LIVE_OUTPUT` to an empty directory outside the checkout before running the builder.

```sh
git clone --single-branch --branch handoff/coach-core-v4-studio-20261216 https://github.com/DigitalBlueprint239/coach-core-ai.git coach-core-review
cd coach-core-review
git switch --detach a7c1cf2787b271c62f6993ef017a7c0056c4d1ba
git rev-parse HEAD
npm ci --prefer-offline --no-audit --no-fund
node docs/evidence/live-athletes/build.cjs --team
```

Set `CC_LIVE_OUTPUT` to an empty absolute output directory outside the checkout **before** the build. Without this override the builder resolves `../../outputs` from the repository root. Run the builder from the root. Open `Coach-Core-Team.html` with Chrome. Verify with PowerShell `Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $env:CC_LIVE_OUTPUT 'Coach-Core-Team.html')` or `sha256sum "$CC_LIVE_OUTPUT/Coach-Core-Team.html"`. Compare with [Demo access](DEMO_ACCESS.md). The app commit pins LF for the inlined field SVG, font license and notices. The earlier Windows checkout produced a different digest solely from CRLF and escaped CRLF bytes.

Read the docs on the PR head or in GitHub since the detached app revision predates this handoff. The generic Vite build is a separate application entry and does not create the standalone team demo. Avoid normal startup against an unknown backend.

## Commands run from the project root

```sh
npm run typecheck
npm run lint
npm test -- --maxWorkers=4
npm run build
node --test scripts/tests/legacy-deploy-disabled.test.mjs
node scripts/third-party-notices.mjs
node scripts/mocap/measure.mjs
npm run test:rules
npm run test:storage
npm run test:browser:v4
```

Run emulator commands **serially**, with Java 21 on PATH and the pinned Firebase CLI installed by npm. The scripts use the synthetic `demo-coach-core` project, with Firestore for rules, Firestore and Storage for file policy, and Auth plus Firestore for the browser. No production import, credentials or persistent export. Leave ports 8080, 9099, 9199 and the local Vite port free. If a port is occupied, identify the owner and coordinate. Never redirect a failing test to a hosted project.

For Chrome tests supply `CC_CHROME_PATH`, `CC_BROWSER_OUTPUT` and `CC_PLAYWRIGHT_ROOT`. The last points to a directory containing a separate `node_modules/playwright-core` installation. In an empty tools directory outside the repo use `npm install --no-save --package-lock=false playwright-core@1.66.0` if needed. Use an installed binary. Optional tool paths are `JAVA_HOME`, `FIREBASE_EMULATORS_PATH` and `CC_EDGE_PATH`. The guarded launcher validates `GCLOUD_PROJECT`, `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST`. It strips ambient frontend variables, uses synthetic configuration and turns off AI. The default browser test exercises a local account with a verified coach claim. For interactive inspection the repo provides `npm run demo:v4`. Follow the printed loopback link and use a newly invented account in the reserved example.test domain. Only use `node scripts/approve-demo-coach.mjs` with that synthetic address while this local emulator is active. This manual path was inspected. The automated browser suite supplied the end-to-end evidence.

```sh
node docs/evidence/team-demo/finishes.cjs
node docs/evidence/team-demo/all-eleven.cjs
node docs/evidence/coaching-studio/editor.cjs
node docs/evidence/coaching-studio/workflow.cjs
node docs/evidence/through-whistle/sweep.cjs
node docs/evidence/to-turf/joints.cjs
node docs/evidence/movement/locomotion.cjs --all
node docs/evidence/movement/device.cjs --quick
```

Run the above after building the HTML. The last test requires an interactive desktop. Its draw counts differ from displayed FPS. The browser scripts use synthetic profiles. Several historical tools require private files. In particular `film-library.cjs` expects local video. Do not publish or fetch replacement footage to satisfy that test.

## Contracts and failure modes

- **Play data.** See [schema](../smart-playbook/SCHEMA_V4.md) and [reader](../../src/football-core/playDocumentV4.ts). Preserve team, coordinate profile, field and rule profile, spot, stable IDs, assignments, defensive alignment, provenance and revision. The reader converts supported V2 and V3 inputs in memory and retains unresolved assignments for review. Reject invalid input. Never backfill live records in place. Save a reviewed copy separately and validate both the legacy source and new version against the rules. No bulk migration or restoration drill has been verified.
- **Persistence.** The role demo uses browser session storage for the day, local play drafts and teaching cards. Browser file handling can vary. In the authenticated app, enforce team membership and ownership, stale-write rejection and immutable snapshots. A missing pinned revision must be unavailable. Do not silently substitute the newest revision. Test concurrent edits and recovery across sign-out and team changes.
- **Advice.** [Rules](../../src/football-core/rules.ts), [protection](../../src/football-core/protection.ts), [live play](../../src/football-core/livePlay.ts) and playback run locally. [Advisory contracts](../../src/football-core/advisoryV4.ts) are separate. Keep model access disabled for replay tests. Require a coach request, explanation and explicit approval of any edit. No live model was validated.
- **Configuration.** Normal startup checks `REACT_APP_FIREBASE_API_KEY`, `REACT_APP_FIREBASE_AUTH_DOMAIN`, `REACT_APP_FIREBASE_APP_ID` and `REACT_APP_FIREBASE_PROJECT_ID`. Additional names include `REACT_APP_FIREBASE_STORAGE_BUCKET`, `REACT_APP_FIREBASE_MESSAGING_SENDER_ID`, `REACT_APP_FIREBASE_MEASUREMENT_ID`, `REACT_APP_ENABLE_PLAYBOOK_V4` and `REACT_APP_AI_ENABLED`. Do not put provider secrets in client configuration or the handoff.
- **Troubleshooting.** Bash must be runnable for the legacy deployment guard. The Windows sandbox denied MSYS initialization on both baseline and candidate. See [validation](evidence/validation.md) for Linux CI. jsdom canvas warnings, dated Browserslist data and dependency deprecations remain. The install omitted npm audit and funding checks. Do not infer a vulnerability assessment.
