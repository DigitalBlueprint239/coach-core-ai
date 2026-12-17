"""Generate synchronized pair traces from manually indexed local copies of the sources."""
import argparse
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parents[2]/'src/features/playbook2/v4/scene/pairData.ts'
HASHES = {
    'te.webm':'58038dbbcb67703ada779d99e528255205c51b6aaa3ba1f2d94e84d024bf169b',
    '854987.mp4':'ebde76071fd037cd6716d5d857068be0539797200ebd380c8a0571c5c34c6522',
    '947000.mp4':'1d6fdce4fa9c441d54277d1341d7acc3937ffa109453c737246de66c5411bcfb',
    '629067.mp4':'a13b97ec4e4d5d99a8faad23680a067cf230bfadd4fdf8e5135ad2a98cb7c3b4',
}


def track(frames, key, scale):
    """Start at a reviewed key and walk to the other end. Lose confidence on a failed round trip."""
    pts = np.abs(key).reshape(-1, 1, 2)
    valid = (key[:, 0] >= 0)
    sample = [(pts[:, 0].copy(), valid)]
    size = 2*round(min(22, max(7, scale*.038)))+1
    for prev, cur in zip(frames, frames[1:]):
        opts = dict(winSize=(size, size), maxLevel=3)
        next_pts, status, _ = cv2.calcOpticalFlowPyrLK(prev, cur, pts, None, **opts)
        back, ok, _ = cv2.calcOpticalFlowPyrLK(cur, prev, next_pts, None, **opts)
        error = np.linalg.norm((back-pts)[:, 0], axis=1)
        valid = valid & (status[:, 0] == 1) & (ok[:, 0] == 1) & (error < .008*scale)
        pts = next_pts
        sample.append((pts[:, 0].copy(), valid))
    return sample


def decode(path, meta, start, end):
    cap = cv2.VideoCapture(str(path))
    assert cap.isOpened(), path.name
    x,y,r,b = meta['crop']
    scale = meta.get('scale', 1)
    cap.set(cv2.CAP_PROP_POS_FRAMES, start)
    frames = []
    for t in range(start, end+1):
        ok, frame = cap.read()
        assert ok, (path.name, t)
        img = cv2.cvtColor(frame[y:b,x:r], cv2.COLOR_BGR2GRAY)
        if scale != 1:
            img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        frames.append(img)
    hz = cap.get(cv2.CAP_PROP_FPS)
    cap.release()
    return frames, hz


def interpolate(frames, first, last, height):
    """Return one segment, excluding its final anchor shared with the next segment."""
    left = track(frames, first, height)
    right = track(frames[::-1], last, height)[::-1]
    steps = len(frames)-1
    samples = []
    for k in range(steps):
        u = k/steps
        p, good = left[k]
        q, reverse = right[k]
        prior = (1-u)*np.abs(first) + u*np.abs(last)
        fused = p*(1-u) + q*u
        if k:
            good = good & reverse & (np.linalg.norm(p-q, axis=1) < .065*height)
            good &= np.linalg.norm(fused-prior, axis=1) < .10*height
        samples.append((np.where(good[:, None], fused, prior), good))
    return samples


def reconstruct(path, meta):
    anchors = {int(t): np.array(row, np.float32).reshape(24, 2) for t,row in meta['keys'].items()}
    ticks = sorted(anchors)
    start, end = ticks[0], ticks[-1]
    assert meta['event'] in anchors and start < meta['event'] < end
    height = meta['height']
    frames, hz = decode(path, meta, start, end)
    rows, masks = [], []
    for a, z in zip(ticks,ticks[1:]):
        fs = frames[a-start:z-start+1]
        for points, good in interpolate(fs, anchors[a], anchors[z], height):
            rows.append(points)
            masks.append(good)
    rows.append(np.abs(anchors[end]))
    masks.append(anchors[end][:,0]>=0)
    assert len(rows)==len(frames) and np.isfinite(rows).all()
    # One fixed origin for both athletes. Retain the lateral separation, camera pan and contact timing.
    cloud = np.array(rows).reshape(len(rows),2,12,2)
    cloud -= cloud.min(axis=(0,1,2))
    cloud /= height
    # Quantize in thousandths of a standing body. Two 12-bit visibility masks per sample.
    points = np.rint(cloud*1000).astype(int).reshape(len(rows),-1)
    bits = np.array(masks).reshape(len(rows),2,12) @ (1<<np.arange(12))
    print(path.name, start, end, len(ticks), 'keys', len(rows), 'frames',
          int(np.sum(masks)), 'observed/tracked of', len(rows)*24)
    return dict(start=start, event=meta['event'], fps=round(hz,6),
                rows=np.column_stack([points,bits]).tolist())


def sources(inputs):
    checked = set()
    for name in ('block','tackle','handoff','catch','drive','wrap'):
        meta = json.loads((ROOT/(name+'.json')).read_text('utf-8-sig'))
        file = meta['source']
        assert file in HASHES
        path = inputs/('pro' if file in ['854987.mp4','te.webm'] else 'college')/file
        if file not in checked:
            with path.open('rb') as f:
                assert hashlib.file_digest(f,'sha256').hexdigest()==HASHES[file], file
            checked.add(file)
        yield name, path, meta


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('inputs', type=Path, help='Folder containing college/ and pro/')
    parser.add_argument('--check',action='store_true')
    args = parser.parse_args()
    cv2.setNumThreads(1)
    code = '// Generated by scripts/mocap/pairs/extract.py. Source and visibility conventions in README.md.\n'
    code += 'export type PairTrack = { start:number; event:number; fps:number; rows:readonly (readonly number[])[] };\n'
    code += 'export const pairData: Record<\'block\'|\'tackle\'|\'handoff\'|\'catch\'|\'drive\'|\'wrap\',PairTrack> = {\n'
    for name, path, meta in sources(args.inputs):
        data = reconstruct(path,meta)
        code += '  '+name+': '+json.dumps(data,separators=(',',':')).replace('],[','],\n    [')+',\n'
    code += '};\n'
    if args.check:
        if OUT.read_text('utf-8') != code:
            raise SystemExit('Pair motion differs from checked in data')
        print('All six traces match')
    else:
        OUT.write_text(code,encoding='utf-8',newline='\n')


if __name__ == '__main__':
    main()
