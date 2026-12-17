"""Build the four Film Room excerpts from existing DVIDS sources, or verify the bundle."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

EVIDENCE = Path(__file__).resolve().parent
FILM = EVIDENCE.parents[2] / "src/features/coachDemo/film"
RECORD = EVIDENCE / "verification.json"
# Local path, frame rate numerator (denominator always 1001), SHA-256.
SOURCES = {
    "947000": ("college/947000.mp4", 60000,
               "1d6fdce4fa9c441d54277d1341d7acc3937ffa109453c737246de66c5411bcfb"),
    "854987": ("pro/854987.mp4", 60000,
               "ebde76071fd037cd6716d5d857068be0539797200ebd380c8a0571c5c34c6522"),
    "629067": ("college/629067.mp4", 30000,
               "a13b97ec4e4d5d99a8faad23680a067cf230bfadd4fdf8e5135ad2a98cb7c3b4"),
}
# Source frames [start, stop), cue frames relative to the cut. Middle cue is the poster.
GRADE = ",eq=contrast=1.52:saturation=1.85:brightness=0.048"
HD = "scale=1280:720:flags=lanczos"
CUTS = {
    "handoff": ("947000", 3390, 3546, (93, 108, 124), "crop=1920:1080:768:790," + HD + GRADE),
    "block": ("854987", 1272, 1512, (72, 130, 208), "crop=1280:720:260:304"),
    "catch": ("629067", 2751, 2878, (30, 63, 105), "eq=gamma=1.16"),
    "tackle": ("947000", 2058, 2232, (90, 126, 162), HD + GRADE),
}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def transcode(*args):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-y", *args], check=True)


def render(directory, inputs):
    for path, _, expected in SOURCES.values():
        if digest(inputs / path) != expected:
            raise SystemExit(f"Source hash mismatch: {path}")
    for name, (source, start, stop, cues, filters) in CUTS.items():
        path, rate, _ = SOURCES[source]
        # Seek just before a one-second preroll, then trim a known number of frames.
        seek = ((start - 60) * 1001 / rate) - 0.001
        video = directory / f"{name}.mp4"
        transcode("-ss", f"{seek:.9f}", "-i", inputs / path,
                  "-map", "0:v:0", "-an", "-map_metadata", "-1", "-map_chapters", "-1",
                  "-vf", f"trim=start_frame=60,setpts=PTS-STARTPTS,{filters},setsar=1",
                  "-frames:v", str(stop - start), "-pix_fmt", "yuv420p", "-c:v", "libx264",
                  "-preset", "fast", "-crf", "20", "-maxrate", "4250k", "-bufsize", "5200k",
                  "-g", "30", "-movflags", "+faststart", video)
        transcode("-i", video, "-vf", f"select=eq(n\\,{cues[1]})", "-frames:v", "1",
                  "-q:v", "3", directory / f"{name}.jpg")


def verify(directory):
    results = {}
    for name, (source, start, stop, cues, _) in CUTS.items():
        rate = SOURCES[source][1]
        width, height = (1024, 576) if source == "629067" else (1280, 720)
        files = {}
        for suffix in ("mp4", "jpg"):
            path = directory / f"{name}.{suffix}"
            streams = json.loads(subprocess.check_output([
                "ffprobe", "-v", "error", "-count_frames", "-show_streams", "-of", "json", path
            ]))["streams"]
            expected = {"width": width, "height": height, "codec_type": "video",
                        "codec_name": "mjpeg", "nb_read_frames": "1"}
            if suffix == "mp4":
                expected.update(codec_name="h264", pix_fmt="yuv420p", avg_frame_rate=f"{rate}/1001",
                                nb_read_frames=str(stop - start), start_time="0.000000")
                data = path.read_bytes()
                if not 0 < data.find(b"moov") < data.find(b"mdat"):
                    raise SystemExit(f"Missing fast start in {path.name}")
            if len(streams) != 1 or any(streams[0].get(k) != v for k, v in expected.items()):
                raise SystemExit(f"Unexpected media format: {path.name} {streams}")
            files[path.name] = {"bytes": path.stat().st_size, "sha256": digest(path)}
        results[name] = {
            "dvids": source, "sourceStartFrame": start, "sourceEndExclusive": stop,
            "fps": f"{rate}/1001", "size": [width, height],
            "durationSeconds": round((stop - start) * 1001 / rate, 6),
            "cueSeconds": [round(n * 1001 / rate, 6) for n in cues], "files": files,
        }
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--source-dir", type=Path, help="Rebuild from a folder containing college/ and pro/")
    mode.add_argument("--check", action="store_true", help="Verify delivered files without original footage")
    args = parser.parse_args()
    if args.check:
        results = verify(FILM)
        if json.loads(RECORD.read_text(encoding="utf-8")) != results:
            raise SystemExit("Verification record differs from the delivered files")
    else:
        with tempfile.TemporaryDirectory() as scratch:
            temporary = Path(scratch)
            render(temporary, args.source_dir)
            results = verify(temporary)
            FILM.mkdir(parents=True, exist_ok=True)
            for item in temporary.iterdir():
                shutil.copyfile(item, FILM / item.name)
            RECORD.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8", newline="\n")
    size = sum(f["bytes"] for cut in results.values() for f in cut["files"].values())
    print(f"Verified {len(results)} silent excerpts and posters ({size:,} bytes total)")


if __name__ == "__main__":
    main()
