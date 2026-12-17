# Feed the locally captured app frames into Blender's sequence editor.
from pathlib import Path
import sys, bpy, json, os
base=Path(os.environ.get('CC_STUDIO_ASSETS','artifacts/studio')).resolve()
preview='--record' not in sys.argv
dir=base/('motion-shots' if preview else 'motion-frames')
files=[dir/f"{f['frame']:04}.jpg" for f in json.loads((dir/'timeline.json').read_text())]
assert files and (preview or len(files) == 560)
assert all(f.exists() for f in files)
out=(base/'motion-probe.mp4') if preview else (base/'motion-record.mp4')
scene=bpy.context.scene
scene.frame_start=1
scene.frame_end=len(files)
scene.render.fps=24
scene.render.fps_base=1
scene.render.resolution_x=1280
scene.render.resolution_y=720
scene.render.resolution_percentage=100
scene.render.pixel_aspect_x=scene.render.pixel_aspect_y=1
scene.render.use_sequencer=True
scene.render.use_compositing=False
scene.render.image_settings.file_format='FFMPEG'
ff=scene.render.ffmpeg
ff.format='MPEG4'
ff.codec='H264'
ff.constant_rate_factor='PERC_LOSSLESS'
ff.ffmpeg_preset='GOOD'
ff.audio_codec='NONE'
ff.gopsize=24
scene.render.filepath=str(out)
scene.render.use_file_extension=False
scene.view_settings.view_transform='Standard'
scene.view_settings.look='None'
scene.sequencer_colorspace_settings.name='sRGB'
seq=scene.sequence_editor_create()
strips=seq.strips if hasattr(seq,'strips') else seq.sequences
clip=strips.new_image('Inside Zone',str(files[0]),channel=1,frame_start=1)
for f in files[1:]:
    clip.elements.append(f.name)
clip.frame_final_duration=len(files)
assert len(clip.elements)==len(files)
print('Input',len(files),'frames',scene.render.fps,'fps',ff.codec,'Output',out)
bpy.ops.render.render(animation=True)
assert out.stat().st_size>10000
print('Done',out,out.stat().st_size)
