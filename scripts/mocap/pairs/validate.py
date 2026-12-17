"""Predict withheld screen-space landmarks from neighboring pairs.

Run from the source root with the same environment as extract.py:
    python -B scripts/mocap/pairs/validate.py ../film --output ../pairs/validation.json

One entire interior frame is withheld at a time, including its estimates, for
both athletes. Score only visible landmarks in that withheld frame. The resulting
gaps are longer than gaps in production. The scores measure sensitivity to the
choice of anchor frames, not 3D joint accuracy or the realism of the live rig.
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np

import extract


def score(meta, path):
    anchors = {int(t): np.array(row, np.float32).reshape(24, 2)
               for t, row in meta['keys'].items()}
    keys = sorted(anchors)
    height = meta['height']
    frames = extract.decode(path, meta, keys[0], keys[-1])[0]
    errors = []
    for a, t, z in zip(keys, keys[1:], keys[2:]):
        # Do not interpolate from the frame we evaluate. Its image is still
        # available to the tracker, as it would be for any unmarked frame.
        window = frames[a - keys[0]:z - keys[0] + 1]
        prediction, tracked = extract.interpolate(window, anchors[a], anchors[z], height)[t - a]
        u = (t - a) / (z - a)
        linear = (1 - u) * np.abs(anchors[a]) + u * np.abs(anchors[z])
        truth = anchors[t]
        for j in np.flatnonzero(truth[:, 0] >= 0):
            def distance(points):
                return float(np.linalg.norm(points[j] - truth[j]) / height)
            errors.append((distance(prediction), distance(linear), bool(tracked[j])))
    return errors


def summarize(errors):
    def stats(group):
        values = [row[group] for row in errors]
        return {
            'medianPercent': round(100 * float(np.median(values)), 2),
            'p90Percent': round(100 * float(np.percentile(values, 90)), 2),
        }
    if not errors:
        return {'count': 0}
    return {'count': len(errors), 'hybrid': stats(0), 'linear': stats(1)}


def report(errors):
    return {
        'all': summarize(errors),
        'flowAccepted': summarize([row for row in errors if row[2]]),
        'interpolated': summarize([row for row in errors if not row[2]]),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('inputs', type=Path, help='Folder containing college/ and pro/')
    parser.add_argument('--output', type=Path, help='Optional summary JSON')
    args = parser.parse_args()
    cv2.setNumThreads(1)
    all_errors = []
    results = {
        'units': '2D landmark error as a percentage of reference player height',
        'method': 'Hold out one whole interior anchor pair and score only its visible points',
        'tracks': {},
    }
    for name, path, meta in extract.sources(args.inputs):
        errors = score(meta, path)
        assert errors and np.isfinite(errors).all(), name
        results['tracks'][name] = report(errors)
        all_errors.extend(errors)
        print(name, results['tracks'][name]['all'])
    results['total'] = report(all_errors)
    print('Total', results['total'])
    if args.output:
        args.output.write_text(json.dumps(results, indent=2) + '\n', encoding='utf8')


if __name__ == '__main__':
    main()
