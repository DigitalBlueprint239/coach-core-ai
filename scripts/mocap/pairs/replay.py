"""Blender sequence export for replay.cjs. Input images are captured WebGL draws."""
import json
from pathlib import Path
import sys

import bpy

folder, destination = map(Path, sys.argv[sys.argv.index("--") + 1:])
samples = json.loads((folder / "timeline.json").read_text(encoding="utf8"))["timeline"]
frames = [folder / f"{sample['frame']:04}.jpg" for sample in samples]
assert len(frames) in (12, 384) and all(path.is_file() for path in frames)
assert all(i == row["frame"] for i, row in enumerate(samples))
if len(frames) == 384:
    for left, right in zip(samples, samples[1:]):
        if left["rep"] == right["rep"]:
            delta = float(right["time"]) - float(left["time"])
            assert abs(delta - 1 / 72) < .001

scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, len(frames)
render = scene.render
render.fps, render.fps_base = 24, 1
render.resolution_x, render.resolution_y, render.resolution_percentage = 1280, 720, 100
render.pixel_aspect_x = render.pixel_aspect_y = 1
render.use_sequencer = True
render.use_compositing = False
render.image_settings.file_format = "FFMPEG"
ff = render.ffmpeg
ff.format, ff.codec, ff.audio_codec = "MPEG4", "H264", "NONE"
ff.constant_rate_factor = "PERC_LOSSLESS"
ff.ffmpeg_preset = "GOOD"
ff.gopsize = 24
render.filepath = str(destination)
render.use_file_extension = False
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.sequencer_colorspace_settings.name = "sRGB"

editor = scene.sequence_editor_create()
strips = editor.strips if hasattr(editor, "strips") else editor.sequences
strip = strips.new_image("Coach Core", str(frames[0]), channel=1, frame_start=1)
for frame in frames[1:]:
    strip.elements.append(frame.name)
strip.frame_final_duration = len(frames)
assert len(strip.elements) == len(frames)
bpy.ops.render.render(animation=True)
assert destination.stat().st_size > 10000
