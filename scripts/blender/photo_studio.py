"""Blender 4.5 headless. Open Player.blend then pass -- OUTPUT_DIR [FABRIC.png] [samples] [percent].
The base and developed photos use identical cameras, light positions and pose.
"""
import sys, math
import bpy
from pathlib import Path
from mathutils import Vector

args = sys.argv[sys.argv.index('--')+1:]
out = Path(args[0]).resolve()
out.mkdir(exist_ok=True, parents=True)
develop = len(args)>1 and args[1]!='-'
scene = bpy.context.scene
player = next(o for o in scene.objects if o.type=='MESH')
rig = player.find_armature()
assert rig and len(rig.data.bones)==17
scene.frame_set(21)
scene.render.engine='CYCLES'
scene.cycles.samples=int(args[2]) if len(args)>2 else 24
scene.cycles.max_bounces=5
scene.cycles.use_denoising=True
scene.render.resolution_x=1200
scene.render.resolution_y=1500
scene.render.resolution_percentage=int(args[3]) if len(args)>3 else 100
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Overcast skylight')
scene.world.use_nodes=True
bg=scene.world.node_tree.nodes['Background']
bg.inputs[0].default_value=(.26,.37,.54,1)
bg.inputs[1].default_value=.23

def aim(o, target):
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()

def light(name, pos, target, watts, width, height, color):
    bpy.ops.object.light_add(type='AREA',location=pos)
    ob=bpy.context.object
    ob.name=name
    ob.data.shape='RECTANGLE'
    ob.data.size=width
    ob.data.size_y=height
    ob.data.energy=watts
    ob.data.color=color
    aim(ob,target)

light('Key • silk',(-2.7,2.1,3.4),(0,.2,1.14),290,1.8,2.2,(1,.86,.71))
light('Fill • sky',(2.2,2.8,2),(0,0,.96),86,2,3,(.61,.78,1))
light('Blue edge',(1.2,-1.6,2.9),(0,.1,1),330,.55,2.6,(.32,.63,1))
light('Gold edge',(-2.3,-1.65,1.65),(0,.1,1),74,.38,1.75,(1,.76,.52))
light('Helmet strip',(.43,2.65,1.81),(.1,.58,1.71),12,.045,1.08,(.8,.94,1))
light('Overhead',(0,-.7,4.7),(0,0,0),235,3.6,1.2,(.75,.89,1))
light('Backdrop',(-2.8,-1.9,2.1),(-3.2,-3.4,0),28,3.4,2.3,(.23,.47,1))

def principled(name):
    tree=bpy.data.materials[name].node_tree
    return tree, tree.nodes['Principled BSDF']

def block(tree, kind, x, y):
    node=tree.nodes.new('ShaderNode'+kind)
    node.location=(x,y)
    return node

def emboss(tree, bsdf, source, strength, distance):
    bump=block(tree,'Bump',-365,-305)
    bump.inputs['Strength'].default_value=strength
    bump.inputs['Distance'].default_value=distance
    tree.links.new(source,bump.inputs['Height'])
    tree.links.new(bump.outputs['Normal'],bsdf.inputs['Normal'])

def grain(tree,bsdf,scale,strength,distance):
    noise=block(tree,'TexNoise',-655,-260)
    noise.inputs['Scale'].default_value=scale
    noise.inputs['Detail'].default_value=3
    uv=block(tree,'TexCoord',-900,-270)
    tree.links.new(uv.outputs['Object'],noise.inputs['Vector'])
    emboss(tree,bsdf,noise.outputs['Fac'],strength,distance)

if develop:
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from tailoring import tension
    # The live close-up rig already contains joint-specific garment topology.
    # Additional subdivision would distort laces, face details and clasps.
    if not player.data.color_attributes.get('Cavity'):
        tension(player)
    tile=bpy.data.images.load(str(Path(args[1]).resolve()))
    tile.name='Coach Core • knit relief'
    tile.colorspace_settings.name='Non-Color'
    tile.pack()
    tile.filepath='//knit.png'
    assert tile.packed_file
    for name in ['Jersey','Sleeve','Trim','Pants','Glove','Liner','Sock','White']:
        tree,shader=principled(name)
        knit=name in ('Jersey','Sleeve')
        shader.inputs['Sheen Weight'].default_value=.19 if knit else .09
        shader.inputs['Roughness'].default_value=.59 if name=='Glove' else .78
        uv=block(tree,'UVMap',-1240,-250)
        uv.uv_map='Fabric yards'
        repeat=block(tree,'VectorMath',-1000,-250)
        repeat.operation='SCALE'
        repeat.inputs['Scale'].default_value=9 if knit else 16
        tree.links.new(uv.outputs['UV'],repeat.inputs[0])
        img=block(tree,'TexImage',-770,-250)
        img.image=tile
        tree.links.new(repeat.outputs[0],img.inputs['Vector'])
        emboss(tree,shader,img.outputs['Color'],.82 if knit else .54,.00165 if knit else .00085)
        if knit or name in ('Pants','Liner','Glove','Sock'):
            base=shader.inputs['Base Color']
            mult=block(tree,'MixRGB',-338,245)
            mult.blend_type='MULTIPLY'
            mult.inputs[0].default_value=.82 if knit else .54
            if base.links:
                tree.links.new(base.links[0].from_socket,mult.inputs[1])
            else:
                mult.inputs[1].default_value=base.default_value
            ramp=block(tree,'ValToRGB',-660,-680)
            ramp.color_ramp.elements[0].position=.24
            ramp.color_ramp.elements[1].position=.65
            tree.links.new(img.outputs['Color'],ramp.inputs[0])
            tree.links.new(ramp.outputs['Color'],mult.inputs[2])
            tree.links.new(mult.outputs[0],base)
    tree,shader=principled('Glove')
    shader.inputs['Coat Weight'].default_value=.28
    shader.inputs['Coat Roughness'].default_value=.29
    shader.inputs['Roughness'].default_value=.42
    tree,shader=principled('Trim')
    shader.inputs['Base Color'].default_value=(.018,.066,.41,1)
    for name in ['Helmet','Visor','Stripe','Metal']:
        tree,shader=principled(name)
        shader.inputs['Coat Weight'].default_value=.8 if name!='Metal' else .29
        shader.inputs['Coat Roughness'].default_value=.085 if name=='Visor' else .17
        shader.inputs['Metallic'].default_value=.59 if name!='Stripe' else .11
        if name=='Helmet':
            shader.inputs['Base Color'].default_value=(.006,.024,.175,1)
            grain(tree,shader,1100,.19,.00012)
    tree,shader=principled('Skin')
    shader.inputs['Subsurface Weight'].default_value=.13
    shader.inputs['Subsurface Scale'].default_value=.0045
    shader.inputs['Roughness'].default_value=.46
    grain(tree,shader,550,.38,.0006)
    grain(*principled('Rubber'),340,.58,.0015)

bpy.context.view_layer.update()
model=player.evaluated_get(bpy.context.evaluated_depsgraph_get())
zmin=min(v.co.z for v in model.data.vertices)
print('Sole height',zmin)
# A curved seamless sweep removes the horizon from the visor and the portrait.
profile=[(12,0),(-2.8,0)]
for k in range(1,41):
    t=math.pi*k/80
    profile.append((-2.8-2.2*math.sin(t),2.2*(1-math.cos(t))))
profile.append((-5,11))
ground=bpy.data.meshes.new('Sweep')
ground.from_pydata([(x,y,z) for y,z in profile for x in (-25,25)],[],
                    [(k,k+2,k+3,k+1) for k in range(0,len(profile)*2-2,2)])
for p in ground.polygons:
    p.use_smooth=True
floor=bpy.data.objects.new('Graphite • shadow floor',ground)
scene.collection.objects.link(floor)
floor.location.z=zmin-.0002
floor.rotation_euler.z=-.49
m=bpy.data.materials.new('Studio')
m.use_nodes=True
floor.data.materials.append(m)
tree,shader=principled('Studio')
shader.inputs['Base Color'].default_value=(.006,.014,.031,1)
shader.inputs['Roughness'].default_value=.69
grain(tree,shader,105,.37,.002)

def lens(name, pos, target, length):
    bpy.ops.object.camera_add(location=pos)
    cam=bpy.context.object
    cam.name=name
    aim(cam,target)
    cam.data.lens=length
    return cam

full=lens('Track • full body',(2.19,3.93,1.22),(0,.16,.91),76)
detail=lens('Kit • chest and shell',(1.48,2.72,1.72),(0,.23,1.335),88)
bpy.ops.object.select_all(action='DESELECT')
player.select_set(True)
bpy.context.view_layer.objects.active=player
scene.camera=full
scene.render.filepath='//Track.png'
bpy.context.preferences.filepaths.save_version=0
if develop:
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'Coach-Core-Player-Studio.blend'),compress=True,relative_remap=False)
for cam, label in [(full,'full'),(detail,'detail')]:
    scene.camera=cam
    scene.render.filepath=str(out/(('finish-' if develop else 'base-')+label+'.png'))
    bpy.ops.render.render(write_still=True)
