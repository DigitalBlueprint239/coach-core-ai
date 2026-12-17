"""Original Coach Core football kit. Run headless in Blender 4.5 from the repo root.
Rest axes are +X lateral, +Y forward, +Z up. One design unit = one field yard.
The 17-bone hierarchy, bind axes and material slots are shared with the Three renderer.
"""
from pathlib import Path
import sys, math, bpy
from math import pi, sin, cos
from mathutils import Vector

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
from helmet import helmet
from player_rig import archive_checks, archive_print, skin, verify_glb
out = here.parents[1] / 'src/features/playbook2/v4/scene'
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
detailed = '--detail' in args
if detailed:
    args.remove('--detail')
    import live_tailor as close
    from extremities import glove, cleat
archive = Path(args[0]).resolve() if args else None
bpy.ops.wm.read_factory_settings(use_empty=True)

colors = dict(Helmet='1559BE', Stripe='F6FAFF', Metal='596579', Visor='17273E',
    Ink='111C2E', White='F5FAFF', Jersey='EDF3FA', Sleeve='EDF3FA', Trim='1955BB', Pants='132E69',
    Sock='F9FAFC', Glove='246BE4', Liner='243550', Skin='734634', Rubber='212939', Accent='FFC44A')
if detailed:
    colors.update(Helmet='103F91',Trim='1648A1',Pants='112D62',Glove='1347A0',Liner='152544')
def rgb(hexval):
    return [pow(int(hexval[i:i+2],16)/255,2.2) for i in [0,2,4]]+[1.]
for name, val in colors.items():
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = rgb(val)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = rgb(val)
    bsdf.inputs['Roughness'].default_value = {'Helmet':.24,'Visor':.12,'Metal':.33}.get(name,.64)
    bsdf.inputs['Metallic'].default_value = {'Helmet':.27,'Visor':.4,'Metal':.55}.get(name,0)

parts = []
def finish(o, mat):
    o.data.materials.append(bpy.data.materials[mat])
    for p in o.data.polygons: p.use_smooth=True
    parts.append((o, joint))
    return o
def mesh(name, verts, faces, mat):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    o=bpy.data.objects.new(name,data)
    bpy.context.scene.collection.objects.link(o)
    return finish(o,mat)
def oval(name, mat, loc, scale, seg=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=7, location=loc)
    o=bpy.context.object
    o.name=name
    o.scale=scale
    return finish(o,mat)
def loop(name,mat,rows,segments=14,box=1.0,bands=None,panels=None):
    # Closed, tapered superellipse sections with outward winding.
    def f(x): return math.copysign(abs(x)**box,x)
    verts=[(x+w*f(cos(2*pi*i/segments)), y+d*f(sin(2*pi*i/segments)), z)
            for x,y,z,w,d in rows for i in range(segments)]
    faces=[]
    for j in range(len(rows)-1):
        for i in range(segments):
            a=j*segments+i
            b=j*segments+(i+1)%segments
            faces.append((a,b,b+segments,a+segments))
    faces += [tuple(reversed(range(segments))), tuple(range(len(verts)-segments,len(verts)))]
    o=mesh(name,verts,faces,mat)
    slots={mat:0}
    for p in o.data.polygons:
        if p.index >= len(faces)-2:
            p.use_smooth=False
            continue
        row, column = divmod(p.index,segments)
        cloth = (bands or {}).get(row,mat)
        if panels:
            cloth=panels(row, column, cloth)
        if cloth not in slots:
            slots[cloth]=len(slots)
            o.data.materials.append(bpy.data.materials[cloth])
        p.material_index=slots[cloth]
    return o
def stem(name,mat,points,r,n=6):
    verts=[]
    for i,loc in enumerate(points):
        d=(Vector(points[min(len(points)-1,i+1)])-Vector(points[max(0,i-1)])).normalized()
        a=d.cross(Vector((0,0,1)) if abs(d.z)<.95 else Vector((0,1,0))).normalized()
        b=d.cross(a)
        verts += [tuple(Vector(loc)+r*(a*cos(2*pi*k/n)+b*sin(2*pi*k/n))) for k in range(n)]
    faces=[]
    for j in range(len(points)-1):
        for k in range(n):
            a=j*n+k
            b=j*n+(k+1)%n
            faces.append((a,b,b+n,a+n))
    return mesh(name,verts,faces,mat)
def surface(rows,z,x,side=1,box=1.0):
    """Depth at a shirt or upper section, sampled for flush seams and artwork."""
    for low, high in zip(rows,rows[1:]):
        if low[2] <= z <= high[2]:
            t = (z-low[2])/(high[2]-low[2])
            cx,cy,_,w,d = [a+(b-a)*t for a,b in zip(low,high)]
            return cy + side*d*max(0,1-(abs(x-cx)/w)**(2/box))**(box/2)
    raise ValueError((z,x,side))


def applique(name,rows,top,base,mat,side=1,box=.8):
    """Draped, two-edge strip on the front or back of the jersey."""
    verts=[]
    for t,b in zip(top,base):
        for x,z in (t,b):
            verts.append((x,surface(rows,z,x,side,box)+side*.0044,z))
    faces=[]
    for i in range(0,len(verts)-2,2):
        q=(i,i+2,i+3,i+1)
        faces.append(q if side>0 else tuple(reversed(q)))
    mesh(name,verts,faces,mat)


joint='Pelvis'
loop('Girdle','Pants',[
    (0,-.011,.814,.122,.101),(0,-.014,.845,.187,.132),(0,-.015,.887,.218,.149),
    (0,-.008,.939,.222,.149),(0,0,.969,.212,.132),(0,0,1.008,.177,.12)
],24,.84)
loop('Belt','Ink',[(0,0,.949,.221,.155),(0,0,.958,.223,.154),
                   (0,0,.978,.214,.15),(0,0,.987,.21,.147)],24,.80,bands={0:'Pants',2:'Pants'})
loop('Clasp','Metal',[(0,.155,.95,.034,.006),(0,.155,.982,.034,.006)],10,.46)
for s in (-1,1):
    loop('Belt loop','Pants',[(s*.113,.141,.947,.015,.008),(s*.11,.137,.993,.014,.009)],8,.6)
    loop('Belt loop','Pants',[(s*.101,-.145,.945,.017,.008),(s*.099,-.138,.996,.016,.009)],8,.56)
    for k in [0,1]:
        oval('Belt eyelet','Metal',(s*(.052+k*.022),.153-k*.002,.968),(.006,.004,.005),8)
loop('Belt tab','Trim',[(0,-.155,.952,.045,.005),(0,-.151,.983,.044,.005)],10,.46)
loop('Belt inlay','Accent',[(0,-.161,.961,.022,.003),(0,-.159,.974,.021,.003)],10,.46)

joint='Torso'
shirt=[
    (0,0,.963,.188,.119),(0,0,.99,.195,.136),(0,0,1.006,.204,.142),
    (0,0,1.034,.196,.133),(0,-.003,1.06,.19,.128),(0,.002,1.079,.198,.135),
    (0,.002,1.109,.192,.131),(0,.002,1.157,.203,.14),(0,.012,1.215,.214,.147),
    (0,.012,1.263,.227,.156),(0,.009,1.285,.231,.166),(0,.01,1.354,.247,.177),
    (0,.012,1.4,.268,.18),(0,.004,1.463,.28,.168),(0,-.002,1.508,.261,.149),
    (0,-.003,1.546,.207,.119),(0,0,1.567,.116,.102)
]
def piping(row,col,base):
    # Recessed side gusset with a narrow, uninterrupted contrast stripe.
    row = source_row[row]
    panel=(col+1)%20
    if 1<=row<=10 and panel in (0,1): return 'Trim'
    if 1<=row<=8 and panel in (2,19): return 'Pants'
    return base
# Gather the fabric along the flanks where it pulls against the belt and pads.
# Keep the print and the overlapping belt and locker patch registered.
sections, source_row = [], []
for j,(a,b) in enumerate(zip(shirt,shirt[1:])):
    steps = max(1,round((b[2]-a[2])/(.009 if detailed else .012))) if j in range(1,14 if detailed else 11) else 1
    for k in range(steps):
        sections.append(tuple(u+(v-u)*k/steps for u,v in zip(a,b)))
        source_row.append(j)
jersey = loop('Tailored jersey','Jersey',sections+[shirt[-1]],40,.8,panels=piping)
for vertex in jersey.data.vertices:
    x,y,z = vertex.co
    depth = min(1,max(0,(z-1)/.04),max(0,(1.34-z)/.17))
    pull = min(1,max(0,(abs(x)-.085)/.07))
    if x<0 and y>0 and z<1.1:
        pull *= max(0,min(1,(-x-.145)/.035))
    phase = 119*z + 22*abs(x) + 7*sin(9*x+6*z) + 3*sin(8*y)
    crease = (.0085*sin(phase)+.0045*cos(68*z-21*x+9*y))*depth*pull
    vertex.co += Vector((x,y,0)).normalized()*crease
jersey.data.update()
if detailed:
    close.shirt_folds(jersey)
for side in (-1,1):
    for face in (-1,1):
        # Raised edge of the yoke, following the panel perimeter.
        path=[]
        for k in range(15):
            t=k/14
            x=side*(.103+.103*t)
            z=1.534-.117*t**1.7
            path.append((x,surface(shirt,z,x,face,.8)+face*.0007,z))
        stem('Yoke welting','Jersey',path,.0023,5)
if detailed:
    close.neckline(loop,stem,mesh,shirt,surface)
else:
    loop('Neck guard','Liner',[(0,0,1.511,.097,.103),(0,0,1.54,.113,.104),
                               (0,0,1.598,.094,.092),(0,0,1.651,.096,.094),(0,0,1.695,.097,.082)],16)
    loop('Collar','Trim',[(0,0,1.541,.136,.126),(0,0,1.558,.136,.117),
                         (0,0,1.566,.115,.109),(0,0,1.572,.105,.103)],20,.84,bands={2:'Pants'})
for face in (-1,1):
    cheek=[-.112,-.081,-.047,0,.047,.081,.112]
    if face>0 and not detailed:
        high=[(x,1.487+abs(x)*.62) for x in cheek]
        applique('Collar seam',shirt,high,[(x,z-.016) for x,z in high],'Trim',face)
    # The renderer prints the role and number in the jersey's bind coordinates.
    # Leave the artwork area clear so the same skin supports both uniforms.
    if face<0:
        high=[(x,1.525+abs(x)*.12) for x in cheek]
        applique('Back neck taping',shirt,high,[(x,z-.012) for x,z in high],'Trim',face)
    else:
        applique('Locker patch',shirt,[(-.142,1.089),(-.103,1.089),(-.07,1.089)],
                 [(-.142,1.056),(-.103,1.056),(-.07,1.056)],'Ink')
        applique('Patch stripe',shirt,[(-.132,1.083),(-.085,1.083)],
                 [(-.132,1.074),(-.085,1.074)],'Accent')
for s in (-1,1):
    key='L' if s<0 else 'R'
    x=s*.305
    # Continuous shoulder caps and sleeves distribute the blend between pad and upper arm.
    # The top belongs to the chest. Only the lower cloth follows the full arm swing.
    joint='Arm'+key
    if detailed:
        close.sleeve(s,loop)
        joint='Forearm'+key
        close.forearm(s,loop)
        joint='Wrist'+key
        glove(s,key,loop,stem,mesh,oval)
        joint='Thigh'+key
        close.legs(s,loop)
        joint='Shin'+key
        close.socks(s,loop)
        joint='Boot'+key
        cleat(s,key,loop,stem,mesh,oval)
        continue
    loop('Sleeve','Sleeve',[
        (x,0,1.21,.092,.089),(x,0,1.216,.098,.094),(x,0,1.24,.103,.1),
        (x,0,1.253,.102,.101),(x,0,1.265,.106,.104),(x,0,1.297,.109,.119),
        (x,0,1.35,.107,.123),(s*.294,0,1.379,.11,.135),
        (s*.289,-.002,1.414,.116,.143),(s*.28,-.003,1.452,.123,.153),
        (s*.272,-.004,1.487,.119,.145),(s*.263,-.008,1.511,.108,.131),
        (s*.246,-.008,1.524,.103,.117),(s*.234,-.009,1.54,.091,.09),
        (s*.209,-.011,1.551,.065,.057),(s*.196,-.01,1.554,.038,.028)
    ],20,.87,bands={0:'Pants',1:'Trim',3:'Pants',11:'Trim',12:'Pants'})
    loop('Upper arm','Skin',[(x,-.003,1.061,.06,.055),(x,-.003,1.088,.064,.061),
        (x,0,1.117,.065,.067),(x,.006,1.158,.077,.083),(x,.006,1.198,.083,.084),
        (x,0,1.234,.08,.079),(x,0,1.28,.083,.082)],16)
    joint='Forearm'+key
    loop('Compression sleeve','Liner',[(x,0,.786,.046,.043),(x,0,.828,.047,.043),
        (x,0,.866,.051,.047),(x,.001,.938,.067,.063),(x,.002,.997,.075,.072),
        (x,.001,1.029,.073,.07),(x,0,1.046,.07,.068),(x,-.003,1.066,.073,.073),
        (x,-.004,1.086,.073,.074),(x,-.003,1.106,.073,.07),(x,0,1.119,.071,.075),
        (x,.001,1.132,.073,.077)],16,bands={1:'White',5:'Trim',6:'Ink',7:'Ink',8:'Ink',9:'Ink',10:'Trim'})
    # A stable, compact protector sits behind the elbow hinge.
    oval('Elbow shield','Ink',(x,-.005,1.086),(.074,.075,.073))
    loop('Tape','White',[(x,0,.787,.05,.048),(x,0,.8,.053,.051),
        (x,0,.826,.053,.049),(x,0,.831,.052,.048),(x,0,.848,.054,.051)],14,bands={2:'Sock'})
    joint='Wrist'+key
    # The palm and the back share a closed shell. The grip panel wraps the
    # inside of the hand without a second skin intersecting the fingers.
    def palm_panel(row,col,base):
        if row < 5 and s*cos(2*pi*(col+.5)/16) < -.28:
            return 'Ink'
        return base
    loop('Glove back','Glove',[
        (x+s*.003,.005,.682,.022,.043),(x+s*.003,.005,.695,.031,.058),
        (x,.004,.711,.036,.063),(x-s*.003,.003,.736,.037,.059),
        (x-s*.003,.002,.759,.035,.053),(x,0,.78,.035,.048),
        (x,0,.791,.046,.054),(x,0,.806,.047,.053)
    ],16,.76,bands={5:'Liner',6:'Ink'},panels=palm_panel)

    # Sweep cross sections perpendicular to each digit from the rounded
    # fingertip to a buried root. Split palm-side grip from the stretch back.
    # Only names starting with Finger receive knuckle curl in player_rig.
    def digit(name,rows):
        n=10
        centers=[Vector((x+s*d,y,z)) for d,y,z,w,h in rows]
        verts=[tuple(centers[0])]
        faces=[]
        for j in range(1,len(rows)):
            tangent=(centers[min(j+1,len(rows)-1)]-centers[j-1]).normalized()
            normal=Vector((0,1,0)).cross(tangent).normalized()
            across=tangent.cross(normal)
            w,h=rows[j][3:]
            start=len(verts)
            for k in range(n):
                t=2*pi*k/n
                verts.append(tuple(centers[j]+normal*(w*cos(t))+across*(h*sin(t))))
                a,b=start+k,start+(k+1)%n
                faces.append((0,b,a) if j==1 else (a-n,b-n,b,a))
        faces.append(tuple(range(len(verts)-n,len(verts))))
        obj=mesh(name,verts,faces,'Glove')
        obj.data.materials.append(bpy.data.materials['Ink'])
        obj.data.materials.append(bpy.data.materials['Liner'])
        for poly in obj.data.polygons:
            row,col=divmod(poly.index,n)
            outward=s*cos(2*pi*(col+.5)/n)
            if outward < -.32:
                poly.material_index=1
            elif abs(outward)<.1 and 2<=row<=7:
                poly.material_index=2

    # Index through little finger. Splay and flex increase towards the ulna.
    for i,(y,knuckle,tip,size,spread) in enumerate((
        (.048,.696,.626,1.,.005),(.019,.692,.617,1.03,.001),
        (-.010,.696,.628,.97,-.003),(-.038,.703,.647,.84,-.007)
    )):
        curl=.030+i*.002
        digit('Finger',[
            (d*curl, y+spread*(1-min(u,1)), tip+(knuckle-tip)*u, w*size, h*size)
            for u,d,w,h in (
                (0,-1,0,0),(.032,-.876,.007,.007),(.084,-.723,.011,.011),
                (.162,-.54,.0125,.012),(.265,-.36,.012,.0115),
                (.409,-.175,.014,.013),(.53,-.05,.013,.0125),
                (.673,.066,.0155,.013),(.818,.17,.015,.0135),
                (1,.232,.017,.015),(1.25,.217,.015,.014)
            )
        ])
        # Taper four raised pads into the back of the glove.
        ridge=.034-.008*abs(y/.047)**2
        loop('Knuckle pad','Glove',[
            (x+s*(ridge-.007),y,knuckle,.004,.005),
            (x+s*ridge,y,.712,.009,.011*size),
            (x+s*ridge,y*.95,.726,.009,.011*size),
            (x+s*(ridge-.002),y*.88,.742,.006,.009*size),
            (x+s*(ridge-.009),y*.81,.759,.003,.005)
        ],8,.81,bands={2:'Trim'})

    # Opposed thumb with a broad thenar pad, continuous web and rounded tip.
    digit('Thumb',[
        (-.071,.060,.671,0,0),(-.071,.062,.674,.008,.008),
        (-.070,.065,.679,.013,.012),(-.068,.068,.687,.016,.015),
        (-.065,.069,.696,.015,.014),(-.059,.067,.707,.018,.017),
        (-.049,.058,.718,.020,.019),(-.036,.045,.731,.025,.027),
        (-.023,.032,.746,.024,.026),(-.014,.025,.765,.015,.016)
    ])
    joint='Thigh'+key
    x=s*.145
    def thigh_panel(row, col, base):
        if row in (0,1,13,14):
            return base
        panel=(col-(0 if s>0 else 12)) % 24
        return {23:'Trim',0:'Trim',1 if s>0 else 22:'Stripe',22 if s>0 else 1:'Ink'}.get(panel,base)
    # Anatomical taper, a raised knee guard built into the fabric, offset quad
    # and hamstring volume, and continuous sewn bands rather than floating rods.
    loop('Padded pants','Pants',[(x,-.001,.459,.076,.077),(x,.003,.469,.083,.088),
        (x,.008,.49,.089,.095),(x,.013,.518,.094,.106),(x,.016,.549,.099,.111),
        (x,.014,.586,.102,.113),(x,.009,.62,.105,.114),(x,.004,.654,.114,.123),
        (x,0,.694,.119,.131),(x,-.005,.748,.123,.14),(x,-.012,.79,.124,.146),
        (s*.137,-.015,.833,.119,.144),(s*.126,-.014,.871,.114,.139),
        (s*.119,-.01,.897,.111,.134),(s*.116,-.006,.937,.101,.123),
        (s*.113,0,.96,.092,.107)],24,.94,bands={0:'Trim'},panels=thigh_panel)
    joint='Shin'+key
    loop('Sock','Sock',[(x,0,.089,.049,.052),(x,-.004,.146,.055,.056),
        (x,-.009,.196,.053,.056),(x,-.01,.237,.056,.059),
        (x,-.015,.286,.064,.069),(x,-.017,.335,.074,.082),
        (x,-.018,.357,.077,.086),(x,-.017,.382,.079,.087),
        (x,-.014,.394,.079,.087),(x,-.009,.424,.074,.079),(x,-.005,.461,.07,.073),
        (x,0,.488,.075,.078),(x,.006,.517,.08,.079)],16,bands={5:'Trim',7:'Trim',10:'Liner',11:'Liner'})
    joint='Boot'+key
    upper=[(x,.062,.027,.077,.162),(x,.063,.043,.08,.167),
        (x,.064,.069,.08,.166),(x,.062,.085,.077,.161),(x,.049,.098,.073,.145),
        (x,.025,.114,.069,.125),(x,.004,.143,.064,.094),(x,-.005,.163,.062,.075),
        (x,-.006,.174,.062,.069),(x,-.007,.18,.06,.066)]
    loop('Cleat','Ink',upper,18,.76,bands={7:'Trim',8:'Liner'})
    loop('Sole','Rubber',[(x,.065,.014,.076,.163),(x,.064,.021,.082,.169),
                          (x,.064,.033,.083,.17),(x,.064,.044,.081,.169)],18,.78,bands={2:'Trim'})
    for sy in [-.052,.009,.107,.183]:
        for dx in [-.043,.043]:
            loop('Stud','Metal',[(x+dx,sy,0,.009,.011),(x+dx,sy,.005,.012,.013),
                                  (x+dx,sy,.02,.014,.015)],6)
    for i in range(5):
        y=.084+i*.021
        lace=[]
        for dx in [-.038,-.018,0,.018,.038]:
            y0=y+dx*.19*(-1)**i
            lo,hi=.07,.18
            for _ in range(14):
                z=(lo+hi)/2
                if surface(upper,z,x+dx,box=.76)>y0: lo=z
                else: hi=z
            lace.append((x+dx,y0,lo+.003))
        stem('Lace','White',lace,.0037,6)
    for side in (-1,1):
        stem('Cleat trim','Trim',[(x+side*.061,-.049,.118),(x+side*.078,.013,.056),
                                 (x+side*.078,.081,.074),(x+side*.065,.151,.086)],.006,6)
        for k in [0,1,2]:
            offset=.015*k
            stem('Cleat ribs','White',[(x+side*.082,.045+offset,.048),
                                        (x+side*.082,.024+offset,.068),
                                        (x+side*.076,.008+offset,.088)],.0035,5)


joint='Head'
before=set(bpy.data.objects)
helmet(detailed=detailed)
for o in sorted(set(bpy.data.objects)-before, key=lambda part: part.name):
    assert o.type=='MESH' and o.parent is None, o
    parts.append((o, joint))
rig, player = skin(parts)
# One bind-space fabric unit per yard. Split along dominant planes rather than
# projecting through the sides of the sleeves, gloves or shoulder caps.
geometry = player.data
uv = geometry.uv_layers.new(name='Fabric yards')
for polygon in geometry.polygons:
    axis = max(range(3),key=lambda i:abs(polygon.normal[i]))
    for corner in polygon.loop_indices:
        x,y,z = geometry.vertices[geometry.loops[corner].vertex_index].co
        uv.data[corner].uv = ((y if axis==0 else x)+.5, y if axis==2 else z)
if detailed:
    close.bake_cavity(geometry)
bpy.ops.object.select_all(action='DESELECT')
filename='athlete-detail.glb' if detailed else 'athlete.glb'
scratch = here / '__pycache__' / filename
scratch.parent.mkdir(exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(scratch),export_format='GLB',export_yup=True,export_texcoords=True,
                          export_normals=True,export_animations=False,export_cameras=False,export_lights=False,
                          export_vertex_color='ACTIVE' if detailed else 'MATERIAL',
                          export_attributes=detailed,
                          export_skins=True, export_all_influences=False, export_influence_nb=4)
verify_glb(scratch, {k for k in colors if bpy.data.materials[k].users},detailed=detailed)
scratch.replace(out / filename)
if archive:
    archive_print(player, here / 'qb-print.png')
    archive_checks(rig)
    archive.parent.mkdir(exist_ok=True,parents=True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(archive),compress=True)
