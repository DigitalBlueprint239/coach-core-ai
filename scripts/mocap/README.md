# Coaching rig motion capture

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

## Source trials

Download the three skeletons and six trials from the [CMU Graphics Lab Motion Capture Database](https://mocap.cs.cmu.edu/) into one directory. Preserve the original filenames and bytes, including line endings. Frame numbers are one-based and inclusive. The commands below can use separate input directories. The first uses the first three trials. The second uses the last three. The third uses 143_22.

| CMU trial | Skeleton | Motion | Frames used |
| --- | --- | --- | --- |
| 09_01 · run | [09.asf](https://mocap.cs.cmu.edu/subjects/09/09.asf) | [09_01.amc](https://mocap.cs.cmu.edu/subjects/09/09_01.amc) | Left ankle 10–87, right ankle 54–133, upper body and hips 43–131 |
| 143_22 · Catch And Throw Football | [143.asf](https://mocap.cs.cmu.edu/subjects/143/143.asf) | [143_22.amc](https://mocap.cs.cmu.edu/subjects/143/143_22.amc) | Two-handed receive 481–562, throws 563–665 and 813–927, gather 701–791 |
| 82_06 · Pushing on heavy object | [82.asf](https://mocap.cs.cmu.edu/subjects/82/82.asf) | [82_06.amc](https://mocap.cs.cmu.edu/subjects/82/82_06.amc) | Posture under resistance 390–553 |
| 143_02 · Run to Stop | [143.asf](https://mocap.cs.cmu.edu/subjects/143/143.asf) | [143_02.amc](https://mocap.cs.cmu.edu/subjects/143/143_02.amc) | Braking 16–112 of 208 |
| 143_03 · Start to Run | 143.asf | [143_03.amc](https://mocap.cs.cmu.edu/subjects/143/143_03.amc) | Acceleration 121–232 of 239 |
| 143_04 · Run Figure 8 | 143.asf | [143_04.amc](https://mocap.cs.cmu.edu/subjects/143/143_04.amc) | Turns 205–302, 343–464, 538–677 and 740–849 of 1,085 |

## Reproduce the tables

From the repository root with Node.js and the project dependencies installed, run the following commands. Replace `artifacts/cmucapture` with your input directory if needed. Omit `--check` to regenerate [captureData.ts](../../src/features/playbook2/v4/scene/captureData.ts), [transitionData.ts](../../src/features/playbook2/v4/scene/transitionData.ts) or [taskCaptureData.ts](../../src/features/playbook2/v4/scene/taskCaptureData.ts).

```sh
node scripts/mocap/bake-run.mjs artifacts/cmucapture --check
node scripts/mocap/bake-transitions.mjs artifacts/cmucapture --check
node scripts/mocap/bake-task.mjs artifacts/cmucapture --check
```

[bake-run.mjs](bake-run.mjs) checks SHA-256 hashes and frame counts, solves the skeleton hierarchy, and resamples relative motion into four tables. Append `--inspect` or `--diagnose` to the check command to inspect the run or the two interaction trials, respectively.

[bake-transitions.mjs](bake-transitions.mjs) uses the same checks and skeleton solver. At 120 Hz it measures root height and lean relative to the direction of travel, smooths nine samples and keeps every third result. It fits lateral trunk lean against heading change over 30 frames on four arcs in both directions. The live rig uses the resulting coefficient and curves for receiver starts, stops and breaks. Pass `--inspect` after `--check` to inspect the measurements. The raw recordings stay outside the source distribution.

[bake-task.mjs](bake-task.mjs) measures two deliveries and a two-hand gather. See the [source windows, retargeting and live checks](../../docs/evidence/movement/capture.md).

## Limits

The browser uses only the generated tables. Running follows the planned foot contacts. The catch and push trials supply cues for receiving and bracing. Neither records a paired handoff or a live block. The play determines field positions and timing, and the rig solves hand placement and foot support at playback.

See [Phase 5 motion evidence](../../docs/evidence/live-motion/README.md) for contact tests and [replay capture](reel/README.md) for the browser and Blender workflow.

## Measuring contact

Run `node scripts/mocap/measure.mjs` to sample the current solver without downloading motion data. In a Git checkout containing the preceding studio commit, add `--baseline` to run the same sampler against that version as well. The comparison reads the four previous solver sources using `git show` and bundles each version in memory. It never checks out files. The [results and definitions](../../docs/evidence/v4-contact/README.md) include the exact sampling windows.
