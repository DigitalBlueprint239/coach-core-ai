# Playbook research and demo scope

Reviewed December 15, 2026. This catalog supports staff study in the isolated demo. The production [content review process](../../src/football-core/content/README.md), decisions, persisted play IDs and team records are unchanged.

## What a coach can explore

| Unit | Distinct entries | Coverage |
| --- | ---: | --- |
| Offense | 33 formations | Spread, under center, shotgun, pistol, option and heavy sets |
| Defense | 16 alignments | Four 4-3 looks, three 3-4 looks, three nickel, two dime, two Bear, Tite and 6-2 |
| Special teams | 2 alignments | Shield punt and field goal |
| Plays | 63 studies | 24 run, 24 pass, 5 option, 5 play action, 3 RPO and 2 screen |

Every offensive formation has at least one play. Inside Zone and seven pass examples use the existing engine. The other 55 diagrams illustrate selected paths. These can include complementary fakes, pulls and mutually exclusive option branches. Tracing them by path percentage gives no information about timing, possession, contact or whether a player is open. A reflected drawing also reflects direction, while text describes the original look.

Try searching **4 verts**, **counter**, **gun_bunch_left**, **IZ** or **jet**. For a short teaching sequence, compare Jet Sweep, Jet Fake QB Power and Jet Fake QB Counter from Gun Ace. Ask who carries, who pulls and where the first two steps look alike. Switch to the formations list and compare a 4-3 Over to a 4-3 Under, choosing offensive right as the strong side. Identify the guard with a defender outside him.

## Inventory before external research

1. Checked the local GitHub audit copies A, B, B-preview, D, E and G, the working tree, the football research directory and the football-data studies. Cross-checked repository names and formation searches through GitHub. Indexed results were limited, so the local snapshots supplied the concrete geometry. The historical play-level aggregates supply no reliable route tracks or individual assignments. No raw tracking data was imported.
2. The [V4 spread library](../../src/football-core/content/formations.spread.ts) supplies four exact diagrams. Doubles and Trips Right are verified there. Trey Right and Empty remain drafts. The seven [pass examples](../../src/football-core/passInstall.ts) and [zone rehearsal](../../src/football-core/zoneRehearsal.ts) supply eight calls with their original IDs and geometry. The verified content library and executable pass examples have different membership. Snag is presented separately as a bunch study. Existing coaching cards provide linked context. The older SmartPlaybook template component only names generic families.
3. The [MVP catalog at 74e4644](https://github.com/DigitalBlueprint239/Coach-Core-MVP-/blob/74e4644/src/services/formationCatalog.ts) has 24 looks in 12 pairs. The [Smart Playbook snapshot at 6b4c42c](https://github.com/DigitalBlueprint239/Coach-Core-Smart-Playbook-/blob/6b4c42c/services/formationService.ts) has 34 offense, 17 defense and 2 special teams entries. Its [seven concepts](https://github.com/DigitalBlueprint239/Coach-Core-Smart-Playbook-/blob/6b4c42c/services/conceptService.ts) overlap four V4 examples. Smash, Stick, Flood and Mesh keep the current IDs with legacy aliases. Dagger, Levels and Double Slants keep their earlier concept IDs.
4. The [formation adapter](../../src/features/coachDemo/catalogFormations.ts) gives V4 geometry priority. It adds 27 adapted offensive looks from the older catalogs and two new looks, Beast and Straight T. Opposite strengths and equivalent shells such as Full House and Wishbone are searchable aliases. Offset Strong I and Weak I remain distinct because they change the fullback relative to the tight end. Alias lookup never rewrites a saved play.

### Corrections in the demo

The adapter restores 11 players for I Twins and Power I, moves covered ends into a usable alignment where needed, and supplies a second wing on field goal. The projected line uses seven players for these offensive and kick examples. The short-handed Prevent and Unbalanced rows, offset quarterback outlier and Victory situation remain outside the catalog. The [defensive adapter](../../src/features/coachDemo/catalogDefense.ts) reverses the old depth axis, labels Bear defenders by position, separates the nickel from the end and sets Over and Under relative to offensive right. The old Cover 2 label resolves to a two-high look. A shell alone cannot establish coverage, rush assignment or fit.

## Football references and boundaries

Each study exposes one or more links. There are 45 distinct reference URLs across the plays. Named routes reuse V4 templates. Other waypoints and descriptions are original schematic teaching examples informed by the references. References support concept families, and several describe a different formation or personnel grouping. They do not establish a universal depth, progression, eligibility ruling or blocking assignment.

| Topic | Selected references | Application |
| --- | --- | --- |
| Spacing and overloads | [USA Football on spacing](https://blogs.usafootball.com/blog/7510/detailing-the-spacing-concept), [four strong](https://blogs.usafootball.com/blog/7594/how-andy-reid-is-stressing-defenses-with-a-4-strong-passing-concept) | Compare throwing lanes from bunch and quads |
| Vertical and horizontal stress | [Scouting Academy on Dagger](https://scoutingacademy.com/itp-glossary-dagger-concept/), [USA Football on Yankee](https://blogs.usafootball.com/blog/6266/how-to-create-explosive-passing-plays-with-the-yankee-concept) | Distinguish a seam and dig from a post and over |
| Run options | [USA Football on Diamond Power Read](https://blogs.usafootball.com/blog/6204/check-out-how-north-dakota-state-s-diamond-power-read-has-contributed-to-the-bison-s-success), [heavy RPOs](https://blogs.usafootball.com/blog/7248/learn-how-nfl-teams-utilize-rpo-s-from-heavier-personnel-groupings) | Compare branches and opposing leverage |
| Blocking and misdirection | [Glazier on pin and pull](https://www.glazierclinics.com/football-coach-resources/dominate-outside-zone-run-game-with-pin-and-pull), [Youth Football Online jet series](https://youthfootballonline.com/jet-series-out-of-11-personnel-3-play-series/) | Identify lead tracks, wraps and fakes |
| Three-back surfaces | [Beast](https://youthfootballonline.com/beast-formation-offense-plays-playbooks-and-installation/), [T formation](https://youthfootballonline.com/shop/t-formation-offense-clinic/), [Wishbone](https://youthfootballonline.com/shop/wishbone-offense-playbook-for-youth-football/) | Compare the direct snap, counter lead and trap. T and Wishbone references are public clinic descriptions. No paid diagrams or media were used. |

## Position and review guide

The ball is at (0, 0) in yards. Positive x goes right for the offense, positive y goes upfield. The line runs LT, LG, C, RG, RT. QB, FB, HB and RB mark backs. X and Z are receiver labels. H, Y, F, A, B, W and WB can identify slots, wings or attached players depending on the system. TE marks a tight end and WC a direct-snap player. Defense uses NT, DT and DE up front, LB variants at linebacker, CB and N outside or in the slot, and S, SS and FS at safety. Numeric suffixes distinguish players. Punt uses S for shield protectors and P for punter. Field goal uses H for holder and K for kicker.

The [catalog tests](../../src/features/coachDemo/catalog.test.ts) compare mirrored coordinate sets, player counts, roles, line counts, play IDs, names, paths, bounds, source URL syntax and alias searches. Run `npx vitest run src/features/coachDemo/catalog.test.ts`. The tests do not certify football correctness or remote page availability. Before teaching a call, staff still need to check the front, coverage, timing, protection, eligible numbers, motion and applicable competition rules. Defensive match rules, special teams assignments, reduced-player formats and opponent-specific checks need separate review before publication.
