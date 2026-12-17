# Live movement reel

Run from the repository root with local project dependencies, `playwright-core`, a WebGL-capable Chromium browser with H.264 playback, and Blender 4.5 with FFmpeg support. Set `CC_PLAYWRIGHT_ROOT` to the folder containing `node_modules/playwright-core` if it lives outside this repository. Set `CC_CHROME_PATH` to a local Chrome executable to use it instead of Playwright’s default browser. The headless page runs offline. The output directory defaults to `../phase5/reel` and can be changed with `CC_REEL_OUTPUT`.

```sh
node scripts/mocap/reel/capture.mjs --record
blender -b --factory-startup -t 4 --python-exit-code 1 -P scripts/mocap/reel/encode.py -- --record
node scripts/mocap/reel/check.mjs --record
```

Omit `--record` from all three commands for a 12-frame composition and codec check in `probe.mp4`. The full `motion.mp4` contains 288 frames at 24 fps. Each three-second shot advances play time by 1/96 second per frame for quarter-speed study. The timer shows time since the snap for the current angle. The app supplies the scene, player detail, movement and camera controls. The capture adds captions. Blender encodes the frames without generating motion.

The run uses the Inside Zone rehearsal with an illustrative fit. Curl-flat uses the installed receiver route against a static Cover 3 alignment. The script checks for the mesh and carry phases, a shared defender for the center and guard, and the receiver turning back. Each frame requires loaded close-up figures and ten finger controls. The final check decodes 20 frames, including each cut boundary, and compares their pixels against the captured images. These checks cover export fidelity. They do not measure athlete realism.

## Film study

Use `--film` on all three commands to switch to the 1600 × 900 motion study. It defaults to `../film/reel`. Set `CC_REEL_OUTPUT` to the same directory for all three commands to choose a different destination.

```sh
node scripts/mocap/reel/capture.mjs --film --record
blender -b --factory-startup -t 4 --python-exit-code 1 -P scripts/mocap/reel/encode.py -- --film --record
node scripts/mocap/reel/check.mjs --film --record
```

This version shows the handoff, combo block, straight receiver stride and curl break. The first two views replay different parts of the same run. The other two follow the X receiver without a ball. Only the app scene appears on screen. Credits identify film used to study movement.

Atlanta Falcons, [Minicamp day 1 highlights of WR Calvin Ridley](https://commons.wikimedia.org/wiki/File:Minicamp_day_1_highlights_of_WR_Calvin_Ridley.webm) and [Minicamp day 1 highlights of TE Eric Saubert](https://commons.wikimedia.org/wiki/File:Minicamp_day_1_highlights_of_TE_Eric_Saubert.webm), 2018. Adapted into normalized stride and turn curves under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). No endorsement implied.

See the [film references](../film/README.md) and [motion capture sources and limitations](../README.md).
