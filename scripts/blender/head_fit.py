"""Close-camera football head and fitted equipment in helmet-local units.
The face is entirely original. All layers join the head joint on export.
"""
from math import cos, exp, pi, sin, sqrt
from mathutils import Vector


def face_and_liner(face, band, oval):
    # One continuous profile from the brow through the bridge, alae, philtrum,
    # lip rolls, chin and nape. Denser samples follow the central facial planes.
    # Each row is z, half-width, front, rear, nose projection and lip relief.
    profiles = [
        (76,  109, 110,-117,  0, 0), (32,  125, 124,-139,  0, 0),
        (5,   125, 128,-141,  8, 0), (-26, 122, 134,-136, 16, 0),
        (-43, 118, 138,-129, 25, 0), (-55, 115, 139,-122, 34, 0),
        (-63, 112, 140,-119, 35, 0), (-68, 111, 140,-117, 29, 0),
        (-73, 109, 140,-116, 15, 0), (-79, 107, 141,-115,  5, 2),
        (-85, 106, 141,-111,  1, 6), (-91, 103, 141,-107,  0, 9),
        (-95, 101, 140,-103,  0, 5), (-97, 100, 140,-101,  0, 3),
        (-100, 99, 141, -97,  0, 7), (-106, 96, 141,-89,   0, 8),
        (-113, 93, 138, -78,  0, 2), (-123, 86, 139,-57,   0, 0),
        (-140, 74, 143, -30,  0, 0), (-152, 50, 132,15,    0, 0),
        (-157, 32, 112, 57,   0, 0),
    ]
    def point(p, u):
        z,w,front,rear,bridge,lip = p
        x = u*w
        r = abs(x)
        # A soft, square jaw, broad zygomatic arch and hollow below the cheek.
        mid = (front+rear)*.5
        d = mid+(front-mid)*sqrt(max(0,1-abs(u)**2.32))
        d += bridge*exp(-(r/14)**2) + 19*exp(-((r-18)/8)**2-((z+64)/9)**2)
        d += 7*exp(-((r-64)/23)**2-((z+47)/23)**2)
        d -= 7*exp(-((r-69)/20)**2-((z+99)/26)**2)
        d -= 4*exp(-((r-34+.24*(z+79))/6)**2-((z+77)/16)**2)
        d += lip*exp(-(r/29)**4)
        d -= 2.5*exp(-(r/5)**2-((z+84)/7)**2)
        # Closed lips part slightly at the middle, tapering into the cheeks.
        z += (1.4*exp(-((r-9)/7)**2)-1.7*(r/35)**2)*exp(-((z+95)/11)**2-(r/36)**6)
        return (x,d,z)

    samples = [.06,.11,.16,.20,.26,.34,.46,.60,.74,.87,.96,1.]
    us = [-v for v in reversed(samples)]+[0.]+samples
    previous=None
    for j,p in enumerate(profiles):
        z,w,front,rear,_,_=p
        ring=[point(p,u) for u in us]
        ring += [(w*cos(k*pi/10), (front+rear)*.5 - sin(k*pi/10)*(front-rear)*.5,z)
                 for k in range(1,10)]
        if previous is not None:
            for i in range(len(ring)):
                nxt=(i+1)%len(ring)
                # Taper the mouth and nostril openings at both ends. Local
                # cut lines preserve the curvature from bridge to upper lip.
                is_mouth = j==13 and 6<=i<18
                if is_mouth or (j==8 and i in (8,9,14,15)):
                    def split(k):
                        a,b=Vector(previous[k]),Vector(ring[k])
                        d=abs(k-12)
                        t=(.06,.94) if is_mouth else (.12,.98)
                        if is_mouth and d==6:
                            t=(.33,.63)
                        elif not is_mouth and d in (2,4):
                            t=(.67,.89) if d==2 else (.29,.42)
                        return [a,a.lerp(b,t[0]),a.lerp(b,t[1]),b]
                    p0,p1=split(i),split(nxt)
                    for k in range(3):
                        face('Ink' if k==1 else 'Skin',p0[k],p1[k],p1[k+1],p0[k+1])
                else:
                    face('Skin',previous[i],previous[nxt],ring[nxt],ring[i])
        else:
            face('Skin', *reversed(ring), smooth=False)
        previous=ring
    face('Skin',*previous,smooth=False)

    # Fitted rear padding and bilateral cheek bolsters bridge the shell-to-face
    # gap. The soft front rolls sit behind the chin strap.
    oval('Ink',(0,-57,-6),(142,109,120),6,14)
    for side in [-1,1]:
        oval('Liner',(side*126,31,-48),(37,91,91),7,12)
        oval('Ink',(side*117,72,-73),(31,54,57),6,10)


def chin_cup(face,band):
    # The soft dark upper gasket projects slightly beyond the hard outer cup.
    def edge(hw,depth,height,curve,drop):
        return [(hw*u,depth-curve*u*u,height+drop*u*u)
                for u in (k/8 for k in range(-8,9))]
    rows=[
        edge(73,149,-119,42,8), edge(74,159,-117,46,10),
        edge(76,168,-121,47,12), edge(78,171,-120,47,12),
        edge(78,177,-126,49,14), edge(75,182,-145,52,16),
        edge(67,175,-157,49,15), edge(52,147,-166,35,9),
        edge(45,99,-162,21,2), edge(48,101,-142,25,3),
    ]
    for j in range(len(rows)-1):
        band('Ink' if j<2 or j==8 else 'White',rows[j],rows[j+1])
    for idx in (0,-1):
        for j in range(1,len(rows)-1):
            pts=[rows[0][idx],rows[j][idx],rows[j+1][idx]]
            face('White',*(pts if idx==0 else reversed(pts)))
    # Four slotted vents on the hard shell. Their rims follow the cup curve.
    for side in [-1,1]:
        for x in (19,39):
            outline=[]
            for k in range(8):
                t=k*pi/4
                xx=side*x+6.5*cos(t)
                u=xx/76
                z=-138+12*u*u+3.3*sin(t)
                y=181.9-49*u*u-.18*(z+138-12*u*u)
                outline.append((xx,y,z))
            face('Ink',*reversed(outline),smooth=False)


def brow_guard(face, band, tube):
    # Curved foam bumper and retaining clips wrap around the brow rail.
    def section(x, depth, height):
        return (x, depth-.003*x*x, height-.0007*x*x)
    strip=[]
    for width,depth,height in ((47,179,63),(49,189,64),(49,193,60),
                               (49,197,43),(48,194,39),(46,183,38)):
        strip.append([section(width*n/4,depth,height) for n in range(-4,5)])
    for j in range(len(strip)-1):
        band('White' if j<4 else 'Ink',strip[j],strip[j+1])
    for side in (-1,1):
        idx=0 if side<0 else -1
        pts=[row[idx] for row in strip]
        face('White',*(pts if side<0 else reversed(pts)),smooth=False)
        # Project the clip profile in depth and wrap it across the rail.
        loop=[(173,70),(182,71),(188,63),(199,59),(205,54),(206,44),
              (199,38),(182,37),(175,40),(193,44),(198,48),(195,52),
              (184,55),(177,60)]
        edges=[]
        for x in (-8,8):
            pts=[(side*58+x,y-side*x*.37,z) for y,z in loop]
            face('Metal',*(reversed(pts) if x>0 else pts),smooth=False)
            edges.append(pts)
        band('Metal',edges[1],edges[0],closed=True)
        tube([(side*58,179,64),(side*58,188,68)],4,'Ink',(1,0,0),8)


def hinge(side,face,band,stud):
    # Cast plate with an edge chamfer surrounding the temple hardware.
    def ring(scale,offset):
        points=[]
        for dy,dz in ((-23,-13),(-20,-22),(-8,-23),(16,-14),(23,-6),
                      (24,10),(19,19),(1,22),(-14,19),(-21,11)):
            y,z=80+dy*scale,17+dz*scale
            x=159-(y-80)*.485+offset
            points.append((x*side,y,z))
        return points if side>0 else list(reversed(points))
    foot, bevel, top=ring(1,-4), ring(1,6), ring(.88,9)
    band('Ink',foot,bevel,closed=True)
    band('Metal',bevel,top,closed=True)
    face('Liner',*top,smooth=False)
    stud(161,76,17,11,13,'Metal')
    stud(174,76,17,7.5,1.4,'White')
    points=[(side*176,76+u,17+v) for u,v in ((-4,-2),(-2,-4),(4,2),(2,4))]
    face('Ink',*(points if side>0 else reversed(points)),smooth=False)


def ear_port(side,face,band):
    # Recessed acoustic grille and painted return lip.
    def ring(x,radius):
        coords=[]
        for i in range(16):
            t=pi*i/8
            y=-9+radius*cos(t)
            z=-51+radius*sin(t)
            coords.append((side*(x+(z+51)*.114-.0026*y*y),y,z))
        return coords if side>0 else list(reversed(coords))
    outer, rim, lip, grille = ring(174,21),ring(181,19),ring(182,13),ring(179,11)
    band('Helmet',outer,rim,closed=True)
    band('Helmet',rim,lip,closed=True)
    band('Rubber',lip,grille,closed=True)
    face('Ink',*grille,smooth=False)


def strap(side, line, band, face):
    # Rounded rectangular strap with a darker edge and a padded inner surface.
    last=None
    for (x,y,z) in line:
        axis=Vector((side*x,y,0)).normalized()
        p=Vector((side*x,y,z))
        ring=[p+axis*t+Vector((0,0,side*h)) for t,h in (
            (-1,7),(1.5,7),(2.4,5.4),(2.4,-5.4),(1.5,-7),(-1,-7))]
        if last is None:
            face('White',*reversed(ring),smooth=False)
        else:
            for i in range(6):
                j=(i+1)%6
                face('Ink' if i in (0,4,5) else 'White',last[i],last[j],ring[j],ring[i])
        last=ring
    face('White',*last,smooth=False)


def vent(shell,level,a,b,side,face,band):
    # Replace an entire shell quad with a beveled intake and recessed backing.
    # Keep the quad's four original vertices so its outer edges stay watertight.
    def uv(u,v,depth):
        top=shell[level][side*a].lerp(shell[level][side*b],u)
        bottom=shell[level+1][side*a].lerp(shell[level+1][side*b],u)
        p=top.lerp(bottom,v)
        return p+depth*p.normalized()
    boundary=[uv(0,0,0),uv(1,0,0),uv(1,1,0),uv(0,1,0)]
    opening=[(.16,.19),(.67,.19),(.73,.25),(.88,.74),
             (.84,.82),(.36,.82),(.27,.76),(.11,.27)]
    def ring(scale,depth):
        return [uv(.5+(u-.5)*scale,.5+(v-.5)*scale,depth) for u,v in opening]
    flare=ring(1.25,1.8)
    lip=ring(1,1.1)
    inside=ring(.89,-5.2)
    if side<0:
        # Keep corners and their adjacent pairs in registration under mirroring.
        boundary=[boundary[0],boundary[3],boundary[2],boundary[1]]
        flare,lip,inside=([r[7-i] for i in range(8)] for r in (flare,lip,inside))
    for j in range(4):
        k=(j+1)%4
        face('Helmet',boundary[j],boundary[k],flare[2*j+1],flare[2*j])
        face('Helmet',boundary[k],flare[2*k],flare[2*j+1])
    band('Helmet',flare,lip,closed=True)
    band('Ink',lip,inside,closed=True)
    face('Ink',*inside,smooth=False)
