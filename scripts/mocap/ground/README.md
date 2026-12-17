# A tackle from first contact to the turf

[Army Football B-Roll 1](https://www.dvidshub.net/video/629067/army-football-b-roll-1), Carmine Cocchia and Richard Odell, U.S. Military Academy at West Point. This study uses a new sequence from a recording already credited in [the notices](../../../public/THIRD-PARTY-NOTICES.txt). The [previous catch study](../pairs/README.md) used frames 2777–2875. This tackle uses frames **3524–3587** from the same [1024 × 576 edit](https://d34w7g4gy10iej.cloudfront.net/video/1809/DOD_106070505/DOD_106070505-1024x576-1769k.mp4). The source stays outside the app. The changes are annotation, optical tracking, camera correction, filtering, normalization and retiming for generic models. No endorsement is implied.

The clip runs from 117.584 to 119.686 seconds in the published edit. The 64 zero-based frames span 63 intervals at 30000/1001 frames per second. The source shows slow motion. The game clock controls the duration. The [generated table](../../../src/football-core/landingCapture.ts) provides the relative timing of the fall.

| Frame | What is visible |
| --- | --- |
| 3524 | Defender engages the runner at the shoulder. |
| 3544 | The runner stays upright through a turn. The defender crosses the camera’s line of sight and hides the runner's hips. |
| 3556 | The defender goes to a knee while the runner still has a foot under the body. |
| 3568 | The runner sits into the contact. A bent leg continues to support the hips. |
| 3576–3580 | The runner reaches the turf at the hip. The ball stays close as the shoulders rotate. |
| 3587 | The runner's upper back is near the ground. The first defender is partly behind the runner. |

## What the code measures

[landing.json](landing.json) stores 17 keyframes. Each row holds six x,y pairs in pixels from the crop's top left, increasing right and down. Use source columns 80–879 and rows 100–539 at original resolution. The crop is 800 × 440. The nominal standing height of 350 pixels controls optical-flow tolerances. It is an image scale, with no assumption about an individual’s actual height.

| Bit in each frame mask | Point |
| --- | --- |
| 0 | Ball carrier’s helmet center |
| 1 | Ball carrier’s pelvis |
| 2 | Ball carrier’s lower ankle on the visible supporting leg |
| 3 | Defender’s pelvis |
| 4 | Defender’s visible shoulder pad |
| 5 | Base of the stationary sideline marker |

A negative x marks a hidden or uncertain landmark. Its magnitude anchors interpolation. The [paired tracker](../pairs/extract.py) runs pyramidal Lucas–Kanade optical flow both ways over each interval of three or four frames. A mask bit is one for a visible manual mark or accepted track. Failed round trips and disagreement between tracking directions or the linear prior fall back to interpolation. The [audit](validation.json) includes the 64 six-bit masks, starting at frame 3524. Missing and estimated points receive 22% of normal weight during temporal smoothing. The sideline marker was available on all frames. Subtracting its vertical coordinate reduces camera tilt effects. Parallax and rotation through the camera plane remain.

Three channels are sampled in the live play. Each signal represents progress within this shot. The weights below are choices for animation.

- **Drop** uses a 65% pelvis and 35% helmet blend for runner descent. A brief rise before the fall stays in the stance phase.
- **Lean** combines the changing vertical spans from the runner's helmet to hips and the defender's shoulder to hips, weighted 53% and 47%. This captures a delay between hip and shoulder descent.
- **Support** decreases as the defender’s pelvis drops and the runner’s hip-to-ankle span closes, weighted 52% and 48%. It approximates the timing of the loss of support. It cannot measure forces or which cleat bears weight.

The extractor smooths the vertical coordinates with a Gaussian of 3.2 frames, normalizes each movement from its initial low to its later high and keeps its progressive envelope. It smooths phase increments with a Gaussian of 3.4 frames, tapers the first and last six intervals and normalizes the integral. The table has 64 rows of three values in thousandths. The runtime interpolates by phase. Camera depth, body geometry, contact forces, the ball and the final pose are computed separately by the rehearsal. This is a single-camera motion study with partial body landmarks. A second viewing angle would be needed to check depth.

## Review and reproduction

The 320 athlete locations include 71 visible key marks, 112 accepted tracks and 137 estimates. [Eight additional frames](review.json) provide 34 visible athlete locations for a manual spot check. Null marks were obscured. These review points are excluded from reconstruction. The median vertical discrepancy was 2.66 pixels and the largest was 14.85 pixels. The median two-dimensional discrepancy was 4.80 pixels. This measures agreement with manual readings of the same footage. It cannot establish three-dimensional accuracy. Rebuilding while removing one interior keyframe at a time changed the final channels by at most 0.01982 for drop, 0.02445 for lean and 0.02372 for support.

The checked source SHA-256 is `a13b97ec4e4d5d99a8faad23680a067cf230bfadd4fdf8e5135ad2a98cb7c3b4`. Save the linked edit as `../film/college/629067.mp4`. In a separate environment with Python 3.12.16, run from the repository root

```sh
python -m pip install numpy==2.3.5 opencv-python-headless==4.13.0.92
python -B scripts/mocap/ground/extract.py ../film --check
python -B scripts/mocap/ground/validate.py ../film --output validation.json
npm test -- src/football-core/__tests__/landingCapture.test.ts
```

Omit `--check` to regenerate the TypeScript table. A different decoder or OpenCV build can change flow estimates. Compare the masks and review errors before replacing a prior capture.
