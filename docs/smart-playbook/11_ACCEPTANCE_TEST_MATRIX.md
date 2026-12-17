# 11 — Acceptance Test Matrix

## Local addendum · 2026-12-12

See [the test record](../evidence/v4-recovery/README.md) for commands, screenshots and known gaps. This is
evidence against the stacked candidate, independent of the older milestones below. U = app tests, R = emulator
rules, B = local Chrome with emulated services. No new staging, device or coaching sign-off.

| Journey | Observed | Remaining gate |
|---|---|---|
| Identity and recovery | U/R/B · create account and team, sign out, switch account, restore on return, reject non-owner | Session expiry, independent staging and real-device checks |
| Run game | U/B · save and reload a manual combination block and stored defensive look | Reviewed Inside Zone template, event and assignment geometry, AT-09 and AT-24 |
| Passing and practice | U/B · keyboard routes, playback, Letter print, pin revision 1, edit revision 2, reopen exact card | Protection/read teaching, AT-20–23, live practice, lessons |
| Conflict | U/R/B · concurrent owner tabs, no silent replacement, local alternative survives | Multi-coach authorization remains closed |
| Access and failure | U/R/B · quota and stale async handlers in tests, offline editing in browser, expired/deleted link never substitutes head | Cold offline start, media, 3D initialization, device and assistive technology tests |
| AI, player publication and film | Existing policy and owner-only snapshot tests only | No live model, player access or film acceptance claimed |

## Earlier milestones

Proof types: **U** unit (Vitest) · **R** rules emulator · **B** browser/E2E (Playwright, to be added) · **S** staging
walkthrough with evidence · **C** coach review (named reviewer) · **P** performance capture. Status: ✅ passing
(link) · ☐ not yet written.

| AT | Requirement | Scenario | Proof | Status |
|---|---|---|---|---|
| AT-01 | V01 | Drag player, keyboard nudge, undo/redo | U | ✅ `editorReducer.test.ts`, `FieldSheet.test.tsx` |
| AT-02 | V01 | Draw & edit a route with control points | U+B | ☐ |
| AT-03 | V01 | Multi-select, align, zoom/pan, snap | U+B | ☐ |
| AT-04 | V01 | Touch/stylus editing on tablet | B | ☐ |
| AT-05 | V03 | Model v3 types round-trip serialize | U | ☐ |
| AT-06 | V10 | Install one concept on Doubles/Trips/Bunch/Empty/Tight; conflicts reported, overrides kept | U | ☐ (`applyConcept` partial ✅ `concepts.test.ts`) |
| AT-07 | V03 | v2→v3 migration preserves every field (fixtures) | U | ☐ |
| AT-08 | V03 | v1 plays readable via coordinate profile, never rewritten | U | ☐ (v1/v2 reader filter ✅ `v1ReadFilter.test.ts`) |
| AT-09 | V11 | Inside Zone OL rules vs 4-3 Over resolve every lineman; unblocked defenders reported with reasons; weak-side gaps reported, not invented | U+C | ✅ U `runGame.test.ts` (PR #108); C pending (review group) |
| AT-10 | V11 | Power: down/kick-out/pull assignments; RB track | U+C | ☐ |
| AT-11 | V04 | Coverage rules per role (Cover 3 sky: flat/curl/hook/deep third) | U+C | ☐ |
| AT-12 | V04 | Run fits: every gap owned vs a given front | U+C | ☐ |
| AT-13 | V12 | Rule profile API: default profile reproduces current legality messages exactly; unknown profile rejected; profile id is versioned | U | ✅ `rules.test.ts` 6/6 (PR #106 CI) |
| AT-13b | V12 | Eligibility under a profile: ends and backs eligible, interior linemen not, QB unsupported; covered receiver ineligible | U | ✅ `intelligence.test.ts` (PR #106) |
| AT-06a | V10 | Install keeps every assignment; missing slot, ineligible receiver, QB route and illegal formation produce coded findings with manual options | U | ✅ `intelligence.test.ts` (PR #106) |
| AT-05a | V03 | v3 assignment union expresses run and pass; v2 to v3 to v2 lossless for every library concept; unknown schemes stay "unspecified" | U | ✅ `intelligence.test.ts` (PR #106) |
| AT-33a | V08 | AI only on explicit coach action; frozen context; responses cannot carry a patch; provider failure leaves play unchanged; AI-off returns deterministic facts | U | ✅ `advisory.test.ts` (PR #106) |
| AT-33b | V08 | Playbook screen and engine import no AI client (no automatic AI on edit, open or view switch) | U | ✅ `advisory.test.ts` static guard (PR #106) |
| AT-14 | V12 | 8-/9-/6-player and 7v7 legality per sourced rules | U+C | ☐ |
| AT-15 | V12 | NFL FLAG 5v5 constraints (rushers, no-run zones, no blocking, QB) | U+C | ☐ |
| AT-20 | V02 | 2D pass concept → coverage → 3D → play → pause at progression → QB eye → change defense → replay | B+P | ☐ |
| AT-21 | V02 | 2D↔3D position error ≤ 0.01 yd at sampled t | B | ☐ (prototype ✅ in #95) |
| AT-22 | V02 | Selected player preserved across views | B | ☐ (prototype ✅ #95) |
| AT-23 | V02 | Frame time p95 within budget on 4 device classes | P | ☐ |
| AT-24 | V21 | Timing events ordered and labelled nominal (snap, first step, mesh, climb, handoff, press) | U | ✅ `runGame.test.ts` (PR #108); playback rendering pending (M4) |
| AT-48a | V16 | v3 revisions: create at 1, update exactly +1, stale/skipped/downgrade denied (rules); transactional conflict with no write (client) | R+U | ✅ PR #107 |
| AT-07a | V03 | v2 to v3 migration pure, lossless, deterministic; originals never rewritten; v1 unsupported | U | ✅ PR #107 |
| AT-25 | V19 | Play card PDF from saved play with team terminology; legible print | U+B | ☐ |
| AT-26..29 | V19 | Wristbands, call sheets, PPT, full playbook PDF | U+B | ☐ |
| AT-30 | V07 | Recommendation from published content only | U | ✅ `assistant.test.ts` |
| AT-31 | V07 | Explanation contract fields present and sourced | U | ☐ |
| AT-32 | V07 | Offense vs front matchups (run game) | U+C | ☐ |
| AT-33..35 | V08 | AI structured draft validated by rules; invalid rejected; approval required | U | ☐ |
| AT-36 | V20 | Registry independence: same publisher counts once | U | ☐ |
| AT-37 | V20 | Category labels shown; Provisional AI never shown as Verified | U | ☐ |
| AT-38 | V20 | Drafts never reach coaches | U | ✅ `library.test.ts`, `decisions.test.ts` |
| AT-39 | V20 | Owner review → decisions.json → publish | U+S | ✅ `ContentReview.test.tsx`; staging 2026-11-02 |
| AT-40 | V05 | Player lens shows own assignment; hides coach-only notes | U | ☐ |
| AT-41 | V06 | Read step-through highlights correct defender/route | U+S | ✅ `ReadSteps.test.tsx`; staging 2026-11-02 |
| AT-42 | V09 | Terminology reaches labels, reads, assistant | U | ✅ `TerminologyPanel.test.tsx`, PlaybookScreen tests |
| AT-43..46 | V14 | Quiz from saved play; coach approval; completion; mastery | U+B | ☐ |
| AT-47..49 | V16 | Roles/permissions; revision concurrency; private by default | R+U | ◐ owner-only ✅ `firestore.rules.test.ts` |
| AT-50..53 | V13/V15 | Practice from installs; film-linked plays; tendencies require data | U+B | ☐ |
| AT-60 | V17 | No horizontal overflow at 390/768/1440; touch targets | B | ◐ screenshots (#102) |
| AT-61 | V18 | Offline view + edit + resync | B | ☐ |
| AT-62 | V22 | Accessibility audit (keyboard, contrast, reduced motion) | B+C | ☐ |
| AT-90 | workflow | Create→save→reload→change formation→keep assignments→defense→2D play→3D→pause/resume→teaching summary→quiz→export→reopen on second device | B | ☐ (end-state E2E) |

## December 13 local evidence · partial gates

See the [rehearsal report](../agent-handoff/CURRENT_STATE.md). The v4 editor, stored Inside Zone draft, assignment check, revision-pinned practice and read-only comparison were exercised using local emulators. Chrome tested a lazy camera lift, six available camera controls, reduced motion, resizing, interrupted mounts, context loss and 2D recovery. Unit checks cover coordinate samples, headings, handoff, incompatible edits and practice reference errors. No gate for approved content, external player use, complete 3D, hardware performance, staging or launch was closed.
