"""Reproducible bind pose and garment-aware weights for Coach Core's football athlete."""
import json
import math
import struct

import bpy
from mathutils import Matrix, Quaternion, Vector


# Head, tail, parent in Blender yards. The positive X side is R in the field renderer.
BONES = {
    'Pelvis': ((0, 0, .94), (0, 0, 1.059), None),
    'Torso': ((0, 0, .94), (0, 0, 1.555), 'Pelvis'),
    'Head': ((0, 0, 1.75), (0, 0, 1.93), 'Torso'),
}
for s, side in [(-1, 'L'), (1, 'R')]:
    a, x = s * .305, s * .145
    BONES.update({
        'Arm'+side: ((a, 0, 1.428), (a, 0, 1.086), 'Torso'),
        'Forearm'+side: ((a, 0, 1.086), (a, 0, .796), 'Arm'+side),
        'Wrist'+side: ((a, 0, .796), (a, 0, .696), 'Forearm'+side),
        'Fingers'+side: ((a, 0, .696), (a, 0, .626), 'Wrist'+side),
        'Thigh'+side: ((x, 0, .935), (x, 0, .515), 'Pelvis'),
        'Shin'+side: ((x, 0, .515), (x, 0, .094), 'Thigh'+side),
        'Boot'+side: ((x, 0, .094), (x, .211, .094), 'Shin'+side),
    })


def armature():
    data = bpy.data.armatures.new('Coach Core · Football')
    rig = bpy.data.objects.new('CoachCore', data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    data.display_type = 'STICK'
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (head, tail, parent) in BONES.items():
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = head, tail
        if parent is not None:
            bone.parent = data.edit_bones[parent]
            bone.use_connect = (bone.parent.tail - bone.head).length < 1e-6
        # Keep the sagittal hinge axis along +X in every rest frame.
        bone.align_roll(Vector((1, 0, 0)).cross(bone.tail - bone.head))
        bone.use_deform = True
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


def weights(joint, piece, point):
    """Two-bone blends on fabric/skin only. Equipment stays rigid.

    The same profile drives both sides of a seam, including piping and trim.
    Use ordinary linear blend skinning, matching the runtime shader.
    """
    def soft(start, end, value):
        t = max(0, min(1, (value - start) / (end - start)))
        return t * t * (3 - 2 * t)

    def pair(other, amount):
        if amount < .002:
            return {joint: 1.}
        if amount > .998:
            return {other: 1.}
        return {joint: 1 - amount, other: amount}

    side = joint[-1]
    z = point.z
    if joint == 'Torso':
        if piece.startswith('Neck'):
            return pair('Head', soft(1.568, 1.705, z))
        return pair('Pelvis', 1 - soft(.952, 1.134, z))
    if joint.startswith('Arm'):
        if z > 1.24:
            return pair('Torso', soft(1.269, 1.457, z))
        return pair('Forearm' + side, 1 - soft(1.017, 1.151, z))
    if joint.startswith('Forearm'):
        if z < .865:
            return pair('Wrist'+side, 1-soft(.762,.853,z))
        if piece.startswith('Elbow shield'):
            return {joint: 1.}
        return pair('Arm' + side, soft(1.017, 1.151, z))
    if joint.startswith('Wrist'):
        if piece.startswith('Finger'):
            return pair('Fingers'+side, 1-soft(.667,.716,z))
        return pair('Forearm'+side, soft(.762,.853,z))
    if joint.startswith('Thigh'):
        if z > .745:
            return pair('Pelvis', soft(.81, .97, z))
        return pair('Shin' + side, 1 - soft(.438, .588, z))
    if joint.startswith('Shin'):
        if z > .347:
            return pair('Thigh' + side, soft(.438, .588, z))
        return pair('Boot' + side, 1 - soft(.095, .214, z))
    return {joint: 1.}


def skin(pieces):
    """Combine authored pieces in world space before binding, retaining material boundaries."""
    bpy.context.view_layer.update()
    verts, faces, slots, smooth, groups = [], [], [], [], []
    digits = []
    materials = []
    for part, joint in pieces:
        m = part.data
        palette = []
        for mat in m.materials:
            if mat not in materials:
                materials.append(mat)
            palette.append(materials.index(mat))
        base = len(verts)
        digits.extend([part.get('digit', 0)] * len(m.vertices))
        for v in m.vertices:
            co = part.matrix_world @ v.co
            verts.append(tuple(co))
            groups.append(weights(joint, part.name, co))
        for p in m.polygons:
            faces.append(tuple(base + i for i in p.vertices))
            slots.append(palette[p.material_index])
            smooth.append(p.use_smooth)
    for part, _ in pieces:
        data = part.data
        bpy.data.objects.remove(part, do_unlink=True)
        bpy.data.meshes.remove(data)
    data = bpy.data.meshes.new('Uniform')
    data.from_pydata(verts, [], faces)
    if any(digits):
        assert set(digits) == set(range(11))
        data.attributes.new('_DIGIT', 'FLOAT', 'POINT').data.foreach_set('value', digits)
    for m in materials:
        data.materials.append(m)
    data.polygons.foreach_set('material_index', slots)
    data.polygons.foreach_set('use_smooth', smooth)
    data.update()
    assert not data.validate(), 'Invalid mesh topology'
    data.calc_loop_triangles()
    assert all(t.area > 1e-11 for t in data.loop_triangles), 'Degenerate triangle'
    rig = armature()
    player = bpy.data.objects.new('Athlete', data)
    bpy.context.scene.collection.objects.link(player)
    player.parent = rig
    bind = player.modifiers.new('Football uniform', 'ARMATURE')
    bind.object = rig
    bind.use_deform_preserve_volume = False
    vg = {name: player.vertex_groups.new(name=name) for name in BONES}
    for i, influences in enumerate(groups):
        for group, weight in influences.items():
            vg[group].add([i], weight, 'REPLACE')
    bpy.context.view_layer.update()
    return rig, player


def archive_print(player, path):
    """Pack one example of the app's bind-space artwork in the editable file.
    The GLB remains number-neutral so a single mesh supports every role.
    """
    image = bpy.data.images.load(str(path))
    image.pack()
    image.filepath = '//qb-print.png'
    data = player.data
    uv = data.uv_layers.new(name='Practice print')
    for name in ('Sleeve', 'Jersey'):
        mat = bpy.data.materials[name]
        nodes = mat.node_tree.nodes
        artwork = nodes.new('ShaderNodeTexImage')
        artwork.image = image
        artwork.location = (-630,280)
        coords = nodes.new('ShaderNodeUVMap')
        coords.uv_map = uv.name
        coords.location = (-860,280)
        mat.node_tree.links.new(coords.outputs['UV'], artwork.inputs['Vector'])
        mat.node_tree.links.new(artwork.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
        nodes.active = artwork
    for p in data.polygons:
        name = data.materials[p.material_index].name
        if name not in ('Sleeve','Jersey'):
            continue
        sign = 1 if (p.center.x if name=='Sleeve' else p.center.y)>0 else -1
        for i in p.loop_indices:
            x,y,z = data.vertices[data.loops[i].vertex_index].co
            if name=='Jersey':
                u,v,slot=.5-sign*x/.406,(1.514-z)/.442,0
                if abs(p.center.y)<.06: u=.01
            else:
                u,v,slot=.5+sign*y/.19,.55+(1.379-z)/.19,1
                if abs(p.center.x)<.34: u=.01
            uv.data[i].uv=((slot+max(.01,min(.99,u)))/2,1-max(.01,min(.99,v)))
    player['Number'] = 'QB 12 print example. The app selects artwork at runtime.'


def archive_checks(rig):
    """Four stepped fit poses in the editable file only. No timing or football claims."""
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, 31
    scene.unit_settings.system = 'IMPERIAL'
    scene.unit_settings.scale_length = .9144
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == 'VIEW_3D':
                view = area.spaces.active
                view.shading.color_type = 'TEXTURE'
                view.overlay.show_floor = False
                view.overlay.show_axis_x = view.overlay.show_axis_y = False
                view.region_3d.view_rotation = Vector((-2, -4, -1.1)).to_track_quat('-Z', 'Y')
                view.region_3d.view_distance = 3.1
                view.region_3d.view_location = (0, 0, .96)
                view.region_3d.view_perspective = 'ORTHO'
    rig['Fit checks'] = 'Frame 1 neutral / 11 low stance / 21 stride / 31 two hands. Pose examples only.'
    rig['Units'] = 'One Blender unit is one yard. Forward is +Y. Left and right refer to field axes.'
    rig['Export'] = 'The web GLB is exported in neutral before these fit checks are authored.'

    def rot(axis, angle):
        return Quaternion(Vector(axis), angle)

    def pitch(t):
        return rot((1, 0, 0), t)

    def roll(t):
        return rot((0, 1, 0), t)

    def yaw(t):
        return rot((0, 0, 1), t)

    def leg(hip, ankle, side):
        # Analytic two-link fit. Bend the knee forward with a slight outward bias.
        line = ankle - hip
        d = line.length
        assert .001 < d <= .8411
        a = (.42**2 - .421**2 + d**2) / (2*d)
        pole = Vector((side*.21, 1, 0))
        outward = (pole - pole.project(line)).normalized()
        thigh = line.normalized()*a + outward*math.sqrt(max(0, .42**2-a**2))
        down = Vector((0, 0, -1))
        return down.rotation_difference(thigh), down.rotation_difference(line - thigh)

    poses = [(1, 'Rest', .94, 0), (11, 'Low stance', .684, .645),
             (21, 'Stride', .803, .332), (31, 'Two hands', .851, .186)]
    for frame, title, height, lean in poses:
        scene.frame_set(frame)
        scene.timeline_markers.new(title, frame=frame)
        delta = {name: Quaternion() for name in BONES}
        delta['Torso'] = pitch(-lean)
        delta['Head'] = pitch(-lean*.22)
        for s, side in [(-1, 'L'), (1, 'R')]:
            if frame == 1:
                continue
            if frame == 11:
                ankle = (s*.26, s*.106, .094)
                shoulder, elbow, spread, inward = .39, 1.77, .28, .53
            elif frame == 21:
                ankle = (s*.177, -s*.281, .248 if s>0 else .094)
                shoulder, elbow, spread, inward = (-.105, 2.06, .19, .49) if s>0 else (.46, 1.82, .17, .4)
            else:
                ankle = (s*.197, -s*.14, .094)
                shoulder, elbow, spread, inward = -.052, 2.003, .178, .713
            hip = Vector((s*.145, 0, height-.005))
            delta['Thigh'+side], delta['Shin'+side] = leg(hip, Vector(ankle), s)
            delta['Boot'+side] = yaw(-s*.095) @ pitch(-.57 if frame == 21 and s>0 else 0)
            delta['Arm'+side] = roll(-s*spread) @ pitch(shoulder)
            delta['Forearm'+side] = yaw(s*inward) @ pitch(elbow)
            delta['Wrist'+side] = delta['Forearm'+side] @ pitch(.1)
            delta['Fingers'+side] = delta['Wrist'+side] @ roll(-s*.42)
        for name, (_, _, parent) in BONES.items():
            p = rig.pose.bones[name]
            rest = p.bone.matrix_local.to_quaternion()
            relative = (delta[parent].inverted() @ delta[name]) if parent else delta[name]
            p.rotation_quaternion = rest.inverted() @ relative @ rest
            p.keyframe_insert(data_path='rotation_quaternion', frame=frame, group=name)
            if not parent:
                p.location = rest.inverted() @ Vector((0, 0, height-.94))
                p.keyframe_insert(data_path='location', frame=frame, group=name)
        bpy.context.view_layer.update()
        for side in ['L', 'R']:
            floor = .248 if frame == 21 and side == 'R' else .094
            assert abs(rig.pose.bones['Boot'+side].head.z - floor) < 1e-5
    action = rig.animation_data.action
    action.name = 'Fit checks · Static examples'
    for curve in action.fcurves:
        for point in curve.keyframe_points:
            point.interpolation = 'CONSTANT'
    scene.frame_set(1)


def verify_glb(path, materials, *, detailed=False):
    """Audit the bytes consumed by Three, including post-export axes and inverse binds."""
    blob = path.read_bytes()
    magic, version, length, n, chunk = struct.unpack_from('<4sIII4s', blob)
    assert magic == b'glTF' and version == 2 and length == len(blob) and chunk == b'JSON'
    doc = json.loads(blob[20:20+n])
    start = 28 + n
    assert len(doc['skins']) == len(doc['meshes']) == 1 and not doc.get('animations')
    assert {m['name'] for m in doc['materials']} == set(materials)
    assert sum(1 for node in doc['nodes'] if node.get('mesh') == 0 and node.get('skin') == 0) == 1
    skin_data = doc['skins'][0]
    joints = skin_data['joints']
    names = [doc['nodes'][i]['name'] for i in joints]
    assert len(joints) == len(BONES) and set(names) == set(BONES)
    parents = {child: i for i, node in enumerate(doc['nodes']) for child in node.get('children', [])}

    def read(index):
        a = doc['accessors'][index]
        v = doc['bufferViews'][a['bufferView']]
        offset = start + v.get('byteOffset', 0) + a.get('byteOffset', 0)
        count = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)[a['type']]
        fmt = struct.Struct('<' + str(count) + {5121: 'B', 5123: 'H', 5125: 'I', 5126: 'f'}[a['componentType']])
        stride = v.get('byteStride', fmt.size)
        for i in range(a['count']):
            yield fmt.unpack_from(blob, offset + i * stride)

    def mat(values):
        return Matrix([values[i:i+4] for i in range(0, 16, 4)]).transposed()

    def world(index):
        if index is None:
            return Matrix.Identity(4)
        node = doc['nodes'][index]
        x, y, z, w = node.get('rotation', (0, 0, 0, 1))
        local = mat(node['matrix']) if 'matrix' in node else Matrix.LocRotScale(
            Vector(node.get('translation', (0, 0, 0))), Quaternion((w, x, y, z)), Vector(node.get('scale', (1, 1, 1))))
        return world(parents.get(index)) @ local

    ibm = list(read(skin_data['inverseBindMatrices']))
    assert len(ibm) == len(joints)
    for i, node in enumerate(joints):
        name = names[i]
        (x, y, z), tail, parent = BONES[name]
        actual = world(node)
        bind = mat(ibm[i])
        if parent:
            assert parents[node] == joints[names.index(parent)]
        assert (actual.translation - Vector((x, z, -y))).length < 1e-5, name
        assert (actual.col[0].xyz - Vector((1, 0, 0))).length < 1e-5, name
        axis = Vector((tail[0]-x, tail[2]-z, y-tail[1])).normalized()
        assert (actual.col[1].xyz - axis).length < 1e-5, name
        assert max(abs(k) for row in (actual @ bind - Matrix.Identity(4)) for k in row) < 1e-5, name
    mixed, total, tris = 0, 0, 0
    used, transitions = set(), set()
    cavities=[]
    digits=set()
    for p in doc['meshes'][0]['primitives']:
        a = p['attributes']
        assert 'JOINTS_1' not in a
        fabric = list(read(a['TEXCOORD_0']))
        assert len(fabric) == doc['accessors'][a['POSITION']]['count']
        assert len(set(fabric))>1 and all(math.isfinite(u) and math.isfinite(v) for u,v in fabric)
        if detailed:
            attribute=doc['accessors'][a['COLOR_0']]
            limit={5121:255,5123:65535,5126:1}[attribute['componentType']]
            assert limit==1 or attribute['normalized']
            assert attribute['count']==len(fabric)
            cavities.extend(c[0]/limit for c in read(a['COLOR_0']))
            digits.update(d[0] for d in read(a['_DIGIT']))
        tris += doc['accessors'][p['indices']]['count'] // 3
        for js, ws, pos in zip(read(a['JOINTS_0']), read(a['WEIGHTS_0']), read(a['POSITION']), strict=True):
            assert all(map(math.isfinite, pos))
            assert min(ws) >= 0 and abs(sum(ws) - 1) < 1e-5
            owners = [names[j] for j, weight in zip(js, ws) if weight > 0]
            used.update(owners)
            if len(owners) > 1:
                mixed += 1
                transitions.add(tuple(sorted(owners)))
            if doc['materials'][p['material']]['name'] in ('Helmet', 'Visor'):
                assert owners == ['Head']
            total += 1
    assert used == set(BONES) and len(transitions) == 16
    if detailed:
        assert len(cavities)==total and .1<min(cavities)<.5 and .95<max(cavities)<=1
        assert digits==set(range(11)), digits
        assert 20000 < tris < 45000, tris
        print('Contact shade range',min(cavities),max(cavities))
    else:
        assert tris < 20000
    print('Verified rig and inverse binds:', names)
    print(f'Single skin / {tris} triangles / {total} vertices / {mixed} blended / {len(blob)} bytes')
