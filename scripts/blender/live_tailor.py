"""Close camera uniform and anatomy, in the same bind pose as the wide kit.
Units are yards. Sculpt around the existing shoulder, hip and knee pivots.
"""
from math import cos, sin, pi, exp, sqrt
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def clamp(a):
    return max(0.,min(a,1.))


def bell(a):
    return exp(-a*a)


def refine(rows, density):
    result=[]
    indices=[]
    for index,(a,b) in enumerate(zip(rows,rows[1:])):
        count=max(1,round((b[2]-a[2])/density))
        for j in range(count):
            result.append(tuple(x+(y-x)*j/count for x,y in zip(a,b)))
            indices.append(index)
    return result+[rows[-1]],indices


def shirt_folds(jersey):
    # Tension travels toward the armpits and across the tucked waist.
    for vertex in jersey.data.vertices:
        x,y,z=vertex.co
        side=clamp((abs(x)-.095)*9)
        wave=z-1.117-.26*abs(x)+.027*sin(13*x+5*y)
        h=(.0026+.0029*side)*bell(wave/.103)*(sin(141*wave)+.35*cos(244*wave+9*x))
        h+=side*.0066*bell((z-1.31)/.094)*sin(112*z-69*abs(x)+4*sin(22*x)+17*y)
        h+=.008*bell((z-1.362)/.085)*bell((abs(x)-.105)/.092)*clamp(y*10)
        h*=clamp((z-.997)*30)
        if x<0 and y>0 and z<1.099:
            h*=clamp((abs(x)-.144)/.047)
        vertex.co+=Vector((x,y,0)).normalized()*h
    jersey.data.update()


def neckline(loop,stem,mesh,rows,surface):
    # A tapered neck with separate sternomastoid cords. Neck-prefixed parts
    # share the head/torso blend, while the binding stays with the chest.
    neck=loop('Neck anatomy','Skin',[
        (0,-.004,1.52,.122,.106),(0,-.003,1.557,.107,.101),
        (0,-.004,1.573,.097,.093),(0,-.005,1.591,.091,.091),
        (0,-.006,1.61,.088,.089),(0,-.007,1.635,.084,.086),
        (0,-.008,1.656,.084,.087),(0,-.008,1.682,.087,.089),
        (0,-.007,1.70,.083,.087)],32)
    for v in neck.data.vertices:
        x,y,z=v.co
        cords=bell((abs(x)-(.021+.34*(z-1.555)))/.014)
        v.co.y+=.006*cords*clamp(13*y)+.003*bell(x/.02)*clamp(13*y)
    neck.data.update()
    # A cut V opening. Follow the actual chest depth around the centre.
    def edge(x):
        return 1.502+.055*(sqrt(x*x+.00004)-.0063)/.12
    def pos(x,z,rise):
        return (x,surface(rows,z,x,1,.8)+rise,z)
    steps=32
    def band(name,material,lo,hi,rise):
        vs=[]
        for i in range(steps+1):
            x=.121*(2*i/steps-1)
            for h in [lo,hi]:
                vs.append(pos(x,edge(x)+h,rise))
        mesh(name,vs,[(i,i+1,i+3,i+2) for i in range(0,2*steps,2)],material)
    band('Neckline inner edge','Ink',-.008,.004,.004)
    band('Ribbed outer piping','Trim',-.021,-.006,.0043)
    band('Double stitched edge','White',-.015,-.011,.005)
    band('Lower piping','Pants',-.024,-.020,.004)
    # Inset folds back into the collar, avoiding a floating flat triangle.
    points=[]
    for j in range(10):
        f=min(1,j/6)
        for i in range(steps+1):
            x=.121*(2*i/steps-1)
            bottom=edge(x)+.001
            z=bottom+f*(1.565-bottom)
            if j<=6:
                points.append(pos(x,z,.0032+.001*bell(x/.019)))
            else:
                # Roll over the upper edge of the shell and bury this final
                # ring inside the neck. Without it a sliver of white shows.
                w=(j-6)/3
                a=x*(1-.40*w)
                depth=surface(rows,1.565,x,1,.8)+.0032
                points.append((a,depth*(1-w)+.046*w,z+.009*w+.006*sin(pi*w)))
    mesh('Collar insert',points,[(k,k+steps+1,k+steps+2,k+1)
         for j in range(9) for k in range(j*(steps+1),j*(steps+1)+steps)],'Skin')
    # Shape the rear collar around the neck, leaving the front V unobstructed.
    for offset,radius,mat in [(0,.012,'Trim'),(.007,.004,'White')]:
        path=[]
        for i in range(29):
            a=.61-(pi+1.22)*i/28
            path.append((.119*cos(a),.110*sin(a),1.562+offset-.002*sin(a)))
        stem('Folded collar',mat,path,radius,7)


def sleeve(side,loop):
    x=.305*side
    rows=[(x,0,1.221,.087,.087),(x,0,1.226,.093,.093),
          (x,0,1.232,.094,.094),(x,0,1.25,.098,.096),
          (x,0,1.258,.098,.097),(x,0,1.267,.099,.1),
          (x,0,1.28,.1,.102),(x,0,1.318,.102,.111),
          (side*.304,0,1.361,.096,.122),(side*.294,0,1.385,.104,.132),
          (side*.288,-.002,1.416,.111,.137),(side*.28,-.004,1.452,.116,.149),
          (side*.274,-.005,1.482,.111,.143),(side*.263,-.007,1.505,.106,.137),
          (side*.25,-.009,1.524,.107,.125),(side*.231,-.009,1.538,.103,.108),
          (side*.222,-.01,1.546,.091,.085),(side*.214,-.01,1.551,.076,.066),
          (side*.193,-.011,1.555,.05,.042)]
    rows,source=refine(rows,.012)
    bands={0:'Pants',1:'Trim',2:'Trim',4:'Pants',13:'Trim',14:'Trim',15:'Pants'}
    cap=loop('Sleeve','Sleeve',rows,28,.85,panels=lambda j,_i,m:bands.get(source[j],m))
    for v in cap.data.vertices:
        a,b,z=v.co
        dx=a-x
        theta=2*pi*(v.index%28)/28
        t=z+.017*cos(3*theta+.2)+.012*sin(theta*2+side)
        h=.0054*sin(155*t+sin(3*theta))*bell((z-1.32)/.052)
        h+=.0045*sin(7*theta+16*z)*bell((z-1.31)/.045)
        # Fold along the lower flange where the pad curves over the deltoid.
        h+=.004*bell((z-1.409+.015*cos(theta))/.014)
        v.co+=Vector((dx,b,0)).normalized()*h
        v.co.z+=.008*bell((z-1.45)/.092)*sin(theta)*side
    cap.data.update()
    # Biceps, brachialis and triceps occupy different planes around the humerus.
    # Run a single skin surface under the cuff. Overlapping caps around
    # the bend left a sharp shadow seam when the hands came together.
    rows=[(x,0,1.009,.060,.057),(x,0,1.031,.067,.063),
          (x,-.003,1.05,.067,.064),(x,-.005,1.065,.068,.064),
          (x,-.008,1.083,.069,.067),(x,-.005,1.097,.068,.065),
          (x,0,1.117,.069,.069),
          (x,.002,1.14,.074,.079),(x,.003,1.165,.081,.084),
          (x,.002,1.191,.083,.084),(x,0,1.21,.084,.083),
          (x,0,1.234,.083,.081),(x,0,1.26,.081,.076)]
    arm=loop('Upper arm','Skin',refine(rows,.012)[0],28)
    for v in arm.data.vertices:
        a,b,z=v.co
        d=side*(a-x)
        flex=bell((z-1.167)/.067)
        bicep=.012*bell((d+.014-.16*(z-1.15))/.034)*clamp(b*16)
        tricep=.011*bell((d-.012)/.044)*clamp(-b*18)
        groove=.004*bell((b-.02+side*.16*(z-1.15))/.016)*clamp(d*17)
        elbow=.007*bell((z-1.084)/.025)*bell(d/.041)*clamp(-b*18)
        v.co+=Vector((a-x,b,0)).normalized()*((bicep+tricep-groove)*flex+elbow)
    arm.data.update()


def forearm(side,loop):
    x=.305*side
    rows=[(x,0,.785,.044,.042),(x,0,.827,.048,.045),
          (x,0,.866,.049,.046),(x,.001,.91,.057,.055),
          (x,.002,.965,.068,.062),(x,.003,1.001,.074,.07),
          (x,.003,1.024,.073,.07),(x,.002,1.036,.072,.07),
          (x,.001,1.04,.073,.071),(x,0,1.044,.071,.068),
          (x,-.002,1.051,.068,.066),(x,-.003,1.06,.065,.064)]
    rows,source=refine(rows,.014)
    base=loop('Sleeve cuff','Liner',rows,20,.95,panels=lambda j,_i,m: {7:'Pants',8:'Ink'}.get(source[j],m))
    for v in base.data.vertices:
        a,b,z=v.co
        t=z+.37*b+.2*(a-x)
        v.co+=Vector((a-x,b,0)).normalized()*(.002*sin(t*200)*bell((z-1.0)/.063))
    # Overlapping tape wraps, each with its own rolled upper edge.
    for i in range(4):
        z=.787+.016*i
        a=.05+i*.001
        wrap=loop('Tape','White',[(x,0,z,a,.047+i*.001),(x,0,z+.003,a+.002,.049+i*.001),
            (x,0,z+.017,a+.003,.05+i*.001),(x,0,z+.02,a+.001,.048+i*.001)],18,bands={0:'Sock'})
        for v in wrap.data.vertices:
            v.co.z+=v.co.y*(.063 if i%2 else -.042)


def legs(side,loop):
    x=side*.145
    rows=[(x,0,.45,.074,.073),(x,.004,.46,.082,.085),(x,.007,.478,.085,.094),
          (x,.01,.494,.086,.102),(x,.014,.516,.089,.109),(x,.016,.543,.091,.109),
          (x,.012,.565,.092,.107),(x,.009,.595,.095,.109),(x,.008,.623,.101,.114),
          (x,.003,.656,.109,.123),(x,-.003,.692,.117,.129),
          (x,-.008,.742,.123,.14),(x,-.012,.787,.125,.141),
          (side*.136,-.015,.833,.12,.143),(side*.126,-.014,.87,.115,.139),
          (side*.119,-.01,.897,.111,.134),(side*.116,-.006,.937,.101,.123),
          (side*.113,0,.96,.092,.107)]
    rows,source=refine(rows,.013)
    def panel(row,col,base):
        if source[row]<1 or source[row]>=15:
            return base
        i=(col-(0 if side>0 else 16))%32
        return {31:'Stripe',0:'Stripe',1:'Trim',30:'Trim'}.get(i,base)
    trouser=loop('Padded pants','Pants',rows,32,.94,panels=panel)
    for v in trouser.data.vertices:
        a,b,z=v.co
        d=(a-x)*side
        # Broad under-fabric thigh pads and embossed knee cap, with garment
        # tension following the quadriceps instead of a stack of round tubes.
        pad=exp(-((d-.021)/.081)**6-((z-.736)/.089)**8)*clamp(14*b)
        knee=exp(-(d/.068)**4-((z-.521)/.054)**4)*clamp(15*b)
        h=(.020+.0038*sin(148*z))*pad+.014*knee
        h+=.007*bell((d+.05)/.045)*bell((z-.629)/.06)*clamp(18*b)
        h+=.0048*sin(168*z-47*d+22*b)*bell((z-.591)/.043)
        h+=.0046*sin(131*z+48*d-15*b)*bell((z-.865)/.058)
        h+=.0035*sin(207*z+31*d)*bell((z-.47)/.025)
        v.co+=Vector((a-x,b,0)).normalized()*h
    trouser.data.update()


def socks(side,loop):
    x=side*.145
    rows=[(x,0,.089,.049,.052),(x,-.004,.146,.055,.056),
          (x,-.009,.196,.05,.053),(x,-.009,.237,.051,.056),
          (x,-.015,.286,.064,.069),(x,-.017,.335,.074,.082),
          (x,-.018,.357,.077,.086),(x,-.017,.382,.079,.087),
          (x,-.014,.394,.079,.087),(x,-.009,.424,.074,.079),(x,-.005,.461,.07,.073),
          (x,0,.488,.075,.078),(x,.006,.517,.08,.079)]
    rows,source=refine(rows,.013)
    sock=loop('Sock','Sock',rows,20,panels=lambda j,_i,m:{5:'Trim',7:'Trim',10:'Liner',11:'Liner'}.get(source[j],m))
    for v in sock.data.vertices:
        a,b,z=v.co
        h=.0039*sin(189*z+23*a+34*b)*bell((z-.177)/.058)
        v.co+=Vector((a-x,b,0)).normalized()*h


def bake_cavity(data):
    """Store local contact occlusion in a single normalized vertex channel.
    A deterministic cosine-weighted hemisphere keeps nearby piping and folds legible.
    """
    data.update()
    data.calc_loop_triangles()
    tree=BVHTree.FromPolygons([v.co for v in data.vertices],
                             [t.vertices[:] for t in data.loop_triangles],all_triangles=True)
    samples=40
    dirs=[]
    for i in range(samples):
        r=sqrt((i+.5)/samples)
        dirs.append((r*cos(2.399963*i),r*sin(2.399963*i),sqrt(1-r*r)))
    colors=data.color_attributes.new(name='Cavity',type='BYTE_COLOR',domain='POINT')
    data.color_attributes.active_color=colors
    for v in data.vertices:
        n=v.normal.normalized()
        a=n.orthogonal().normalized()
        b=n.cross(a)
        origin=v.co+.00075*n
        blocked=0.
        for x,y,z in dirs:
            distance=tree.ray_cast(origin,a*x+b*y+n*z,.085)[3]
            if distance is not None:
                blocked+=(1-distance/.085)**1.35
        ao=max(.13,1-1.2*blocked/samples)
        colors.data[v.index].color=(ao,ao,ao,1)
