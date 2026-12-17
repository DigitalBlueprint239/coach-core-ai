"""Original close-range football gloves and molded cleats for the 17-joint rig.

All local offsets are in yards. The wrist and sole use the same contact
anchors as the field model so a camera change does not move the hands or feet.
"""
from math import cos, pi, sin

import bpy
from mathutils import Vector


def _surface(mesh, name, s, x, verts, faces, slots):
    """Mirror a locally right-handed shell, including winding and panel colors."""
    world = [(x+s*d, y, z) for d, y, z in verts]
    if s < 0:
        faces = [tuple(reversed(face)) for face in faces]
    palette = list(dict.fromkeys(slots))
    obj = mesh(name, world, faces, palette[0])
    for mat in palette[1:]:
        obj.data.materials.append(bpy.data.materials[mat])
    for face, mat in zip(obj.data.polygons, slots, strict=True):
        face.material_index = palette.index(mat)
    return obj


def glove(s, key, loop, stem, mesh, oval):
    """Paired tapered digits, articulated knuckle shells and stretch palm."""
    x = s*.305

    def palm(row, col, mat):
        radial = s*cos(pi*(col+.5)/8)
        if row <= 6:
            if radial < -.4:
                if row in (2,3,4) and sin(pi*(col+.5)/8)<-.1:
                    return 'Liner' if row==3 else 'Rubber'
                return 'Ink'
            if radial < 0:
                return 'Liner'
        return mat

    loop('Glove shell '+key, 'Glove', [
        (x+s*.002,.005,.682,.019,.044), (x+s*.001,.005,.692,.026,.056),
        (x,.003,.708,.032,.063), (x-s*.002,.001,.724,.035,.061),
        (x-s*.003,.002,.738,.035,.057), (x-s*.003,.001,.753,.034,.054),
        (x-s*.002,.001,.767,.033,.049), (x,0,.78,.036,.047),
        (x,0,.792,.042,.049), (x,0,.798,.046,.047)
    ], 16, .76, bands={6:'Trim',7:'Ink',8:'Liner'}, panels=palm)

    def digit(name, rows):
        # The glove grip is the inner half of the same skin. Changes in
        # radius at the two finger creases keep joints visible under curl.
        n = 12
        centers = [Vector(p[:3]) for p in rows]
        verts, faces, slots = [centers[0]], [], []
        for j in range(1, len(rows)):
            tangent = (centers[min(j+1,len(rows)-1)]-centers[j-1]).normalized()
            back = Vector((0,1,0)).cross(tangent).normalized()
            side = tangent.cross(back)
            w, h = rows[j][3:]
            start = len(verts)
            for k in range(n):
                t = 2*pi*k/n
                verts.append(centers[j]+back*(cos(t)*w)+side*(sin(t)*h))
                a,b = start+k, start+(k+1)%n
                faces.append((0,b,a) if j==1 else (a-n,b-n,b,a))
                if 4 <= k <= 7:
                    mat = 'Rubber' if j in (4,7) else 'Ink'
                elif k in (3,8):
                    mat = 'Liner'
                elif j in (6,7) and k in (0,11):
                    mat = 'Trim'
                else:
                    mat = 'Glove'
                slots.append(mat)
        faces.append(tuple(range(len(verts)-n, len(verts))))
        slots.append('Glove')
        shell = _surface(mesh, name+' '+key, s,x,verts,faces,slots)
        # Keep duplicate vertices at material and UV seams on the same digit.
        finger = int(name[-1]) if name.startswith('Finger ') else 5
        shell['digit'] = finger + (5 if key == 'R' else 0)

    # From radial (index) to ulnar (little) side. Each finger follows a
    # different path toward the palm. The roots sit under the knuckle pads.
    for i,(y,base,tip,size,spread,curl) in enumerate((
        (.046,.695,.616,1.,.011,.027), (.017,.692,.608,1.03,.003,.031),
        (-.012,.696,.619,.97,-.007,.035), (-.038,.703,.641,.84,-.016,.038)
    )):
        # Finger prefix attaches these vertices to the existing curl joint.
        digit('Finger '+str(i+1), [
            (curl*d, y+spread*max(0,1-u), tip+(base-tip)*u, size*w, size*h)
            for u,d,w,h in (
                (0,-1,0,0), (.018,-.90,.006,.006), (.066,-.761,.010,.010),
                (.136,-.581,.0124,.0117), (.215,-.423,.0122,.0112),
                (.31,-.26,.0138,.0125), (.426,-.125,.0132,.0121),
                (.494,-.066,.0129,.0119), (.57,.009,.0154,.0136),
                (.70,.113,.0151,.0132), (.85,.20,.0157,.0137),
                (1,.24,.0169,.0146), (1.22,.15,.014,.013)
            )
        ])
        ridge = .030-.008*abs(y/.046)**2
        loop('Dorsal pad '+key, 'Glove', [
            (x+s*(ridge-.008),y,base,.004,.007),
            (x+s*(ridge-.001),y,.709,.006,.0117*size),
            (x+s*ridge,y,.717,.006,.012*size),
            (x+s*ridge,y,.720,.0055,.0116*size),
            (x+s*ridge,y*.97,.723,.006,.0112*size),
            (x+s*(ridge-.001),y*.86,.749,.005,.010*size),
            (x+s*(ridge-.005),y*.72,.761,.003,.005)
        ], 8, .70, bands={1:'Trim',2:'Liner',3:'Trim'})

    # A divergent thumb with a rounded thenar mound. Keep this on the palm
    # joint, so the thumb stays opposed as the other fingers close.
    digit('Opposed thumb', [
        (-.069,.083,.661,0,0), (-.069,.085,.663,.006,.006),
        (-.069,.088,.667,.011,.011), (-.067,.090,.673,.0143,.014),
        (-.064,.091,.682,.0148,.0142), (-.060,.09,.692,.0165,.015),
        (-.055,.087,.701,.016,.0153), (-.050,.081,.709,.017,.016),
        (-.044,.071,.719,.019,.020), (-.036,.055,.729,.023,.025),
        (-.028,.038,.740,.025,.028), (-.020,.026,.754,.022,.022),
        (-.011,.017,.766,.015,.014)
    ])
    # Wrapped fastener with a stepped folded tab over the wrist tape.
    loop('Glove closure '+key, 'Ink', [
        (x,0,.779,.035,.047), (x,0,.784,.043,.050),
        (x,0,.79,.053,.053), (x,0,.801,.055,.054),
        (x,0,.805,.054,.053), (x,0,.808,.051,.050)
    ], 16, .89, bands={1:'Glove',3:'Liner'})
    loop('Wrist tab '+key, 'Liner', [
        (x+s*.045,-.001,.784,.003,.016),
        (x+s*.050,0,.790,.006,.023),
        (x+s*.052,.001,.797,.006,.025),
        (x+s*.051,.001,.802,.005,.022)
    ], 8, .73, bands={0:'Glove',2:'Accent'})
    # Inclined flat-lock seams pull into the wrist fastener.
    for side in (-1,1):
        stem('Glove seam '+key,'Liner',[
            (x+s*.011,side*.045,.744), (x+s*.024,side*.039,.752),
            (x+s*.029,side*.025,.765), (x+s*.035,side*.012,.780),
            (x+s*.043,side*.009,.786)
        ],.0016,5)


def cleat(s, key, loop, stem, mesh, oval):
    """Section loft with a curved last, facings, laces and ground-aligned studs."""
    x = s*.145
    # Heel to toe. Offset the last toward the arch and the big toe. Keep a
    # flatter outside edge and lift the inside seam around the midfoot.
    # Each station is (y, center, inner width, outer width, sole, crown).
    stations = [
        (-.099, .000,.021,.021,.026,.069),
        (-.093, .000,.039,.039,.020,.097),
        (-.079, .000,.054,.055,.017,.128),
        (-.053, .001,.062,.063,.015,.149),
        (-.010, .002,.066,.065,.015,.156),
        ( .028, .004,.058,.064,.019,.153),
        ( .052, .005,.056,.064,.021,.147),
        ( .071, .005,.063,.069,.020,.139),
        ( .092, .004,.069,.073,.017,.131),
        ( .113, .000,.076,.078,.015,.121),
        ( .134,-.002,.078,.079,.015,.110),
        ( .155,-.003,.078,.079,.015,.100),
        ( .176,-.005,.076,.078,.016,.089),
        ( .193,-.006,.071,.072,.019,.081),
        ( .213,-.009,.062,.063,.026,.073),
        ( .226,-.011,.045,.047,.031,.063),
        ( .232,-.012,.022,.024,.038,.054)
    ]
    # Half-section from the flat plate to the tongue. Keep the sole edge
    # crisp while the upper rounds over the instep.
    outline = [(0,0), (.80,0), (.96,.003), (1,.009), (1,.016),
               (.97,.020), (.958,.026), (.90,.53), (.69,.78), (.46,.92), (.23,.987), (0,1)]
    profile = outline+[(-d,h) for d,h in reversed(outline[1:-1])]
    n = len(profile)
    rings=[]
    for y,c,inside,outside,sole,crown in stations:
        ring=[]
        for d,h in profile:
            height = (h if h>.05 else h*min(1,(crown-sole)/.056))
            z = sole+(height*(crown-sole) if h>.05 else height)
            ring.append((c+d*(inside if d<0 else outside),y,z))
        rings.append(ring)

    verts=[v for ring in rings for v in ring]
    # Increasing D, then Z, faces -Y. The rear cap uses that winding.
    faces=[tuple(range(n)), tuple(reversed(range(len(verts)-n,len(verts))))]
    slots=['Rubber','Ink']
    for i in range(len(stations)-1):
        for j in range(n):
            a,b=i*n+j,i*n+(j+1)%n
            faces.append((a,a+n,b+n,b))
            band=min(j,n-j-1)
            if band<3:
                mat='Rubber'
            elif band==3:
                mat='Trim' if 1<=i<=13 else 'Rubber'
            elif band==4:
                mat='Liner'
            elif band>=9 and 5<=i<=12:
                mat='Liner'
            elif band==8 and 5<=i<=12:
                mat='Rubber'
            elif i in (0,1,14,15):
                mat='Rubber'
            else:
                mat='Ink'
            slots.append(mat)
    obj=_surface(mesh,'Cleat '+key,s,x,verts,faces,slots)
    obj.data.polygons[0].use_smooth=obj.data.polygons[1].use_smooth=False

    loop('Ankle collar '+key,'Ink',[
        (x,-.003,.113,.060,.076),(x,-.007,.137,.065,.078),
        (x,-.006,.153,.063,.071),(x,-.005,.161,.061,.068),
        (x,-.005,.166,.058,.065),(x,-.005,.169,.054,.061)
    ],16,.83,bands={2:'Liner',3:'Trim',4:'Rubber'})
    # Pairs of flat-ended studs. The outside tips stay inside the planted
    # sole envelope sampled by footContacts.test.ts.
    for y,span in ((-.052,.040),(.005,.043),(.087,.045),(.132,.050),(.18,.044)):
        for side in (-1,1):
            cx=x+s*(side*span-(.004 if y>.09 else 0))
            loop('Stud '+key,'Metal',[
                (cx,y,0,.009,.011),(cx,y,.005,.011,.013),(cx,y,.026,.016,.017)
            ],6,.74,bands={1:'Rubber'})

    def facing(i,side):
        px,y,z=rings[i][side*9]
        return Vector((x+s*px,y,z))

    holes = {}
    for side in (-1,1):
        for i in range(7,13):
            p=facing(i,side)
            along=(facing(i+1,side)-facing(i-1,side)).normalized()
            across=(Vector(rings[i][10*side])-Vector(rings[i][8*side]))
            across.x*=s
            normal=along.cross(across).normalized()*s*side
            across=normal.cross(along)
            verts=[]
            for radius,lift in ((.0068,0),(.0053,.0024),(.0035,.0024)):
                for k in range(6):
                    a=k*pi/3
                    verts.append(p+normal*lift+radius*(along*cos(a)+across*sin(a)))
            faces=[(j*6+k,j*6+(k+1)%6,j*6+(k+1)%6+6,j*6+k+6)
                   for j in range(2) for k in range(6)]
            mesh('Lace eyelet '+key,verts,faces,'Metal')
            holes[i,side]=p-normal*.0015
    # Each strand sits on the crown of the tongue. Offset alternating
    # crossings in height so the over/under weave reads in a low camera.
    for i in range(7,12):
        for side in (-1,1):
            p,q=holes[i,side],holes[i+1,-side]
            points=[p]
            lift=.011 if side==(-1)**i else .005
            for f in (.25,.5,.75):
                mid=[a+(b-a)*f for a,b in zip(p,q)]
                mid[2]+=4*f*(1-f)*(.08*(stations[i][5]-stations[i][4])+lift)
                points.append(tuple(mid))
            points.append(q)
            stem('Cross lace '+key,'White',points,.0028,5)
    # Raised counter edging from the heel into the vamp, on both sides.
    for side in (-1,1):
        points=[]
        # Interpolate on the upper between adjacent vertices. Set the ends
        # into the quarter so neither tip of the piping is left hanging.
        for i,j in [(2,8),(3,7.53),(4,6.7),(5,6.30),(6,6.2),
                    (7,6.15),(8,6.25),(9,6.58),(10,7.18),(11,8.22)]:
            low=int(j)
            px,y,z=Vector(rings[i][side*low]).lerp(Vector(rings[i][side*(low+1)]),j-low)
            offset=-.002 if i in (2,11) else .0008
            points.append((x+s*(px+side*offset),y,z))
        stem('Counter seam '+key,'White',points,.0017,4)
