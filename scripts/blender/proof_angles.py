"""Render two equal-scale orthographic equipment checks from a Phase 4 .blend.

blender -b Coach-Core-Player-Studio.blend -t 5 --python-exit-code 1 -P scripts/blender/proof_angles.py -- ./angles
Operate on in-memory copies only. Rows use the same bind-space offsets as
scene/athlete.ts. Columns use authored check frames, not recorded motion.
"""
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


out = Path(sys.argv[sys.argv.index('--')+1]).resolve()
out.mkdir(exist_ok=True, parents=True)
scene = bpy.context.scene
rig = next(o for o in scene.objects if o.type == 'ARMATURE')
player = next(o for o in scene.objects if o.type == 'MESH' and o.find_armature() == rig)
assert len(rig.data.bones) == 17
assert player.data.color_attributes.get('Cavity')
profiles = [('Quarterback', 'regular', 0.), ('Interior line', 'line', 1.16), ('Receiver', 'light', -.74)]
frames = [(1,'Rest'), (11,'Low stance'), (21,'Stride'), (31,'Two hands')]
assert [m.frame for m in sorted(scene.timeline_markers, key=lambda m: m.frame)] == [f for f,_ in frames]


def profile_copy(name, size):
    # The renderer converts (x, y, z) here to (x, z, -y). Add bulk in
    # the transverse plane, around each joint, before skin deformation.
    body = player.copy()
    body.data = player.data.copy()
    body.name = 'Proof ' + name
    scene.collection.objects.link(body)
    for vertex in body.data.vertices:
        x,y,z = vertex.co
        sign = (x>0)-(x<0)
        dx = dy = 0.
        for g in vertex.groups:
            bone = body.vertex_groups[g.group].name
            center = .145 if bone.startswith('Thigh') else .305 if bone.startswith('Arm') else 0.
            scale = .14 if center else .123 if bone in ('Torso','Pelvis') else 0.
            dx += g.weight * scale * (x - sign*center)
            dy += g.weight * scale * y
        vertex.co = (x + size*dx, y + size*dy, z)
    body.data.update()
    return body


def record_pose(body, frame):
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    posed = body.evaluated_get(graph)
    data = bpy.data.meshes.new_from_object(posed, depsgraph=graph)
    data.transform(posed.matrix_world)
    assert len(data.vertices) == len(body.data.vertices)
    assert all(math.isfinite(n) for v in data.vertices for n in v.co)
    data.calc_loop_triangles()
    assert min(t.area for t in data.loop_triangles) > 0
    lo,hi = [tuple(fn(v.co[k] for v in data.vertices) for k in range(3)) for fn in (min,max)]
    soles = []
    for side in ('L','R'):
        group = body.vertex_groups['Boot'+side].index
        sole = min(data.vertices[v.index].co.z for v in body.data.vertices
                   if any(g.group == group and g.weight > .99 for g in v.groups))
        soles.append(sole)
    assert abs(lo[2]) < .00001 and abs(min(soles)) < .00001
    if frame == 21:
        assert soles[1] > 0
    else:
        assert abs(max(soles)) < .00001
    result = dict(frame=frame, width=hi[0]-lo[0], depth=hi[1]-lo[1], top=hi[2],
                  leftSole=soles[0], rightSole=soles[1])
    return data, {key:round(value,6) for key,value in result.items()}


def material(name, color, clay=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    graph = mat.node_tree
    graph.nodes.clear()
    surface = graph.nodes.new('ShaderNodeBsdfDiffuse' if clay else 'ShaderNodeEmission')
    surface.inputs['Color'].default_value = (*color,1)
    if clay:
        surface.inputs['Roughness'].default_value = .72
        ao = graph.nodes.new('ShaderNodeAmbientOcclusion')
        ao.inputs['Color'].default_value = (*color,1)
        ao.inputs['Distance'].default_value = .064
        ao.samples = 3
        graph.links.new(ao.outputs['Color'],surface.inputs['Color'])
    output = graph.nodes.new('ShaderNodeOutputMaterial')
    graph.links.new(surface.outputs[0],output.inputs['Surface'])
    return mat


def item(collection, name, data, material, x, z, layer):
    ob = bpy.data.objects.new(name,data)
    collection.objects.link(ob)
    ob.location = (-x,layer,z)
    if not data.materials:
        data.materials.append(material)
    return ob


def strip(collection, x, z, w, h, mat):
    shape = bpy.data.meshes.new('Rule')
    shape.from_pydata([(0,0,0),(-w,0,0),(-w,0,h),(0,0,h)],[],[(0,1,2,3)])
    line = item(collection,'Rule',shape,mat,x,z,-1.3)
    line.visible_shadow = line.visible_diffuse = False


def label(collection, name, x, z, size, mat, alignment='LEFT'):
    text = bpy.data.curves.new(name,'FONT')
    text.body = name
    text.align_x = alignment
    text.align_y = 'CENTER'
    text.size = size
    ob = item(collection,name,text,mat,x,z,1.3)
    ob.rotation_euler = Vector((0,1,0)).to_track_quat('Z','Y').to_euler()
    ob.visible_shadow = ob.visible_diffuse = False


def sun(direction, strength):
    lamp = bpy.data.lights.new('Studio key','SUN')
    lamp.energy = strength
    lamp.angle = .25
    light = bpy.data.objects.new('Studio key',lamp)
    scene.collection.objects.link(light)
    light.rotation_euler = Vector(direction).to_track_quat('-Z','Y').to_euler()


clay = material('Unprinted clay',(.54,.55,.56),True)
chalk = material('Chalk',(.86,.90,.96))
muted = material('Slate',(.39,.50,.64))
orange = material('Orange',(1.6,.365,.085))
line = material('Divider',(.078,.109,.153))
poses, report = {}, {}
for role, profile, size in profiles:
    copy = profile_copy(profile,size)
    report[profile] = []
    for frame, title in frames:
        data, metrics = record_pose(copy,frame)
        report[profile].append(metrics)
        data.materials.clear()
        data.materials.append(clay)
        for face in data.polygons:
            face.material_index = 0
        poses[profile,frame] = data
        print(profile, title, metrics, flush=True)
    copy.hide_render = True

for ob in scene.objects:
    ob.hide_render = True
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 7
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 1
scene.cycles.diffuse_bounces = 1
scene.render.threads_mode = 'FIXED'
scene.render.threads = 5
scene.render.resolution_x = 1584
scene.render.resolution_y = 1672
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new('Proof backdrop')
scene.world.use_nodes = True
world = scene.world.node_tree
bg = world.nodes['Background']
light_path = world.nodes.new('ShaderNodeLightPath')
mix = world.nodes.new('ShaderNodeMixRGB')
mix.inputs[1].default_value = (.23,.245,.28,1)
mix.inputs[2].default_value = (.014,.024,.042,1)
world.links.new(light_path.outputs['Is Camera Ray'],mix.inputs[0])
world.links.new(mix.outputs[0],bg.inputs['Color'])
sun((-1.2,-1.3,-1.9),3.1)
sun((1.4,1.7,-.58),2.9)
sun((1.3,-.94,-.14),.78)
camera = bpy.data.cameras.new('Matched orthographic')
camera.type = 'ORTHO'
camera.sensor_fit = 'HORIZONTAL'
camera.ortho_scale = 7.2
scene.camera = bpy.data.objects.new(camera.name,camera)
scene.collection.objects.link(scene.camera)
scene.camera.location = (0,10,0)
scene.camera.rotation_euler = Vector((0,-1,0)).to_track_quat('-Z','Y').to_euler()


def sheet(name, number, title, views):
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    label(group,'COACH CORE    /    FIT STUDY    '+number,-3.34,3.56,.107,orange)
    label(group,title,-3.35,3.30,.218,chalk)
    label(group,'Clay    /    Equal scale',3.33,3.30,.108,muted,'RIGHT')
    strip(group,-3.35,3.08,6.70,.007,line)
    for col, (caption, frame, angle) in enumerate(views):
        x = -1.78 + col*1.465
        label(group,caption,x,2.91,.118,chalk,'CENTER')
        for row,(role,profile,_) in enumerate(profiles):
            bottom = .66-row*2.14
            if col==0:
                label(group,roles[row],-3.34,bottom+1.17,.103,orange)
                label(group,role,-3.34,bottom+.99,.119,chalk)
                label(group,profile.capitalize(),-3.34,bottom+.83,.104,muted)
                strip(group,-3.34,bottom-.036,6.68,.004,line)
            data = poses[profile,frame]
            part = item(group,caption+' '+profile,data,clay,x,bottom,0)
            part.rotation_euler.z = math.radians(angle)
            # Center each silhouette in its cell, preserving the ground
            # anchor and one consistent world-to-screen scale.
            c,s = math.cos(part.rotation_euler.z),math.sin(part.rotation_euler.z)
            extents = [c*v.co.x - s*v.co.y for v in data.vertices]
            assert max(extents)-min(extents)<1.42
            part.location.x -= (max(extents)+min(extents))/2
    scene.render.filepath = str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
    group.hide_render = True


roles = ('QB','LG','X')
sheet('clay-angles','01','Silhouette and equipment',
      [('Front',1,0),('Three-quarter',1,40),('Profile',1,90),('Rear',1,180)])
sheet('clay-poses','02','Joint and uniform fit',
      [(str(f).zfill(2)+'    '+label_text,f,38) for f,label_text in frames])
(out/'dimensions.json').write_text(json.dumps({
    'units':'yards', 'vertices':len(player.data.vertices), 'profiles':report,
    'angles':[0,40,90,180], 'poseAngle':38, 'scales':{k:m for _,k,m in profiles},
},indent=2)+'\n',encoding='utf-8')
