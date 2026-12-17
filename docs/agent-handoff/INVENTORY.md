# Coach Core AI work inventory

Snapshot on 2026-12-16, before release preparation. The comparison base is the published head of PR #137, `football/checks-playback-v4` at `f92e81344e6aea5a001895227db9bfa65f5687b8`. This inventory describes the original workspace. The proposed public draft is filtered. Local archive checksums identify earlier work and cannot verify a public build. See [handoff.json](handoff.json) for release-specific evidence.

## Published work

GitHub advertised 201 branch names at 196 distinct tips. The default branch `master` at `5fa61dd` contains the Windows path fix from merged PR #138. The recovery PRs below were open at inspection. See [review order and ownership](STACK.md) for links and full commit IDs.

| Workstream | Verified location | Dependencies and review boundary |
| --- | --- | --- |
| Canonical schema | #132 at `0e0c23a` | Stable player IDs, stored geometry, revision copies and immutable snapshots with rule checks. Legacy record migration still needs verification. |
| Smart Playbook editor | #135 at `a5333f6` | Builds on #132. Assignment editing, play history, copies, paging and conflict recovery. |
| Football and playback | #137 at `f92e813` | Builds on #135. `src/football-core` separates deterministic checks and the shared timeline from optional advisory requests. |
| Governance | #131 at `212a097` | Builds on #125. Review independently of #137 and the default-branch work in #130 and #134. |
| Onboarding and team settings | #133 at `8e80e74` and #136 at `40bd268` | Parallel recovery proposals. Compare dashboard claims and concurrent team saves before integrating the draft. |

## Original local checkout

The active `work/repo` checkout had one worktree, one GitHub origin, shallow history and 25 local branch names at six tips. Twenty names including `feat/athlete-movement` and `fix/coach-access-baseline` shared `58ee71a` and a single working directory. Branch names alone cannot reconstruct the work in progress. The other five tips were #137 and the first four local commits below.

**Local draft history.** Five consecutive Codex-authored commits followed #137. None matched an advertised branch tip. Their combined diff added 134 files and modified 39. Preserve these original commits locally for provenance. Review the filtered draft against #137.

| Local commit | Scope |
| --- | --- |
| `2fdaaee` | Owner-scoped recovery and practice pinned to a saved revision |
| `230d5bc` | Versioned corrections in 2D and 3D with a Blender kit |
| `651ca26` | Inside Zone exchanges and optional defensive fits |
| `bdef8cd` | Studio drawing, Blender athletes and recorded walkthroughs |
| `58ee71a` | Retargeted motion, line and handoff contact, foot plants |

**Uncommitted draft.** At `58ee71a`, the index matched HEAD. Of 665 tracked files, 76 had working changes. Another 533 nonignored files comprised 270 under `docs`, 205 under `src`, 57 under `scripts` and one under `public`. Against #137 the complete local tree had 60 modifications and 667 additions, including evidence and assets. Build output, dependencies, emulator logs and bytecode were ignored.

| Draft area | Local source and evidence | Remaining dependency |
| --- | --- | --- |
| Coach, player, family and staff workflows | `src/features/coachDemo`, team journey scripts and first-use studies | Synthetic scenarios. Independent novice-coach usability evidence remains limited. |
| Team and owner access | `firestore.rules`, `rules-tests`, auth and team contexts | Verify approval, team isolation, private records, restore and legacy migrations before real data. |
| Slant Flat and Inside Zone | `src/football-core`, `src/features/playbook2/v4`, all-eleven and through-whistle tests | Compare both views after edits and flips. Qualified football review remains unverified. |
| All-22, possession, contact, ground poses, cameras and replay | V4 scene modules, contact and grip tests, `scripts/blender`, `scripts/mocap` | Distinguish procedural motion and footage-derived estimates from recorded motion. Three additional excerpts use 309 samples of existing CMU trial 143_22. No new paired capture session or physical phone test was established. |

The sprint records assign implementation and test work to Codex and independent security review to Claude. Individual ownership of uncommitted changes, additional agent contributions and final review sign-off remain unknown. See [asset provenance](ASSETS.md) for redistribution limits.

## Local archive cross-check

The following files under `outputs` are intentionally excluded. ZIP hashes use SHA-256 over the original bytes. Source comparisons normalized CRLF to LF.

| Archive | Entries | SHA-256 |
| --- | --- | --- |
| `Coach-Core-AI-Contact-Source.zip` | 1,163 | `c40d7208d50e404cdb3200d32fbcc8da3eeb7fb6826a033d3ffc7636d4de8a19` |
| `Coach-Core-AI-Studio-Source.zip` | 1,188 | `a6d6c14483a600a0794d91372f14c345c6b37a690ce9f159d0b1e7fe32a02997` |
| `Coach-Core-Legacy-Fixes.zip` | 30 | `69570379e07f26d6879379ede7bd6874c44839229dc99502202ad38b71d71a5f` |

Contact retained every path from `58ee71a`, with 75 modifications and 498 additions. Studio retained all Contact paths, modified 23 and added 25. The original working tree retained every Studio path, changed eight files covering notices, motion, equipment and flight, and added ten covering capture, tests and device evidence.

## Separate work and coverage gaps

Local paths below refer to the inventory workspace. They are outside the application repository.

- **Excluded audit copies.** Under `.audit-tools/repos`, A and G were clean separate repositories. B was a stale `0774caf` checkout with 343 apparent deletions and a historical Windows path issue. Preserve it as audit evidence. D and E were extracted snapshots without independent Git history.
- **Blocked pending separate security review.** All 28 manifest hashes in `work/security/legacy-delivery` matched. A has one Vite change. B has five quarantine files on `0774caf`. Four corresponding blobs differed from #130 and a fifth helper could not be verified there. E has 22 files for a separate playbook app with unresolved type errors. Keep these overlays separate from the simulator.
- **Intentionally excluded.** Raw football studies, source footage and motion recordings, pilot records, unreviewed research, device traces and historical builds remain local. Review provenance, privacy and redistribution terms before sharing individual artifacts.
- **Unknown.** No other session history, inaccessible workspaces, private forks or unadvertised refs were verified. A branch-tip comparison cannot establish the absence of equivalent changes elsewhere.
