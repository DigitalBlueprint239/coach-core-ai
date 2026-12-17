"""Encode locally captured FieldScene frames with Blender's sequence editor."""
import json
import math
import os
from pathlib import Path
import sys
import bpy

film = "--film" in sys.argv
base = Path(os.environ.get("CC_REEL_OUTPUT", "../film/reel" if film else "../phase5/reel")).resolve()
record = "--record" in sys.argv
folder = base / ("frames" if record else "preview")
timeline = json.loads((folder / "timeline.json").read_text(encoding="utf8"))
frames = [folder / f"{f['frame']:04}.jpg" for f in timeline]
assert len(frames) == (288 if record else 12)
assert all(f.is_file() for f in frames)
assert all((f["role"] == "X") == film for f in timeline if f["camera"] == "feet"), "Capture mode mismatch"
if record:
    for i, frame in enumerate(timeline):
        assert i == frame["frame"]
        if i % 72:
            assert math.isclose(frame["time"] - timeline[i - 1]["time"], 1 / 96)

out = base / ("motion.mp4" if record else "probe.mp4")
scene = bpy.context.scene
scene.frame_start = 1
scene.frame_end = len(frames)
render = scene.render
render.fps = 24
render.fps_base = 1
render.resolution_x, render.resolution_y = (1600, 900) if film else (1280, 720)
render.resolution_percentage = 100
render.pixel_aspect_x = render.pixel_aspect_y = 1
render.use_sequencer = True
render.use_compositing = False
render.image_settings.file_format = "FFMPEG"
ff = render.ffmpeg
ff.format = "MPEG4"
ff.codec = "H264"
ff.constant_rate_factor = "PERC_LOSSLESS"
ff.ffmpeg_preset = "GOOD"
ff.audio_codec = "NONE"
ff.gopsize = 24
render.filepath = str(out)
render.use_file_extension = False
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.sequencer_colorspace_settings.name = "sRGB"
editor = scene.sequence_editor_create()
strips = editor.strips if hasattr(editor, "strips") else editor.sequences
clip = strips.new_image("Coach Core", str(frames[0]), channel=1, frame_start=1)
for image in frames[1:]:
    clip.elements.append(image.name)
clip.frame_final_duration = len(frames)
assert len(clip.elements) == len(frames)
print("Input", len(frames), "frames", render.fps, "fps", ff.codec, "Output", out)
bpy.ops.render.render(animation=True)
assert out.stat().st_size > 10000
print("Done", out, out.stat().st_size)
