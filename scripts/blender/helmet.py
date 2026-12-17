"""Original football helmet geometry for the rehearsal players, facing Blender +Y."""

from math import cos, pi, radians, sin

import bpy
from mathutils import Vector


def helmet(detailed=False):
    # Work on a nominal 1/1000-yard grid, then fit the shell to the athlete's
    # shoulders and head. Keep the faceguard depth and ear protection. Share vertices
    # within a material, but keep separate normals at the shell, trim and liner.
    layers = {}
    if detailed:
        from head_fit import brow_guard, chin_cup, ear_port, face_and_liner, hinge, strap, vent

    def face(material, *points, smooth=True):
        verts, indices, polygons, shading = layers.setdefault(material, ([], {}, [], []))
        poly = []
        for point in points:
            key = tuple(round(v, 6) for v in point)
            if key not in indices:
                indices[key] = len(verts)
                verts.append((key[0] * .000885, key[1] * .00092, 1.75 + key[2] * .000925))
            poly.append(indices[key])
        polygons.append(poly)
        shading.append(smooth)

    def band(mat, top, bottom, closed=False, smooth=True):
        for i in range(len(top) if closed else len(top) - 1):
            j = (i + 1) % len(top)
            face(mat, top[i], top[j], bottom[j], bottom[i], smooth=smooth)

    def tube(points, radius, mat='Metal', guide=(0, 0, 1), sides=6):
        # Parallel sections along a bent length of tubing. Make the whole cage
        # from meshes so the exporter doesn't need a curve or modifier pass.
        line = list(map(Vector, points))
        last = None
        for i, center in enumerate(line):
            tangent = (line[min(len(line) - 1, i + 1)] - line[max(0, i - 1)]).normalized()
            a = tangent.cross(Vector(guide)).normalized()
            b = tangent.cross(a)
            ring = [center + radius * (a * cos(t) + b * sin(t)) for t in
                    (k * 2 * pi / sides for k in range(sides))]
            if last is None:
                face(mat, *reversed(ring), smooth=False)
            else:
                band(mat, last, ring, closed=True)
            last = ring
        face(mat, *last, smooth=False)

    def oval(mat, origin, radii, steps=6, sides=12):
        x, y, z = origin
        w, d, h = radii
        last = None
        for i in range(1, steps):
            angle = i * pi / steps
            ring = [(x + w * sin(angle) * sin(a), y + d * sin(angle) * cos(a),
                     z + h * cos(angle)) for a in (k * 2 * pi / sides for k in range(sides))]
            if last is not None:
                band(mat, last, ring, closed=True)
            else:
                for j in range(sides):
                    face(mat, (x, y, z + h), ring[j], ring[j - 1])
            last = ring
        for j in range(sides):
            face(mat, (x, y, z - h), last[j - 1], last[j])

    # Full-width crown. Below the brow the two cheek extensions open toward
    # the front, drop below the nape, and flare forward just under the visor.
    arc = [8, 22, 39, 50, 57, 65, 76, 90, 105, 121, 138, 158, 172]
    bearings = [-a for a in reversed(arc)] + arc
    sections = [
        (61, 65, 184), (98, 106, 166), (130, 140, 137), (153, 165, 103),
        (169, 182, 70), (177, 191, 47), (180, 193, 34), (180, 189, -27),
        (174, 178, -79), (164, 159, -119), (157, 150, -143),
    ]

    def shell_point(level, bearing):
        width, depth, z = sections[level]
        s = 1 if bearing > 0 else -1
        az = abs(bearing)
        if level >= 7 and az in (57, 65):
            az += (0, -6, -8, -2)[level - 7] * (1 if az == 57 else 0.4)
        theta = radians(az)
        # A shallow ridge elevates the stripe over the crown.
        if az in (8, 172):
            x, y = 18, depth * (1 - (18 / width) ** 2) ** 0.5 * (1 if az == 8 else -1)
        else:
            x, y = width * sin(theta), depth * cos(theta)
        if level in (5, 6):
            z += (0.5 if level == 5 else 1) * (12 - min(1, az / 62) ** 3 * 22)
        if level >= 8:
            z += (level - 7) * min(1, max(0, (az - 94) / 64)) * 14
        return Vector((s * x, y, z))

    shell = [{a: shell_point(level, a) for a in bearings} for level in range(len(sections))]
    vents = ((2, 22, 39), (3, 22, 39), (1, 65, 76), (3, 105, 121), (4, 105, 121),
             (3, 138, 158), (6, 121, 138), (6, 138, 158))
    for level in range(len(shell) - 1):
        for i, a in enumerate(bearings):
            b = bearings[(i + 1) % len(bearings)]
            if level >= 6 and min(abs(a), abs(b)) < 57:
                continue
            near, far = sorted((abs(a), abs(b)))
            if detailed and (level, near, far) in vents:
                vent(shell, level, near, far, 1 if a>0 else -1, face, band)
                continue
            mat = 'Stripe' if a == -b else 'Helmet'
            face(mat, shell[level][a], shell[level][b], shell[level + 1][b], shell[level + 1][a])

    # Carry the stripe across the top at constant width, avoiding a pole pinch.
    for side in (-1, 1):
        rim = [shell[0][side * a] for a in arc] + [Vector((18 * side, 0, 193))]
        if side > 0:
            rim.reverse()
        for j, pt in enumerate(rim):
            face('Helmet', (42 * side, 0, 189), pt, rim[(j + 1) % len(rim)])
    band('Stripe', [shell[0][-8], (-18, 0, 193), shell[0][-172]],
         [shell[0][8], (18, 0, 193), shell[0][172]])

    for side in (-1, 1):
        # Two thin pinstripes flanking the white ribbon. Project onto each
        # shell section, including the change of slope across the crown.
        def pin(level,a,b,x):
            p,q=shell[level][side*a],shell[level][side*b]
            v=p.lerp(q,(side*x-p.x)/(q.x-p.x))
            return v+v.normalized()*1.1
        def tape(x):
            return ([pin(i,8,22,x) if i>0 else pin(i,8,39,x) for i in range(6,-1,-1)]
                    + [Vector((side*x,0,193.4))]
                    + [pin(i,172,158,x) if i>0 else pin(i,172,138,x) for i in range(11)])
        inner,outer=tape(23),tape(28)
        band('Accent',inner if side>0 else outer,outer if side>0 else inner)

        # Original cutout crest. Trace the two open C's across adjacent facets
        # so the vinyl remains flush with the crown at oblique angles.
        def sticker(y,z):
            # Find the actual row containing this height.
            level=next(k for k in range(2,8)
                       if shell[k][side*90].z>=z>=shell[k+1][side*90].z)
            upper,lower=shell[level][side*90],shell[level+1][side*90]
            u=(upper.z-z)/(upper.z-lower.z)
            points=[shell[level][side*a].lerp(shell[level+1][side*a],u)
                    for a in (65,76,90,105,121)]
            left,right=next((p,q) for p,q in zip(points,points[1:]) if p.y>=y>=q.y)
            point=left.lerp(right,(left.y-y)/(left.y-right.y))
            point.x+=side*1.8
            return point
        for n in (0,1):
            rim1,rim2=[],[]
            for t in range(42,319,12):
                for rimline,r in ((rim1,53-22*n),(rim2,38-22*n)):
                    rimline.append(sticker(-8+side*r*cos(radians(t)),46+r*sin(radians(t))))
            band('Stripe' if n==0 else 'Accent',rim1,rim2)

    # The exposed rim folds into the protective lining. No closed sphere at
    # the face opening. The nose, chin and eye opening remain distinct.
    rim = ([shell[6][a] for a in bearings if abs(a) <= 57] +
           [shell[i][57] for i in range(7, 11)] +
           [shell[10][a] for a in arc if a > 57] +
           [shell[10][-a] for a in reversed(arc) if a > 57] +
           [shell[i][-57] for i in range(10, 6, -1)])
    band('Ink', rim, [p * 0.90 for p in rim], closed=True)
    if detailed:
        face_and_liner(face,band,oval)
    else:
        oval('Ink', (0, 9, -38), (149, 158, 133), 8, 16)

    # Wraparound smoke shield. Lift the lower edge over the nose bridge.
    rows = []
    for k in (0, .17, .57, .93, 1):
        row = []
        for a in range(-64, 65, 8):
            u = abs(a) / 64
            ztop = 49 - 26 * u ** 3
            zbase = (-32 if detailed else -42) + 16 * max(0, 1 - u * 4) + 13 * u ** 3
            row.append(((166 - 5 * k) * sin(radians(a)),
                        (185 + 10 * sin(pi * k)) * cos(radians(a)) + 4,
                        ztop + (zbase - ztop) * k))
        rows.append(row)
    for i in range(len(rows) - 1):
        band('Visor' if i < 3 else 'Ink', rows[i], rows[i + 1])

    # Brow reinforcement, dark tubular steel upper rail and three wraparound
    # crossbars. Open sightline from the brow through the visor.
    def crossbar(width, front, back, z, lift, radius):
        points = []
        for a in range(-72, 73, 8 if detailed else 12):
            u = sin(radians(a)) / sin(radians(72))
            depth = (cos(radians(a)) - cos(radians(72))) / (1 - cos(radians(72)))
            points.append((width * u, back + (front - back) * depth, z + lift * (1 - depth)))
        tube(points, radius, sides=8 if detailed else 6)

    crossbar(168, 210, 91, 51, -28, 6.3)
    crossbar(174, 252, 98, -48 if detailed else -51, 19, 6.2)
    crossbar(165, 255, 112, -108 if detailed else -101, 37, 5.8)
    crossbar(150, 227, 120, -152, 46, 6.3)
    if detailed:
        chin_cup(face,band)
        brow_guard(face,band,tube)
    else:
        oval('White', (0, 157, -139), (77, 37, 39), 5, 12)
        for side in (-1, 1):
            oval('Ink', (side * 17, 193, -140), (9, 3, 4), 4, 8)
    # Rubber pad at the nape, contoured to the back edge of the shell.
    rear = [i for i in range(-60, 61, 12)]
    band('White', [(x, -179 + .00315 * x * x, -73) for x in reversed(rear)],
         [(x * .95, -157 + .0032 * x * x, -101) for x in reversed(rear)])
    tube([(-40, -159, -96), (0, -164, -96), (40, -159, -96)], 3.5, 'Metal')

    for side in (-1, 1):
        def bilateral(points, radius, mat='Metal'):
            tube([(side * x, y, z) for x, y, z in points], radius, mat, (1, 0, 0))

        # Cage drops connect the bars under the chin, leaving the center open.
        bilateral([(164, 92, 25), (174, 105, -33), (165, 113, -64),
                   (150, 120, -106), (143, 112, -109)], 7.5)
        bilateral([(141, 154, 35), (153, 165, -40), (144, 176, -84),
                   (128, 176, -130)], 6.1)
        bilateral([(49, 243, -50), (50, 246, -99), (49, 219, -149)], 5.9)
        bilateral([(105, 205, -45), (100, 212, -90), (94, 194, -139)], 5.1)
        if not detailed:
            bilateral([(58, 178, 69), (58, 195, 61), (58, 197, 44),
                       (58, 177, 41)], 8.8, 'White')

        # Side ear port, mounting plates and strap snaps.
        def stud(x, y, z, radius, depth, mat, sides=10):
            tube([(side * x, y, z), (side * (x + depth), y, z)], radius, mat, (0, 0, 1), sides)

        if detailed:
            hinge(side,face,band,stud)
            ear_port(side,face,band)
        else:
            stud(166, -9, -51, 23, 15, 'Metal', 14)
            stud(180, -9, -51, 19, 3, 'Helmet', 14)
            stud(182, -9, -51, 13, 2, 'Ink', 14)
            stud(152, 88, 15, 15, 18, 'Metal')
            stud(169, 88, 15, 7, 3, 'White')
            stud(171, 88, 15, 3.3, 2, 'Ink', 6)

        # Two flat straps from the side snaps to the hard chin cup.
        lines = (
            [(169, 56, -63), (154, 99, -81), (130, 124, -101), (55, 162, -136)],
            [(159, -75, -78), (170, -22, -106), (157, 42, -133),
             (115, 110, -155), (48, 163, -157)],
        )
        if detailed:
            lines = (
                [(169, 56, -63), (154, 99, -82), (130,120,-94), (94,134,-109), (62,144,-122)],
                [(159, -75, -78), (170, -22, -106), (157, 42, -133),
                 (122, 96, -143), (85,121,-145), (51,149,-148)],
            )
        for line in lines:
            if detailed:
                strap(side,line,band,face)
            else:
                a, b = [], []
                for x, y, z in line:
                    a.append((side * x, y, z + side * 7))
                    b.append((side * x, y, z - side * 7))
                band('White', b, a)
            x, y, z = line[0]
            stud(x - 7, y, z, 10, 14, 'White')
            stud(x + 6, y, z, 5, 3, 'Metal', 8)

        # Vent graphics conform to individual shell facets. They remain dark
        # even on mobile renderers with no ambient occlusion or shadow maps.
        for level, a, b in (() if detailed else vents):
            def vent_point(u, v):
                top = shell[level][side * a].lerp(shell[level][side * b], u)
                low = shell[level + 1][side * a].lerp(shell[level + 1][side * b], u)
                p = top.lerp(low, v)
                return p + p.normalized() * 1.6
            opening = [vent_point(u, v) for u, v in
                       ((.17, .1), (.52, .1), (.73, .78), (.67, .93), (.43, .93), (.13, .23))]
            face('Ink', *(opening if side > 0 else reversed(opening)), smooth=False)

    for material, (verts, _, polygons, shading) in layers.items():
        name = 'Helmet · ' + material
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], polygons)
        mesh.materials.append(bpy.data.materials[material])
        mesh.polygons.foreach_set('use_smooth', shading)
        mesh.update()
        bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
