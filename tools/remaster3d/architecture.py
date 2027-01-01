"""Frottage architecture, playable mechanisms and environment props.

Blender 4.3+ batch usage, run from the project root after npm ci:
  blender -b -t 2 --python-exit-code 1 -P tools/remaster3d/architecture.py -- ../masters [L004 ...]
Authoring space is metric, Z up, front -Y. The exported Y-up asset faces +Z.
Coordinates in this file are in authoring space. Group origins are hinge pivots.
"""
import bpy, bmesh, random, sys, math
from math import cos, sin, pi, sqrt, atan2, radians
from pathlib import Path
from mathutils import Vector as V, Matrix

args=sys.argv[sys.argv.index('--')+1:]
out=Path(args[0]).resolve()
out.mkdir(exist_ok=True,parents=True)
references=Path(__file__).resolve().parents[2]/'public/assets/remaster/frottage/materials/webp'
TAU=2*pi
Z=V((0,0,1))
Y=V((0,1,0))
X=V((1,0,0))
palette={
    'stone':'eacfa1','light':'ffe4ba','tan':'d6ac78','sand':'efcb8a','earth':'a06e42','moss':'738443',
    'wood':'cc874d','oak':'ae622a','bark':'8e4d2e','dark':'5a3220','end':'d39958','maple':'f4be67',
    'gold':'e6a438','brass':'cb7822','glint':'ffe691','bronze':'934822',
    'ink':'193b40','sea':'15635f','teal':'32837b','aqua':'70b0a1','blue':'398492',
    'glass':'308b83','glow':'ffe19a','fabric':'fff2c7',
    'tile1':'688774','tile2':'4e7764','tile3':'74977c','clay1':'bd5637','clay2':'dc6940','clay3':'e98e56',
    'leaf0':'4d693c','leaf1':'749844','leaf2':'9eb751','leaf3':'c1cb60','leaf4':'d8d06a',
    'leaf5':'916132','leaf6':'be7722','leaf7':'e19520','leaf8':'f4ba2d','leaf9':'ffd959',
    'rock':'bbac94','rock1':'dfc79e','rock2':'d5ba90','rock3':'998a73','rock4':'c3b096',
    'copper':'963d1f','peach':'ef9780'
}
def lin(c):
    return tuple(((int(c[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4))+(1,)
def material(name):
    if name in mats:return mats[name]
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    n=m.node_tree.nodes['Principled BSDF']
    color=lin(palette[name])
    m.diffuse_color=color
    n.inputs['Base Color'].default_value=color
    n.inputs['Roughness'].default_value=.72
    if name in ('gold','glint','brass','bronze'):
        n.inputs['Metallic'].default_value=.74
        n.inputs['Roughness'].default_value=.29 if name in ('gold','glint') else .42
    if name in ('glass','glow'):
        n.inputs['Roughness'].default_value=.22
        n.inputs['Emission Color'].default_value=color
        n.inputs['Emission Strength'].default_value=.62 if name=='glow' else .12
    if name in ('stone','wood'):
        f='tex-'+('aged-spruce' if name=='wood' else 'limestone')+'.webp'
        image=bpy.data.images.load(str(references/f))
        image.pack()
        tex=m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image=image
        tex.location=(-530,300)
        m.node_tree.links.new(tex.outputs[0],n.inputs['Base Color'])
        n.inputs['Roughness'].default_value=.56 if name=='wood' else .81
    mats[name]=m
    return m

def reset(id):
    global current,groups,mats,parts
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    random.seed(id)
    groups={}
    parts={}
    mats={}
    node('root',(0,0,0),None)
    groups['root'][0]['assetId']=id

def node(name,origin=(0,0,0),parent='root'):
    global current
    current=name
    if name in groups:return
    obj=bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(obj)
    obj.empty_display_type='PLAIN_AXES'
    obj.empty_display_size=.08
    obj.location=V(origin)
    if parent is not None:
        obj.parent=groups[parent][0]
        obj.location-=groups[parent][1]
    groups[name]=(obj,V(origin))
    parts[name]=[[],[],[],[],[]]

def poly(v,faces,mat,smooth=False,grain=None):
    vv,ff,mm,ss,uu=parts[current]
    i=len(vv)
    origin=groups[current][1]
    verts=[V(p)-origin for p in v]
    vv.extend(verts)
    for j,f in enumerate(faces):
        ff.append([i+n for n in f])
        material_id=mat[j] if isinstance(mat,list) else mat
        mm.append(material_id)
        ss.append(smooth[j] if isinstance(smooth,list) else smooth)
        # Planar grain in local length direction, with per-board offsets.
        if material_id not in ('wood','stone'):
            uu.append(None)
            continue
        pts=[verts[k] for k in f]
        normal=(pts[1]-pts[0]).cross(pts[2]-pts[0]).normalized()
        axis=V(grain) if grain is not None else max((a-b for a,b in zip(pts,pts[1:]+pts[:1])),key=lambda p:p.length)
        if normal.cross(axis).length<1e-6:axis=pts[1]-pts[0]
        side=normal.cross(axis).normalized()
        axis=side.cross(normal).normalized()
        sx=2.8 if material_id=='wood' else 1.65
        sy=2.8 if material_id=='wood' else 1.65
        uu.append([(p.dot(axis)/sx+(i*0.0253)%1,p.dot(side)/sy+(i*0.0391)%1) for p in pts])
def finish(id):
    tri=0
    for tag,(verts,faces,colors,smooth,uv) in parts.items():
        if not faces: continue
        mesh=bpy.data.meshes.new(id+'_'+tag)
        mesh.from_pydata(verts,[],faces)
        mesh.update()
        obj=bpy.data.objects.new(tag+'_surface',mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent=groups[tag][0]
        idx={}
        if any(uv):layer=mesh.uv_layers.new(name='Surface')
        for i,p in enumerate(mesh.polygons):
            mat=colors[i]
            if mat not in idx:
                idx[mat]=len(idx)
                mesh.materials.append(material(mat))
            p.material_index=idx[mat]
            p.use_smooth=smooth[i]
            if uv[i]:
                for li,value in zip(p.loop_indices,uv[i]):layer.data[li].uv=value
        bm=bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        mesh.calc_loop_triangles()
        tri+=len(mesh.loop_triangles)
    if id=='L004': check_wheel_clearance()
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(id+'.blend')),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(out/(id+'.glb')),export_format='GLB',export_extras=True,
                              export_yup=True,export_image_format='JPEG',export_jpeg_quality=89,
                              export_animations=False,export_cameras=False,export_lights=False)
    print('BUILT',id,tri,'triangles',len(groups),'nodes',flush=True)

def check_wheel_clearance():
    """Sweep real surface polygons against the stationary support every five degrees."""
    from mathutils.bvhtree import BVHTree
    bpy.context.view_layer.update()
    objects=bpy.data.objects
    def points(obj):
        return [obj.matrix_world@v.co for v in obj.data.vertices]
    def tree(obj,vertices):
        return BVHTree.FromPolygons(vertices,[p.vertices[:] for p in obj.data.polygons])
    mount=objects['arch_static_surface']
    support=tree(mount,points(mount))
    center=objects['rotor'].matrix_world.translation
    for name in ('rotor_surface','paddles_surface','hub_cap_surface'):
        obj=objects[name]
        verts=points(obj)
        # The 0.231m shaft intentionally meets the bearing at the rear of the wheel.
        allowed=set()
        if name=='rotor_surface':
            allowed={face.index for face in obj.data.polygons
                     if all(math.hypot(verts[i].x-center.x,verts[i].z-center.z)<.24 for i in face.vertices)}
        ground=float('inf')
        for angle in range(0,360,5):
            rot=Matrix.Rotation(radians(angle),3,'Y')
            pose=[center+rot@(p-center) for p in verts]
            ground=min(ground,min(q.z for q in pose))
            collisions=[(i,j) for i,j in support.overlap(tree(obj,pose)) if j not in allowed]
            if collisions or ground<0:
                raise ValueError(f'{name} intersects the support or ground at {angle} degrees: {collisions[:3]}')
        print(f'CHECK {name} 72 orientations, ground clearance {ground:.4f}m, no unintended support contact')
def rows(rings,m,smooth=False,grain=None,close=True):
    n=len(rings[0])
    f=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(rings)-1) for j in range(n)]
    s=[smooth]*len(f)
    if close:
        f+=[tuple(reversed(range(n))),tuple(range((len(rings)-1)*n,len(rings)*n))]
        s += [False,False]
    poly([p for r in rings for p in r],f,m,s,grain)
def box(c,size,m='wood',b=0,rot=None):
    a,d,h=[i/2 for i in size]
    b=min(b,a*.58,d*.58,h*.58)
    C=V(c)
    if rot is None:rot=Matrix.Identity(3)
    def ring(z,r):
        xx=a-r;yy=d-r
        k=max(b-r*.65,.0001)
        pts=((-xx,-yy),(xx,-yy),(xx,yy),(-xx,yy)) if not b else (
            (-xx+k,-yy),(xx-k,-yy),(xx,-yy+k),(xx,yy-k),(xx-k,yy),(-xx+k,yy),(-xx,yy-k),(-xx,-yy+k))
        return [C+rot@V((x,y,z)) for x,y in pts]
    rings=[ring(-h,0),ring(h,0)] if b<=0 else [ring(-h,b),ring(-h+b,0),ring(h-b,0),ring(h,b)]
    rows(rings,m,False,rot@max([(a,X),(d,Y),(h,Z)],key=lambda p:p[0])[1])
def beam(a,b,w,d=None,m='wood',edge=0,up=Y):
    d=d if d is not None else w
    a,b=V(a),V(b)
    z=(b-a).normalized()
    if abs(z.dot(up))>.99:up=X
    x=up.cross(z).normalized()
    y=z.cross(x)
    box((a+b)/2,(w,d,(b-a).length),m,edge,Matrix((x,y,z)).transposed())
def roundstem(c,profile,m='gold',n=24,axis=Z,smooth=True,turn=0):
    cc=V(c)
    axis=axis.normalized()
    x=axis.cross(Y if abs(axis.dot(Y))<.99 else Z).normalized()
    y=axis.cross(x)
    rows([[cc+axis*h+r*(x*cos(turn+TAU*i/n)+y*sin(turn+TAU*i/n)) for i in range(n)] for h,r in profile],m,smooth,axis)
def rod(a,b,r,m='gold',n=16,r2=None):
    a,b=V(a),V(b)
    roundstem(a,[(0,r),((b-a).length,r if r2 is None else r2)],m,n,(b-a).normalized(),n>8)
def disc(c,r,h,m='gold',n=24,axis=Z):
    k=min(.065*r,h*.18)
    roundstem(c,[(-h/2,r-k),(-h/2+k,r),(h/2-k,r),(h/2,r-k)],m,n,axis,n>8,pi/n)
def ball(c,r,m='gold',n=12,h=None):
    hh=h if h is not None else r
    a=range(n//2+1)
    roundstem(c,[(hh*sin(t),r*cos(t)) for t in [-1.531+i*3.062/(n//2) for i in a]],m,n)
def arc(c,r1,r2,depth,start,end,m='wood',n=48,vertical=True,bevel=0):
    """Solid annular sector with individually chamfered inner and outer lips."""
    b=min(bevel,depth*.42,(r2-r1)*.42)
    d=depth/2
    profile=[(r1,-d),(r2,-d),(r2,d),(r1,d)] if not b else [(r1+b,-d),(r2-b,-d),(r2,-d+b),(r2,d-b),(r2-b,d),(r1+b,d),(r1,d-b),(r1,-d+b)]
    nn=len(profile)
    cyclic=abs(end-start-TAU)<1e-6
    ring=[]
    for i in range(n+(not cyclic)):
        t=start+(end-start)*i/n
        v=V((cos(t),0,sin(t))) if vertical else V((cos(t),sin(t),0))
        axis=Y if vertical else Z
        ring.extend(V(c)+v*radius+axis*dx for radius,dx in profile)
    f=[]
    for i in range(n):
        j=(i+1)%(n if cyclic else n+1)
        for k in range(nn):
            l=(k+1)%nn
            f.append((i*nn+k,i*nn+l,j*nn+l,j*nn+k))
    if not cyclic:f.extend([tuple(reversed(range(nn))),tuple(range(nn*n,nn*(n+1)))])
    poly(ring,f,m)
def plaque(points,y,d,m):
    rows([[V((x,yy,z)) for x,z in points] for yy in (y-d/2,y+d/2)],m)
def pennant(x,y,z,w,h,m='sea'):
    for side in [-1,1]:ball((x+side*.71*w,y,z),w*.103,'gold',10)
    rod((x-.71*w,y,z),(x+.71*w,y,z),.054*w,'brass',10)
    for j,col in enumerate(['maple',m]):
        a=w*(.5-.056*j)
        k=h*(1-.067*j)
        plaque([(x-a,z),(x+a,z),(x+a,z-k),(x,z-k+.28*w),(x-a,z-k)],y-.027*j,.024,col)
    for side in [-1,1]:
        for ang in [0,.80*side]:
            u=sin(ang);v=cos(ang)
            cen=V((x,0,z-h*.55))
            tip=cen+V((u,0,v))*(w*.37)
            mid=(cen+tip)/2
            p=V((v,0,-u))*.068*w
            plaque([(r.x,r.z) for r in (cen,mid-p,tip,mid+p)],y-.053,.012,'gold')
        if side<0:break
    plaque([(x,z-h*.55),(x+w*.08,z-h*.41),(x+w*.275,z-h*.37),(x+w*.17,z-h*.5)],y-.053,.012,'gold')
    box((x,y-.051,z-h*.594),(.027*w,.021,h*.14),'gold')
def station_wheel():
    center=V((0,0,2.7))
    node('arch_static')
    for side in [-1,1]:
        x=side*3.15
        for z,w,h,d,m in [(.16,1.03,.32,1.85,'stone'),(.43,.91,.22,1.66,'tan'),(.61,.89,.15,1.54,'light'),(2.40,.89,.20,1.55,'tan'),(2.60,1.0,.21,1.67,'stone'),(2.74,1.02,.09,1.68,'light')]:
            box((x,0,z),(w,d,h),m,.032)
        for i in range(4):
            box((x,0,.89+.4*i),(.78,1.45,.395),'stone',.024)
        for yy in [-.89,.89]:
            box((x,yy,.24),(.73,.04,.1),'moss',.015)
        pennant(x,-.784,2.26,.59,1.19)
    for i in range(13):
        a=pi*i/13+.0018;e=pi*(i+1)/13-.0018
        keystone=i==6
        arc((0,0,2.76),2.75-(.115 if keystone else 0),3.51+(.096 if keystone else 0),1.38 if keystone else 1.21,a,e,'stone',6,True,.027)
        for sy in [-1,1]:
            arc((0,sy*.631,2.76),3.35,3.50,.085,a,e,'light' if i%3 else 'sand',5,True,.011)
    for a in [-.73,0,.73]:
        b=V((0,0,5.67))
        t=b+V((sin(a),0,cos(a)))*.38
        p=V((cos(a),0,-sin(a)))*.072
        plaque([(q.x,q.z) for q in (b,(b+t)/2-p,t,(b+t)/2+p)],-.715,.042,'tan')
    # A supporting bearing and sill sit aft of the paddle sweep.
    for x in [-3.15,3.15]:beam((x,.55,.38),(x,1.13,2.68),.27,.26,'oak',.018)
    box((0,1.11,2.70),(6.5,.37,.40),'wood',.018)
    disc((0,.94,2.7),.46,.23,'bronze',36,Y)
    node('rotor',center)
    for side in [-1,1]:
        sy=side*.537
        for i in range(10):
            a=TAU*i/10+pi/2
            v=V((cos(a),0,sin(a)))
            beam(center+v*.24+Y*sy,center+v*2.03+Y*sy,.216,.178,'wood',.019)
            arc(center+Y*sy,1.866,2.156,.30,a-TAU/20+.0015,a+TAU/20-.0015,'wood',7,True,.021)
            p=center+v*2.008+Y*(.713*side)
            disc(p,.095,.052,'brass',16,Y)
            ball(p+Y*(.041*side),.078,'gold',12)
        arc(center+Y*sy,2.13,2.186,.176,0,TAU,'oak',72)
        arc(center+Y*sy,1.823,1.876,.182,0,TAU,'oak',72)
    rod((0,-.86,2.7),(0,1.24,2.7),.231,'oak',24)
    node('paddles',center,'rotor')
    for i in range(20):
        a=TAU*i/20
        v=V((cos(a),0,sin(a)))
        u=V((-sin(a),0,cos(a)))
        beam(center+v*2.025,center+v*2.578+u*.05,.105,1.194,'wood',.015)
        for j in range(2):
            v1=V((cos(a+j*pi/20),0,sin(a+j*pi/20)))
            v2=V((cos(a+(j+1)*pi/20),0,sin(a+(j+1)*pi/20)))
            beam(center+v1*2.09,center+v2*2.09,.093,1.085,'wood',.012)
    node('hub_cap',center,'rotor')
    for y,r,h,m in [(-.604,.50,.29,'oak'),(-.77,.485,.095,'gold'),(-.879,.403,.138,'brass'),(-.989,.329,.106,'gold'),(.59,.433,.18,'brass')]:
        disc((0,y,2.7),r,h,m,40,Y)
    ball((0,-1,2.7),.226,'gold',24)
    node('beat_ring',center)
    for i in range(6):
        a=pi/2-(i+1)*pi/3
        node('cell_%02d'%(i+1),center,'beat_ring')
        arc((0,-.892,2.7),1.50,1.714,.094,a+.009,a+pi/3-.009,'sea' if i<3 else 'brass',12,True,.011)
        for j in range(5):
            f=a+(j+1)*pi/18
            p=center+V((cos(f)*1.608,-.96,sin(f)*1.608))
            if i<3:
                v=V((cos(f),0,sin(f)))
                beam(p-v*.057,p+v*.057,.032,.021,'glint')
            else:disc(p,.034,.017,'glint',10,Y)
    for rest in [False,True]:
        tag='peg_rest' if rest else 'peg_note'
        # A complete family of independent spans, arranged 1 + 2 + 3 in the preview.
        node(tag,center,'beat_ring')
        for i in [1,2,3]:
            a=pi/2+pi/3*(1-i*(i+1)/2)
            node(tag+'_'+str(i),center,tag)
            arc((0,-.853,2.7),.93 if rest else 1.202,1.159 if rest else 1.436,.084,a+.011,a+pi*i/3-.011,'moss' if rest else 'maple',10*i,True,.014)
            disc(center+V((cos(a+.09)*(1.03 if rest else 1.31),-.90,sin(a+.09)*(1.03 if rest else 1.31))),.051,.033,'gold',12,Y)
    node('mallet_pivot',(.45,-.975,4.96))
    rod((.45,-.975,4.96),(0,-.975,4.41),.037,'bark',16)
    ball((0,-.975,4.41),.114,'gold',16)
    disc((.45,-.975,4.96),.1,.16,'brass',20,Y)
    node('contact_12',(0,-.975,4.41))
    node('waterline',(0,0,.44))
    node('drip_edge',(0,0,.122),'paddles')

def finial(c,scale=1):
    p=V(c)
    roundstem(p,[(a*scale,b*scale) for a,b in [(0,.20),(.046,.20),(.091,.13),(.13,.11),(.18,.16),(.222,.16),(.266,.092)]],'brass',16)
    ball(p+Z*(.36*scale),.151*scale,'gold',16,.17*scale)
def base_stone(x,y,z,w=1):
    for top,width,mat,h in [(.10,.84,'stone',.20),(.30,.69,'stone',.21),(.46,.64,'light',.09),(.525,.51,'brass',.05)]:
        box((x,y,z+top*w),(width*w,width*w,h*w),mat,.024*w)
def column(x,y,z,height,w=1,mat='wood'):
    base_stone(x,y,z,w)
    box((x,y,z+height*.5),(.42*w,.42*w,height),mat,.055*w)
    for upper in [0,1]:
        zz=z+height-.21*w if upper else z+.57*w
        box((x,y,zz),(.53*w,.53*w,.118*w),'gold',.028*w)
        box((x,y,zz+.088*w),(.46*w,.46*w,.038*w),'brass',.008*w)
    box((x,y,z+height),(.64*w,.64*w,.24*w),'wood',.031*w)
def cornice(c,r,repeats=8,step=0):
    x,y,z=c
    for i in range(repeats):
        a=(i+.5)*TAU/repeats+step
        u=V((cos(a),sin(a),0))
        v=V((-sin(a),cos(a),0))
        beam(V(c)+u*r-.17*v,V(c)+u*r+.17*v,.19,.22,'brass',.018,Z)
        ball(V(c)+u*(r+.111),.061,'glint',10)
def hip_cap(x,y,z,w,h,n=8,m='sea',frame='gold',levels=1):
    """Faceted roof with shallow stepped tiles and raised seams."""
    for i in range(levels):
        r1=w*(1-.755*i/levels)
        r2=w*(1-.755*(i+1)/levels)
        if i>0:r1+=.047
        roundstem((x,y,z+i*h/levels),[(-.1,r1*.973),(-.063,r1),(0,r1),(h/levels,r2)],m,n,Z,False,pi/n)
    disc((x,y,z-.1),w*.986,.1,frame,n)
    for i in range(n):
        a=(i+.5)*TAU/n
        u=V((cos(a),sin(a),0))
        beam(V((x,y,z))+u*w,V((x,y,z+h))+u*w*.24,.04*w,.035*w,frame,.008*w,Z)
    disc((x,y,z+h),w*.26,.09,frame,n)
def doorframe(x,y,z,w,height):
    r=w/2
    z0=z+height-r
    profile=[(x-r,z),(x+r,z)]+[(x+r*cos(i*pi/24),z0+r*sin(i*pi/24)) for i in range(25)]
    plaque(profile,y,.09,'ink')
    for i in range(12):
        dx=w*(i+.5)/12-r
        top=z0+sqrt(max(0,r*r-(abs(dx)+w/24)**2))
        box((x+dx,y-.044,(top+z)*.5),(w/12-.007,.067,top-z),'wood' if i%3 else 'oak',.009)
    for side in (-1,1):
        for zz in [z+.17,z+.77]:
            box((x+side*.50*r,y-.113,zz),(.91*r,.052,.087),'brass',.012)
        disc((x+side*.148,y-.138,z+.58),.088,.079,'bronze',16,Y)
        arc((x+side*.148,y-.203,z+.52),.071,.099,.043,0,TAU,'gold',20,True,.008)
        ball((x+side*.148,y-.17,z+.58),.041,'gold',10)
    for m,offset,thick,d in [('bark',.0,.13,.18),('wood',.126,.22,.23),('gold',.199,.234,.245)]:
        arc((x,y-.11,z0),r+offset,r+thick,d,0,pi,m,28,True,.008)
        for side in [-1,1]:box((x+side*(r+(offset+thick)*.5),y-.11,(z0+z)*.5),(thick-offset,d,z0-z),m,.014)
def window(x,y,z,w,h,scale=1):
    r=w*.5
    t=z+h-r
    pts=[(x-r,z),(x+r,z)]+[(x+r*cos(pi*i/14),t+r*sin(pi*i/14)) for i in range(15)]
    plaque(pts,y,.04,'ink')
    plaque([(x+(p[0]-x)*.92,z+.06+(p[1]-z)*.9) for p in pts],y-.025,.03,'glass')
    for k in [-1,0,1]:
        dx=w*k*.248
        top=t+sqrt(r*r-dx*dx)
        box((x+dx,y-.075,(z+top)*.5),(.057,.10,top-z),'wood',.011)
    box((x,y-.077,t),(w,.087,.055),'maple',.009)
    for side in [-1,1]:
        box((x+side*(r+.076),y-.042,(t+z)/2),(.152,.233,t-z),'stone',.021)
    for i in range(9):
        a=i*pi/9
        arc((x,y-.045,t),r-.026,r+.156,.199,a+.007,a+pi/9-.007,'stone' if i!=4 else 'light',3,True,.013)
    arc((x,y-.13,t),r-.054,r+.023,.102,0,pi,'wood',24,True,.01)
    box((x,y-.045,z-.1),(w+.47,.326,.195),'light',.024)
    box((x,y-.085,z-.195),(w+.36,.242,.063),'tan',.011)
def ridge(index):
    def point(i,v,t):
        # Hip roof slopes terminate in a long crown ridge.
        rx=5.29-2.32*t;ry=3.0-2.46*t
        z=2.31+1.72*t-.28*sin(t*pi)+.142*abs(v)**5
        return V(((rx*v, -ry, z),(rx,ry*v,z),(-rx*v,ry,z),(-rx,-ry*v,z))[i])
    tiles=(('tile1','tile2','tile3'),('clay1','clay2','clay3'),('wood','maple','end'))[index]
    levels=[7,7,1][index]
    for i in range(4):
        for j in range(levels):
            u1=j/levels; u2=(j+1)/levels
            count=([20,10,20,10] if index<2 else [14,7,14,7])[i]
            for k in range(count):
                v1=-1+(2*k+.009)/count;v2=-1+(2*k+1.991)/count
                a=point(i,v1,u1)
                b=point(i,v2,u1)
                c=point(i,v2,u2)
                d=point(i,v1,u2)
                dy=.025 if index==2 and k%2 else .008
                dz=Z*dy
                row=[a,b,c,d]
                rows([[p-.105*Z for p in row],[a+dz,b+dz,c,d]],random.choice(tiles),False,d-a)
                if index==2 and (k%3==1):
                    beam((a+b)*.5+Z*.062,(c+d)*.5+Z*.059,(a-b).length*.63,.14,'wood',.014,Z)
                    ball((a+b)*.5+Z*.13,.055,'gold',10)
            # Tile framing follows the curved hip lines.
            beam(point(i,-1,u1),point(i,-1,u2),.207,.197,'wood',.028,Z)
            beam(point(i,-1,u1)+Z*.10,point(i,-1,u2)+Z*.10,.10,.055,'gold',.01,Z)
        for k in range(12):
            a=point(i,-1+k/6,0)
            b=point(i,-1+(k+1)/6,0)
            beam(a-Z*.117,b-Z*.117,.173,.166,'wood',.014,Z)
            beam(a-Z*.049,b-Z*.049,.192,.048,'gold',.009,Z)
        finial(point(i,-1,0)-Z*.03,.78)
    box((0,0,3.95),(6.12,1.18,.191),'wood',.053)
    box((0,0,4.051),(6.24,1.16,.105),'gold',.025)
    for x in [-2.8,2.8]:
        box((x,0,4.11),(.212,1.246,.177),'brass',.031)
        ball((x,-.653,4.112),.074,'gold',12)
    if index==0:
        for x in [-2,2]:
            box((x,-2.05,2.96),(1.21,.68,.677),'oak',.019)
            box((x,-2.403,3.028),(1.07,.056,.44),'ink',.008)
            for k in range(-2,3):box((x+k*.241,-2.435,3.016),(.054,.065,.417),'gold')
            box((x,-2.377,2.806),(1.35,.27,.129),'wood',.024)
            beam((x,-2.5,3.221),(x,-1.66,3.531),1.42,.139,'tile2',.024,Z)
            box((x,-2.525,3.21),(1.45,.11,.11),'gold',.022)
    w=(.416,.652,.423)[index]
    disc((0,0,4.16),w,.21,'wood',8)
    disc((0,0,4.282),w*.9,.341,'ink',8)
    for i in range(8):
        a=TAU*(i+.5)/8
        rod((w*.87*cos(a),w*.87*sin(a),4.145),(w*.87*cos(a),w*.87*sin(a),4.49),.044,'gold',8)
    hip_cap(0,0,4.52,w*1.14,w*.61,8,tiles[0])
    finial((0,0,4.54+w*.61),.81)
def workshop(index):
    node('facade')
    box((0,0,1.271),(9.15,4.97,2.13),'stone',.086)
    box((0,0,.143),(9.421,5.087,.286),'tan',.065)
    for side in [-1,1]:
        for j in range(8):
            x=(j-3.5)*1.152
            box((x,side*2.461,.301),(1.136,.268,.402),'stone',.021)
        beam((-4.81,side*2.486,2.107),(4.81,side*2.486,2.107),.275,.345,'bark',.018)
        beam((side*4.574,-2.456,2.095),(side*4.574,2.456,2.095),.27,.334,'wood',.019)
        for x in [-4.503,-1.434,1.434,4.503]:
            column(x,side*2.461,0,2.13,.81)
            for sign in [-1,1]:
                beam((x,side*2.496,1.509),(x+sign*.43,side*2.496,2.191),.101,.31,'wood',.011)
        for x in [-3.044,3.044]:
            window(x,side*2.609,.738,1.176,1.128)
    for s in [-1,1]:
        for t in [-1,1]:
            box((4.593*s,t*1.106,1.259),(.073,1.233,1.204),'ink',.011)
            for i in [-1,0,1]:
                box((4.658*s,t*1.106+i*.382,1.259),(.082,.274,1.14),'glass',.009)
            for z in [.702,1.293,1.824]:
                box((4.676*s,t*1.106,z),(.122,1.321,.088),'wood',.014)
        column(s*4.545,0,0,2.162,.79)
        for i in range(3):
            box((0,s*(3.131-i*.19),.069+i*.132),(2.492-.19*i,.564,.137),'stone',.023)
    node('entrance',(0,-2.602,.39))
    doorframe(0,-2.572,.389,1.437,1.555)
    for side in [-1,1]:
        column(side*1.20,-2.854,0,2.173,.82)
        if index in [1,2]:pennant(side*(4.5 if index==1 else 1.39),-2.917,2.001,.346,.797)
    if index==0:
        for i in range(5):
            h=.72+i*.183;x=1.883+i*.172
            rod((x,-2.944,.50),(x,-2.944,h+.5),.071,'gold',16)
            disc((x,-2.944,h+.488),.087,.061,'brass',16)
            box((x,-3.011,h+.334),(.091,.045,.092),'ink',.01)
        box((2.21,-2.92,.47),(.981,.345,.152),'wood',.019)
    node('roof',(0,0,2.141))
    ridge(index)
    node('pediment',(0,-2.888,2.081))
    shape=[(-1.77,2.012),(1.77,2.012)]
    for i in range(25):
        x=1.77-i*3.54/24
        shape.append((x,2.212+(.956 if index!=2 else .75)*(.5+.5*cos(x/1.77*pi))))
    plaque(shape,-2.846,.56,'oak')
    for p,q in zip(shape[2:],shape[3:]):
        a,b=[V((x,-3.112,z)) for x,z in (p,q)]
        beam(a,b,.117,.169,'wood',.01)
        beam(a+Z*.063,b+Z*.063,.042,.188,'gold')
    for i in range(10):
        a=pi*i/10;b=pi*(i+1)/10
        arc((0,-3.151,1.896),.114,.842,.049,a+.015,b-.015,'glass',5)
        beam((0,-3.176,1.896),(.847*cos(a),-3.176,1.896+.847*sin(a)),.041,.044,'gold')
    arc((0,-3.121,1.896),.819,.92,.169,0,pi,'wood',30,True,.014)
    box((0,-3.121,1.913),(1.926,.16,.102),'gold',.02)
    for x in [-.987,.987]:
        beam((x,-2.713,2.084),(x,-3.15,1.905),.136,.183,'wood',.013)
    if index==1:
        for r,m,y in [(.99,'brass',-3.1),(.928,'gold',-3.192),(.855,'oak',-3.24),(.811,'maple',-3.272)]:
            disc((0,y,3.013),r,.091,m,48,Y)
        for r in [.718,.53,.34]:arc((0,-3.336,3.013),r-.012,r+.012,.041,0,TAU,'copper',52)
        for x in [-3.056,3.056]:
            beam((x,-3.21,1.822),(x,-2.546,2.17),1.772,.126,'maple',.015,Z)
            for dx in [-.642,.642]:beam((x+dx,-2.71,1.543),(x+dx,-3.211,1.828),.088,.079,'wood',.011)
    else:finial((0,-3.099,shape[14][1]-.051),.779)

def floor_oct(n,r,z):
    disc((0,0,z/2),r,z,'stone',n)
    disc((0,0,z-.06),r+.037,.116,'tan',n)
    disc((0,0,z+.022),r,.081,'light',n)
    for i in range(n):
        a=TAU*(i+.5)/n
        b=TAU*(i+1.5)/n
        p=V((cos(a)*r,sin(a)*r,z/2))
        q=V((cos(b)*r,sin(b)*r,z/2))
        beam(p,q,.068,z*.89,'stone' if i%3 else 'sand',.019,Z)
    for i in range(3):box((0,-r-.38+i*.19,(i+.5)*z/3),(2.177-i*.13,.414,z/3),'stone',.024)
def gazebo():
    node('platform')
    floor_oct(8,3.164,.574)
    for r in [1.16,1.78,2.24,2.94]:
        arc((0,0,.635),r-.025,r,.036,pi/8,pi/8+TAU,'wood',8,False)
    for i in range(8):
        a=pi/8+TAU*i/8
        c=V((2.818*cos(a),2.818*sin(a),0))
        node('column_%02d'%i,c)
        column(c.x,c.y,.57,2.721,.83)
        for side in [-1,1]:
            t=a+side*pi/4
            v=V((2.818*cos(t),2.818*sin(t),0))
            beam(c+Z*2.591,c.lerp(v,.315)+Z*3.308,.158,.177,'wood',.019,Z)
        beam(c+Z*3.248,v+Z*3.248,.19,.209,'wood',.025,Z)
        beam(c+Z*3.375,v+Z*3.375,.23,.061,'gold',.014,Z)
    node('roof',(0,0,3.445))
    hip_cap(0,0,3.51,3.622,1.24,8,'maple','teal',4)
    for i in range(8):
        a=pi/8+TAU*i/8
        for r,z in [(3.566,3.521),(2.643,3.956),(1.642,4.417)]:
            ball((r*cos(a),r*sin(a),z),.078,'gold',10)
    disc((0,0,4.78),.797,.129,'wood',8)
    disc((0,0,4.877),.599,.126,'teal',8)
    finial((0,0,4.902),.932)
def swag(a,b,fall,width,m):
    """Double-faced curved hanging cloth with alternating stitched folds."""
    a,b=V(a),V(b)
    v=(b-a).normalized()
    n=Z.cross(v).normalized()
    rs=[]
    for i in range(27):
        t=i/26
        p=a.lerp(b,t)-Z*(fall*4*t*(1-t))
        d=width*(.41+.59*sin(pi*t))
        rs.append([p+k*n-Z*(j*d/6)+n*(.034*cos(2.61*j+17*t)+.10*sin(pi*t)) for k,inds in [(-.011,range(7)),(.011,range(6,-1,-1))] for j in inds])
    rows(rs,m,True)
def stage():
    node('stage')
    floor_oct(32,4.67,.527)
    for i in range(-17,18):
        x=.257*i
        l=sqrt(4.558**2-x*x)
        box((x,0,.627),(.253,2*l,.10),'wood' if i%5 else 'end',.009)
    arc((0,0,.657),4.473,4.701,.132,0,TAU,'gold',56,False,.022)
    node('canopy',(0,0,3.657))
    points=[V((4.23*cos(t),4.23*sin(t),3.698)) for t in [radians(i) for i in [196,135,90,45,-16]]]
    apex=V((0,0,4.951))
    for i,p in enumerate(points):
        column(p.x,p.y,.649,p.z-.649,1)
        finial(p,.946)
        beam(p,apex,.176,.178,'wood',.023,Z)
        beam(p+Z*.085,apex+Z*.085,.12,.036,'gold',.01,Z)
        if i>0:
            q=points[i-1]
            beam(p,q,.122,.124,'wood',.014,Z)
            swag(q,p,.487,.54,'sea' if i%2 else 'fabric')
        if i in [0,4]:
            swag(p,apex,.527,.606,'sea' if i==4 else 'fabric')
            x=p.x-.25*(1 if p.x>0 else -1)
            box((x,p.y,3.078),(.25,.104,1.291),'sea' if i==0 else 'fabric',.018)
    finial(apex,.964)
    for row in range(2):
        for col in range(4):
            node('measure_%d_%d'%(row+1,col+1),((col-1.5)*1.43,(row-.5)*1.33,.677),'stage')
    for i in range(7):node('performer_%d'%(i+1),((i-3)*1.038,.93,.679),'stage')

def vane():
    node('mast')
    for z,r,h,m in ((.13,.854,.26,'stone'),(.326,.687,.16,'light'),(.48,.56,.179,'stone'),(.575,.44,.057,'gold')):
        disc((0,0,z),r,h,m,12)
    roundstem((0,0,.59),[(0,.342),(.19,.342),(.408,.308),(.525,.28),(.556,.311),(.589,.311),(.65,.26)],'stone',10,Z,False)
    for i in range(8):
        a=i*TAU/8
        u=V((sin(a),-cos(a),0))
        rod(u*.31+Z*.54,u*.256+Z*1.153,.065,'light',8)
        rod(u*.32+Z*.91,u*.334+Z*.91,.049,'gold',8)
    roundstem((0,0,1.13),[(0,.302),(.045,.323),(.092,.323),(.14,.218),(.181,.208),(.236,.263),(.298,.263)],'brass',16)
    roundstem((0,0,1.38),[(0,.224),(.31,.179),(1.36,.163),(1.65,.18),(1.78,.219)],'wood',16)
    for z,r in [(1.44,.24),(1.54,.2),(2.75,.196),(2.88,.235),(3.108,.216)]:disc((0,0,z),r,.082,'gold',18)
    pennant(0,-.197,2.74,.376,.765)
    # Medallion remains fixed for the camera-facing notation.
    for s in [-1,1]:
        arc((.704*s,0,2.946),.493,.631,.148,pi*.5 if s>0 else 0,pi if s>0 else pi*.5,'wood',16,True,.021)
        rod((s*.657,0,3.445),(s*.657,0,3.919),.079,'brass',12)
        for z in (3.55,3.719):disc((s*.657,0,z),.109,.052,'gold',12)
        ball((s*.657,0,3.927),.099,'gold',10,.12)
    node('notation_plate',(0,0,4.05))
    disc((0,0,4.05),.647,.201,'wood',48,Y)
    for s in [-1,1]:
        arc((0,s*.114,4.05),.513,.603,.116,0,TAU,'gold',42,True,.021)
        disc((0,s*.118,4.05),.519,.047,'fabric',42,Y)
        arc((0,s*.144,4.05),.46,.479,.015,0,TAU,'maple',42)
        for i in range(4):
            a=i*TAU/4
            ball((.564*cos(a),s*.171,4.05+.564*sin(a)),.059,'brass',10)
    node('mast')
    roundstem((0,0,4.58),[(0,.183),(.135,.183),(.161,.14),(.208,.128),(.245,.143),(.274,.143),(.299,.092),(.864,.077)],'brass',16)
    node('vane',(0,0,5.29))
    rod((-1.069,0,5.29),(.966,0,5.29),.038,'gold')
    for i in range(6):
        q=-.99+.095*i
        for s in [-1,1]:
            plaque([(q,5.29),(q-.16,5.29+s*.203),(q-.071,5.29+s*.203),(q+.089,5.29)],0,.073,'gold' if i%2 else 'brass')
    plaque([(.522,5.051),(.706,5.29),(.522,5.529),(1.132,5.29)],0,.101,'brass')
    for y in (-.053,.053):plaque([(.613,5.117),(.748,5.29),(.613,5.463),(1.074,5.29)],y,.012,'gold')
    for x in (-.197,.197):disc((x,0,5.29),.068,.058,'brass',12,X)
    disc((0,0,5.29),.146,.228,'gold',16)
    finial((0,0,5.377),1.12)
    rod((0,0,5.9),(0,0,6.095),.065,'gold',12,.008)
    rod((.352,0,5.29),(.352,0,5.049),.021,'brass',10)
    # Cloth folds are volumetric. Opposite sides remain visible in a headwind.
    for j,m in enumerate(('gold','sea')):
        rings=[]
        for i in range(23):
            t=i/22
            a=.35+1.25*t
            zz=5.009-.329*t+.065*cos(t*3.74*pi)
            y=.082*sin(t*TAU)
            h=.132*(1-t**3)*(1-.236*j)+.009
            d=.018+.008*j
            rings.append([(a,y-d,zz-h),(a,y+d,zz-h),(a,y+d,zz+h),(a,y-d,zz+h)])
        rows(rings,m,True)

def tuner():
    node('tower')
    disc((0,0,.139),1.077,.278,'stone',8)
    disc((0,0,.332),.996,.117,'light',8)
    roundstem((0,0,.333),[(0,.947),(.18,.92),(1.039,.578),(1.14,.555)],'stone',8,Z,False,pi/8)
    disc((0,0,.469),.966,.126,'tan',8)
    for i in range(8):
        a=TAU*(i+.5)/8
        u=V((sin(a),-cos(a),0))
        p=u*.962+Z*.327
        q=u*.586+Z*1.374
        beam(p,q,.148,.133,'light',.021,Z)
        beam(p+u*.077,q+u*.077,.057,.017,'teal',0,Z)
        ball(q,.068,'gold',10)
    for z,r,h,m in [(1.39,.627,.091,'gold'),(1.471,.646,.129,'stone'),(1.555,.568,.058,'tan'),(1.63,.386,.109,'brass'),(1.693,.33,.074,'gold')]:
        disc((0,0,z),r,h,m,12)
    node('frequency_plate',(0,-.91,.67))
    box((0,-.845,.691),(1.154,.296,.539),'sea',.06)
    box((0,-1.009,.691),(1.095,.13,.449),'gold',.038)
    box((0,-1.083,.691),(.993,.04,.374),'fabric',.015)
    for s in [-1,1]:
        for t in [-1,1]:ball((.469*s,-1.11,.691+.143*t),.02,'brass',8)
    arc((0,-.776,.788),.337,.443,.089,0,pi,'sea',24,True,.018)
    arc((0,-.831,.788),.402,.432,.052,0,pi,'gold',24)
    node('fork',(0,0,2.074))
    roundstem((0,0,1.673),[(0,.236),(.075,.223),(.248,.095),(.348,.095),(.412,.145),(.491,.143),(.565,.126)],'brass',20)
    ball((0,0,1.923),.182,'gold',18,.13)
    arc((0,0,2.752),.296,.553,.261,pi,TAU,'gold',52,True,.051)
    arc((0,-.129,2.752),.351,.375,.013,pi,TAU,'brass',42)
    for s in [-1,1]:
        x=s*.4245
        box((x,0,3.578),(.257,.261,1.678),'gold',.045)
        box((x-s*.063,-.129,3.527),(.024,.014,1.579),'brass')
        for z,r,h,m in [(4.328,.174,.088,'brass'),(4.386,.172,.056,'gold'),(4.574,.138,.355,'gold'),(4.742,.14,.037,'brass')]:
            disc((x,0,z),r,h,m,16)
        ball((x,0,4.756),.125,'gold',14,.101)

def echo_wall():
    node('wall')
    for i in range(8):
        box(((i-3.5)*.768,0,.177),(.761,.8,.354),'stone',.031)
    box((0,0,.386),(6.312,.768,.12),'light',.032)
    box((0,.113,.643),(6.288,.333,.409),'wood',.032)
    # Five banks of pipes correspond to five input pads, left to right.
    def height(x):return 1.357+.392*(.5+.5*cos(x*pi/2.71))
    for i in range(25):
        x=(i-12)*.241
        z=height(x)
        box((x,0,(z+.442)/2),(.236,.386,z-.439),'dark')
        box((x,-.207,(z+.442)/2),(.197,.159,z-.489),'wood',.02)
        for z1 in (.539,z-.163):box((x,-.275,z1),(.172,.041,.055),'brass',.009)
        if i%5==2:
            ball((x,-.293,z-.182),.07,'gold',10)
            for t in [-1,1]:box((x+.109*t,-.301,(z+.473)/2),(.022,.058,z-.506),'gold')
    for i in range(15):
        x=(i-7)*.403
        l=x-.2015;r=x+.2015
        beam((l,0,height(l)+.031),(r,0,height(r)+.031),.178,.712,'stone',.016)
        for s in (-1,1):beam((l,.286*s,height(l)-.083),(r,.286*s,height(r)-.083),.047,.103,'brass')
    for s in (-1,1):
        x=s*3.21
        base_stone(x,0,0,1.254)
        roundstem((x,0,.32),[(0,.558),(.178,.461),(.791,.339),(1.252,.332)],'stone',4,Z,False,pi/4)
        box((x,-.292,.951),(.174,.054,.762),'sea',.02)
        box((x,0,1.466),(.71,.755,.162),'light',.034)
        box((x,0,1.603),(.585,.63,.141),'stone',.021)
        hip_cap(x,0,1.732,.416,.132,4,'teal','gold')
        finial((x,0,1.831),.584)
        arc((s*2.523,-.388,1.1),.577,.695,.213,1.5*pi if s==1 else pi,TAU if s==1 else 1.5*pi,'light',16,True,.012)
    for i in range(5):
        x=(i-2)*1.205
        node('pad_%02d'%(i+1),(x,-.618,.214))
        box((x,-.667,.169),(1.13,.581,.312),'stone',.043)
        box((x,-.667,.323),(1.079,.574,.072),'gold',.021)
        box((x,-.667,.372),(.978,.481,.071),'teal',.023)
        for s in (-1,1):box((x+s*.411,-.667,.408),(.026,.345,.016),'gold')

def bell_at(c,k=1,n=24):
    """Cast bell skirt and lip with an open, shadowed underside."""
    prof=[(.168,.067),(.118,.156),(.077,.196),(-.08,.219),(-.156,.249),(-.234,.339),(-.274,.362),(-.305,.36),(-.306,.314),(-.234,.292),(-.141,.216),(.048,.16),(.08,.045)]
    roundstem(c,[(z*k,r*k) for z,r in prof],'gold',n)
    for z,r in ((-.243,.353),(-.182,.285),(.018,.222)):
        arc(V(c)+Z*z*k,(r-.038)*k,r*k,.026*k,0,TAU,'brass',n,False)

def belltower():
    node('tower')
    floor_oct(8,1.84,.473)
    for i in range(8):
        a=(i+.5)*TAU/8
        u=V((sin(a),-cos(a),0))
        p=u*1.446
        x,y=p.x,p.y
        column(x,y,.51,5.2,.961,'stone')
        for z in (1.85,2.662,4.726,5.446):
            box((x,y,z),(.528,.531,.127),'tan',.023)
            box((x,y,z+.073),(.539,.54,.049),'gold',.013)
        for s in (-1,1):
            v=V((-u.y,u.x,0))*s
            rod(p+u*.17+v*.213+Z*1.095,p+u*.17+v*.213+Z*5.545,.049,'light',8)
        if y<-1.26:pennant(x,y-.246,2.567,.418,1.392)
    # Each load-bearing arcade follows the octagonal plan.
    for i in range(8):
        a=i*TAU/8
        u=V((sin(a),-cos(a),0));v=V((cos(a),sin(a),0))
        p=u*(1.446*cos(pi/8))
        for level in [2.068,4.966]:
            for r0,r1,w,m in [(.386,.56,.266,'stone'),(.363,.406,.28,'gold')]:
                rings=[]
                for j in range(21):
                    d=v*cos(pi*j/20)+Z*sin(pi*j/20)
                    rings.append([p+Z*level+d*r+u*dy for r,dy in [(r0,w/2),(r1,w/2),(r1,-w/2),(r0,-w/2)]])
                rows(rings,m)
            beam(p-v*.568+Z*(level+.569),p+v*.568+Z*(level+.569),.117,.391,'wood',.014)
            beam(p+u*.198+Z*(level+.419),p+u*.198+Z*(level+.667),.192,.11,'gold',.011)
    for z,r,h,m in ((5.698,1.678,.146,'wood'),(5.817,1.849,.186,'stone'),(5.924,1.826,.081,'gold')):
        disc((0,0,z),r,h,m,8)
    roundstem((0,0,5.958),[(0,1.66),(.196,1.633),(.412,1.506),(.624,1.289),(.79,1.004),(.917,.694),(.953,.368)],'brass',24,Z,True,pi/8)
    for i in range(8):
        a=(i+.5)*TAU/8
        u=V((sin(a),-cos(a),0))
        v=V((-u.y,u.x,0))
        rings=[]
        for j in range(16):
            t=pi*j/31
            p=u*1.71*cos(t)+Z*(5.945+1.01*sin(t))
            d=(u*cos(t)*.619+Z*sin(t)).normalized()
            rings.append([p+v*l+d*h for l,h in [(-.071,.039),(.071,.039),(.071,-.078),(-.071,-.078)]])
        rows(rings,'gold')
    disc((0,0,6.943),.42,.184,'brass',16)
    disc((0,0,7.042),.339,.103,'gold',16)
    for r,m in ((.667,'gold'),(.422,'brass')):arc((0,0,7.646),r-.062,r,.105,0,TAU,m,48,True,.015)
    rod((-.794,0,7.646),(.794,0,7.646),.032,'brass',12)
    rod((0,0,7.064),(0,0,8.399),.043,'gold',12)
    ball((0,0,7.646),.161,'gold',16)
    finial((0,0,8.286),.901)
    for s in [-1,1]:
        rod((s*1.351,0,5.357),(s*.418,0,5.357),.102,'brass',16)
        disc((s*.76,0,5.357),.145,.118,'gold',16,X)
    node('bell',(0,0,5.357))
    rod((-.645,0,5.357),(.645,0,5.357),.108,'gold',16)
    rod((0,0,5.357),(0,0,4.753),.087,'brass',16)
    bell_at((0,0,4.47),1.98,40)
    node('clapper',(0,0,4.553),'bell')
    rod((0,0,4.553),(0,0,3.819),.038,'bronze',12)
    ball((0,0,3.801),.137,'brass',16)

def limb(points,radii,m='wood',n=8):
    pts=[V(p) for p in points]
    rings=[]
    x=X.copy()
    for i,p in enumerate(pts):
        z=(pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized()
        if abs(z.dot(x))>.994:x=Y.copy()
        y=z.cross(x).normalized()
        x=y.cross(z).normalized()
        rings.append([p+(x*cos(k*TAU/n)+y*sin(k*TAU/n))*radii[i]*(1+.076*sin(k*5.6+i)) for k in range(n)])
    rows(rings,m,True,pts[-1]-pts[0])

def grove(bells=False):
    node('trunk')
    R=random.uniform
    for j in range(7):
        a=TAU*j/7
        u=V((cos(a),sin(a),0));v=V((-sin(a),cos(a),0));s=R(.61,1.09)
        limb([u*.115+Z*.52,u*.255+Z*.295,u*.422+v*R(-.127,.127)+Z*.127,u*s+Z*.013],[.094,.146,.113,.01],'wood',7)
    limb([(0,0,.017),(.011,0,.23),(.063,0,.47),(-.09,.012,.876),(.021,.02,1.157),(.126,.034,1.436),(-.091,-.04,1.754),(-.082,.019,2.118),(.104,.071,2.665),(.006,.015,3.02)],[.315,.311,.25,.183,.213,.196,.165,.117,.088,.029],'wood',12)
    for i in range(7):
        a=i*TAU/7;u=V((cos(a),sin(a),0));v=V((-sin(a),cos(a),0))
        limb([u*.334+Z*.028,u*.22+v*.065+Z*.546-X*.019,u*.177+v*.048+Z*.862-X*.077,u*.211+X*.067+Z*1.27,u*.179+Z*1.562+X*.056],[.026,.026,.031,.018,.006],'bark' if i%3 else 'end',5)
    # Branch-first silhouette. Shape each canopy as a rosette of folded leaves.
    crowns=[]
    for i in range(7):
        a=i*TAU/7+.125
        u=V((cos(a),sin(a),0));v=V((-sin(a),cos(a),0))
        p=u*R(1.236,1.572)+Z*R(1.79,2.413)
        q=p*.663+Z*.33+v*R(-.22,.23)
        r=V((.072,.024,1.22+.046*i))
        limb([r,r+u*.327+Z*.252,q,p-Z*.149,p+u*.136+Z*.106],[.122,.115,.082,.059,.021])
        branch=q+v*.44-u*.228+Z*.47
        limb([q,q+v*.288+Z*.134,branch],[.061,.048,.017],'wood',7)
        crowns.extend([(p+Z*.267,R(.66,.868)),(branch+Z*.261,R(.542,.71))])
        if bells and i in [0,2,3,5,6]:
            s=p-u*.079-Z*.17
            k=R(.39,.477)
            loc=s-Z*R(.37,.549)
            node('ornament_%02d'%i,s)
            rod(s,loc,.016,'brass',7)
            ball(loc+Z*.077,.05,'brass',8)
            bell_at(loc,k,10)
            ball(loc-Z*.143,.049,'brass',8)
            node('trunk')
    for i in range(4):
        a=i*TAU/4+.33;u=V((cos(a),sin(a),0));v=V((-sin(a),cos(a),0))
        p=u*R(.74,.92)+Z*R(2.766,3.031)
        limb([(-.074,0,1.965),u*.336+v*.148+Z*2.432,p],[.108,.077,.032],'wood',7)
        crowns.append((p+Z*.16,R(.738,.827)))
    crowns.append((Z*3.547,.899))
    node('leaves',(0,0,2.578))
    for p,r in crowns:
        # Interior shade fills the volume without alpha-tested planes.
        ball(p-Z*r*.054,r*.703,'leaf%d'%((5 if bells else 0)+(1 if p.z>2.58 else 0)),8,r*.384)
        for j,(count,d,h) in enumerate([(13,.676,.09),(10,.467,.281),(7,.267,.419),(4,.03,.542)]):
            for i in range(count):
                a=TAU*(i+R(-.256,.256))/count+j*.52
                u=V((cos(a),sin(a),0));v=V((-sin(a),cos(a),0))
                base=p+u*r*(d-.177)+Z*r*(h+R(-.072,.05))
                mid=base+u*r*R(.19,.302)+Z*r*.101
                tip=mid+u*r*R(.217,.358)-Z*r*R(.116,.328)
                w=r*R(.117,.199)
                left=mid-v*w-Z*r*.078
                right=mid+v*w-Z*r*.078
                bottom=mid-Z*r*.121
                colorshift=(-.5 if p.z<2.48 else .27)+(j*.811)+R(.1,1.581)
                m='leaf%d'%((5 if bells else 0)+max(0,min(4,int(colorshift))))
                poly([base,left,tip,right,mid,bottom],[(0,1,4),(1,2,4),(2,3,4),(3,0,4),(0,5,1),(1,5,2),(2,5,3),(3,5,0)],m)
def boulder():
    node('limestone')
    R=random.uniform
    for k,(x,y,r,h) in enumerate(((.012,.166,.886,1.529),(-.663,-.37,.462,.512),(.54,-.518,.54,.449),(.654,.208,.531,.87))):
        angles=[TAU*(i+R(-.287,.287))/10 for i in range(10)]
        rings=[]
        for j,(z,w) in enumerate(((0,.878),(.23,1),(.636,.891),(.874,.657),(1,.349))):
            ring=[]
            for a in angles:
                u=V((cos(a),sin(a),0))
                pt=V((x+.496*r*z-.273*r,y+.131*z,h*z))+u*r*w*R(.864,1.04)
                if j:pt.z+=h*R(-.061,.06)+.175*r*cos(a)*sin(z*pi)
                ring.append(pt)
            rings.append(ring)
        faces=[];colors=[]
        for j in range(4):
            for i in range(10):
                a=10*j+i;b=10*j+(i+1)%10;c=b+10;d=a+10
                faces.extend([(a,b,c),(a,c,d)])
                for _ in range(2):
                    m=random.choice((('rock','rock3','rock4','rock'),('rock','rock1','rock4','rock2'),('stone','rock2','rock4','stone'),('stone','rock1','rock2','rock1'))[j])
                    colors.append(m)
        faces.extend([tuple(reversed(range(10))),tuple(range(40,50))]);colors.extend(['rock3','stone'])
        poly([pt for ring in rings for pt in ring],faces,colors)
        if k in [0,3]:
            for i in [1,4,6,8]:
                a,b=rings[1][i],rings[2][i]
                limb([a.lerp(b,t)+V((.007,-.014,.001)) for t in [0,.34,.71,1]],[.009,.023,.015,.004],'moss',5)
def signpost():
    node('post')
    box((0,0,.605),(.255,.247,1.21),'wood',.034)
    box((0,0,.472),(.287,.281,.087),'brass',.019)
    for s in (-1,1):ball((s*.087,-.146,.474),.028,'gold',10)
    hip_cap(0,0,1.207,.272,.151,8,'sea','brass')
    finial((0,0,1.351),.284)
    node('signboard',(0,-.139,.839))
    for y,w,h,r,d,m in ((-.137,1.847,.669,.128,.172,'wood'),(-.221,1.795,.622,.12,.035,'brass'),(-.241,1.727,.568,.097,.028,'fabric')):
        points=[]
        for j in range(4):
            x0=(w/2-r)*(1 if j in (0,3) else -1)
            z0=(h/2-r)*(1 if j<2 else -1)
            points.extend([(x0+r*cos(t*pi/2),.841+z0+r*sin(t*pi/2)) for t in (j+i/5 for i in range(6))])
        plaque(points,y,d,m)
    for s in (-1,1):
        for t in (-1,1):
            p=(s*.783,-.261,.841+t*.204)
            disc(p,.042,.022,'brass',12,Y)
            ball(p,.033,'gold',10)
def bridge():
    # Endpoints +/-5.5 m. The underside is below the flush walkable end sills.
    node('abutments')
    for s in [-1,1]:
        for u in [-1,1]:
            x=s*1.519;y=u*5.079
            box((x,y,-.495),(.631,.751,.993),'stone',.044)
            box((x,y,-.95),(.707,.823,.23),'stone',.027)
            box((x,y,-.08),(.696,.815,.193),'tan',.022)
            box((x,y,.412),(.558,.637,.876),'stone',.039)
            box((x,y,.831),(.603,.693,.183),'light',.022)
            box((x,y,.954),(.522,.577,.116),'stone',.022)
            disc((x,y,1.025),.204,.097,'brass',12)
            ball((x,y,1.095),.163,'gold',12,.134)
            if u<0:pennant(x,y-.376,.812,.358,.811)
        for i in range(11):
            a=pi*i/11+.004;b=pi*(i+1)/11-.004
            arc((0,s*5.114,-1.34),1.115,1.388,.701,a,b,'stone' if i%2 else 'tan',3,True,.018)
    node('walkway')
    for j in range(20):
        y=(j-9.5)*.549
        box((0,y,-.077),(2.985,.547,.136),'tan')
        n=3 if j%2==0 else 4
        for i in range(n):
            width=2.987/n
            box(((i-(n-1)/2)*width,y,-.054),(width-.006,.542,.128),'stone',.017)
    for s in (-1,1):
        x=s*1.519
        for j in range(6):
            y=(j-2.5)*1.624
            box((x,y,-.131),(.428,1.621,.34),'stone',.022)
            arc((x,y,0),.1,.141,.023,0,TAU,'brass',12,False)
    node('rails')
    for s in (-1,1):
        x=s*1.519
        for z,w in ((.163,.119),(.679,.179)):
            box((x,0,z),(w,10.061,w),'wood',.021)
        for j in range(7):
            y=(j-3)*1.259
            box((x,y,.41),(.218,.226,.76),'wood',.024)
            for z in (.131,.678,.81):box((x,y,z),(.248,.245,.082),'brass',.013)
            ball((x,y,.867),.095,'gold',8,.059)
def lantern():
    node('shaft')
    base_stone(0,0,0,.726)
    roundstem((0,0,.319),[(0,.188),(.166,.104),(2.247,.093),(2.35,.179)],'wood',12)
    for z,r,h in [( .429,.18,.101),(.525,.143,.034),(2.491,.135,.045),(2.59,.163,.104),(2.672,.141,.069)]:
        disc((0,0,z),r,h,'brass',16)
    node('lamp',(0,0,3.033))
    roundstem((0,0,2.673),[(0,.132),(.084,.308),(.137,.389),(.195,.389),(.222,.351)],'brass',12)
    disc((0,0,2.859),.394,.041,'gold',12)
    disc((0,0,3.12),.321,.53,'glow',12)
    for i in range(8):
        a=(i+.5)*TAU/8
        u=V((cos(a),sin(a),0))
        rod(u*.339+Z*2.86,u*.37+Z*3.448,.039,'brass',8)
        ball(u*.339+Z*2.922,.056,'gold',8)
    disc((0,0,3.415),.441,.081,'gold',12)
    hip_cap(0,0,3.521,.677,.297,12,'brass','gold')
    finial((0,0,3.804),.638)

models={'L004':station_wheel,'B001':lambda:workshop(0),'B002':lambda:workshop(1),
        'B003':lambda:workshop(2),'B004':stage,'B005':gazebo}
models.update({'L001':vane, 'L002':tuner, 'L003':echo_wall, 'L005':belltower})
models.update({'P001':grove, 'P002':lambda:grove(True), 'P003':boulder, 'P004':signpost, 'P005':bridge, 'P006':lantern})
for key in args[1:] or models:
    reset(key)
    models[key]()
    finish(key)
