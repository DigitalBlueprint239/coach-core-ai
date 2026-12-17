# Asset provenance and release limits

This draft supports a synthetic rehearsal. Keep [third-party notices](../../public/THIRD-PARTY-NOTICES.txt) with the build. Run `node scripts/third-party-notices.mjs` after installing dependencies to check the source copy.

## What can travel with this draft

| Material | Source and limits |
| --- | --- |
| Players and equipment | Coach Core's [Blender generator](../../scripts/blender/build_player.py) builds the rig and equipment. Each GLB has one mesh and zero embedded images. The runtime supplies the uniforms. Generated visual references guided art direction and stay outside the draft. |
| Individual movement | [CMU Graphics Lab](https://mocap.cs.cmu.edu/) trials 09_01, 143_22, 82_06 and 143_02 through 143_04 supply retargeted running, receiving, throwing, bracing and transition curves. Retain the NSF credit. CMU prohibits resale of the motion data, including converted data. |
| Paired movement | Two Atlanta Falcons practice recordings under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) supplied normalized movement. DVIDS observations informed timing and contact. The notices identify creators, recordings and changes. The simulation infers depth, contacts and hidden joints from limited views. A paired sequence does not establish full-body capture or measured impact forces. |
| NFL trends | [nflverse via nflfastR](https://github.com/nflverse/nflverse-data/releases/tag/pbp) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Coach Core filtered plays and grouped situations into counts in `src/football-core/tendencies.json`. Preserve the source, license, credit and change description. Keep upstream extracts out of Git. |
| Branding | Keep the written Digital Blueprint AI credit. Redistribute Inter Latin with [its SIL Open Font License 1.1](../../src/features/coachDemo/brand/Inter-LICENSE.txt). The original presenter SVG, three generated pilot portraits and generated studio knit tile are withheld pending public-use review. |

## What stays local

* Keep teaching clips, posters, raw recordings, capture files, frame sheets, unreviewed screenshots, render archives and prebuilt HTML, PDF and video exports outside the public tree. Offline bundles can embed restricted media. Blender renders can contain local file paths in PNG metadata.
* The teaching excerpts use DVIDS items 947000, 854987 and 629067. Preserve source credits and the no-endorsement notice. The [DVIDS restrictions](https://www.dvidshub.net/about/copyright) and unresolved participant and team-mark permissions preclude treating the source label as product clearance. No team, participant or government endorsement is implied.
* College rows derived from ESPN via SportsDataverse remain withheld pending provider review. Do not restore them by copying a local snapshot into the public build.
* No shared storage location for restricted inputs was verified. Keep existing originals in their authorized local workspace. Before sharing any additional material, record its source, checksum, permitted audience, rights evidence, storage owner and retention terms. Git LFS, release attachments and PR uploads also distribute files.

## Reproduce and verify

Run from the repository root in a disposable copy. Blender 4.5 LTS writes directly to `src/features/playbook2/v4/scene/`. These exports omit the optional editable archive and need no photographic textures.

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/blender/build_player.py
blender -b --factory-startup --python-exit-code 1 -P scripts/blender/build_player.py -- --detail
```

These SHA-256 digests identify the reviewed files. Fresh Blender exports may differ. Use `node scripts/mocap/measure.mjs` to sample contact at 240 Hz without film. Inspect the rig in replay before accepting replacements.

| File | SHA-256 |
| --- | --- |
| `athlete.glb` | `dfd8f31c49c17db8d686c83b8e915b2dd288a73f1583caac0d969066330d8eb0` |
| `athlete-detail.glb` | `30c326579b56c1cb8f8be4f9a4cc93f4ac976568987988c03fc9ab1bc58e0863` |
| `inter-latin.woff2` | `7607354f1c7c3affaa83d5efbc70b35528d5f4a9d2976f5537c21a5ffc9caa90` |

With separately authorized inputs, follow the [motion baking guide](../../scripts/mocap/README.md) for the three CMU checks. Use the [film](../../scripts/mocap/film/README.md), [pair](../../scripts/mocap/pairs/README.md) and [ground](../../scripts/mocap/ground/README.md) recipes to compare source hashes and regenerate observations in isolated storage. The [football data guide](../../scripts/football-data/README.md) documents NFL source pins, filters and verification. Use its pro steps only for this draft. Playback uses the checked-in tables without downloading footage.
