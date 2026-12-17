"""Extract a pair of vertical load cues from a single sideline shot.

Usage from the repo root: python scripts/mocap/film/block.py 939802.mp4 [--check]
Source: Caleb M. Foote, AFN Naples, 2024-10-05, DVIDS 939802 (public domain).
https://www.dvidshub.net/video/939802/afn-naples-naples-middle-high-school-football-b-roll
https://d34w7g4gy10iej.cloudfront.net/video/2410/DOD_110614726/DOD_110614726.mp4

Use shells as proxies because interlocking shoulders obscure jersey landmarks.
The normalized vertical traces encode timing, not 3D joint angles, loads or yards.
No frames or identifying features are exported.
"""
import argparse
import hashlib
from pathlib import Path

import cv2
import numpy as np

SHA256 = "39ef77896154a3540ac5c3f97c154bd8c518f30232a7ca3649607df5383a2f9b"
OUTPUT = Path(__file__).resolve().parents[3] / "src/features/playbook2/v4/scene/filmBlockData.ts"

# Sparse checks on the upper shell, in zero-based frames and source pixels.
# From left to right: frame, blocker, defender. First clear hand-to-pad fit at 1675.
MARKS = np.array([
    [1658, 741, 332, 1258, 414],
    [1661, 749, 361, 1257, 414],
    [1664, 758, 405, 1253, 413],
    [1670, 904, 378, 1254, 409],
    [1675, 1032, 359, 1243, 385],
    [1677, 1074, 351, 1251, 372],
    [1680, 1137, 350, 1278, 351],
    [1686, 1233, 320, 1358, 362],
    [1690, 1289, 321, 1407, 365],
    [1694, 1339, 335, 1454, 359],
], dtype=np.float32)
FIRST, CONTACT, LAST = 1658, 1675, 1694


def flow(before, after, points, expected):
    """Track translation, rejecting inconsistent or independently moving corners."""
    lk = dict(winSize=(23, 23), maxLevel=2, flags=cv2.OPTFLOW_USE_INITIAL_FLOW)
    forward, ok, err = cv2.calcOpticalFlowPyrLK(before, after, points, points + expected, **lk)
    reverse, valid, _ = cv2.calcOpticalFlowPyrLK(after, before, forward, points.copy(), **lk)
    delta = (forward - points).reshape(-1, 2)
    consistency = np.linalg.norm((reverse - points).reshape(-1, 2), axis=1)
    offset = np.linalg.norm(delta - expected, axis=1)
    good = ((ok & valid).ravel() > 0) & (consistency < 2) & (err.ravel() < 32) & (offset < 21)
    displacements = delta[good]
    if len(displacements) < 4:
        raise ValueError("Not enough reliable points to measure motion")
    center = np.median(displacements, axis=0)
    residual = np.linalg.norm(displacements - center, axis=1)
    keep = residual < max(3, 2.5 * np.median(residual))
    if keep.sum() < 4:
        raise ValueError("Inconsistent motion within shell")
    return np.median(displacements[keep], axis=0), int(keep.sum())


def track(before, after, pos, expected):
    mask = np.zeros_like(before)
    cv2.ellipse(mask, tuple(np.rint(pos).astype(int)), (43, 35), 0, 0, 360, 255, -1)
    points = cv2.goodFeaturesToTrack(before, 48, .002, 4, mask=mask)
    if points is None:
        raise ValueError("Cannot locate shell")
    return flow(before, after, points, expected)


def extract(path):
    with path.open('rb') as raw:
        digest = hashlib.file_digest(raw, 'sha256').hexdigest()
    if digest != SHA256:
        raise ValueError(f"Expected DVIDS 939802 public MP4, got {digest}")
    video = cv2.VideoCapture(str(path))
    video.set(cv2.CAP_PROP_POS_FRAMES, FIRST)
    frames = []
    for n in range(FIRST, LAST + 1):
        ok, frame = video.read()
        if not ok or frame.shape[:2] != (1080, 1920):
            raise ValueError(f"Cannot decode frame {n} at original resolution")
        frames.append(cv2.cvtColor(frame[:520], cv2.COLOR_BGR2GRAY))
    video.release()

    # Static background above the players. Measure camera translation from
    # the first frame directly, avoiding cumulative drift in the reference.
    background = cv2.goodFeaturesToTrack(frames[0][:240], 96, .01, 10)
    camera = [flow(frames[0], f, background, np.zeros(2, np.float32))[0][1] for f in frames]
    y = np.zeros((len(frames), 2))
    counts, errors = [], []
    for start, stop in zip(MARKS, MARKS[1:]):
        a, b = int(start[0]) - FIRST, int(stop[0]) - FIRST
        for actor in (0, 1):
            s = slice(1 + actor*2, 3 + actor*2)
            positions = [start[s]]
            velocity = (stop[s] - start[s]) / (b - a)
            for i in range(a, b):
                delta, count = track(frames[i], frames[i+1], positions[-1], velocity)
                positions.append(positions[-1] + delta)
                counts.append(count)
            # Check against the next annotation before distributing small
            # drift across this segment. Keep frame-level changes from flow.
            drift = stop[s] - positions[-1]
            errors.append(np.linalg.norm(drift))
            if errors[-1] > 20:
                raise ValueError(f"Tracker left shell at {FIRST+b} by {drift} px")
            y[a:b+1, actor] = np.asarray(positions)[:, 1] + np.linspace(0, drift[1], b-a+1)
    print(f"{len(counts)} tracked steps, minimum {min(counts)} inliers, "
          f"maximum check drift {max(errors):.2f}px, camera span {np.ptp(camera):.2f}px")
    y -= np.asarray(camera)[:, None]
    smooth = np.stack([np.convolve(np.pad(col, 2, mode='edge'), np.array([1,4,6,4,1])/16,
                                   mode='valid') for col in y.T], axis=1)
    span = np.ptp(smooth, axis=0)
    if min(span) < 35:
        raise ValueError("Insufficient vertical movement")
    return (smooth - smooth.min(axis=0)) / span


def render(values):
    rows = [
        "// Generated by scripts/mocap/film/block.py from AFN Naples, DVIDS 939802.",
        "// Frames 1658–1694, 30000/1001 Hz. Each player's 1 = deepest observed dip.",
        "// Relative timing from 2D helmet motion, not force or displacement in yards.",
        f"export const BLOCK_CONTACT_PHASE = {(CONTACT-FIRST)/(LAST-FIRST):.6f};",
        "export const BLOCK_FILM = [",
    ]
    for i, (blocker, defender) in enumerate(values):
        rows.append(f"  {{ phase: {i/(LAST-FIRST):.6f}, blocker: {blocker:.4f}, defender: {defender:.4f} }},")
    return "\n".join(rows + ["] as const;", ""])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('clip', type=Path)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    cv2.setNumThreads(1)
    data = render(extract(args.clip))
    if args.check:
        if OUTPUT.read_text(encoding='utf8') != data:
            raise SystemExit("Film block table is stale")
        print("Film block table matches")
    else:
        OUTPUT.write_text(data, encoding='utf8', newline='\n')
