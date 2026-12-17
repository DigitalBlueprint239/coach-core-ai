# Review order and branch ownership

Snapshot of [DigitalBlueprint239/coach-core-ai](https://github.com/DigitalBlueprint239/coach-core-ai) on 2026-12-16. The PRs in the tables were open drafts by [DigitalBlueprint239](https://github.com/DigitalBlueprint239) with no GitHub assignee. Confirm ownership in the relevant issue before editing shared files. See [Start here](START_HERE.md) for the handoff ref and [Current state](CURRENT_STATE.md) for validation.

| Ref | Verified tip | Purpose |
| --- | --- | --- |
| `master` | [`5fa61dd83cf3554b82b54a3579cbab0c5f1019e5`](https://github.com/DigitalBlueprint239/coach-core-ai/commit/5fa61dd83cf3554b82b54a3579cbab0c5f1019e5) | Default branch after [#138](https://github.com/DigitalBlueprint239/coach-core-ai/pull/138) |
| `recovery/coach-core-mvp-2026` | [`3f57e5161c0f9e34bf9b23ff7339e839efd0a6b5`](https://github.com/DigitalBlueprint239/coach-core-ai/commit/3f57e5161c0f9e34bf9b23ff7339e839efd0a6b5) | Protected PR target for the studio and all drafts below except #130 and #134 |

## Review the studio in dependency order

Each row contains the previous head in its Git history. The [recovery-to-#137 comparison](https://github.com/DigitalBlueprint239/coach-core-ai/compare/3f57e5161c0f9e34bf9b23ff7339e839efd0a6b5...f92e81344e6aea5a001895227db9bfa65f5687b8) already includes nine commits. Compare a new studio draft against #137 to isolate its changes.

| PR and head branch | Verified head SHA | Review scope |
| --- | --- | --- |
| [#128](https://github.com/DigitalBlueprint239/coach-core-ai/pull/128) `security/firebase-combined-rules-emulator-candidate-2026-11-07` | `14032b9fa63919a5d0383e3fd4a31a6dad9a1f5c` | Test-only combined Firestore and Storage rules. The PR explicitly excludes merge and deployment. |
| [#132](https://github.com/DigitalBlueprint239/coach-core-ai/pull/132) `playbook/canonical-v4` | `0e0c23aaf9cc216d95e1f2b570c21b03f1aa6b17` | Stable player IDs, geometry, revision history, immutable snapshots and revision equality rules |
| [#135](https://github.com/DigitalBlueprint239/coach-core-ai/pull/135) `playbook/editor-v4` | `a5333f6570bf564c9307e95c5b80d52f217fccb3` | Editor, save conflicts, duplicate, delete, search and print |
| [#137](https://github.com/DigitalBlueprint239/coach-core-ai/pull/137) `football/checks-playback-v4` | `f92e81344e6aea5a001895227db9bfa65f5687b8` | Deterministic checks, shared timeline, 2D playback and advisory boundary |

1. Confirm the exact handoff SHA from GitHub before review. In a checkout of that SHA run `git merge-base --is-ancestor f92e81344e6aea5a001895227db9bfa65f5687b8 HEAD`, then `git diff --stat f92e81344e6aea5a001895227db9bfa65f5687b8 HEAD`. Stop if ancestry fails.
2. Review rules separately with security maintainers. Compare #128 with both current rules drafts below. Run both emulator suites with synthetic data before considering any integration. No release of inherited rules is authorized.
3. Review schema, editor and playback in order. Recheck a saved revision in 2D and 3D, then a second user’s denied access. Reconcile overlapping work below with its owner and rerun affected tests. Preserve all existing PR heads.

## Keep these drafts separate

| PR and head branch | Verified head SHA | What needs coordination |
| --- | --- | --- |
| [#122](https://github.com/DigitalBlueprint239/coach-core-ai/pull/122) `security/firebase-owner-scoped-storage-v1` | `e0ad25f61591f29afc4c6167db0d566c80f97480` | Storage owner checks. #128 combines rules from both drafts, but neither #122 nor #123 head is an ancestor of #128. |
| [#123](https://github.com/DigitalBlueprint239/coach-core-ai/pull/123) `security/firebase-firestore-publishing-profile-waitlist-v1` | `bf6f764c28d180cb8f2e777d172fa2094e9f3c26` | Firestore publishing, profile and waitlist permissions |
| [#125](https://github.com/DigitalBlueprint239/coach-core-ai/pull/125) `security/firebase-staging-isolation-v1` | `b56b2968836deace783bb675c756f6262af5e629` | Isolated staging proposal. Cloud setup remains unverified. |
| [#131](https://github.com/DigitalBlueprint239/coach-core-ai/pull/131) `security/production-release-governance` | `212a0978cc544450e47ad76ec7f7bf2aed9cf6db` | Includes #125. Reconcile `src/firebase.ts` before adopting any release configuration. |
| [#133](https://github.com/DigitalBlueprint239/coach-core-ai/pull/133) `product/truthful-onboarding` | `8e80e74728057c8fcd2fc39ce6c5e4749b2eab3f` | The source workspace matched four of six blobs, including the manifest and onboarding test. Compare `Dashboard.tsx` and `OnboardingModal.tsx` manually. |
| [#136](https://github.com/DigitalBlueprint239/coach-core-ai/pull/136) `product/team-settings-concurrency` | `40bd26894070230e5bb5a695ae04ce3b160b63eb` | `PlaybookScreen.tsx`, its test and `src/setupTests.ts` differ. The source workspace lacks `settingsMerge.ts`. Verify two simultaneous saves before claiming conflict protection. |
| [#130](https://github.com/DigitalBlueprint239/coach-core-ai/pull/130) `security/close-default-master-deployment-paths-2026-11-08` | `21f0762c224ad684d7b8714fa63119887bf4111c` | Default-branch deployment safeguards. Recheck against master after #138. |
| [#134](https://github.com/DigitalBlueprint239/coach-core-ai/pull/134) `security/master-dispatch-stubs` | `bbe2dd256b2574bcd2d68b57d3ec303f540b1b63` | Default-branch workflow stubs. Treat release enablement as a separate decision. |
| [#95](https://github.com/DigitalBlueprint239/coach-core-ai/pull/95) `experiment/cc-sp3d-002-r3f-camera-lift` | `600a4303ed73ff1163285fe71a686e8cbad084b6` | Isolated camera experiment. Keep out of the studio and deployment. |

## CI and deployment evidence

On 2026-11-24 the following PR runs succeeded for #137 at `f92e81344e6aea5a001895227db9bfa65f5687b8`. They establish the historical baseline only.

| Run | Finished UTC | Scope |
| --- | --- | --- |
| [Unit tests and build](https://github.com/DigitalBlueprint239/coach-core-ai/actions/runs/45433450220) | 16:08:48 | Node 22 install, legacy deploy guard, lint, tests, typecheck, build and Firestore emulator |
| [Firebase security](https://github.com/DigitalBlueprint239/coach-core-ai/actions/runs/45433450242) | 16:10:02 | Java 21, Storage and Firestore emulators, TypeScript, lint, tests and build |
| [Firebase preview link](https://github.com/DigitalBlueprint239/coach-core-ai/actions/runs/45433450180) | 16:07:40 | Printed the deployment hold. No preview was created. |

The [workflow files at #137](https://github.com/DigitalBlueprint239/coach-core-ai/tree/f92e81344e6aea5a001895227db9bfa65f5687b8/.github/workflows) define these three checks for recovery PRs. A new handoff branch misses the branch-specific security and research push filters. Recheck the model workflow if `models/**`, `model_registry/**` or its workflow file changes. For a new draft, inspect [Actions](https://github.com/DigitalBlueprint239/coach-core-ai/actions) for its exact head SHA. An empty commit status list alone is inconclusive.

Production requires manual dispatch in this tree. Staging is paused because the legacy site shared a production backend. Avoid legacy hosting URLs and do not dispatch release workflows. See [Demo access](DEMO_ACCESS.md) for safe review options.
