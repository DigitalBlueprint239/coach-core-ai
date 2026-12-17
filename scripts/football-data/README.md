# Coach Core football data • December 2026 snapshot

Use the offline Study page or open **Football library → Situational trends** in the private V4 playbook. Choose **NFL plays** for a situation or **College games** for season results. The two levels use different units. The team totals cannot supply the reads, protections, coverage or blocking technique behind a play.

## Start with a film question

Take third down and 3–5 yards to go in 2021–2025. With all field positions selected, the NFL sample has 8,932 plays. Of 7,671 dropbacks, 668 ended in sacks. First down or offensive touchdown occurred on 47.1% of dropbacks and 45.0% of 1,261 runs. Check who was free against your own protection, how the defense aligned and what the quarterback could see. These plays were selected in different situations. The comparison cannot establish which call would have worked better.

## What is in the data archive

| Directory | Material | How to use it |
| --- | --- | --- |
| pro | 27 compressed CSVs, a manifest, a replay report and 1,652 grouped cells | Filter the extracts by field position, down, yardage, team code, score and time. Use the grouped JSON for the app. |
| studies | Four CSVs and a guide | Study the shotgun flag, score and clock, pass direction and length, or run location and gap. |
| college | 22 season rows in CSV and JSON | Compare pooled third and fourth down outcomes and completions. Each game contributes both teams. |
| knowledge | 64 cards, 87 citations, 47 source records and a reading list | Search by concept, publisher or cue. Reconcile with your install before teaching. |
| scripts/football-data | Python compiler, validation, download pins and tests | Rebuild or audit the snapshot with Python 3.10+ and curl. |
| SHA256SUMS.txt | Content hashes | Check extracted files before use. |

The source checkout keeps the app summaries in `src/football-core/tendencies.json` and `college.json`. The card library is in `src/football-core/knowledge`. Raw play extracts stay outside the app bundle. The app loads the trends module only when that tab opens. No dashboard query, API token, user history or server write is needed to browse.

## NFL play sample

Adapted from [nflverse contributors via nflfastR](https://github.com/nflverse/nflverse-data/releases/tag/pbp), [repository license](https://github.com/nflverse/nflverse-data), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Coach Core selected fields, filtered situations, regrouped dropbacks and computed totals. Preserve attribution, the source and license links and a description of further changes. See the [nflverse field dictionary](https://nflreadr.nflverse.com/articles/dictionary_pbp.html). The separate [historical schedule](https://github.com/nflverse/nfldata/blob/a9c03a2ecd023bf53a192c736e2bb4bd86d1c905/data/games.csv) is used only for verification. It is excluded from the archive.

- 1,279,614 source rows yielded 893,484 retained plays. 370,818 were outside the selected run/pass play types, 15,304 involved a penalty, special situation or unknown flag and eight lacked a required indicator. The compiler excludes spikes, kneels, tries and penalty plays. The sample spans regular seasons and playoffs through 2025. The incomplete 2026 season is excluded.
- 7,273 of 7,276 completed games have observations. The files omit `1999_01_BAL_STL`, `2000_03_SD_KC` and `2000_06_BUF_MIA`. No values were imputed. A cancelled 2022 game is outside the completed calendar. The verifier maps historical OAK, STL and SD schedule codes to LV, LA and LAC for comparison only.
- 535,442 dropbacks include 33,375 sacks and 20,439 scrambles. The other 358,042 plays are runs. Fourth down counts plays within this sample and omits punts and field goals.
- SHA-256 release metadata was available for 26 NFL files. For 1999 the verifier pins the observed source digest. It detects drift from this copy and does not authenticate its original publisher. The per-season manifest records the source, compiler, extract hashes and missing optional values. The first 25 extracts used the strict full-season compiler. The 1999 and 2000 extracts use the revision accounting for the three absent fixtures. Both use identical parsing and aggregation. Replay checks all 27 against one schema and schedule.

### Extract dictionary

| Fields | Meaning |
| --- | --- |
| season, season_type, week, game_id, play_id, drive | Season, regular/postseason, schedule week and play identity. Join on game_id plus play_id. Drive can be absent. |
| posteam, defteam | Possessing and defending franchise codes. Historical team codes may be normalized across moves. |
| qtr, quarter_seconds_remaining, half_seconds_remaining, game_seconds_remaining, score_differential | Period, clock values and offensive score margin before the play. Check missing fields and overtime before use. |
| down, ydstogo, yardline_100, goal_to_go | Down, yards needed, distance from the opponent’s goal and goal-to-go flag. |
| call, yards_gained, conversion, success, epa | Dropback (pass) or rush, net yards, first down or offensive TD, positive expected points added and the signed change in expected points. |
| qb_scramble, sack, rush_touchdown, pass_touchdown, complete_pass, pass_attempt, interception, fumble_lost | Event indicators. A pass attempt is a narrower definition than a dropback. |
| shotgun, no_huddle | Recorded alignment and tempo flags. A zero does not prove a particular formation or call. |
| pass_location, pass_length, air_yards, yards_after_catch, run_location, run_gap | Reported side, depth, yardage and gap where recorded. Missing data varies by season. A reported gap cannot identify a blocking scheme. |
| wp, wpa, xpass | Source win probability, change in that estimate and expected pass probability. These are estimates, not coach grades. |

Blank optional cells mean unavailable or outside the accepted values. No player names, free-text descriptions, tracking coordinates or team playbooks were retained. The 1–2, 3–5, 6–10 and 11+ distance buckets use yards needed. Field zones cover own 1–20, own 21–50, opposing 49–21 and opposing 20–1. Rates divide pooled counts within the selected group. A flag below 30 observations is a review cue only.

## College team sample

[SportsDataverse / cfbfastR contributors, team box release](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_cfb_team_box) derived from ESPN college team results. [Publisher attribution and limitations](https://github.com/sportsdataverse/cfbfastR-cfb-data#license) and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Coach Core paired games, filtered incomplete records and summed both sides by season. Only aggregate counts are included. Publisher terms cover their contribution. Separate provider rights, branding and competition rules still require review before external distribution. No team artwork, betting records, player profiles or film are included.

All 22 public CSVs match their release SHA-256 hashes. There were 37,248 team rows, or 18,624 pairs, in 2004–2025. Missing counts on 495 rows, no attempts on four rows and an impossible fourth-down fraction on one row affected 257 distinct games. Excluding both teams in those games left 18,367 pairs. This measures coverage of that release, not every college game.

Each row contains season, games retained, excluded pairs, third and fourth down conversions and attempts, completed passes, pass attempts, reported rush attempts, first downs and total yards. Divide counts by their associated attempts. Divide yards and first downs by twice the game count for per-team averages. A per-team season figure is not a play-level outcome. No college EPA or down-distance splits are inferred.

## Reproduce or verify

Run from the source or data archive root. Use an empty work directory for a new fetch. The verification-only schedule step fetches a pinned version. Supply an existing local source CSV to `games.py --input` instead when offline. The play compiler also accepts `--input` with original yearly nflverse compressed files. Repacked extracts are not source files.

```powershell
python -B -m unittest discover -s scripts/football-data/pro
python -B -m unittest discover -s scripts/football-data/college
python -B scripts/football-data/pro/games.py --fetch --out audit/pro
python -B scripts/football-data/pro/compile_pbp.py --fetch --out audit/pro --workers 4
python -B scripts/football-data/pro/verify_pbp.py --out audit/pro
python -B scripts/football-data/pro/field_studies.py audit/pro audit/studies
python -B scripts/football-data/college/compile_boxes.py --fetch --input audit/boxes --out audit/college
python -B scripts/football-data/college/verify_boxes.py audit/boxes audit/college
```

For the packaged NFL data, run the schedule and verifier commands against `pro` directly. The schedule stays local. Recompute and compare the two published JSONs before replacing the app imports. If an upstream release changes, investigate the difference, update pins deliberately, replay coverage and review changed denominators. Keep levels separate.

## What to collect next

1. Have coaches tag authorized high school and youth examples by level, local terminology, front, rotation and situation. Record unknowns explicitly. Keep private film and identities outside shared reference data.
2. For mirrored plays, tag the original reference, throw key, actual assignment, pressure, exchange frame and blocking release independently. Ask two coaches to label a held-out set and resolve disagreements before using examples for evaluation.
3. Add a source-specific feed for licensed tracking or verified film events. The current statistics cannot establish defender responsibilities or diagnose an individual player. Keep experimental adaptive logic separate until staff can check each proposed response against film.
