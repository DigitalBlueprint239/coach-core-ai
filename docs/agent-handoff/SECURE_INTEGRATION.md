# Secure integration review

**Decision • Review in emulators only.** The prototype rules require approved ownership for private team data and check the team again on writes. Review the [policy findings](firebase-policy-review.json) and migration gates below before any pilot with real accounts. No live data, IAM change, deployment, merge or new preview was used.

The [application commit](https://github.com/DigitalBlueprint239/coach-core-ai/tree/16e30e9df9b5cee0be11fa2d8fe1d0ba383364bf) is `16e30e9df9b5cee0be11fa2d8fe1d0ba383364bf` on `integration/coach-core-tenant-recovery-v4`. [Compare only these 48 application and test files](https://github.com/DigitalBlueprint239/coach-core-ai/compare/9a6380cdcbab99b25517667a2717bbb8679eedcd...16e30e9df9b5cee0be11fa2d8fe1d0ba383364bf) with [#139](https://github.com/DigitalBlueprint239/coach-core-ai/pull/139). The PR targets `recovery/coach-core-mvp-2026`, so the full diff includes the recovery stack. Earlier handoff records describe their own commits.

## What changed

| Area | Behavior and limits |
| --- | --- |
| Startup and onboarding | Adapted startup checks from [#131](https://github.com/DigitalBlueprint239/coach-core-ai/pull/131) and onboarding work from [#133](https://github.com/DigitalBlueprint239/coach-core-ai/pull/133). A configured deployment environment must agree with the Firebase project, domain and bucket. An unspecified environment retains the local compatibility path. Dismissing onboarding does not request push access. Account recovery uses a neutral response. |
| Approval and roles | The browser listens for token changes and ignores obsolete responses after an account switch. Firestore and Storage independently require verified email and a boolean `coachApproved` claim for private team ownership. Sign-up alone cannot create a team. An authenticated member can see their own membership entry and leave without gaining private team access. The synthetic approval helper is emulator-only. |
| Offline and account changes | Cached data cannot open a new owner workspace. A previously verified owner can keep editing a local draft through a connection loss. Member projections disappear until verified by the server. Reconnect for authoritative writes. No encryption or guaranteed erasure of browser drafts. |
| Team saves | Legacy plays and plans check the selected team under transaction. A coach owning two teams cannot accidentally repoint a loaded record across them. The V2 settings editor adapts [#136](https://github.com/DigitalBlueprint239/coach-core-ai/pull/136) and merges independent changes by word, level and formation ID. Conflicts require review and a deliberate save. Individual V2 plays still lack revision conflict detection. |
| V4 recovery | Stale saves stop and preserve a local alternative. From a clean saved play, choose **Earlier versions**, select a revision and open a copy. Saving creates a separate play. The old play and its practice references stay intact. A deleted or expired target shows as unavailable. |
| Integrity | A V4 save advances one revision, creates an immutable copy and prunes the exact expired copy in the same commit. Only the latest 25 canonical IDs are readable. Collection listing is denied, including limited queries. The full history helper fetches the parent and up to 25 direct copies. The editor fetches only the selected copy. New V4 deletions require an unreadable, permanent ID marker. A practice link is validated against post-write state and cannot be silently replaced. V3 links do not provide V4 revision guarantees. |
| Files | Practice attachments and play media require a matching team binding on the object and the parent, including on overwrite. Existing unbound files require independent review. Upload type and size checks are metadata checks. No film-sharing policy was added. |

The inherited combined policy in [#128](https://github.com/DigitalBlueprint239/coach-core-ai/pull/128) remains a test candidate. The above selectively adapts Kevin Jones’s proposals. It leaves their branches, release workflows and deployment authority unchanged. See the [Firebase source review](FIREBASE_SOURCES.md).

## Reproduce locally

Use a fresh clone on the integration branch and check out the application commit above. Follow the [browser prerequisites](DEVELOPMENT.md) for Chrome, Playwright Core and local emulator paths. Use the repository lockfile. Do not import real accounts or issue claims against a hosted project.

```sh
npm ci --no-fund --no-audit --prefer-offline
npm run typecheck
npm run lint
npm test -- --maxWorkers=4
npm run build
npm run test:rules
npm run test:storage
npm run test:browser:v4
node node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --only auth,firestore --project demo-coach-core "node scripts/check-settings-browser.mjs"
```

Run the four emulator commands serially. The last command opts into the V2 settings editor for that process only. The default browser suite exercises the V4 studio. Both require loopback services.

### Local evidence

Windows, Node 24.24.0, npm 10.9.9, Firebase CLI 15.34.2, Firebase JS 11.10.0, Vitest 5.0.5, Temurin 21.0.13, Chrome 159.0.8154.59 and Playwright Core 1.66.0. UTC on December 17, 2026, evening of December 16 US Eastern. Each final process below exited 0 on application tree `067aae9cf0ba933f090aadc0adb9e326aa91509f`.

| UTC interval | Result |
| --- | --- |
| 03:03:42–03:03:55 | 34 V4 store tests passed in the focused run |
| 03:03:55–03:04:25 | TypeScript and lint passed |
| 03:03:35–03:04:26 | 164 Firestore emulator tests passed, including stale history, cross-team reads and writes, expired pins and full-window deletion |
| 03:04:26–03:06:00 | 24 V4 browser checkpoints passed, including sign-up, archive, restore, save, lost connection, conflict, copy recovery, account switch and leave |
| 03:06:00–03:06:24 | 24 Storage emulator tests passed |
| 03:06:24–03:07:09 | Two tabs kept independent edits, rejected a same-word conflict, accepted a deliberate correction and cleared private data after token refresh |
| 03:04:25–03:06:52 | 1,470 unit tests passed in 147 files |
| 03:06:52–03:07:15 | Build and asset postcheck passed |
| 03:07:33–03:08:49 | Fetched the published application into an independent clean checkout. npm ci completed with dependency deprecation warnings. All 87 focused tests below passed in seven files. The checkout stayed clean. |

```sh
npm test -- --maxWorkers=3 src/features/playbook2/__tests__/playStoreV4.test.ts src/contexts/__tests__ src/services/__tests__/tenantRecords.test.ts src/components/__tests__/AuthProvider.test.tsx src/features/practice-planner/__tests__/PracticeRevision.test.tsx
```

Focused checks overlap the full suite. Earlier browser failures were `TimeoutError` in `scripts/check-v4-browser.mjs` at original lines 112 (archive action lost on approval remount), 81 called from 312 (editor lost on network interruption), and 449 (revision selector). Kept the shell stable during approval changes, preserved previously verified draft access through disconnect and targeted the named combobox. The browser suite passed twice after these corrections, including on the final tree. A simulated transaction precondition failure is expected during the two-tab conflict check.

## Release gates and owners

1. **Identity and security** must review approval issuance, refresh and revocation, the legacy admin allowlist, existing coach eligibility and membership projections. A lost claim was tested after refresh. Instant offline revocation is unproven.
2. **Data owners** must reconcile existing links, unmarked historic deletions, damaged copies, team records and media bindings. Quarantine ambiguous records and reserve old IDs before enabling writes. Never assign an old attachment based solely on a reusable parent ID.
3. **Application owners** must define the shared-device draft policy and address unversioned V2 edits before multi-coach use. Review nested data limits, stale clients and environments with missing deployment labels.
4. **Release owners** must validate permissions and indexes in an authorized isolated environment, rehearse backup and rollback, and obtain independent security review. No rollout or migration has been attempted. If a check fails, hold access and preserve the draft and affected records for review. Do not relax the rules to restore service.
