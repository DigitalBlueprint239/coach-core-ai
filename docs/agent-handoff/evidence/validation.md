# Redacted validation log

UTC on 2026-12-17, evening of December 16 US Eastern. Commands use npm shorthand for the pinned npm CLI. Each row records the process exit and a sanitized result. Full UTC intervals and source scope are in [handoff.json](../handoff.json). Raw browser and emulator logs remain local.

- **B** · #137 at `f92e81344e6aea5a001895227db9bfa65f5687b8`
- **S** · initial review export `c0f665d69ce94280003a941023272e5e96d255b3`, tree `a551f559e880be620138e1284dcc9a5e66734592`
- **A** · application `a7c1cf2787b271c62f6993ef017a7c0056c4d1ba`, tree `9973a34d7cacd00f49dfe5de27ffc9da6a730bcf`

Initial S checks ran on the matching staged tree. The first install exercised its package inputs. Clean and demo used S fetched from GitHub. The types and lint reruns overlapped test-only edits. Filmtest and unit2 used A test files on S before adding three LF checkout rules. Application CI tested the complete A commit. Finalclean through rworkflow used A fetched independently. Two browser checks started before finaldemo existed. Their successful reruns follow. The screenshot files and later documentation do not change application code.

| UTC start | Check | Ref | Command | Result / exit | Observation |
| --- | --- | --- | --- | --- | --- |
| 01:42:38 | ci | S | `npm ci --prefer-offline --no-audit --no-fund` | pass / 0 | 1,170 packages. Lockfile and package manifest in isolated export directory. |
| 01:44:04 | types0 | S | `npm run typecheck` | pass / 0 | tsc --noEmit completed. |
| 01:44:16 | lint0 | S | `npm run lint` | pass / 0 | ESLint, maximum zero warnings. |
| 01:44:34 | offline0 | S | `node docs/evidence/live-athletes/build.cjs --team` | pass / 0 | 7,114,149 bytes. Same SHA-256 as finaldemo. |
| 01:46:19 | smoke0 | S | `node docs/evidence/team-demo/finishes.cjs` | pass / 0 | Eight endings and mirrored Cover 2, including narrow viewport. |
| 01:46:44 | editor0 | S | `node docs/evidence/coaching-studio/editor.cjs` | pass / 0 | New play, export/import and stale edit. Selection p8 retained at 1.2 s. |
| 01:46:53 | workflow0 | S | `node docs/evidence/coaching-studio/workflow.cjs` | pass / 0 | Inspector, comparison, teaching, support, practice, player, revision and narrow viewport. |
| 01:47:05 | whistle0 | S | `node docs/evidence/through-whistle/sweep.cjs` | pass / 0 | 78 cases passed. Minimum separation 0.83 yards. |
| 01:47:06 | joints0 | S | `node docs/evidence/to-turf/joints.cjs` | pass / 0 | 78 calls, 70 paired landings, 0 errors. |
| 01:47:12 | movement0 | S | `node docs/evidence/movement/locomotion.cjs --all` | diagnostic / 0 | 60 Hz, 1,716 tracks. Diagnostic completed, no realism threshold. See Current state. |
| 01:47:37 | guard | S | `node --test scripts/tests/legacy-deploy-disabled.test.mjs` | blocked / 1 | 3 failed. Bash missing from PATH. Child status null, expected 1. |
| 01:47:38 | build | S | `npm run build` | pass / 0 | tsc, Vite and postbuild CSS and notices checks passed. |
| 01:48:00 | unit | S | `npm test -- --maxWorkers=4` | fail / 1 | 1,400 passed and 5 failed of 1,405. Player.test.tsx assumed bundled clips. New export regression. |
| 01:48:25 | rules | S | `npm run test:rules` | pass / 0 | 152 passed in two files on local Firestore. |
| 01:49:04 | baseguard | B | `node --test scripts/tests/legacy-deploy-disabled.test.mjs` | blocked / 1 | 3 failed on baseline scripts with Git Bash on PATH. MSYS initialization denied. |
| 01:49:05 | retryguard | S | `node --test scripts/tests/legacy-deploy-disabled.test.mjs` | blocked / 1 | 3 failed with Git Bash on PATH. Same denial as baseline. |
| 01:49:17 | storage | S | `npm run test:storage` | pass / 0 | 20 passed on local Storage and Firestore. |
| 01:49:42 | browser | S | `npm run test:browser:v4` | pass / 0 | 23 browser checkpoints including archives, claims, role isolation, 2D/3D continuity, version pin, restore and loopback only. |
| 01:49:56 | clean | S | `npm ci --prefer-offline --no-audit --no-fund` | pass / 0 | 1,170 packages in fresh checkout. |
| 01:51:02 | demo | S | `node docs/evidence/live-athletes/build.cjs --team` | pass / 0 | Windows CRLF variant, 7,115,071 bytes. See digest comparison below. |
| 01:51:08 | types | S | `npm run typecheck` | pass / 0 | tsc completed during test-fixture preparation. |
| 01:51:14 | filmtest | A | `npm test -- src/features/coachDemo/Player.test.tsx src/features/coachDemo/GameFilm.test.tsx` | pass / 0 | 12 passed in two files. Synthetic references cover available film, real release configuration covers absence. |
| 01:51:24 | lint | S | `npm run lint` | pass / 0 | ESLint completed during test-fixture preparation. |
| 01:51:31 | unit2 | A | `npm test -- --maxWorkers=4` | pass / 0 | 1,409 passed across 145 files. A test files staged before the line-ending policy was added. |
| 01:53:37 | finalclean | A | `npm ci --prefer-offline --no-audit --no-fund` | pass / 0 | Clean application checkout, pinned dependencies installed. |
| 01:54:25 | finalsmoke | A | `node docs/evidence/team-demo/finishes.cjs` | blocked / 1 | Started before HTML was written. Chrome ERR_FILE_NOT_FOUND. See repeat. |
| 01:54:27 | device | A | `node docs/evidence/movement/device.cjs --quick` | blocked / 1 | Started before HTML was written. Node ENOENT during file stat. See hardware. |
| 01:54:28 | measure | A | `node scripts/mocap/measure.mjs` | pass / 0 | Offline capture sampler completed. |
| 01:54:29 | notices | A | `node scripts/third-party-notices.mjs` | pass / 0 | THIRD-PARTY-NOTICES.txt verified. |
| 01:54:32 | finaldemo | A | `node docs/evidence/live-athletes/build.cjs --team` | pass / 0 | 7,114,149 bytes. Byte-identical to first offline review build. |
| 01:54:37 | finalbuild | A | `npm run build` | pass / 0 | Production build and postbuild checks passed. Nothing deployed. |
| 01:54:55 | repeat | A | `node docs/evidence/team-demo/finishes.cjs` | pass / 0 | Eight endings including Inside Zone and Slant Flat, mirrored read and small viewport. No reported page faults. |
| 01:54:59 | finaltypes | A | `npm run typecheck` | pass / 0 | tsc --noEmit completed. |
| 01:55:14 | finallint | A | `npm run lint` | pass / 0 | ESLint completed with zero allowed warnings. |
| 01:55:20 | hardware | A | `node docs/evidence/movement/device.cjs --quick` | pass / 0 | Headed desktop Chrome with Intel Arc. Six views and native tab visibility pause. See measurements below. |
| 01:56:30 | all11 | A | `node docs/evidence/team-demo/all-eleven.cjs` | pass / 0 | QB, line, feet and coach views passed. |
| 01:56:49 | reditor | A | `node docs/evidence/coaching-studio/editor.cjs` | pass / 0 | 3D, 2D, 3D, selection p8 at 1.2 s, drawing, revision, import and export. |
| 01:56:55 | rworkflow | A | `node docs/evidence/coaching-studio/workflow.cjs` | pass / 0 | Inspector, compare, player practice, withdrawal and reset passed. 390px is a viewport check. |

## Failures and reruns

1. In `scripts/tests/legacy-deploy-disabled.test.mjs:21` all three calls initially returned null. With Git Bash on PATH, Windows denied NtCreateDirectoryObject (0xC0000022) before Bash could run. Same failure on B and S. The Linux unit workflow includes this guard.
2. `Player.test.tsx` failed four heading checks and a feedback moment check after clips were withheld. Only test references are mocked. No assertions were removed. The added absence tests verify no video, controls or watch credit. The provider dataset is withheld and the college UI test injects just a fixture with its original asserted totals. Actual video decoding and provider integrity remain untested.
3. Clean S produced `49d63eb52ae4a302c823781c7509939ce24c06f93c9e4090a54691f0df805323`. Replacing literal and SVG-escaped CRLF with LF reproduced the initial bytes exactly. The scoped checkout rules in A reproduce `620ea649af6a98dea7a6699d685b5d8f62af9eac523a671c4faa39eaa8338ec9` without postprocessing.
4. Chrome navigation and the device file stat failed before the build completed. Both were rerun after checking that the file existed.

## Headed hardware sample

Chrome 159 on Windows, Intel Arc via ANGLE, 1280 × 828 viewport and DPR 2. An offscreen headed window submitted draws. No claim about screen refresh, sustained thermal behavior, physical phones or perceived realism.

| Call | Camera | Draws per second | p95 interval in ms |
| --- | --- | --- | --- |
| inside-zone@1 | coach | 75.56 | 17.1 |
| inside-zone@1 | end | 88.32 | 14.7 |
| inside-zone@1 | contact | 111.19 | 12.5 |
| slant-flat | coach | 100.47 | 12.9 |
| slant-flat | qb | 96.7 | 13.5 |
| slant-flat | contact | 113.7 | 12.2 |

## GitHub checks on A

- [Firebase preview link](https://github.com/DigitalBlueprint239/coach-core-ai/actions/runs/49954538444) · success · hold notice only
- [Unit tests and build](https://github.com/DigitalBlueprint239/coach-core-ai/actions/runs/49954538491) · success
- [Firebase Storage and Firestore Security Checks](https://github.com/DigitalBlueprint239/coach-core-ai/actions/runs/49954538366) · success

These checks cover A. Inspect [the draft PR checks](https://github.com/DigitalBlueprint239/coach-core-ai/pull/139/checks) at the current head for subsequent documentation CI.

## Publication review

Scanned exact staged blobs for key signatures, signed links, credentials, personal paths and disallowed binaries. Reviewed two synthetic key fields in the emulator and startup tests. Six historical renders carried local path metadata and remain outside this history. The new published contact PNG has only IHDR, IDAT and IEND chunks, valid CRCs and no trailing bytes. Its SHA-256 is `4d402680853368523b0cadab12e68636f73932a1c5351b73238d256f419c329e`. The other synthetic stills remain local. No public preview or raw game footage is included.
