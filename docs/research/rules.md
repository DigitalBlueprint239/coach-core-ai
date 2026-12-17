# Rules study for Coach Core

Reviewed December 15, 2026. The [72 study cards](../../src/features/coachDemo/rules.ts) are short, original explanations for staff review. Each carries a competition, edition, topic, source link and section. The guide covers selected situations. A coach still needs the event’s complete book, case rulings, local exceptions and an official for a ruling. The study does not change saved plays, decide penalties or determine who is eligible to play.

## Demo walkthrough

Search **Formation** across levels, then narrow to one code. A full 11-player formation with four backs leaves seven on the line. College rules count backs and require numbered linemen with exceptions. The NFL specifies a minimum line count. A short-handed offense exposes why the distinction matters. For eight-player Rookie Tackle, inspect the number on the line and where the ends align. Switch to USA FLAG 5s and inspect the center and quarterback.

Search **Catch**, **Runner down**, **Forward handoff** and **Ineligible downfield** alongside the motion viewer. The animation represents a chosen outcome. The catch point alone cannot establish control through landing. Contact, field position, receiver status, pass trajectory and release timing can each affect a ruling. For a parent meeting, filter to **NFL FLAG Regionals** and compare roster deadlines, age verification and equipment. Direct sensitive document checks to the organizer’s designated provider. The local demo needs no identification documents.

## Inventory before expansion

- The GitHub connector returned no indexed default-branch hits for `NFHS`, `RULE_PROFILES` and `formationRules` across `DigitalBlueprint239/coach-core-ai` and `DigitalBlueprint239/Coach-Core-Smart-Playbook-`. Local branch and audit copies contain matches. An empty index result cannot establish absence.
- Searched the project, `work/football`, `work/football-data` and the local GitHub audit copies under `.audit-tools/repos`. The A copy’s two `formationRules.ts` paths use fixed counts. The D snapshot, football baseline and current [rule profiles](../../src/football-core/rules.ts) share identical SHA-256 hashes for that module. Their [eligibility files](../../src/football-core/eligibility.ts) also match. The existing [knowledge library](../../src/football-core/knowledge) has 64 cards and 47 source entries. Game logs describe historical plays and have no authority to decide rules.
- The existing `eleven-player@1` profile remains a draft. Its seven-on-line template assumes eleven players. Numbering exceptions, reporting, shift history and many game states are outside its stored geometry. The eligibility helper treats QB eligibility as unsupported. A synthetic uniform number in a rendering cannot substitute for a roster or an official report.
- The reference stores one entry per competition, edition and topic. Repeated topics across codes support comparison. The study has its own IDs and reuses the app’s search UI. No second validator, migration, web tracking, reprinted rulebook or runtime fetch was added.

## Evidence and scope

| Reference | Cards | Coverage and limitations |
| --- | ---: | --- |
| [NCAA 2026 Football Rules Book](https://ncaapublications.com/products/2026-football-rules-book-pdf) and [approved changes](https://ncaaorg.s3.amazonaws.com/championships/sports/football/rules/2026PRMFB_2026RuleChanges.pdf) | 19 | The publisher lists the PDF through its store. Book sections were read in the [May 2026 NCAA text hosted by an external archive](https://static1.squarespace.com/static/62617eabfd665875f00e2040/t/6a3c783818a8e064b419f936/1782347833119/2026%2BNCAA%2BRulebook.pdf). The change bulletin covers kick numbering, offensive interference, replay timing, challenges, targeting and fair catch kicks. Check [division updates](https://www.ncaa.org/championships/playing-rules/football-playing-rules/) separately. |
| [NFL 2026 official book](https://static.www.nfl.com/image/upload/fl_attachment/league/tqivdkzt9mu6wdgsh1ku.pdf) via [Football Operations](https://operations.nfl.com/rules-officiating/2026-nfl-rulebook) | 14 | Match formation, reporting, QB role, passes, tackles and blocking with the numbered articles. Read the qualifications in each article before applying a penalty. |
| [NFHS 2026 changes](https://assets.nfhs.org/storyblok/f/1022696/x/b38f3c3f62/2026-nfhs-football-rules-changes-final-april-2026.pdf), [points of emphasis](https://www.nfhs.org/resources/sports/football-points-of-emphasis-2026), [interpretations](https://www.nfhs.org/resources/sports/football-rules-interpretations-2026-27) and [2019 change](https://nfhs.org/resources/sports/football-rules-changes-2019) | 9 | Eight 2026 notes and one clearly historical formation note. Public changes and cases cannot substitute for the complete current book. Confirm the state association’s adopted code, numbering exceptions and overtime procedure. Some NFHS pages were available only as publisher excerpts in the web index. |
| [USA Football Rookie Tackle](https://assets.usafootball.com/documents/rookietackle/resources/ADM-Rookie-Tackle-8-Player-Rule-Book.pdf) | 11 | Undated eight-player model. Confirm league adoption, local adjustments and substitutions. Do not apply it to all youth teams. |
| [USA Football USA FLAG 5s](https://resources.usafootball.com/assets/usawebsite/usa-flag-5%27s-rulebook_2026.1.pdf) | 12 | Edition 2026.1. Review age bands and local learning adaptations, particularly blitzes and the no-run zone. |
| [NFL FLAG regional tournament guidelines](https://nflflag.com/events/rules) | 7 | Regional administration for the 2026–27 circuit. Confirm division, organizer exceptions and deadlines. These roster policies do not govern ordinary recreational leagues. |

## Checks and next review

The [four automated checks](../../src/features/coachDemo/rules.test.ts) cover IDs against the existing library, unique topics and summaries, publisher hosts, edition labels, code-specific comparisons and separation from engine profiles. They do not verify a website’s availability or certify a rules interpretation. Node 24.24.0, npm 10.9.9 and Vitest 5.0.5. All four passed. Focused TypeScript and ESLint checks passed.

```sh
npx vitest run src/features/coachDemo/rules.test.ts --maxWorkers=1
npx eslint src/features/coachDemo/rules.ts src/features/coachDemo/rules.test.ts --max-warnings 0
npx tsc --noEmit --strict --skipLibCheck --resolveJsonModule --moduleResolution bundler --module esnext --target ES2020 src/features/coachDemo/rules.ts src/features/coachDemo/rules.test.ts
```

Before automating checks, the rules reviewer should confirm each code and edition, line and back definitions, local exceptions, examples and counterexamples. Add a separate versioned profile after the [project review gate](../smart-playbook/07_FOOTBALL_AI_AND_VERIFICATION.md). Include short-handed formations, kick numbering exceptions, unbalanced lines, a changed eligible number, and a motion player changing sides. Preserve drafts under their original profile. Additional work includes 6- and 9-player rules, state variants, other youth and flag leagues, timing, kicking, overtime, penalty enforcement, substitutions, equipment and exceptions.
