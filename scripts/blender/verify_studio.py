"""Open the final studio in Blender before running this check. No rendering needed."""
import bpy
from math import isfinite
from pathlib import Path

scene=bpy.context.scene
rig=next(obj for obj in scene.objects if obj.type=='ARMATURE')
player=next(obj for obj in scene.objects if obj.type=='MESH' and obj.find_armature()==rig)
assert len(rig.data.bones)==17
assert {layer.name for layer in player.data.uv_layers}=={'Fabric yards','Practice print'}
assert len(scene.timeline_markers)==4
assert scene.camera.name.startswith('Track')
assert len([o for o in scene.objects if o.type=='CAMERA'])==2
packed={Path(img.filepath).name for img in bpy.data.images if img.packed_file}
assert {'knit.png','qb-print.png'}<=packed
if player.data.color_attributes.get('Cavity'):
    player.data.calc_loop_triangles()
    assert 20000 < len(player.data.loop_triangles) < 45000
    assert len(player.data.color_attributes['Cavity'].data)==len(player.data.vertices)
else:
    assert len(player.data.vertices)>100000
for frame in [1,11,21,31]:
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    obj=player.evaluated_get(bpy.context.evaluated_depsgraph_get())
    assert all(all(map(isfinite,v.co)) for v in obj.data.vertices)
    assert min(v.co.z for v in obj.data.vertices)>-.02
    assert max(v.co.z for v in obj.data.vertices)<2.3
    print('Checked studio frame',frame,len(obj.data.vertices),'vertices')
print('Packed resources',sorted(packed))
