# Paired motion from football film

Six short sequences from four recordings guide four live reps. Both athletes use the same source frames and the same rep clock. One camera provides projected movement. The rig supplies depth, footing, ball contact and the outcome.

## Sources and credits

For a rebuild, save each linked file at the path shown under a local input folder such as `../film`. The [extractor](extract.py) checks the SHA-256 of each file before decoding. The viewer contains no source video.

| Recording | Input file |
| --- | --- |
| [Army Football B-Roll 1](https://www.dvidshub.net/video/629067/army-football-b-roll-1) · Carmine Cocchia and Richard Odell, U.S. Military Academy at West Point | [college/629067.mp4](https://d34w7g4gy10iej.cloudfront.net/video/1809/DOD_106070505/DOD_106070505-1024x576-1769k.mp4) |
| [125th Army–Navy Football Game B-Roll](https://www.dvidshub.net/video/947000/125th-army-navy-football-game-b-roll) · James Stanfield | [college/947000.mp4](https://d34w7g4gy10iej.cloudfront.net/video/2412/DOD_110736501/DOD_110736501.mp4) |
| [Kansas City Chiefs training camp](https://www.dvidshub.net/video/854987/kansas-city-chiefs-host-military-appreciation-day-during-training-camp) · Christina Carter | [pro/854987.mp4](https://d34w7g4gy10iej.cloudfront.net/video/2208/DOD_109179229/DOD_109179229.mp4) |
| [Minicamp day 1 highlights of TE Eric Saubert](https://commons.wikimedia.org/wiki/File:Minicamp_day_1_highlights_of_TE_Eric_Saubert.webm) · Atlanta Falcons, 2018, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | [pro/te.webm](https://upload.wikimedia.org/wikipedia/commons/c/c3/Minicamp_day_1_highlights_of_TE_Eric_Saubert.webm) |

DVIDS identifies the first three recordings as public domain. See the [publisher’s usage notes](https://www.dvidshub.net/about/copyright). Changes include cropping, landmark annotation, tracking, normalization, filtering and retiming for generic rigs. No endorsement is implied. The [distributed credits](../../../public/THIRD-PARTY-NOTICES.txt) also cover the [earlier motion studies](../film/README.md).

## Frame map

Each triple gives the start, shared cue and end in that order. Frames are zero-based and inclusive. Seconds refer to the published edit. West Point and Atlanta use 29.97 fps, Army–Navy and Kansas City 59.94 fps. The two NFL windows show practice. They supplement the college game cues.

| Track | Film frames | Film seconds | Rep seconds | Use |
| --- | --- | --- | --- | --- |
| [Catch](catch.json) · West Point | 2777 / 2813 / 2875 | 92.659 / 93.860 / 95.929 | 0.776 / 1.000 / 1.410 | An interceptor goes up ahead of a trailing opponent. The rep assigns that high catch to a receiver and changes the landing. |
| [Tackle](tackle.json) · Army–Navy | 2162 / 2179 / 2208 | 36.069 / 36.353 / 36.837 | 0.680 / 1.000 / 1.660 | The runner meets the first defender. A fallen blocker hides the feet and a second defender joins late. The rep isolates the first pair and ends on one knee. |
| [Wrap](wrap.json) · Atlanta | 648 / 654 / 663 | 21.622 / 21.822 / 22.122 | 0.810 / 1.000 / 1.285 | The trailing reach and recovery step contribute to the tackle. |
| [Block](block.json) · Army–Navy | 3818 / 3844 / 3876 | 63.697 / 64.131 / 64.665 | 0.068 / 0.300 / 0.860 | The guard and defender guide pad motion in the tackle–end matchup. |
| [Drive](drive.json) · Kansas City | 1370 / 1390 / 1470 | 22.856 / 23.190 / 24.524 | 0.305 / 0.500 / 1.450 | The paired practice steps shape support, lift and reach after first contact. |
| [Handoff](handoff.json) · Army–Navy | 3490 / 3503 / 3517 | 58.225 / 58.442 / 58.675 | 0.404 / 0.650 / 0.930 | The runner crosses the quarterback. The cue marks the mesh. The play sets possession at 0.800 s. |

## Reconstruction

Each JSON stores a crop, optional image scale, reference height and paired keyframes. Each player has 12 pixel positions relative to the scaled crop. The order is helmet center, shoulder center, hip center, elbow and wrist for each arm, knee and ankle for each leg, then the first toe. Limb indices stay local to the shot. Negative coordinate pairs flag estimates. Their absolute values supply interpolation anchors only.

OpenCV tracks points forward and backward between marks. Failed round trips, disagreement between directions or large departures from the interpolated path trigger linear interpolation. The generated [data](../../../src/features/playbook2/v4/scene/pairData.ts) stores both actors in thousandths of reference height and a 12-bit visibility mask for each. The [runtime](../../../src/features/playbook2/v4/scene/pairSignals.ts) downweights estimates and smooths changes in lift, lean, reach and stride. Camera movement and perspective can still affect these signals.

Run from the repository root in a separate Python environment. The tested interpreter was Python 3.12.16.

```sh
python -m pip install numpy==2.3.5 opencv-python-headless==4.13.0.92
python -B scripts/mocap/pairs/extract.py ../film --check
python -B scripts/mocap/pairs/validate.py ../film --output validation.json
```

Omit `--check` only to rewrite the generated table. A new shot requires its own marks, crop, scale, cue and source hash. [Validation and live viewer checks](../../../docs/evidence/paired-motion/README.md) describe what the measurements support.
