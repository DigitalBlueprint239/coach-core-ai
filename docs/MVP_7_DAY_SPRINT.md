# Coach Core AI — Seven-Day MVP Recovery Sprint
Window: **Oct 13–20, 2026** (aggressive target, not guaranteed launch). One status document shared through GitHub.

## Day 1: Evidence and blockers
**Codex owns:** import four previous audit reports into `outputs/` with raw commands, tool versions, reproducible test evidence; fix 2 failing main tests and unloaded suite, or attach reproducible cause. Inventory 810 TS errors by category, not file count alone.
**Claude owns:** independent *read-only* review of auth, Firestore rules, AI secret exposure, minimum secure beta architecture. Produce a PR touching documentation only, no production secrets.
**Gate:** both agents report precise blockers, sources, commands, baselines.

## Day 2: Fix unsafe gates
Codex: test and correct build/typecheck configs and targeted frontend reliability. Claude: implement security repairs only on an explicitly assigned security branch after agreeing non-overlapping files with Codex.
Gate: prioritized blockers fixed or scoped out from shipping.

## Day 3: Playbook reliability
Codex: drag + undo/redo, play loading/saving & validation, targeted regression tests. Claude: independent review of code diffs and negative tests. Gate: repeatable play workflow verified.

## Day 4: Authentication and persistence
Assigned developer: secure login/demo isolation, Firestore rules + ownership, save/reopen cross-session; preserve staging data. Gate: isolated test users cannot access other teams' resources.

## Day 5: Practice planner and integration
Selective Smart Playbook module integration into main app only if tests pass. AI must go server-side or be disabled in beta. Gate: end-to-end coach workflow.

## Day 6: Private deployment
Deploy a restricted staging preview with Firebase Hosting if credentials and plan are approved, capture exact URLs, config, rollback, logs. Test phone/tablet; perform security smoke tests. Never publish publicly without approval.

## Day 7: Coach acceptance / release decision
Run launch checklist. Ship ONLY if evidence passes all security + functional gates; otherwise demo known-good flows privately with mocks and publish a transparent blocker list.

## One daily report format (commit or PR in this file)
Date/owner | GitHub branch & PR | Passed/failed/blocked tests + exact commands | Files changed | Security issues | What remains | Next owner. No unverified percentages.

## Strict controls
- Codex and Claude do not share hidden context or update each other's chat memory. Share decisions via this GitHub repository only.
- Do not add keys, personal player data, customer records, or credentials.
- Preserve `master`, Smart Playbook `main`, existing Firebase projects.
- If waiting on access or unresolved critical vulnerabilities, do not ship.

## Report — 2026-11-01 — Claude — foundation/trunk-hardening
**Branch / PR:** `foundation/trunk-hardening` → draft PR into `recovery/coach-core-mvp-2026` (plan: `docs/superpowers/plans/2026-11-01-foundation-trunk-hardening.md`).

**Evidence (run in the cloud session, Node 22.23.4, npm 10.9.9, from a clean `npm ci` with no flags):**
- `npm run lint` → 0 problems (`--max-warnings 0`)
- `npm run typecheck` → 0 errors
- `npm test` (Vitest) → 35 files, 466 tests passed (trunk baseline under CRA/Jest: 27 suites, 411 tests)
- `npm run build` → OK; postbuild Tailwind check passes
- `npm run test:rules` (Firestore emulator) → 24 passed
- actionlint 1.7.12 on all four workflows → clean
- Screenshots: `docs/evidence/foundation-trunk-hardening/`

**Files changed:** build tooling (Vite, Vitest, ESLint, tsconfig, package.json), `firestore.rules` + `rules-tests/`, auth (`src/components/AuthProvider.tsx`, `src/components/auth/*`, `Dashboard.tsx`; `src/hooks/useAuth.tsx` deleted), `src/monitoring/sentry.ts`, `public/sw.js`, `firebase.json`, `.firebaserc`, workflows (`deploy-staging.yml`, `deploy-production.yml`, edits to the two existing ones), `docs/RELEASING.md`. Full list in the PR.

**Security:**
- Trunk `firestore.rules` did not compile (`else error(...)` is not rules syntax), so the rules live on `coach-core-ai` are unknown from the repo. Fixed and narrowed; **not deployed** (owner's call).
- **Blocker:** the rules deny the app's own team queries (`TeamContext`: `memberIds array-contains uid`, `code == …`), so signed-in coaches cannot create, list or join teams. Fixing it widens read access (members / join codes): needs an owner decision on the team-sharing model. Verified in the emulator.
- Pre-existing, unchanged: `storage.rules` lets any signed-in user read/write every team's files.
- Staging deploys on every merge to a second Hosting site in the **same** Firebase project (shared data and accounts) until O4.

**What remains:** owner actions O1 (sign-in providers + authorized domains), O2 (Sentry), O3 (`production` environment), create Hosting site `coach-core-ai-staging`; team rules decision; Google/email sign-in check on the PR preview (needs O1); add `firestore-rules` to required checks after merge.

**Next owner:** repository owner (review, owner actions, rules decision); then the next plan (rebuild Smart Playbook phase 2 on the new trunk).

## Report — 2026-11-02 — Claude — smart-playbook/phase2-screen
**Branch / PR:** `smart-playbook/phase2-screen` → draft PR into `recovery/coach-core-mvp-2026` (plan: `docs/superpowers/plans/2026-10-31-smart-playbook-phase2-playbook-screen.md`).

**Evidence (cloud session, Node 22.23.4, after `npm ci`):**
- `npm run lint` → 0 problems; `npm run typecheck` → 0 errors
- `npm test` → 50 files, 586 tests passed (branch base: 35 files, 466)
- `npm run build` → OK; the new screen, review screen and fonts are lazy chunks (main bundle has no playbook v2 code)
- `npm run test:rules` → 29 passed (24 existing + 5 new; **no rule changes**). The `where('teamId','==',…)` list query passes under the current rules.
- Browser walkthrough (Auth + Firestore emulators with the real rules; `useAuth`/`useTeam` stubbed in an uncommitted harness because the trunk rules deny TeamContext's team queries): library → Use Smash from Doubles → drag → undo → rename H to F → Mostly Cover 2 → step 2 → save → reload → Content review approve, at 1440/768/390 px; no horizontal overflow, no console errors. Screenshots: `docs/evidence/smart-playbook-phase2/`.

**Files changed:** new `src/features/playbook2/**`; `src/football-core/library.ts`, `index.ts`, `content/decisions.json`, `content/README.md`; `src/components/Dashboard.tsx` (flag-gated entry + Content review tab); `src/components/SmartPlaybook/SmartPlaybook.tsx` and `src/services/firestore.ts` (v1 reads skip v2 plays); `rules-tests/firestore.rules.test.ts` (tests only); `src/vite-env.d.ts`; `package.json` (3 `@fontsource` packages).

**Security:** no rules, auth or AI changes; nothing calls the AI. Code review and security review run on the diff; code-review findings fixed (listed in the PR). Security review: no findings with confidence ≥ 8.

**Remaining blockers:** the trunk blocker stands (rules deny TeamContext's team queries, so a real coach can't select a team until the owner decides the team-sharing model); the content-review screen shows drafts to any signed-in user of a build with `REACT_APP_ENABLE_CONTENT_REVIEW=true` (keep it to dev/preview builds); on a 390 px phone, players on the sheet are smaller than 44 px (the 44 px nudge buttons and the keyboard are the accessible path).

**Next owner:** repository owner (review the draft PR, the rulings listed in it, and the flags), then phase 3 (level switch, one play every formation, whiteprint/print).

## 2026-12-12 · Codex · Owner recovery and revision-pinned practice

Local branch `fix/v4-owner-draft-recovery` on #137 at `f92e813`. No remote submission or deployment.
The [delivery record](evidence/v4-recovery/README.md) contains the baseline register, permission matrix,
commands, known gaps, browser evidence and the acceptance path. The shell and onboarding, team context,
fallback editor scopes, v4 field, draft handling, play store, plan subscription, exact revision reader and
print styles changed together. The v4 entry remains default-off. No rules or dependency changes.

Local checks passed for 837 application tests, 145 Firestore tests, 9 Storage tests and 11 browser
checkpoints. Lint, typecheck, default build and v4 build passed. Synthetic owner sessions only.
The release owner and security engineering should reconcile #131 and the canonical stack before staging.
The football review group remains unstaffed. The run-game and 3D acceptance gates remain open.

## December 13, 2026 · Private play rehearsal

Local branch feat/v4-install-rehearsal on Wave A 2fdaaee. [Delivery record](evidence/v4-rehearsal/README.md) and [31-product review](smart-playbook/COMPETITIVE_RESEARCH_2026-12-13.md). The football core, playbook library and editor, paper card, practice pin, sample, 3D assets, Vite optimization and browser checks changed together. Added Three.js and declarations 0.187.0. The real Blender model is required in the graphics checks. No rules, access, hosting or live service changes.

894 application tests and 15 connected browser checkpoints passed, plus the separate offline file and WebGL benchmark, lint and both builds. Release owner and security engineering still own staging and the rules review. Football reviewers are unassigned. The Inside Zone example stays in private research and is excluded from the approved library. Engineering owns improvements to pose fidelity, real-device measurements and accessibility checks. No push or deployment.

## December 13, 2026 · Private motion and exchange study

Local branch `feat/v4-motion-and-exchange` on `230d5bc`. The [motion report](evidence/v4-motion/README.md) covers changes to the Blender source and skinned GLB, run timing, teaching motion, footwork and joint solvers, field and camera rendering, 2D/3D dialog, browser and model checks. Inside Zone now has a QB catch, inspectable handoff and block contact, and a voluntary defensive response that clears on a revision switch. V4 stays off by default. The same owner access applies. There are no new data fields or services.

943 application tests passed across 78 files with five workers after startup timeouts in a high-concurrency run. Lint, both production builds, 16 connected browser checkpoints, an offline file test, the Blender re-open and bind checks, and the WebGL benchmark passed. Rules suites were last run in Wave A. No push or deployment. The football lead needs to obtain independent review before this draft can enter teaching content. Engineering owns measured hardware and accessibility checks. Security and the release owner retain the staging decision.

## December 13, 2026 · Private play studio

Local branch `feat/v4-coaching-studio` on `651ca26`. The [studio report](evidence/v4-studio/README.md) covers the v4 rehearsal dialog, 2D board and 3D scene, Blender build and capture scripts, teaching motion, offline sample, film study, frame drawing, PNG and video export, and connected browser checks. A session pin restores a chosen revision, player, camera preset and playback time. A practice plan retains its own revision. No new persistent fields, permissions, external services or dependencies.

968 tests across 82 files, lint, both production builds, 19 connected Chrome checkpoints, offline browser checks, a graphics benchmark and Blender archive and video checks passed. The v4 flag remains off by default. No remote push or deployment. Engineering owns cold start, real device and accessibility checks. Product owns timed coaching comparisons. Qualified football review, security review and release approval remain open.

## December 13, 2026 · Motion capture and paired contact

Local branch `feat/v4-contact-motion` on `bdef8cd`. See the [motion study, reproduction steps and limits](evidence/v4-contact/README.md). Changes span the teaching motion sampler, 3D player and ball, Blender rig, rehearsal camera and plant controls, offline data processing and test scripts. Three CMU trials influence movement. The paired interaction is generated from the rehearsal. The existing v4 rollout flag stays off by default. No schema, permission, paid service, remote push or deployment changes.

1,001 app tests in 86 files, lint, type checking, both builds, 19 connected Chrome checkpoints, offline browser tests, a mobile viewport with emulated touch, Blender pose checks, video decode checks and two local WebGL measurements passed. No direct testing on a physical phone or independent coaching review. Engineering owns low-end device profiling and remaining overlap cases. The football lead owns coach review and consented synchronized captures of padded pairs, including both exchange directions. Release and security review remain open.

## December 14, 2026 · Private team access and recovery

Local branch `fix/coach-access-baseline` from `58ee71a`. The [access review](evidence/coach-access/README.md) and [verification record](evidence/coach-access/verification.json) cover the rules, team and authentication views, startup handling, browser tests, migration planner and distribution notices. Creation requires verified coach approval. Members can leave without opening the private team. Owners can archive and restore linked records. Play and practice media require an immutable team binding. V4 stays off by default. No live data, remote changes or deployment.

Local checks include `npm run typecheck`, `npm run lint`, `npm test -- --maxWorkers=5`, `npm run test:rules`, `npm run test:storage`, `npm run test:browser:v4`, both build configurations, startup probes and the five planner tests. Engineering owns six critical dependency findings across the two original lockfiles and the Functions install on Node 22. Security owns legacy credential review and release restrictions. Program administrators own approval, directory and media migration, and retention decisions. Keep the pilot synthetic. Football review and full practice handoff remain open.

## December 14, 2026 · Quarterback reads and line assignments

Local branch `feat/v4-football-intelligence` builds on the access handoff at `58ee71a`. Changes in `src/football-core` and `src/features/playbook2/v4` bind coach-selected targets to the drawing, mirror positional roles around the center and flag unsupported jobs in the editor, rehearsal and print card. The weak Inside Zone example still has an open tackle job and a free DT-S. The [football review](evidence/football-intelligence/README.md) and [verification record](evidence/football-intelligence/verification.json) include the changed paths, failed cases, local commands and evidence. The browser suite now waits for a confirmed team change before reloading.

Passed 1,093 app tests across 91 files, 152 Firestore and 20 Storage checks, type checking, lint, both builds and startup probes, 6 football and 23 broader Chrome checkpoints, five Letter cards and an offline sample. Synthetic fixtures only. The V4 flag remains off by default. No data migration, commit, push or deployment.

Football staff own the weak-side rule, second-level releases, pass protection, coverage adjustments and field review. Engineering and QA own tests with approved examples and physical devices, browser-draft recovery and the open release work in the access review. Keep unreviewed cards with staff.

## December 14, 2026 · Configurable offensive system

Local branch `feat/configurable-offense` at `58ee71a` with the previous private access and football work preserved. The [offensive system](evidence/offensive-system/README.md) and [test record](evidence/offensive-system/verification.json) cover `src/football-core`, the V4 playbook screens and rehearsal, the [V4 schema](smart-playbook/SCHEMA_V4.md) and `scripts/check-offense-browser.mjs`. Seven staff concepts support five coverage looks. Each revision can carry a protection, pressure, quick answer, coverage adjustment or second-level release. The studio now has a dedicated climb view.

Passed 1,164 app tests across 101 files, 152 Firestore checks, 20 Storage checks, 36 connected Chrome checkpoints across three scripts, offline checks, type checking, lint, both builds and both startup probes. Five Letter cards were read and visually checked. No live credentials, remote changes or deployment. V4 stays opt-in. The coordinator owns validation against team rules, especially the open weak-side tackle and DT-S. Engineering and QA own additional fronts, device trials and the previous access and migration blockers.

## December 14, 2026 · Football library and player studio

The local branch `feat/football-data-player-studio` keeps the private V4 flag off by default. Added a read-only coaching library and two distinct statistical samples under `src/football-core` and `src/features/playbook2/v4`. The [data guide](../scripts/football-data/README.md) records 893,484 NFL plays, 18,367 college games, 64 cards and all known sample exclusions. The [player plan](evidence/player-studio/README.md) covers `scripts/blender`, the runtime mesh, shader changes and two offline review tools. The [verification record](evidence/player-studio/checks.md) covers 1,181 app tests, 172 local rules checks, data replay, both builds, four poses and Chrome.

Staff own team-specific terminology and film review. Data engineering owns source refresh and provenance. Character art owns equipment fit. Animation and QA own contact, motion capture and physical-device checks. Keep adaptive defense paused. No release, migration or production data access.

## December 15, 2026 · Phase 4 live athletes

Local branch `feat/phase4-live-athletes` builds on the 802-file December 14 archive and preserves the original field GLB. The [live rehearsal review](evidence/live-athletes/README.md) and [verification record](evidence/live-athletes/verification.json) cover the Blender model, equipment, shader, new Player close-up camera, ten finger controls and offline 22-player practice. Changes are in `scripts/blender`, `scripts/check-offense-browser.mjs`, the V4 rehearsal and scene, and the player evidence folders. The 42,110-triangle model loads on demand for up to five nearby players. Football rules, team records and the play timeline are unchanged.

The final model passed the four Blender pose checks and matched clay views across three builds. TypeScript, lint, 1,192 app tests in 107 files, 152 Firestore tests, 20 Storage tests, default and opt-in builds, notices and startup checks passed. The offline browser review covered five views, flip, narrow layout, zoom, full playback and recovery from a failed asset request. The default release flag stays off. No push, deployment, migration or production access.

Position coaches and character art own visual acceptance. The animation lead owns capture and contact validation. Engineering and QA own physical-device measurements and further light and shadow checks. Keep adaptive defense paused.

## December 15, 2026 · Phase 5 live motion

Local branch `feat/phase5-live-motion` at base `58ee71a` started with all 832 files in the Phase 4 archive. No original asset was replaced. Changes cover `scripts/mocap`, V4 `RehearsalDialog.tsx` and `scene`, `src/football-core/teachingMotion.ts`, the offline builder and browser check, and evidence. The [motion review](evidence/live-motion/README.md) gives reproduction commands, the [record](evidence/live-motion/verification.json) lists files and hashes, and [source notes](../scripts/mocap/README.md) give the CMU windows. The three additional trials drive starts, stops and lateral lean. Two-player blocks and exchanges still use computed hand placement.

Node 24.24.0, npm 10.9.9, Vitest 5.0.5, Chrome 159.0.8154.59, Blender 4.5.17 LTS and Python 3.12.16. TypeScript, lint, 1,215 app tests in 111 files, 152 Firestore and 20 Storage tests passed. The focused 31-test subset included 41 planted contacts after route edits and mirroring. Twelve offense and 23 connected browser checks passed. Both flag settings passed build, notices and startup checks. The offline review exercised six reps, reverse and forward plant seeks, held and moving fronts, narrow screens, three axe scans and recovery after a simulated 503. All 20 sampled frames from the 12-second MP4 passed the decode comparison.

The first CMU download hit a network restriction. The authorized retry and both table checks succeeded. jsdom reported missing canvas support, the Storage emulator logged null evaluations during denial tests, and Vite warned about chunk size, shared Firebase imports and browser data age. Live browser assertions passed. No deployment, production data access, schema change or migration. The V4 flag stays off by default.

Animation and the QB and line coaches own synchronized paired footage, consent, calibration and visual acceptance. Retest slow jogging, vertical load changes, raised laces, glove collisions and pad clearance. QA owns physical phone and tablet performance. Keep adaptive defense paused.

## December 15, 2026 · Football film study

Local branch `feat/film-driven-motion` started from the 866-file Phase 5 archive at Git base `58ee71a`. [Film review and commands](evidence/film-study/README.md), [source windows](../scripts/mocap/film/README.md) and [verification](evidence/film-study/verification.json) cover the recovery, transfer, cut, braking and block traces. Changed files are in `scripts/mocap/film`, `scripts/mocap/reel`, V4 rehearsal, its scene, football-core timing, distributed notices and offline evidence. The viewer maps film references to the play clock. A 45° turn between sample ticks and a shoulder jump on close cuts both have regression tests. The contact panel skips linemen outside the reference window.

Node 24.24.0, npm 10.9.9, Vitest 5.0.5, Chrome 159.0.8154.59, Python 3.12.16, MediaPipe 0.10.32, OpenCV 4.13.0, NumPy 2.3.5 and Blender 4.5.17 LTS. Five source regeneration checks, typechecking, lint, 1,222 app tests in 112 files, 161 focused tests within that total, 12 offense and 23 connected browser checks, both build profiles, notices and startup checks passed. Final offline playback covered four reference jumps, recovery from a failed request, seven reps and four axe scans. The emulator checks preceded the final custom-route corrections. Existing security rules are unchanged. No production access, migration or deployment.

The initial shell download failed DNS resolution. Approved network access enabled public downloads. The first isolated MediaPipe import lacked matplotlib, resolved with local dependencies. The first comparison used a wrong relative output path, corrected before sampling. MediaPipe warned about projection metadata and feedback tensors. Estimates use screened 2D points only. jsdom logged its missing canvas implementation. Vite reported large chunks, browser list age and the shared Firebase import. Real WebGL checks passed. The animation lead owns higher hip velocity changes on sprints, RB ankle transitions and calibrated paired capture. Coaches own the interior blocking comparison and transfer review. QA owns physical-device tests. Adaptive defense remains paused.

## December 15, 2026 · Paired motion and team walkthrough

Local branch `feat/paired-motion` builds on the 905-file film archive. Compare the [team walkthrough](evidence/team-demo/README.md), [verification summary](evidence/team-demo/verification.json), [paired review](evidence/paired-motion/README.md) and [recording manifest](../scripts/mocap/pairs/README.md). Changed areas include V4 rehearsal, PairStudio, the scene and its tests, `scripts/mocap/pairs`, distributed notices, the offline builder, practice entry, `src/features/coachDemo` and evidence. The new demo has its own entry point. Nine fictional roles simulate a practice and three separate oversight cases. No deployment, real account changes, new grants, production data access or remote writes.

Inventory and source decisions are in [playbook](research/playbook.md), [coaching](research/coaching.md) and [rules](research/rules.md). Existing play IDs, tactical cards and rule validators were retained. The 51 alignments include defensive and special teams looks. Eight of 63 plays have full 3D rehearsal. Staff should review the 55 diagrams before any install. The 72 rules cards cover selected topics only. One NFHS case is historical and the Rookie Tackle edition is undated.

Node 24.24.0, npm 10.9.9, Vitest 5.0.5, Chrome 159.0.8154.59, Python 3.12.16, OpenCV 4.13.0, NumPy 2.3.5 and Blender 4.5.17 LTS. The linked guides give the capture, test and offline review commands. Six paired traces regenerated identically. Median error over 625 held-out visible image points was 2.61% of reference height. Geometry models hidden joints and depth. Blender encoded the 384-frame replay. Twenty decoded samples passed comparison against the live renderer.

Typecheck, lint, 1,251 tests across 118 files including 174 motion and 16 demo tests, 23 team and five paired axe scans passed. Both default and REACT_APP_ENABLE_PLAYBOOK_V4=true builds passed npm run build, node scripts/third-party-notices.mjs --built and node scripts/check-startup.cjs with the corresponding default or v4 argument. Earlier in this pass the demo-coach-core emulator ran 23 connected V4 checks and 12 offense checks before the final Escape and label changes. Local browser checks cover the final viewers. No physical device was tested.

Initial stack excerpts and fixes. blockFit.test.ts:99 reported 0.079923 below 0.08. lineContacts.test.ts:117 reported 0.078234 below 0.08, then lineContacts.test.ts:142 reported 0.252192 above 0.25. Corrected the hand lanes and retained the assertions. Fixed heel placement and nested Escape handling. The design inspector exited with Chrome error 4294930433 at cdp.mjs:110 after crashpad TransactNamedPipe failed. Playwright launched local Chrome successfully. team-demo/check.cjs:50 timed out on the wrapped Location label. The check now uses the named combobox. The two initial axe contrast failures on selected controls were fixed by preserving the dark pressed background on hover. Reset now clears the preview as well as the lesson. jsdom reports unavailable canvas. Vite reports chunk size, shared Firebase import and browser data age. Reviewed WebGL in Chrome.

Next owners. Football staff and officials review the edition, local overrides and assignments before publishing. Platform and safeguarding leads verify identity, team membership, guardian links, data separation, revocation, recovery and communications before a pilot. Animation owns calibrated paired multiview capture, occluded joints, glove and pad clearance and applying catches and tackles beyond the standalone reps. QA owns physical phones, tablets and assistive technology. Adaptive defense remains paused.

## December 15, 2026 · Player development and family handoffs

Local branch `feat/team-development` continues the 972-file paired team archive. The [demo guide](evidence/team-demo/README.md), [browser checks](evidence/team-demo/checks.json), [extended checks](evidence/team-demo/journeys.json) and [verification record](evidence/team-demo/verification.json) cover the offline build. Changed areas are the coachDemo feature, PairStudio’s optional start time, team-demo captures and review scripts, and this sprint log. The release copy of Coach-Core-Team.html is named Coach-Core-Practice.html. The previous package is retained. No production data, login, security rules, remote writes, deploy or live messaging.

One synthetic practice supports 24 independent lesson histories, group assignments with confirmation and immediate undo, four motion examples, three levels of learning checks and twelve rendered teaching moments. Coaches assess on-field performance independently of a quiz. Players can request a hint and retry. A coach can choose a separate home question and a guardian can acknowledge discussing it. Each household has its own RSVP, notice and ride review. The manager handles pickup changes and the family can download the new local calendar snapshot. Coordinators submit mirrored proposals. Staff track periods, reps and a shared report. Head coaches can print a staff sheet. Separate owner, content and support workspaces simulate duty changes, source review and anonymous playback cases. Role changes demonstrate views only. Same-tab storage is optional, versioned and checked on reload.

Versions and commands. Node 24.24.0, npm 10.9.9, TypeScript via npm run typecheck, npm run lint, Vitest 5.0.5 via npm test -- --maxWorkers=7, Chrome 159 via the guide’s Playwright Core scripts. FFmpeg 9.1 and FFprobe encoded and decoded the silent 1600 × 900 captioned walkthrough. 1,283 tests across 122 files passed including 48 in eight demo files. Both build profiles passed npm run build, node scripts/third-party-notices.mjs --built and node scripts/check-startup.cjs with default and v4 respectively. Flag for the second build was REACT_APP_ENABLE_PLAYBOOK_V4=true. Demo-only presentation refinements after those builds were tested in the rebuilt HTML. The two browser checks passed 23 and 15 axe scans with no exceptions, unexpected network requests or page errors. The release tour samples captured UI actions, 96 rendered frames from the paired catch and 48 path frames from Mesh. Verified all 1,074 decoded frames and sampled a contact sheet. Inspected the sample practice print at US Letter size.

Resolved issues. practice.test.ts:26 TS2339 on the old global feedback field was corrected to assert per-player state and the original history. check.cjs:109 found scrollable-region-focusable in owner history. Lint at Oversight.tsx:55 flagged a tab stop on a list. Removed the nested scroller instead. journeys.cjs:62 waited for an answer to the Varsity question with Advanced still selected in the preview after undo. Selecting Varsity explicitly fixed that test. The design inspector stopped at cdp.mjs:110, Chrome exit 4294930433 and crashpad TransactNamedPipe. Playwright ran successfully against the bundled practice in offline Chrome. The sample print initially pushed station follow-up onto a second page. Tightened spacing and rechecked the PDF. jsdom still reports unavailable canvas, Vite reports large chunks and browser data age. Real browser playback, diagram and export checks supplement the unit suite.

Next owners. Coaching staff and families should test the real workflow and age-appropriate wording. Identity and safeguarding leads own verified team membership, server-enforced role and guardian links, revocation and communications policy before any pilot. Product and platform own multi-practice persistence, concurrent edits, notifications and multiple simultaneous station reports. QA owns physical devices, keyboard and screen reader review and recovery on slow connections. This remains an offline demo with example rules, fixed film choices, a single practice and one active report. Adaptive defense and calibrated motion capture are separate follow-ups.

## December 15, 2026 · Film Room and Playbook · feat/film-first

Scope. A self-contained demonstration of one fictional practice. The connected application stays gated. No deployment, real messages, user imports or account changes. The coach opens on Film room with Playbook, Practice and Roster as the other main choices. Assigning, reviewing and adjusting times are separate actions. The player sees the assigned recording. Twelve pause points and the teaching questions use four silent clips from three attributed sources. See [the film record](evidence/real-film/README.md).

Playbook. The 2D board has 63 calls. Eight can open in 3D with a QB view, a pause and a suggested read. The coverage preview is limited to supported installs. Pass defenders hold their positions. Playbook research tools and historical renders are outside the team Film Room. The [walkthrough](evidence/team-demo/README.md) and [scorecard](evidence/team-demo/readiness.md) document all nine role paths and the 90% demonstration and 55% private pilot estimates.

Verification. TypeScript, lint, 55 focused tests and 1,290 tests across 123 files passed. Both builds, notice checks and startup checks passed. The media audit verified 8,641,346 bytes across four clips and four posters. Offline Chrome exercised playback, slow motion, seeking and replay, fullscreen, group assignment and feedback, guardian and ride updates, calendar download, the staff print and support cases. The play harness checked all 78 supported look and orientation combinations at the launch boundary. Integrated WebGL checks covered Mesh, a mirrored alternate look, the QB camera, the 2D switch and a phone-width view. The two walkthroughs recorded 29 and 16 automated accessibility scans without violations, exceptions or network requests. The film tour decoded as 1,128 frames at 24 fps. The source and tour digests are in [verification](evidence/team-demo/verification.json).

Resolved issues. The initial fullscreen test in journeys.cjs reported “locator.click: Timeout 12000ms exceeded” and a video intercepting pointer events after Escape. Exiting native fullscreen now updates the DOM and the test checks both before resuming. Visual inspection found a duplicated clip selector on laptops and a narrow select at 320 px after a legacy display rule won. More specific layout rules and assertions check the visible control and its width. Browser graphics checks cover the jsdom canvas warning. Vite reports large chunks and Git warns about CRLF conversion. The whitespace check passed.

Owners. Product and coaching staff should observe first-time coaches without instructions, verify technique and teaching levels, and check the practice on actual phones and tablets with QA. Media review owns releases, team marks and attribution before public or commercial use. Identity, platform and safeguarding own verified guardian links, team boundaries, revocation, multi-account delivery, persistence and recovery. Release engineering owns staging and rollback. The demo’s role switcher and single-tab state cannot establish these conditions.

## December 15, 2026 · Coaching correction trial · feat/effortless-coaching

Question. Can a coach carry one correction into a practice check with less re-entry? This is an offline experiment on the previous Film Room demo. The nine roles still use fictional local state. No live account, team, paid competitor account or external service was changed.

Changes. In src/features/coachDemo, GameFilm and Lessons attach one optional pause point to a hint or reviewed answer. A player can start a short half-speed replay ending on the selected moment. FieldChecks, Staff, training and session keep reviewed markers in a coach-only practice list. New reps retain previous results, allow undo, and leave the selected household alone. A hint stays out of practice until feedback. No automatic grades. Practice cards, family screens and assistant screens omit the private queue.

Evidence. With Node 24.24 and Chrome 159.0.8154.59, typecheck and lint passed. npm test -- --maxWorkers=6 passed 1,294 tests in 124 files. The focused demo run passed 59 tests in 10 files, including markedFilm.test.ts. Built with node docs/evidence/live-athletes/build.cjs --team. The existing check.cjs and journeys.cjs passed. Set CC_BASELINE to the earlier Coach-Core-Film-Room.html and CC_LIVE_OUTPUT to the prototype build directory before running node docs/evidence/team-demo/field-check.cjs. At 1440, 390 and 320 pixels, the scripted path from Practice to record Alex's independent rep took two button activations instead of three through the previous roster. This excludes the earlier choice of pause point, setup, scrolling and judgment. It gives no evidence of user time savings or a win against commercial software. The secondary replay sweep exercised 12 of 12 moments including reload and the family display with sharing enabled and disabled. The browser reports are under docs/evidence/field-trial. The previous Film Room delivery records in docs/evidence/team-demo remain historical.

Issues. The first field-check.cjs:42 run timed out locating the replay button because the exact accessible name included the half-speed indicator. Matched the full label including speed and reran at all three sizes. The separate report build hit a blocked inline axe script and a page-height assertion. Evaluated the accessibility audit from the test harness without relaxing the document policy and reduced table padding. Five PDF pages verified. The jsdom canvas message and line-ending warnings remain. Real Chrome and git diff --check passed.

Next owners. Coaching staff and product should compare with the actual film system and a clipboard, including setup and checking false successes. Measure independent first attempts against a changed look and reassessment coverage. Platform owns real team access and synchronization. Identity and safeguarding own verified family boundaries and revocation. QA owns physical-device, assistive technology and interrupted work tests. No deployment or beta approval is implied.

## December 16, 2026 · Coach, player and family tasks · feat/easier-team-workflows

Scope. The offline practice in src/features/coachDemo now keeps feedback drafts and assignment selections in coachDesk and session. Demo, Lessons, GameFilm, Team, training, compact and ease.css place the main task first, make the next reply reachable and keep keyboard focus predictable. Player and player.css add the question shortcut, optional descriptions and guided half-speed retry. Families, logistics and families.css put changes beside the plan and allow recovery from cancelling an active ride request. The demo still uses a role switcher and browser session storage. It contains no real accounts or messages. Earlier delivery records remain historical.

Reproduction. See docs/evidence/easy-paths/README.md for commands, design sources, measurements and limitations. Node 24.24.0 and Chrome 159.0.8154.59 ran npm run typecheck, npm run lint, npm test -- --maxWorkers=4 src/features/coachDemo (77 tests in 12 files) and npm test -- --maxWorkers=6 (1,312 tests in 126 files). All passed. Built with node docs/evidence/live-athletes/build.cjs --team. Updated docs/evidence/team-demo selectors in check.cjs, journeys.cjs, field-check.cjs and tour.cjs. The first three ran successfully alongside the new easy-paths.cjs. The prior tour was not regenerated. Browser evidence includes 21 paired comparison scans, 29 team and 16 journey scans with no flagged violations. Four films at three teaching levels passed the player checks. The separate walkthrough passed role, comparison, image loading, width and axe checks at 320, 390, 768, 1060 and 1440 pixels. The final offline file passed a three-role smoke test.

Findings. At 390 × 844 the selected handoff has three visible answers, previously zero. On the 320 × 568 view Answer question moves focus to the first choice. The parent’s update acknowledgement fits at both mobile sizes. On desktop the pickup block moves the changes farther down, still visible. These are layout and behavior checks, with no claim of observed user speed.

Issues. During the transition, journeys.cjs:52 timed out after Undo correctly restored the position group. Asserted that recovery and switched back to the individual before continuing. The comparison initially reported AssertionError 2 !== 1 in easy-paths.cjs:63 when Tab ran during the heading focus animation frame. Waited for actual heading focus before counting. Reran the unchanged one-Tab assertion at all three widths. Intermediate compile issues cleared when the component changes were complete. The jsdom canvas warning remains and real Chrome checks passed.

Next owners. Product and coaching staff own unassisted trials on participants’ phones including wrong-recipient and pickup checks. QA owns screen-reader and physical-device coverage. Platform and safeguarding own authenticated roles, authorized family relationships, storage and synchronization before any pilot with real data. No live deployment.

## December 16, 2026 · Unassisted first-use study · feat/unassisted-practice-trials

Scope. Three independent AI walkthroughs used screenshots and coordinate input on the Easy build. No human first-use results yet. Coach feedback now names the recipient, the receipt states clip and audience, and saved replay cues explain half speed. Player help has direct choices, Undo and an answer receipt. Family transportation requests expose pending status and scroll the confirmation into view. Updated Demo, Lessons, Player, Families and their styles and tests in src/features/coachDemo. FirstUseStudy, firstUse, studySession.css and firstUse.test.ts add a separate local trial with fresh fixtures, role isolation, opt-in adult participation, post-task ratings, independent state checks and local file review. Trial mode bypasses session persistence and hides presenter shortcuts.

Verification. Node 24.24.0 and offline Chrome 159.0.8154.59. Commands, protocol and limits in docs/evidence/first-use/README.md. Typecheck, lint and the final focused Vitest run passed (87 tests in 13 files). npm test -- --maxWorkers=6 passed 1,322 tests in 127 files. Built team and trial with node docs/evidence/live-athletes/build.cjs --team and --trial separately. Ran docs/evidence/team-demo/first-use.cjs, check.cjs, journeys.cjs, field-check.cjs and easy-paths.cjs. All passed. Seven scripted study runs and the importer produced 67 axe scans with no reported violations. Synthetic tests cover a wrong player followed by Undo, an incomplete help request, a mistaken ride confirmation, separate cohorts, assistance, duplicate IDs and invalid imports. The observer PDF was checked by reading two pages and rendering both for inspection.

Issues. First check.cjs:83 run timed out looking for Record coach feedback after renaming the action. Updated the exact selector to Send feedback to Jordan and reran successfully. Existing headless native menu taps were inconclusive in the screenshot walkthroughs. Keep physical phone tests on the schedule. jsdom still warns about an unimplemented canvas context and git can warn about Windows line endings.

Owners. Product and independent observers should start with coaches who rarely use team apps and prefer help starting a new one. Keep pilot observations separate. Have staff assess football accuracy and the quality of tips. QA owns device, assistive technology and abandonment checks. Platform and safeguarding own real authorization and data controls before any live trial. No contacts, uploads, deployment or live roster changes.

## December 16, 2026 · Coach Core AI branding · feat/coach-core-ai-brand

Scope. Updated src/features/coachDemo with the Coach Core AI identity, the Digital Blueprint AI presenter mark, Inter, the DBAI palette and separate coach, player and family illustrations. Updated the playbook2/v4 field branding and docs/evidence/live-athletes/build.cjs to embed the assets in offline builds. The Film Room still uses real footage. Added docs/evidence/team-demo/branding.cjs and docs/evidence/brand/README.md with asset provenance, browser commands and saved results.

Verification. npm run typecheck and npm run lint passed. npm test -- --maxWorkers=4 src/features/coachDemo passed 87 tests. npm test -- --maxWorkers=4 passed all 1,322 tests across 127 files. Chrome checked 162 screens at six widths including all nine demo roles, then rechecked all 18 role and width combinations on the pilot opening screen after spacing changes. The synthetic study, team journeys, practice follow-up and easy paths passed. The standalone brand overview passed accessibility and overflow checks at four widths.

Issues. PracticeRevision.test.tsx initially failed to find Pinned play revision 3 during a six-worker suite alongside browser checks. All 16 tests in that file passed separately and the full four-worker rerun passed with no changes to tests. jsdom still reports a missing canvas context. Automated results do not measure human usability.

Owners. Brand owner to review the proposed See the game together theme and role illustrations. Product to observe the unassisted coach pilot, then recruit independent coaches, players and parents. QA to check physical devices and assistive technologies. Local preview only. No external release, contacts or live data changes.

## December 16, 2026 · Team home, film and all eleven · feat/coach-home-all-eleven

Scope. src/features/coachDemo now opens a fresh coach session on Team home with practice, attendance, player replies and ride requests. A new private FilmLibrary separates team, upcoming opponent, past opponents and real teaching examples. Study and FirstUseStudy expose all live jobs and the current pilot task count. src/football-core/passPocket.ts, perimeter.ts, teachingMotion.ts and zoneRehearsal.ts resolve live motion. The v4 scene, rehearsal controls and recorder support pass sets, snap, read, protection contact and defense. Diagram-only plays stay schematic. Reports, research, limits, browser harness and reproducible commands are in docs/evidence/all-eleven and docs/evidence/team-demo.

Evidence. Node 24.24.0, Chrome 159.0.8154.59. npm run typecheck, npm run lint, 112 focused Vitest tests and all 1,347 tests across 131 files passed. The WebGL check exercised Slant Flat in five views, mirrored and transferred at the same time to 2D. Both teams moved in all 78 demo combinations. Chrome passed 168 screen scans and 12 imported-film scans. Automated pilot, journeys, check, practice follow-up and easy paths passed. The observer review passed four widths. Only synthetic results are in the source archive.

Issues. First movement inspection showed intersections on crossing routes and a duplicated Cover 0 help landmark. Separated support paths and checked again at 30 Hz. Fixed perimeter.ts TS2345 literal inference. Removed transient pass inspection warnings TS2532 and TS18048 in favor of permanent regression tests. jsdom canvas warnings still occur. The original pilot displayed an active task and no completed report was available. No unsaved participant state was changed.

Next owners. Football staff to assess technique and pressure handling in live playback. Product to test with independent coaches who rarely use team apps. Platform to address authenticated team film storage, permissions, exchange and retention before a real trial. The quarterback holds through the read. Scouting video is session-only. No production deployment, contacts or real roster writes.

## December 16, 2026 · Play through the whistle · feat/play-through-whistle

The coach requested a complete 3D rep with the QB reading and throwing, the receiver catching and all 22 responding until the stop. The team demo and pilot now use the same full play clock. The eight live calls cover 70 pass examples and eight runs including both directions. Team Home remains the entry. The optional demo link #play/slant-flat starts in the new follow camera.

Changed src/football-core passDecision, livePlay, finishTypes, throwFlight, pursuit, teachingMotion and zoneRehearsal. Updated the v4 rehearsal dialog, field, studio, whistle, scene cameras, gait, rig, hands and paired contact. Updated coachDemo Demo and Study, football, scene and coach tests and docs/evidence/team-demo browser checks. See [the full play report](evidence/through-whistle/README.md) for the two reads, coverage recordings, performance limits and reproduction commands.

Node 24.24.0, npm 10.9.9, Vitest 5.0.5, Chrome 159.0.8154.59. Ran npm run typecheck, npm run lint, npm test -- --maxWorkers=3 src/features/coachDemo src/features/playbook2/v4/scene src/football-core/__tests__ (621 tests) and npm test -- --maxWorkers=4 (1,372 tests across 135 files). All passed. Built --team and --trial with docs/evidence/live-athletes/build.cjs. Ran through-whistle/sweep.cjs and compare.cjs plus team-demo/all-eleven.cjs --capture and finishes.cjs. Checked all eight calls in WebGL, both Slant Flat reads, mirroring, a phone viewport, the optional audio cue, replay, seeking and the 2D handoff. The 60 Hz sweep measured a minimum player center separation of 0.83 yards and movement by all 22 from arrival or exchange through the stop. The 70 passes produced 62 catches and eight incompletions. The eight runs stopped after the cut. These are synthetic test cases. FFmpeg encoded the 302-frame two-angle and 174-frame synchronized coverage clips at 24 fps.

Issues resolved during inspection included a range rounding error leaving the contact label at the stop, a carry offset when the QB turned his shoulders, a defender's overextended planted stride, abrupt turns through the angle wrap and a camera view that hid the receiver. The full suite still emits jsdom canvas and Browserslist data warnings. Chrome rendered the actual WebGL scenes.

Next owners. Football staff should check progression timing, receiver turns and pursuit leverage against their own install. Animation and QA should test contact and frame pacing on physical devices. All 55 remaining calls retain diagrams. This is a deterministic teaching model with existing motion assets and a forward-progress stop. No live team data, production release, external messages or new participant results.

Final browser regression on the rebuilt files passed check.cjs, first-use.cjs, branding.cjs, journeys.cjs, field-check.cjs, easy-paths.cjs and film-library.cjs. These include 168 responsive screen scans and 12 film scans. Git diff --check passed.

## December 16, 2026 · Live tackles to the turf · feat/contact-to-turf

The coach requested more natural contact, ground tackles and more motion capture. The eight live calls now finish with paired momentum transfer, a knee checkpoint, a roll onto the turf, ball retention and a whistle on the settled pose. Contact duration varies with the approach. Added Replay tackle and a dedicated camera. The 55 other diagrams and prior local release remain available. The new motion study uses one additional 64-frame window of existing West Point football footage, with projected optical tracking, marked estimates and phase retiming. No fresh studio shoot or real player data.

Changed scripts/mocap/ground, football-core landingCapture, groundContact, groundPocket, finishTypes, pursuit and livePlay, v4 RehearsalDialog, rehearsal.css, studio and the ground, body, camera, shadow, annotation, grip and footwork modules. Added regression tests, updated the synchronized coverage recorder duration and recorded [ground-contact evidence](evidence/to-turf/README.md).

Node 24.24.0, npm 10.9.9, Vitest 5.0.5, Chrome 159.0.8154.59. Passed npm run typecheck, npm run lint and npm test -- --maxWorkers=4 with 1,385 tests in 138 files. Built --team and --trial with docs/evidence/live-athletes/build.cjs. Reproduced the extraction table with scripts/mocap/ground/extract.py --check and reviewed held-out samples with validate.py. Ran through-whistle/sweep.cjs, to-turf/joints.cjs and landing.cjs --capture, team-demo/all-eleven.cjs, finishes.cjs, check.cjs, journeys.cjs and through-whistle/compare.cjs. Validated 78 combinations, 70 paired falls and eight incompletions. Checked Chrome replay, reverse seek, phone layout and both camera angles. FFprobe verified H.264 captures of 498 and 192 frames at 24 fps.

The initial finishPose.test.ts Slant Flat Cover 2 check failed on support height at line 155. The QB trailed too far past a stationary foot during the extra time. Shortened the live hitch interval and verified the original threshold across all combinations. Corrected clearance around the grounded bodies, high labels, floating hips, camera occlusion and the reach of the defender. Existing Browserslist data and jsdom canvas notices persist. Minor mesh intersections remain, including approximately 1.8 cm of trouser fabric at the turf on Inside Zone.

Next owners. Football staff and independent players to review pursuit, timing and the two landing examples. Animation to add independent contact styles and evaluate multiple defenders. QA to validate graphics on physical phones. No production deployment or external sharing.

## 2026-12-16 · Coaching Studio and revision-pinned practice

feat/coaching-studio continues the local feat/contact-to-turf source at 58ee71a with the pre-existing working tree. Compared against the archived 1,163-file contact snapshot. See docs/evidence/coaching-studio/README.md, validation.md, field.md, contacts.md, editor.md, perf.md and review.md. The shared V4 scene and football-core provide adjusted lighting, protective equipment, projected crops, instructional release lens, blocking, support and recovery cues. The team demo now includes a local V4 editor, comparison, event inspector and coach-controlled practice cards.

Node 24.24.0, npm 10.9.9, Chrome 159.0.8154.59, Three.js 0.187.0. Ran npm run typecheck, npm run lint, npm test -- --maxWorkers=4 (1,400 passes, 142 files), a 126-test overlapping rerun, both live-athletes/build.cjs entries, through-whistle/sweep.cjs, to-turf/joints.cjs, team-demo/all-eleven.cjs, finishes.cjs, check.cjs, journeys.cjs and first-use.cjs. Ran coaching-studio/editor.cjs, workflow.cjs, matched.cjs on both builds, encode.cjs and perf.cjs. Verified 78 looks, 70 paired landings, 16 helpers, eight incompletions, 64 distinct source images and 820 matched frames. The first support checkpoint changed the contractual end-event order in groundContact.test.ts at line 67. Moved it to the teaching timeline and reran without changing thresholds. encode.cjs line 25 initially reported missing Fontconfig configuration. An explicit local font file fixed encoding. jsdom canvas and Browserslist notices remain. The performance report covers headless Chrome on one desktop, with an earlier software-renderer diagnostic kept separate.

Next owners are coaching staff for independently reviewing assumptions and pilot tasks, rendering for physical devices, foot contacts, mesh clearance and licensed motion, and application owners for authenticated integration and recovery testing. No new real team data, external distribution, AI activation, production deployment, merge or rules change.

## December 16, 2026 · GitHub handoff, US Eastern

[Draft #139](https://github.com/DigitalBlueprint239/coach-core-ai/pull/139) preserves the public subset of the editor, team demo, football core, rig, rules and tests on #137. Application `a7c1cf2787b271c62f6993ef017a7c0056c4d1ba` adds portable asset line endings and film fixture tests. See [changed areas](agent-handoff/CURRENT_STATE.md), [validation log](agent-handoff/evidence/validation.md), [local inventory](agent-handoff/INVENTORY.md) and [handoff](agent-handoff/START_HERE.md). Older entries describe earlier builds. Missing-media test failures were fixed. Git Bash startup failed on the baseline and candidate here. Linux CI passed on the application commit. Preview remains on hold. Security and integration owners should reconcile the policy stack before any release. Coaching and device review remain open. No merge or deployment.

## December 17, 2026 · Football correctness on the V4 handoff

Codex branched from #139 at `9a6380cd`, application `a7c1cf27`. The cited source anchors matched. A stored play ID is external to the V4 payload. New wrist and belt outputs share the play revision with the existing drawing. No production write, migration, hosted preview or change to the recovery stack.

- `src/football-core` holds review and publishing checks, profile-based geometry, draft jurisdictions and rule nodes, team terminology and deterministic install gates. See [profile evidence and scope](football-profile-evidence.md).
- `src/features/coachDemo`, `src/features/playbook2` and `src/features/practice-planner` consume the review status and holds. Rehearsal and comparisons resolve each look separately. The player attempts a question before comparing to the cited answer. Decisions persist per team and jurisdiction in this tab only.
- On Windows with Node 24.24.0, npm 10.9.9 and Chrome 159, `npm ci --offline --no-audit --no-fund`, `npm test -- --maxWorkers=4` (1,463 tests across 152 files, including T-9 through T-18), `npm run typecheck`, `npm run lint` and `npm run build` passed. The V4 browser run used only synthetic Auth and Firestore emulators and passed 23 checks. Chrome also passed the offline teaching, camera, editor, practice, comparison, player and print checks. Five single-page PDF checks covered all four formats plus a superseded example. The narrow layout was a desktop viewport. No physical-device or human coach session was run.
- Reproduce with `npm run test:browser:v4` on loopback and `node docs/evidence/live-athletes/build.cjs --team` using the [offline setup](agent-handoff/DEVELOPMENT.md). Run `teaching-trust.cjs`, `workflow.cjs`, `editor.cjs`, and `card-output.cjs` under `docs/evidence/coaching-studio`, plus `docs/evidence/team-demo/all-eleven.cjs` with Node. The synthetic HTML and PDFs stay outside Git.
- Early failures exposed a zero-source assistant fixture, legacy transport tests lacking staff choices and a disabled 2D rehearsal entry after edits. The corrected tests explicitly install the sample, keep the sheet editable and exercise blocked output paths. A stale coverage lookup in the comparison change was caught and corrected. The test DOM still warns about canvas. Chrome checks actual rendering separately.
- Next owners are Kevin and a qualified coach or official for scheme and local-rule review, then Codex for approved variants. Alternate keys, cross-device staff sync and real-time sideline delivery remain out of scope. No platform verification is conferred by these tests.

### 2026-12-17 · Phase 2 integration on draft #141

- Continued the #139 stack at `460ea189`. No change to #128, #140, Firebase policies, production services or hosted builds.
- In `src/football-core`, integrated `jurisdiction`, `profileEdits`, `playDocumentV4`, `staffRulebook`, `ruleNode`, `installCheck` and `checksV4`. Competition changes select matching geometry, clear incompatible play exceptions and recheck eligibility, defensive restrictions and timing. An explicit release or play choice takes precedence over a team convention. Unresolved or unsupported choices hold affected outputs. The demo never installs a read option just because an end is free.
- `receiverSplits`, `playEditsV4`, `defense`, `passInstall`, `quarterback`, `passPocket`, `perimeter` and V4 scene geometry preserve the full paths on both hashes. Only recognized template spacing is adjusted. Custom drawings remain intact. Short-side high-school Trips Stick still needs the middle or opposite hash to keep its full flat. Flood is available where it fits.
- `Dashboard`, `staffStorage`, `useInstall`, `StaffPanel`, V4 editor, field, rehearsal, pass panel, install notice, cards, `Demo`, `Study`, `CoachDrafts` and practice moments now share the applicable rulebook. Local browser keys separate the synthetic workspace and each signed-in coach, team and competition. Decisions and terms are portable via reviewed JSON replacement. A new-play default is stored separately. Demo drawings remain tab-scoped. Save them via V4 export. Browser storage is not a server permission boundary or cross-device sync.
- Windows, Node 24.24.0, npm 10.9.9, Chrome 159.0.8154.59. Used the isolated #141 checkout with its locked offline install. `npm test -- --maxWorkers=4` passed 1,510 tests in 155 files including T-9 through T-18 and the profile, staff, hash and persistence regressions. The 72 full-rep cases sampled all 22 players through the whistle for 40 Slant Flat and 32 Inside Zone variants. `npm run typecheck`, `npm run lint` and `npm run build` passed. `npm run test:browser:v4` passed 23 checks with synthetic loopback Auth and Firestore emulators.
- Rebuild via `node docs/evidence/live-athletes/build.cjs --team` per [development](agent-handoff/DEVELOPMENT.md). Run `rulebook.cjs`, `editor.cjs`, `teaching-trust.cjs`, `workflow.cjs`, `card-output.cjs` from `docs/evidence/coaching-studio` plus `docs/evidence/team-demo/all-eleven.cjs` with Node. Offline Chrome passed two separate launches of one disposable profile, restored all three Inside Zone calls, Cover 2 and a team term, rejected a wrong-scope import and checked a play-only exception. Staff controls passed axe at 390 px. The existing card checks and two additional Slant Flat hash PDFs were one page each. Synthetic HTML SHA-256 `cf30e50dbaf9a2e35d67119807c85eb64d56d583b7abbb828ce813a93f3490f1`. Generated files stay outside Git.
- Early checks caught a nickname collision in `staffIntegration.test.ts`, a missing practice stamp prop (`TS2741` at `StudioPractice.tsx:77`), ambiguous selectors as disclosures changed and a screenshot requested after Chrome closed its print DOM. Fixed the collision guard, pinned the staff revision, scoped the selectors and captured the preview before printing. A saved shift now reopens with positive seconds before the snap. Test DOM canvas warnings and outdated browser data advisories remain. Chrome covered the renderer directly.
- Next owners are Kevin and qualified local coaches or officials for competition, protection and scheme review. Profiles remain draft. This is an eleven-player workflow. A timing check does not animate an uninstalled motion path. Other formats, new read schools, digital sideline delivery, cloud synchronization, human trials and physical device testing remain outside this pass.

### 2026-12-17 · Coach all 22 and staff teaching rules · draft #141

- `scripts/index-film-research.py` rebuilds `src/football-core/filmEvidence.ts` from the supplied Gemini directory. With the original local files, run `python scripts/index-film-research.py "<research directory>"` from the repository root. The checked-in index is sufficient to build offline. It includes links and anonymous metadata for 18 sampled videos from 17 origins and 17 snaps or drills. Of 226 role records, 201 were marked observed and 25 unknown by the research team. No footage, transcripts, identities or metadata-only leads are included. Research is a draft input. Simulated decisions, paths and times are staff examples.
- `filmInstall`, `filmJobs`, `filmZone`, `slantPolicy`, `filmUnit*`, the pass and run models, `staffRulebook` and V4 edits connect supported options to assignments and motion. A change of protection invalidates an incompatible outlet. Inside Zone stays a called give. `FilmBoard`, `FilmRules`, `PositionCue`, `FilmLesson`, `StaffPanel`, `FieldSheetV4`, the scene, rehearsal and practice views share the selected role and applicable rules. English and Spanish cues affect the lesson only. Coach approval is required for player teaching. Family summaries omit staff notes.
- Reproduce in Playbook → Inside Zone → Coach all 22. Choose College Spread, pin C, select 3D field and Climb, then compare the release after changing the call. For one revision use Edit a copy → Staff Rulebook. In Slant Flat try Cover 2, an RB outlet and then full slide. Verify the stop until the coach replaces the outlet. See the five separate unit walkthroughs in the example list.
- Windows, Node 24.24.0, npm 10.9.9, Chrome 159. `npm test -- --maxWorkers=4` passed 1,562 tests in 160 files. `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:browser:v4` passed, including 23 synthetic loopback emulator checks. Rebuilt with `node docs/evidence/live-athletes/build.cjs --team` using [the offline setup](agent-handoff/DEVELOPMENT.md). HTML SHA-256 `7bcf0e584412a2397ec6c8fb7167c493e3e12a8751c9dd82b7918aaa0a0611b5`. The prior pilot is unchanged.
- Ran Node on `film-teaching.cjs`, `film-units.cjs`, `rulebook.cjs`, `editor.cjs`, `workflow.cjs`, `card-output.cjs` and `teaching-trust.cjs` under `docs/evidence/coaching-studio`, plus `docs/evidence/team-demo/all-eleven.cjs`. Offline Chrome passed the sampled 22-player movement and 2D/3D checks, six camera views, 390 px layout and accessibility checks, approvals, practice, save/restore and printing. Also saved a defender cue and verified it after reopening the play and reloading.
- Early checks caught an incompatible back outlet, low contrast in the teaching controls and stale selectors for example controls and the assignment list. Removed the fallback, adjusted contrast and updated the checks to require 11 offensive and 11 defensive jobs independently. Browser automation checks deterministic behavior. Kevin and local staff own scheme, terminology and competition review. Counter, Lead, Power and the two punt units are scripted walkthroughs. Zone Read, RPO, unsupported fronts and unmodeled rule combinations need separate installs. Human testing and physical-device review remain open.
