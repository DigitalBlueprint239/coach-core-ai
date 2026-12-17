import bpy, sys, pathlib, math
from mathutils import Vector
s = bpy.context.scene
import os
sys.path.insert(0,'scripts/blender')
import player_rig
rig=next(o for o in s.objects if o.type=='ARMATURE')
player=next(o for o in s.objects if o.type=='MESH')
detailed=player.data.color_attributes.get('Cavity') is not None
asset='athlete-detail.glb' if detailed else 'athlete.glb'
player_rig.verify_glb(pathlib.Path('src/features/playbook2/v4/scene')/asset,
                      {m.name for m in player.data.materials if m and m.users},detailed=detailed)
assert player.find_armature() == rig
assert len(rig.data.bones) == 17
assert list(bpy.data.images['qb-print.png'].size)==[512,256]
assert bpy.data.images['qb-print.png'].packed_file
assert len(s.timeline_markers)==4
print('Packed QB 12 print verified',list(bpy.data.images['qb-print.png'].size))

s.render.engine='CYCLES'
s.cycles.samples=7
s.cycles.use_denoising=True
s.cycles.max_bounces=3
s.cycles.diffuse_bounces=2
s.render.resolution_x=1800
s.render.resolution_y=832
s.render.resolution_percentage=100
s.render.image_settings.file_format='PNG'
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
s.world=bpy.data.worlds.new('Atrium')
s.world.use_nodes=True
bg=s.world.node_tree.nodes['Background']
bg.inputs[0].default_value=(.2,.31,.5,1.)
bg.inputs[1].default_value=.25

def light(loc,look,energy,color,size):
    bpy.ops.object.light_add(type='AREA',location=loc)
    ob=bpy.context.object
    ob.data.energy=energy
    ob.data.color=color
    ob.data.shape='DISK'
    ob.data.size=size
    ob.rotation_euler=(Vector(look)-ob.location).to_track_quat('-Z','Y').to_euler()
light((-2,3,4.5),(0,0,1),400,(1,.88,.76),4)
light((0,-1.6,3.25),(0,0,.86),490,(.48,.7,1),3.8)
light((3.65,1.8,2.8),(.25,0,1),270,(.58,.76,1),2.5)
light((0,3,1.25),(0,0,1),60,(.75,.88,1),3)
bpy.ops.mesh.primitive_plane_add(size=120,location=(0,0,-.001))
floor=bpy.context.object
m=bpy.data.materials.new('Studio')
m.use_nodes=True
p=m.node_tree.nodes['Principled BSDF']
p.inputs['Base Color'].default_value=(.005,.016,.037,1)
p.inputs['Roughness'].default_value=.46
floor.data.materials.append(m)
positions=[(-1.60,1,-18),(-.53,11,31),(.51,21,-40),(1.55,31,149)]
for x,f,a in positions:
    s.frame_set(f)
    bpy.context.view_layer.update()
    o=player.evaluated_get(bpy.context.evaluated_depsgraph_get())
    data=bpy.data.meshes.new_from_object(o,preserve_all_data_layers=True,depsgraph=bpy.context.evaluated_depsgraph_get())
    part=bpy.data.objects.new('Pose '+str(f),data)
    s.collection.objects.link(part)
    part.location=(-x,0,-min(v.co.z for v in data.vertices))
    part.rotation_euler[2]=math.radians(a)
rig.hide_render=player.hide_render=True
bpy.ops.object.camera_add(location=(0,8.1,2.1))
cam=bpy.context.object
cam.rotation_euler=(Vector((0,0,.97))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'
cam.data.ortho_scale=4.99
s.camera=cam
out=pathlib.Path(os.environ.get('CC_STUDIO_ASSETS','artifacts/studio')).resolve()
out.mkdir(parents=True,exist_ok=True)
s.render.filepath=str(out/'studio-poses.png')
bpy.ops.render.render(write_still=True)
