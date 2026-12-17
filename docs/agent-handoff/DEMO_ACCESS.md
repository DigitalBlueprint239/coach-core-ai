# Synthetic demo access

**Interactive remote URL unavailable.** No authorized isolated preview of this source was verified. The [preview workflow](../../.github/workflows/firebase-preview.yml) prints a hold. Its success publishes nothing. A previous Windows pilot and loopback address belonged to a different, media-bearing build. Do not circulate either. Production access and deployment are unverified.

| Identification | Review build |
| --- | --- |
| Environment | Offline HTML, synthetic role session, no account, AI service or backend |
| Application | [`a7c1cf2787b271c62f6993ef017a7c0056c4d1ba`](https://github.com/DigitalBlueprint239/coach-core-ai/tree/a7c1cf2787b271c62f6993ef017a7c0056c4d1ba) in [draft #139](https://github.com/DigitalBlueprint239/coach-core-ai/pull/139) |
| File | `Coach-Core-Team.html` · 7,114,149 bytes |
| SHA-256 | `620ea649af6a98dea7a6699d685b5d8f62af9eac523a671c4faa39eaa8338ec9` |

## Local walkthrough

Use [the clean setup](DEVELOPMENT.md). Open the generated file in a **fresh temporary Chrome profile** with WebGL 2. Start each deep link in a new tab with the hash present at load. Use a fresh Coach session. The shell checks the hash once on entry. Choosing a new hash during a session may require a reload. Session storage and the selected role can affect the landing page.

1. **Team management.** Open the file without a fragment. Start at the head coach's Home page. Review the synthetic day, practice and roster controls. Use the role switcher for the player, parent, manager, position coach, coordinator, organization owner, content reviewer and platform operator. These are simulated permissions. No invitations, payments, family messages or real account grants occur.
2. **Slant Flat.** Open `Coach-Core-Team.html#play/slant-flat`. Select Play rehearsal. Scrub to 2.10 seconds for the catch by Z, then through contact and the SS stop. Use Inspect to check the read and Compare for the alternate view. Go Back to play, expand Defense and play details, choose Cover 2 under Defense in 3D, Mirror drawing, then Run in 3D. At 1.67 seconds the test sees a throw to Y. This is a deterministic scenario, subject to coaching review.
3. **Inside Zone.** Open `Coach-Core-Team.html#play/inside-zone@1`. Follow the quarterback and running back through exchange, possession, lane selection and the MIKE stop. Review the line from multiple angles. [Synthetic contact still](evidence/inside-zone@1.png) shows the runner among defenders and blockers. This is static evidence only.
4. **One play in both views.** Pause, select a player, note the clock, switch 3D → 2D → 3D, then change camera. Check that time, selected ID and assignment agree. Back to play → Edit a copy → change a route → Save play → Rehearse saved play. Reopen it and compare the revised geometry. Use only generated fixtures for export and reimport.
5. **Teaching.** Under Inspect choose an event, then Add moment to practice. Review the prompt and approve it as coach before examining the player pathway. Inspect parent visibility separately. These cards are local to the browser. For a saved server-side practice pinned to a revision use the [emulator flow](DEVELOPMENT.md).
6. **Film.** Sample game film, its posters and related completion path are unavailable here. Source credits open external sites. Do not upload real media. Keep real teaching footage distinct from animated play rehearsal.

The [finishes test](../evidence/team-demo/finishes.cjs) also checks `#play/smash`, `#play/curl-flat`, `#play/mesh`, `#play/four-verticals`, `#play/flood` and `#play/stick`. Run it and the [editor test](../evidence/coaching-studio/editor.cjs) for locally generated Slant Flat and 2D images under `endings` and `editor-proof`. Those two reference images remain local. Public binary upload review could not confirm the link to the inspected files. Inspect stills only as visual evidence. Motion quality requires playback.

**Reset** using Reset demo or Reset practice for the relevant demo data. For complete isolation, start over by discarding the temporary browser profile or closing the isolated private session and starting a new one. Save only your synthetic exports first. Avoid clearing unrelated browser data. Stop local emulators without exporting records. Never delete a real team to reset a demo.

**For remote review**, the maintainer and security owner must approve an isolated non-production target, a no-cost workflow with no production credentials or shared backend, a synthetic fixture set, a time-limited viewer allowlist, revocation and teardown. Require a published build identity and verify signed-out denial and least-privilege access before sharing a URL. No new preview workflow, public tunnel or hosting change is part of this PR.
