# Coach Core football film sources

This workflow adapts movement from six football clips. Each extractor checks the input file hash, reads the selected original frames and writes a small array of relative values. The app maps these curves onto its own athletes. No real player identities, frames or pose estimation models are needed during playback.

## Film used for movement

All times refer to the published video. Frame numbers start at zero. Public player files are linked for reproducibility. The DVIDS pages mark the works as public domain. See the [publisher's usage notes](https://www.dvidshub.net/about/copyright). No endorsement by any government, team or participant is implied.

| Source and original file | Frames | Observation and use |
| --- | --- | --- |
| [AFN Naples school game](https://www.dvidshub.net/video/939802/afn-naples-naples-middle-high-school-football-b-roll) · Caleb M. Foote · [939802.mp4](https://d34w7g4gy10iej.cloudfront.net/video/2410/DOD_110614726/DOD_110614726.mp4) | 1658–1694 at 29.97 fps · 55.32–56.52 s | A perimeter blocker dips early and the defender rises later. Optical flow follows both helmet shells, checked against marked frames. The resulting timing offsets influence knee bend and pad height during line engagement. Perimeter contact is only an approximation for interior line play. |
| [125th Army–Navy game](https://www.dvidshub.net/video/947000/125th-army-navy-football-game-b-roll) · James Stanfield · [947000.mp4](https://d34w7g4gy10iej.cloudfront.net/video/2412/DOD_110736501/DOD_110736501.mp4) | 3492–3514 at 59.94 fps · 58.26–58.63 s | Optical flow tracks the covering glove relative to the quarterback's helmet stripe. Most travel occurs late in the window. The simulation retimes ball placement across the pocket, with the play controlling ownership. |
| [Stuttgart Army vs Navy flag football](https://www.dvidshub.net/video/866633/army-vs-navy-flag-football-b-roll) · Marie Alth · [866633.mp4](https://d34w7g4gy10iej.cloudfront.net/video/2212/DOD_109353835/DOD_109353835.mp4) | 2175–2197 at 29.97 fps · 72.57–73.31 s | A runner shortens successive contacts and sinks over the base. The jersey moves relative to the field at the feet. The clip covers the first part of recovery. The rig eases out of the remaining crouch. |
| [Kansas City training camp](https://www.dvidshub.net/video/854987/kansas-city-chiefs-host-military-appreciation-day-during-training-camp) · Christina Carter · [854987.mp4](https://d34w7g4gy10iej.cloudfront.net/video/2208/DOD_109179229/DOD_109179229.mp4) | 1548–1575 at 59.94 fps · 25.83–26.28 s | The trailing boot folds up behind the body, passes the standing leg and reaches forward. One swing contributes to the combined ankle profile. A coach obscures the earlier transition. |
| Atlanta Falcons · [Minicamp day 1 highlights of WR Calvin Ridley](https://commons.wikimedia.org/wiki/File:Minicamp_day_1_highlights_of_WR_Calvin_Ridley.webm) · [wr.webm](https://upload.wikimedia.org/wikipedia/commons/5/57/Minicamp_day_1_highlights_of_WR_Calvin_Ridley.webm) | 69–79 and 76–87 at 29.97 fps · 2.30–2.90 s | Two additional swings. The overlapping windows follow successive recoveries on opposite sides. A three-swing median limits the influence of isolated ankle errors. |
| Atlanta Falcons · [Minicamp day 1 highlights of TE Eric Saubert](https://commons.wikimedia.org/wiki/File:Minicamp_day_1_highlights_of_TE_Eric_Saubert.webm) · [te.webm](https://upload.wikimedia.org/wikipedia/commons/c/c3/Minicamp_day_1_highlights_of_TE_Eric_Saubert.webm) | 501–515 at 29.97 fps · 16.72–17.18 s | A two-step cut changes shoulder direction over the outside foot. Shoulder-to-hip slope and relative hip descent shape the lean and second loading pulse. Frame 516 was excluded after the pose detector switched people. |

The two Atlanta Falcons 2018 videos are credited under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Changes include pose sampling, filtering, normalization, retiming and adaptation to a generic rig. The clips appear edited for playback. Neither the recorded cadence nor a particular athlete's appearance transfers to the app.

## Additional footage reviewed

These windows were used for visual review only. The review sampled sequences and then inspected short windows more densely. It did not cover complete games.

- [Youth speed academy](https://www.dvidshub.net/video/917276/military-youth-attend-soul-runner-speed-academy-b-roll), 21–33 s. Short steps through ladder drills and lateral transitions. Close crossings and partial framing make identification of each foot unreliable.
- [Washington youth clinic](https://www.dvidshub.net/video/985864/washington-commanders-military-youth-football-clinic-b-roll), 98–144 s. Bag drills, cone turns and high steps. Night lighting, obstacles and overlapping groups limit the detail. No youth clinic pose tracks were transferred.
- [West Point football](https://www.dvidshub.net/video/629067/army-football-b-roll-1), 106.81–110.01 s. A supporting forearm remains underneath as the opposite hand peels away from the ball. The sequence starts after the exchange.
- [Navy game coverage](https://www.dvidshub.net/video/948249/navy-secures-victory-125th-army-navy-game), 27.09–28.90 s. The pile obscures the exchange. No usable hand positions.

## Rebuild the tables

The offline tools use [Google AI Edge MediaPipe](https://github.com/google-ai-edge/mediapipe) and [OpenCV](https://github.com/opencv/opencv). Use a separate Python environment. The tested interpreter was Python 3.12.16 with MediaPipe 0.10.32, OpenCV 4.13.0 and NumPy 2.3.5. Install one OpenCV distribution. The tested build used the headless OpenCV wheel 4.13.0.92. The standard contrib wheel includes the same functions and is the default dependency of MediaPipe.

Save the six original video files above under the linked filenames and the [MediaPipe Pose Landmarker Full v1 model](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task) as `full.task` in a local directory outside the app. For example, from the source root with the files in `../film-input` run the following.

```sh
python -m pip install mediapipe==0.10.32 numpy==2.3.5 opencv-contrib-python==4.13.0.92
python scripts/mocap/film/stride.py ../film-input/854987.mp4 ../film-input/wr.webm ../film-input/full.task --check
python scripts/mocap/film/cut.py ../film-input/te.webm ../film-input/full.task --check
python scripts/mocap/film/block.py ../film-input/939802.mp4 --check
python scripts/mocap/film/brake.py ../film-input/866633.mp4 --check
python scripts/mocap/film/exchange.py ../film-input/947000.mp4 --check
```

Omit `--check` to write the typed data. The scripts use fixed camera crops, manually reviewed landmarks or color masks for the listed shots. A different clip needs a fresh crop, phase boundaries, hash and visual inspection for occlusion, dropped detections or side swaps. A byte difference in a model, video or generated table should prompt review. Hardware or decoder variation can affect estimates.

The extracts are timing and shape measurements in a camera view. They cannot determine ground reaction force, exact ball release or absolute 3D joint paths. The authored play determines field positions, assignments, possession and time. Rehearsal animation solves joint reach, opposing hand targets, toe support and ball grip. See [the review](../../../docs/evidence/film-study/README.md) for the checks and limitations.
