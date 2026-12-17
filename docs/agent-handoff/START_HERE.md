# Coach Core AI · Start here

**Current integration** · Review [secure integration and validation](SECURE_INTEGRATION.md) on `integration/coach-core-tenant-recovery-v4`, application `16e30e9df9b5cee0be11fa2d8fe1d0ba383364bf`. The [policy review](firebase-policy-review.json) lists the release blockers. Use the local emulators with synthetic data only.

## Earlier studio baseline

**Review [draft #139](https://github.com/DigitalBlueprint239/coach-core-ai/pull/139) on `handoff/coach-core-v4-studio-20261216` in [DigitalBlueprint239/coach-core-ai](https://github.com/DigitalBlueprint239/coach-core-ai).** Pin the documentation using the PR head SHA. The [application commit](https://github.com/DigitalBlueprint239/coach-core-ai/tree/a7c1cf2787b271c62f6993ef017a7c0056c4d1ba) is `a7c1cf2787b271c62f6993ef017a7c0056c4d1ba`. The later documentation commit carries this guide. The default branch is `master`. It lacks this studio.

1. Read [AGENTS.md](../../AGENTS.md), [shared context](../COACH_CORE_SHARED_CONTEXT.md) and the [sprint log](../MVP_7_DAY_SPRINT.md).
2. Use [current state](CURRENT_STATE.md) to distinguish implemented features, local experiments and unverified claims. [Inventory](INVENTORY.md) records other workspaces. [Stack](STACK.md) records overlapping proposals and owners.
3. Build the [synthetic demo](DEMO_ACCESS.md) locally. There is no verified external preview. For emulator testing and reproduction see [development](DEVELOPMENT.md), [validation](evidence/validation.md) and [handoff.json](handoff.json).
4. [Compare the new application with #137](https://github.com/DigitalBlueprint239/coach-core-ai/compare/f92e81344e6aea5a001895227db9bfa65f5687b8...a7c1cf2787b271c62f6993ef017a7c0056c4d1ba). GitHub shows the larger recovery stack by default. The first export commit preserves the local work of Codex without exposing local-only history. The second adds fixture tests and portable line endings.

## Baseline and boundaries

The first complete experience targets youth and high-school American football. Start with coaches. Player teaching requires a coach's approval. AI suggestions must be requested, explained and explicitly accepted. No silent edits. Keep deterministic rules usable without model access. Preserve one play across drawing, rehearsal, print and revisions. Qualified football reviewers must vet rules, reads and technique by age and jurisdiction. A panel has yet to be verified.

| Start with | Responsibility |
| --- | --- |
| [Team entry](../evidence/team-demo/entry.tsx) and [role shell](../../src/features/coachDemo/Demo.tsx) | Offline synthetic coaching day. Role switching is a demonstration. |
| [V4 editor](../../src/features/playbook2/v4/PlaybookV4Screen.tsx) and [document](../../src/football-core/playDocumentV4.ts) | Stable IDs and assignments, validated imports, versioned geometry and review. |
| [Football core](../../src/football-core) and [rehearsal](../../src/features/playbook2/v4/RehearsalDialog.tsx) | Checks and sampled play state drive both views. The [scene](../../src/features/playbook2/v4/scene) applies poses and camera work. [Asset notes](ASSETS.md) separate capture from inference. |
| [Services](../../src/services), [rules tests](../../rules-tests) and [emulator launcher](../../scripts/v4-emulator.mjs) | Separate authenticated app. Team scope, claims and document ownership must be enforced outside the client. |

## Pick one task

1. **Security and integration.** Diff the combined rules against #128 and the current policy proposals. Verify cross-team denials, claim issuance, legacy migrations and rollback before wiring the role demo to real accounts.
2. **Teaching workflow.** Coordinate #133 and #136. Port one coach-approved saved revision through player review and a restricted family summary. Test refusal, stale revisions and revocation with synthetic accounts. Award no completion for absent film.
3. **Rehearsal quality.** Reproduce the measured defensive foot and wrist jumps. Record before and after traces, then compare Slant Flat and Inside Zone on physical mobile devices with qualified coaching reviewers.

These are proposals. File evidence-backed issues under the [research contract](../research/README.md) before implementation. Confirm ownership via issues. Codex handles implementation and tests, Claude independently reviews security, and Grok can evaluate evidence without changing shared code. No additional assignment is presumed.

**Do not overwrite** #131 governance, #133 onboarding, #136 save logic, #137, active workspace drafts or legacy security overlays. Keep #95 separate. #128 includes test-only policy. No merge, dispatch, real data, release, tunnel or secret rotation is authorized by this handoff.
