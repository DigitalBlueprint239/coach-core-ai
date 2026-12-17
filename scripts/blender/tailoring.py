"""High-density garment shaping only in the editable Cycles studio.
Refine intact connected garment islands. Do not subdivide helmet decals or print seams.
"""
import math
import bmesh
from math import sin, cos, exp

def clamp(n):
    return min(1,max(0,n))

def tension(player):
    mesh=player.data
    bm=bmesh.new()
    bm.from_mesh(mesh)
    groups=bm.verts.layers.deform.active
    fabrics={'Jersey','Sleeve','Pants','Sock','Skin','Liner'}
    batched=[]
    seen=set()
    for root in bm.verts:
        if root in seen:
            continue
        pending=[root]
        vertices=[]
        while pending:
            v=pending.pop()
            if v in seen:
                continue
            vertices.append(v)
            seen.add(v)
            pending.extend(e.other_vert(v) for e in v.link_edges)
        if len(vertices)<65:
            continue
        faces={f for v in vertices for f in v.link_faces}
        names=[mesh.materials[f.material_index].name for f in sorted(faces,key=lambda f:f.index)]
        role=max(sorted(set(names)),key=names.count)
        if role not in fabrics:
            continue
        edges=sorted({e for v in vertices for e in v.link_edges},key=lambda e:e.index)
        batched.append((role,vertices,edges))
    # Source islands are disjoint and their original vertices survive splitting.
    indices=[(role,vs[0].index) for role,vs,edges in batched]
    bmesh.ops.subdivide_edges(bm,edges=[e for _,_,edges in batched for e in edges],
                              cuts=4,use_grid_fill=True,smooth=.46)
    bm.normal_update()
    roots={v.index:v for v in bm.verts if v.index>=0 and v.index<len(mesh.vertices)}
    for role,index in indices:
        pending=[roots[index]]
        done=set()
        while pending:
            v=pending.pop()
            if v in done:
                continue
            done.add(v)
            pending.extend(e.other_vert(v) for e in v.link_edges)
            x,y,z=v.co
            sx=1 if x>=0 else -1
            lateral=abs(x)
            h=0
            if role=='Jersey':
                # Compression above the waistband and radiating folds at the armpits.
                side=clamp((lateral-.07)*10)
                t=z-1.09-.26*lateral+.036*sin(x*13+y*6)
                h=(.002+.004*side)*exp(-(t/.116)**2)*(sin(151*t)+.31*cos(252*t+13*x))
                h+=side*.005*exp(-((z-1.31)/.113)**2)*sin(132*z-63*lateral+5*sin(18*x)+32*y)
                h*=clamp((z-.995)*28)
                if x<0 and y>0 and z<1.096:
                    h*=clamp((lateral-.144)/.032)
            elif role=='Sleeve':
                angle=math.atan2(lateral-.305,y)
                h=.0047*sin(7*angle+18*z+sin(45*z))*exp(-((z-1.33)/.063)**2)
                h+=.0026*sin(111*z-2*angle)*exp(-((z-1.295)/.076)**2)
            elif role=='Pants' and z<.93:
                # The thigh pad is under the cloth. Creases gather at the hip and knee.
                pad=((lateral-.162)/.077)**6+((z-.733)/.082)**8
                h=.013*exp(-pad)*clamp(y*14)
                h+=.0034*sin(162*z-29*lateral+8*y)*exp(-((z-.59)/.074)**2)
                h+=.005*sin(114*z+43*lateral-17*y)*exp(-((z-.861)/.058)**2)
            elif role=='Sock':
                h=.003*sin(200*z+23*x+34*y)*exp(-((z-.173)/.055)**2)
            elif role=='Liner':
                h=.0024*sin(236*z+42*y+14*x)*exp(-((z-.991)/.11)**2)
            elif role=='Skin':
                h=.009*clamp(y*18)*exp(-((z-1.159)/.048)**2)*cos((lateral-.305)*56)
                h+=.0026*sin(95*lateral+33*y-21*z)*exp(-((z-1.157)/.062)**2)
                h*=clamp((z-1.112)/.027)
                h-=.006*clamp((1.139-z)/.032)
            v.co+=v.normal*h
            assert abs(sum(v[groups].values())-1)<.001
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    assert not mesh.validate()
    print('Studio sculpture',len(mesh.vertices),'vertices', len(batched),'panels')
