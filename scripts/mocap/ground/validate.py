"""Compare projected tracks with separate marks and inspect phase timing."""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np

import extract


def run(inputs):
    anchors, frames, height, fps = extract.load(inputs)
    points, valid = extract.solve(anchors, frames, height)
    signals = extract.signals(points, valid)
    start = min(anchors)
    review = json.loads((extract.ROOT/'review.json').read_text('utf-8'))
    errors = []
    for key, marks in review.items():
        tick = int(key)
        assert tick not in anchors
        for j, mark in enumerate(marks):
            if mark is not None:
                x, y = np.abs(points[tick-start, j] - mark)
                errors.append([tick, j, bool(valid[tick-start, j]), float(x), float(y)])

    def summary(rows):
        xy = np.array([row[3:] for row in rows])
        return dict(n=len(rows), medianY=round(float(np.median(xy[:, 1])), 2),
                    meanY=round(float(xy[:, 1].mean()), 2),
                    maxY=round(float(xy[:, 1].max()), 2),
                    medianXY=round(float(np.median(np.linalg.norm(xy, axis=1))), 2))

    actor = [r for r in errors if r[1] < 5]
    camera = [r for r in errors if r[1] == 5]
    estimates = [r for r in actor if not r[2]]
    tracked = [r for r in actor if r[2]]
    keys = np.array(sorted(anchors))-start
    manual = valid[keys, :5].sum()
    good = valid[:, :5].sum()
    assert summary(actor)['maxY'] < .05*height and summary(actor)['medianY'] < .02*height
    assert summary(camera)['maxY'] < .015*height
    assert np.isfinite(signals).all() and np.all(signals >= 0) and np.all(signals <= 1)
    steps = np.diff(signals, axis=0) * [1, 1, -1]
    assert np.min(steps) >= 0 and np.max(steps) < .05
    # Remove each interior key in turn, rerun the actual flow and quantify
    # the greatest resulting change anywhere in each normalized curve.
    deviations = []
    for tick in sorted(anchors)[1:-1]:
        reduced = {k:v for k, v in anchors.items() if k != tick}
        xy, mask = extract.solve(reduced, frames, height)
        deviations.append(np.abs(extract.signals(xy, mask)-signals).max(axis=0))
    return dict(sourceHash=extract.SOURCE_SHA256, fps=round(fps, 6), frames=len(points),
                cv2=cv2.__version__, numpy=np.__version__,
                masks=(valid @ (1 << np.arange(6))).tolist(),
                actorMarks=int(manual), actorFlow=int(good-manual),
                actorFallback=int(valid[:, :5].size-good),
                cameraObserved=int(valid[:, 5].sum()),
                reviewFrames=len(review), actorPixels=summary(actor),
                trackedPixels=summary(tracked), fallbackPixels=summary(estimates),
                referencePixels=summary(camera),
                maxStep=steps.max(axis=0).round(5).tolist(),
                maxLeaveOneOut=np.max(deviations, axis=0).round(5).tolist())


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('inputs', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    report = run(args.inputs)
    text = json.dumps(report, indent=2, allow_nan=False) + '\n'
    if args.output:
        args.output.write_text(text, encoding='utf-8', newline='\n')
    print(text)
