# Coach Core coaching methods and team operations

Research snapshot · December 15, 2026 · American football · Synthetic demo

**A coach should be able to teach the same rep three ways.** Start with the handoff. Show how the ball travels, let the running back predict the transfer, then have another player identify what changed. Keep the play and its assignment fixed while changing who makes the decision. A quiz answer checks recognition. A coach still needs to see the player perform the skill.

## Five-minute demo

1. As head coach, pick **Methods → Guided discovery → Use in staff plan**. Open the practice script and read the question a position coach will ask. Use **Coaching** for a tactical cue instead when the group needs a specific correction. The staff plan holds one cue at a time.
2. Assign the Inside Zone exchange. As a player, pause at the mesh, step forward and answer who leaves with the ball. Return to the coach to review the response. Change the lesson and confirm the old answer does not follow it.
3. As a coordinator, propose a play. Have the head coach approve it and the position coach complete a period and leave a station report. Distinguish an installed play, a teaching cue and an individual lesson. They can be related without being interchangeable.
4. As a family, report a late arrival. As manager, change the venue and post the team notice. Confirm the family must acknowledge the updated details. As coach, compare expected attendance with check-in.
5. As organization owner, expire a pending invitation. As reviewer, question a rule citation. As operator, investigate an example device issue. None of these actions needs a player's private history.

This is a walkthrough for the [demo](../../src/features/coachDemo). Role switching, notices, approvals and acknowledgments represent local state. They do not authenticate users, authorize access, arrange a ride, notify families or approve a real rule.

## What was already present

The initial inventory used the recovery workspace at Git base `58ee71a`, including its local changes, and the existing audit copies. A follow-up GitHub search of the two named default branches checked for coaching styles, philosophy, parent portals and roster references. Main-repository results pointed to `5fa61dd`. The private Smart Playbook search also returned no hits for a broad control query, so its remote search coverage is uncertain.

| Evidence examined | Reuse decision |
| --- | --- |
| [Football knowledge](../../src/football-core/knowledge) | Preserve 64 tactical cards and 47 source records. Its five practice cards cover down and distance, late drives, goal-line looks and receiver transfer. Leave their IDs, editor links and football cues intact. |
| [Practice planner](../../src/features/practice-planner/PracticePlanner.tsx) and [dashboard](../../src/components/Dashboard.tsx) | Preserve owner workflows and saved play references. Keep demo station changes separate from persisted practice records. |
| [Legacy roster directory](../../src/components/Coach's%20Corner/Roster%20Management) | Four JSX text artifacts describe check-in, roster and forms. The sample helper contains two dummy players. Do not mount the old forms or seed them into a live team. |
| [Team context](../../src/contexts/TeamContext.tsx), [schema](../../src/types/firestore-schema.ts), [rules](../../firestore.rules) and [role review](../evidence/v4-recovery/README.md) | Joining is disabled. Role labels in the broader schema confer no playbook access. A listed member can see a team document, so private observations must stay outside that document. Saved plays and practice remain owner-controlled. |
| Audit snapshots A, B, B-preview, D, E and G | Smart Playbook Pro A at `74e4644` includes route coaching points. B at `0774caf` and B-preview have the legacy roster. Recovery copy D has the access design. E has practice, drill and game-script request helpers. G at `5f29657` describes planned personalization. Avoid copying these resources or treating planning diagrams as deployed features. |

The Python demonstration already mentions positive reinforcement. The new [32 methods](../../src/features/coachDemo/coaching.ts) give coaches concrete choices for delivering feedback and leading a group. These are original examples. They do not duplicate a play, create another roster, modify the football engine or certify any coaching method. [Tests](../../src/features/coachDemo/coaching.test.ts) compare normalized IDs, titles and examples with the existing library and check each source URL. Similar ideas with different wording still require editorial review.

## Choosing a coaching approach

Use the situation to choose a method. A coach may direct a short reset, share decisions during a film session and delegate a planning task to the same athlete later that day.

| Decision | Suggested method and observation | Evidence and scope |
| --- | --- | --- |
| What does success mean this week? | Set one observable goal with the athlete. Compare two attempts at a similar task. Ask what the player learned and what the staff should change. | [USOPC coaching principles, pp. 14–16](https://assets.contentstack.io/v3/assets/blt9e58afd92a18a0fc/bltb81075e3a25f4fe8/657217053cd0d7d49478198f/USOPC_Quality_Coaching_Principles.pdf#page=14) and [youth motivational climate review](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2025.1716745/full). Associations differ substantially across studies. Avoid predicting wins from a style. |
| Who decides? | Use a coach-directed reset for a tight clock, a democratic choice for which approved rep to review, or social support after a mistake. | [Chelladurai and Saleh’s leadership dimensions](https://www.scilit.com/publications/cb0c9f0a21e81f8c6c33619e551e50bc) also distinguish instruction and positive feedback. This is a behavioral vocabulary, with no personality scores. |
| What leadership does this group need? | A transformational coach models accountability. A transactional coach defines a predictable response to meeting a target. A servant leader removes an access barrier. Captains lead a clearly defined task. | [Transformational and transactional behaviors](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2022.915391/full), [servant leadership scale development](https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2022.871495/full) and [captain selection](https://positivecoach.org/resource-zone/appointing-team-captains/). Research and practitioner guidance serve different purposes. |
| Who checks the work? | The coach can demonstrate, ask athletes to practice independently, pair them for reciprocal observation or let each check a task against agreed criteria. Offer several levels of the same problem. | [New Zealand Ministry of Education, Mosston teaching styles](https://newzealandcurriculum.tahurangi.education.govt.nz/mosston-s-spectrum-of-teaching-styles/5637166583.p). This physical-education framework informs the examples. |
| How much discovery? | Give hints for one answer, ask an open problem for several answers, or let experienced players design their own review. Distinguish a coach-set objective from a player-initiated project and independent film study. | The same [teaching spectrum](https://newzealandcurriculum.tahurangi.education.govt.nz/mosston-s-spectrum-of-teaching-styles/5637166583.p) supports varying the athlete's responsibility. Preserve supervision and approved content limits. |
| What should change in the drill? | For newcomers, rotate roles in a modified game. For a familiar decision, retain the opponent cue and change one constraint such as available space. For a specific error, retry with one correction. | [USA Football development model](https://fdm.usafootball.com/how-it-works), [Australian Sports Commission Game Sense](https://www.ausport.gov.au/schools/resource-hub/p4l/game-sense-approach) and [football practice planning](https://blogs.usafootball.com/blog/3986/deliberate-practice-planning-guidelines-you-can-use-to-shape-your-practices). A modified game is a practice exercise. |
| When should the coach speak? | Ask what the player saw. Reinforce one observable success. Fade prompts when ready or agree on a range that warrants correction. Give reserves a defined observation job. | [UK Coaching practice guide](https://www.ukcoaching.org/ukc-club/coach-learning-framework/understanding-your-coaching-practice/understanding-your-coaching-practice-guide/) and [USA Football mental reps](https://blogs.usafootball.com/blog/7032/are-you-coaching-the-mental-rep). The [attention review](https://pubmed.ncbi.nlm.nih.gov/39119107/) studied adults. Try a target cue and check its usefulness locally. |
| How does the team coordinate? | Agree on an update channel, assign one owner to each task, define the backup and check who received the latest change. | [USA Football planning tools](https://fdm.usafootball.com/coaches/coach-resources/coach-planner-app), [volunteer duties](https://blogs.usafootball.com/blog/4082/5-non-coaching-roles-parents-can-fill), [family communication](https://positivecoach.org/resource-zone/coach-tips-for-improving-communication-with-parents-caregivers/) and [team caregiver responsibilities](https://positivecoach.org/resource-zone/role-of-the-team-parent-caregiver/). |

## Role boundaries for the next pilot

These proposed boundaries are design requirements for review. The demo contains synthetic records in one browser. Before live use, enforce each boundary independently on the server.

| Role | Minimum useful task | Denial or failure to test |
| --- | --- | --- |
| Head coach | Approve a play, assign a revision, review a response and own practice | No access to a different team through a copied link. Superseded answers must remain tied to the prior lesson. |
| Coordinator | Propose a unit install and supporting rationale | No self-approval or publishing to another unit. Warn before replacing pending work. |
| Position coach | Run an assigned period and record an observation | No unrelated group records or editing of completed periods without a reason and a record. |
| Player | Study assigned material, answer a question and see own feedback | No peer scores, staff discussion, future opponent plans or unassigned revisions. |
| Parent or guardian | Confirm the linked athlete's schedule and availability | Verify each relationship separately. Handle multiple households, siblings, revoked links and changes after acknowledgment. |
| Team manager and volunteers | Confirm logistics, reconcile attendance and track supplies | Give helpers only their task. Separate equipment duty from family contact details. A ride request needs an authorized adult follow-up. |
| Organization owner | Approve, expire and revoke staff access by season | Prevent self-promotion. Test revocation during an open session, reused invitations and staff turnover. |
| Content reviewer | Check edition, scope and source and request a revision | Keep recommendations distinct from editorial publication. No team history is needed. |
| Platform operator | Reproduce an incident using synthetic fixtures | Use minimal diagnostics without opening rosters, film or playbooks. |

## Blind spots and release order

**Demo now.** Show a connected teaching decision, a schedule change and a staff handoff. Include a late arrival, an unanswered task, an outdated lesson and a dismissed proposal. Keep real accounts, message delivery, uploads, fees, eligibility and clinical records outside this simulation.

**Before a real team pilot.** Verify identity and guardian links, exact team and season scope, offline revocation behavior, deletion and export handling. Review privacy obligations for the intended market, including the [FTC’s COPPA guidance](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions) for services involving children under 13. Test accessible alternatives, shared devices, language preferences, time zones and late changes with a fallback contact process.

For programs within its scope, [USA Football’s MAAPP](https://resources.usafootball.com/assets/usawebsite/usa-football-maapp-final-2025.pdf#page=23) took effect February 25, 2026. Check the [current issuing page](https://usafootball.com/coaches-organizations/athlete-protection) for updates. Review the scope (p. 9), communication provisions (p. 23) and applicable exceptions. Covered electronic communications have adult-inclusion, content, timing and stop-request conditions. Keep private adult-to-minor chat disabled. A parent RSVP does not authorize messaging, transport or recording. Make the applicable reporting route accessible independently of the team hierarchy.

**Before on-field operations.** Assign a venue lead and backup. Link the organization's approved emergency plan, check the location after a field move and track rehearsal status. [NATA’s emergency planning statement](https://www.nata.org/sites/default/files/2025-08/emergency_action_plan_development.pdf) addresses venue-specific planning, responsibilities and rehearsals. Qualified personnel retain medical decisions. Attendance, camera motion and quiz results should never authorize participation.

**After the demo.** Prioritize multi-team season rollover, version history, conflicts on offline check-in and attendance corrections, accessible family delivery, equipment issue and return, and explicit film rights and retention. Include an official or game administrator only if a competition workflow needs one. Keep scheduling and applicable rules separate from team strategy.

## Verification

From the source root with locked dependencies, use Node 24.24.0 and Vitest 5.0.5.

```sh
node node_modules/vitest/vitest.mjs run src/features/coachDemo/coaching.test.ts --maxWorkers=1
node node_modules/eslint/bin/eslint.js src/features/coachDemo/coaching.ts src/features/coachDemo/coaching.test.ts --max-warnings 0
node node_modules/typescript/bin/tsc --noEmit --target es2020 --lib esnext,dom --types node --moduleResolution bundler --module esnext --strict --skipLibCheck --resolveJsonModule src/features/coachDemo/coaching.ts src/features/coachDemo/coaching.test.ts
```

All three focused tests, targeted lint and type checking passed. The content tests run offline. They check source link syntax. Source scope and editorial quality require human review before publishing.
