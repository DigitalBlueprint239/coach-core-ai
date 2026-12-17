# Football review status

What the engine says about football, and how far each statement can be trusted. Nothing moves up a level without a
named, qualified reviewer.

| Item | Where | Status |
|---|---|---|
| Players per side, players on the line, unique roles | `rules.ts` (`eleven-player@1`) | Draft profile; rule-book citations pending |
| Receiver eligibility by alignment | `eligibility.ts` | Draft profile; jersey numbers not modelled; quarterback reported as undetermined |
| Out of bounds, from the stored ball spot and field profile | `checksV4.ts` | Geometry fact |
| Two routes finishing within 4 yards | `checksV4.ts` (`spacing.crowded-finish`) | **Provisional** coaching convention; the 4-yard value is unreviewed |
| Shapes and default depths of all routes, including slant, post, wheel and comeback | `routes.ts` (`cc-routes@2`) | **Provisional** teaching shapes |
| Playback speed (6 yd/s for everyone) | `timelineV4.ts` | Nominal; not timing advice |
| Concepts, coverages, matchups, formations | `content/` | Per-item `verification` status; unchanged here |

## Review process

1. Register a claim and version, exact source locators, independent origins, dates and display rights.
   Official rules use the governing edition. Copies of one origin count once.
2. Follow [the verification policy](07_FOOTBALL_AI_AND_VERIFICATION.md). Verified requires three independent,
   reliable sources plus qualified review. Check conflicts and assign two qualified non-authors. Escalate
   disagreement to a third reviewer. Keep unresolved variations out of the Verified library.
3. Record reviewer identity, date, rationale, scope and version with the decision. Keep coach-authored,
   coach-reviewed, unverified AI drafts and insufficient evidence distinct. Approval for one team does not
   authorize platform publication. A corrected item gets a new version and an impact review. Withdraw
   superseded teaching claims without editing private plays or published snapshots in place.

### Source and review register for the local recovery build

Entries dated 2026-12-12 describe engineering evidence at #137 plus this local patch. No external
football text or diagrams were acquired. Origin **CC** means repository code, one shared origin.
Origin **QA** means a synthetic entry from the browser test. Neither counts as an independent football
authority. No reviewer has been appointed. No new teaching item has been approved.

| Item and locator | Origin, use and limits | Review state and next owner |
|---|---|---|
| IZ-1 · `src/football-core/runGame.ts`, `resolveInsideZone` | CC, existing research code. Covered/uncovered, combo and climb rationale against a modeled front. | Insufficient external evidence. Seek line, defensive and youth reviewers before teaching. |
| Alignment · `src/football-core/rules.ts`, `eleven-player@1` | CC, draft checks. Governing edition, locators and reproduction rights outstanding. | Rules specialist to verify each profile and record exceptions. |
| Routes · `src/football-core/playEditsV4.ts`, `cc-routes@2` and `timelineV4.ts` | CC, stored offsets and nominal animation only. | Provisional. Football reviewers to evaluate teaching assumptions. |
| Run assignment check and Doubles Corner · `scripts/check-v4-browser.mjs` | QA, original test data for save/reload and print. No redistribution of third-party material. | Software fixtures only. These plays do not enter the teaching library. |

## Not supported

Protection and run-fit correctness, defensive pursuit, player speed, and any prediction that a play will work.

## Inside Zone research register · IZ-1, revision 1

**December 13, 2026 · Insufficient evidence for publication.** First source comparison for `inside-zone@1`, a private Doubles shotgun walkthrough against a modeled 4–3 Over. No reviewer assigned, no approval, no player release. The sources support variants of the play. None establishes the complete assignment set in either direction.

### Sources and independence

All entries were checked on December 13, 2026. **Cite only** applies to each. No display or reuse license was obtained. The notes summarize public text. No diagrams, film, clinic slides or third-party drills are reproduced. Group letters identify origins. Sources sharing an author, publisher or underlying study count together. A group contributes evidence only for claims it directly supports.

| ID | Author, publisher, date and locator | Scope |
|---|---|---|
| A1 | Erick Streelman, Win With The Pass, [Inside Zone](https://winwiththepass.com/inside-zone/), date unclear. The heading says Oct 4 and the page timestamp reads Feb 11, 2018. Left guard example through the combo call, then “Other Tips”. | High school coach’s own blocking and backfield convention. |
| B1 | Mike Kuchar, X&O Labs, [The Inside Zone Study](https://www.xandolabs.com/wp-content/uploads/2023/12/The-Inside-Zone-Study.pdf#page=10), copyright 2014, pp. 9–11. [USA Football summary](https://blogs.usafootball.com/blog/590/here), Sep 24, 2015, four categories of line coverage. | Survey and related article. The study’s prose and chart give different percentages. Use only for variation. |
| B2 | Keith Grabowski, USA Football, [Coaching the inside zone](https://blogs.usafootball.com/blog/1428/building-an-offensive-line-coaching-the-inside-zone), Apr 25, 2016, footwork and release paragraphs after the video. | Coach’s own system. Grouped with B1 through publisher and study overlap. |
| C1 | Glazier Football, [Wade Lytal clinic summary](https://www.glazierclinics.com/football-coach-resources/dominate-duo-inside-zone-runs-how-when-to-use-stacked-vs.-hip-to-hip-combos), Mar 4, 2025, comparison with Duo and technique notes. | Offset shotgun exchange and coordinated line work. Public summary only. |
| C2 | Glazier Football, [Pat Fox clinic summary](https://www.glazierclinics.com/football-coach-resources/building-blocks-foxfire-spread-offense), Nov 5, 2021, “Inside Zone Read Backfield Actions”. | A quarterback read variant. |
| D1 | Bucky Brooks, NFL.com, [Dallas film analysis](https://www.nfl.com/news/demarco-murray-led-ground-game-gives-cowboys-playoff-hopes-0ap3000000399778), section 1, first two Inside Zone examples. 2014 season, date field blank. | Observational professional film analysis. Transfer to other levels remains open. |
| E1 | Dan Lavoie, Buffalo Rumblings, [Inside zone running](https://www.buffalorumblings.com/2017/7/21/16011086/buffalo-bills-offensive-coordinator-rick-dennisons-playbook-inside-zone-running-lesean-mccoy), Jul 21, 2017, opening comparison and “Reading the defender”. | Secondary account using a Denver I-formation example. Context only. |

### Claim decisions

| Claim in `runGame.ts` or `zoneRehearsal.ts` | Evidence and discrepancy | Decision |
|---|---|---|
| IZ-1a · Covered status and the first step | A1 uses a play-side interval. B1 also counts back-side shades. B2 allows uncovered players to step straight ahead. | Treat the 0.5 and 1.6 yard cutoffs and uniform step as drawing assumptions. |
| IZ-1b · Combination and climb | A1, B2, C1 and D1 support coordinated help. A1 permits different releases depending on linebacker movement. B2 allows staying on the first level. | No support for always choosing the nearest unclaimed linebacker. Stop both partners at the double team and ask who releases. Review direct climbs separately. |
| IZ-1c · Running back landmark | A1 and E1 describe the guard’s outside hip. C2 identifies the guard more generally. B1 records multiple tracks. D1 shows the cut depends on defensive flow. | Keep the outside hip as a draft choice. The drawn point is relative to the guard’s starting spot. Stop before predicting a cut. |
| IZ-1d · Fixed give and back-side end | C1 describes an offset mesh. A1 and C2 include a quarterback decision. A1 starts the back closer laterally than this template permits. | A fixed give leaves edge responsibility open. Ask who accounts for the end, unresolved weak-side tackle and perimeter before teaching. |
| IZ-1e · Event clock | No source establishes the model’s 0.4 s mesh, 0.8 s handoff or 1.7 s finish. | Use rehearsal cues only. No measured speed, contact outcome, rules or level-specific claim. |

Before publication, obtain three independent reliable sources for each precise claim. Assign two qualified non-authors, document conflicts, review each direction and variation, and refer disagreements to a third reviewer. Record names, scope, dates and decisions against this revision. Revisit affected lessons separately when a convention changes.
