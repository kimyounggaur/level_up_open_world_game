"""Create original Level Up musician rigs, instruments and movement clips.

Blender 4.3 CLI
blender -b --factory-startup -t 2 -P tools/remaster3d/characters.py -- ../masters [C001 I001 ...]
All measurements in metres. Blender Z is up, -Y faces the audience.
Separate source characters and standalone instruments use the same shape definitions.
"""
import bpy, sys, os, math, random
from math import cos, sin, pi, sqrt, radians, atan2
from mathutils import Vector as V, Matrix, Quaternion, Euler
from pathlib import Path
from functools import lru_cache
argv = sys.argv[sys.argv.index('--')+1:]
out = Path(argv[0]).resolve()
out.mkdir(exist_ok=True, parents=True)
ids=argv[1:] or [f'{kind}{i:03d}' for i in range(1,9) for kind in ('C','I')]
I=Matrix.Identity(4)
def R(x=0,y=0,z=0):
    return Euler((x,y,z)).to_matrix().to_4x4()
def T(v): return Matrix.Translation(v)
def mix(a,b,t):return tuple(x*(1-t)+y*t for x,y in zip(a,b))
def off(p,x=0,y=0,z=0): return tuple(V(p)+V((x,y,z)))
def mid(a,b,t=.5): return tuple(V(a).lerp(V(b),t))
def lerp(a,b,t): return a+(b-a)*t
def tangent(x):return V(x).normalized()
def smooth(points,n=3):
    pts=list(map(V,points))
    ans=[]
    for i in range(len(pts)-1):
        a,b,c,d=pts[max(i-1,0)],pts[i],pts[i+1],pts[min(i+2,len(pts)-1)]
        for k in range(n):
            t=k/n
            ans.append((b*2+(-a+c)*t+(a*2-b*5+c*4-d)*t*t+(-a+b*3-c*3+d)*t*t*t)*.5)
    return ans+[pts[-1]]
@lru_cache(None)
def col(h):
    h=h.lstrip('#')
    return tuple((int(h[i:i+2],16)/255)**2.2 for i in (0,2,4))
def tone(h,v=1): return tuple(min(1,x*v) for x in (col(h) if type(h)==str else h))
def transform(m=I,group='root'):
    global xf,g
    xf=m;g=group
def use(group):
    global g
    g=group

def bone(name,pt,parent=None):
    bones[name]=(V(pt),parent)
def part(name,p):
    global g
    bone(name,xf@V(p),g)
    use(name)

def rows(rings,c,cap=True,loop=False,shade=None,mat=0):
    """Generate an indexed ring loft, with deterministic vertex tint and UVs."""
    n=len(rings[0])
    first=len(vertices)
    for j,ring in enumerate(rings):
        color=tone(c,shade[j] if shade else 1)
        for k,v in enumerate(ring):
            vertices.append(tuple(xf@V(v)))
            colors.append(color+(1,))
            groups.setdefault(g,[]).append(len(vertices)-1)
            uvs.append((k/n,j/max(1,len(rings)-1)))
    for j in range(len(rings) if loop else len(rings)-1):
        lo=first+j*n;hi=first+((j+1)%len(rings))*n
        for k in range(n):
            kk=(k+1)%n
            faces.append((lo+k,lo+kk,hi+kk,hi+k))
            slots.append(mat)
    if cap and not loop:
        last=len(vertices)-n
        faces.extend([tuple(range(first+n-1,first-1,-1)),tuple(range(last,last+n))])
        slots.extend([mat,mat])
def loft(c,levels,n=20,mat=0,waves=0,squash=1,angle=(0,2*pi),cap=True):
    # z, half width, depth, y offset, x offset, value
    rings=[];vs=[]
    a,b=angle
    full=abs(b-a-2*pi)<.00001
    def powf(u):return math.copysign(abs(u)**squash,u)
    for level in levels:
        z,w,d=level[:3]
        y=level[3] if len(level)>3 else 0
        x=level[4] if len(level)>4 else 0
        vs.append(level[5] if len(level)>5 else 1)
        ring=[]
        for i in range(n):
            q=a+(b-a)*i/(n if full else n-1)
            f=1+waves*(cos(6*q)+.45*sin(11*q+z))
            ring.append((x+w*powf(sin(q))*f,y-d*powf(cos(q))*f,z))
        if not full:
            ring+= [(x+.88*(p[0]-x),y+.87*(p[1]-y),z) for p in reversed(ring)]
        rings.append(ring)
    rows(rings,c,cap=cap,shade=vs,mat=mat)
def oval(p,r,c,n=14,h=8,rot=None,mat=0):
    p=V(p)
    if type(r) in (int,float):r=(r,r,r)
    m=rot if rot is not None else I
    rings=[]
    for j in range(h+1):
        phi=(j/h-.5)*(pi-.045)
        rings.append([p+m@V((r[0]*cos(phi)*cos(i*2*pi/n),r[1]*cos(phi)*sin(i*2*pi/n),r[2]*sin(phi))) for i in range(n)])
    rows(rings,c,shade=[.82+.18*j/h for j in range(h+1)],mat=mat)
def stroke(pts,r,c,n=8,mat=0,soft=0,depth=1,axis=None,loop=False):
    pts=list(map(V,pts))
    if type(r) in (float,int):r=[r]*len(pts)
    if soft:
        s=[]
        for i in range(len(r)-1):s.extend(lerp(r[i],r[i+1],k/soft) for k in range(soft))
        r=s+[r[-1]]
        pts=smooth(pts,soft)
    rings=[]
    prev=None
    for i,p in enumerate(pts):
        t=tangent(pts[(i+1)%len(pts) if loop else min(i+1,len(pts)-1)]-pts[i-1 if loop or i else 0])
        if prev is None:
            u=V(axis) if axis else (V((1,0,0)) if abs(t.x)<.85 else V((0,1,0)))
        else:u=prev
        v=t.cross(u).normalized()
        if v.length<.01:v=t.orthogonal().normalized()
        u=v.cross(t).normalized()
        prev=u
        rings.append([p+(u*cos(2*pi*k/n)+v*depth*sin(2*pi*k/n))*r[i] for k in range(n)])
    rows(rings,c,mat=mat,loop=loop)
def wire(pts,r,c,metal=0):
    stroke(pts,r,c,n=6,mat=metal,soft=3)
def ring(p,a,b,r,c,rot=I,mat=0,n=32,warp=0):
    pts=[V(p)+rot@V((a*sin(2*pi*i/n),-b*cos(2*pi*i/n),warp*cos(4*pi*i/n))) for i in range(n)]
    stroke(pts,r,c,n=6,mat=mat,loop=True)
def box(p,d,c,mat=0,rot=I):
    x,y,z=d[0]/2,d[1]/2,d[2]/2
    b=min(d)*.14
    def rr(h,m):
        X=x-m;Y=y-m
        return [V(p)+rot@V((u,v,h)) for u,v in [(-X+b,-Y),(X-b,-Y),(X,-Y+b),(X,Y-b),(X-b,Y),(-X+b,Y),(-X,Y-b),(-X,-Y+b)]]
    rows([rr(-z,b),rr(-z+b,0),rr(z-b,0),rr(z,b)],c,mat=mat)
def disc(p,r,h,c,mat=1):
    x,y,z=p;stroke([(x,y,z-h/2),(x,y,z+h/2)],r,c,n=32,mat=mat)
def stud(p,r=.008,c='f2bc6e'):
    oval(p,r,c,n=10,h=5,mat=1)
gold='e8af58';sun='ffda91';leather='754332';cream='ffe9c6';dark='462822';wood='c47439';ivory='fff4dc';brass='bc7440';silver='ced9dd'
def string_instrument(bass=False):
    # Body outline and binding around a wood soundboard.
    profile=[(-.160,.015),(-.151,.061),(-.13,.098),(-.086,.115),(-.049,.111),(-.017,.089),(.009,.071),(.028,.071),(.067,.088),(.097,.084),(.119,.064),(.132,.021)]
    body=smooth(profile,3)
    def side(y,scale):
        return [(x*scale,y,z*scale) for z,x in body]+[(-x*scale,y,z*scale) for z,x in reversed(body)]
    rows([side(y,k)for y,k in [(.038,.95),(.037,1),(.03,1.008),(-.031,1.008),(-.037,1),(-.038,.96)]],leather)
    rows([side(-.038,.99),side(-.04,.982)],wood if not bass else 'ac4f29')
    for s,r,c in [(1,.0021,cream),(.966,.0012,brass)]:stroke(side(-.04,s),r,c,n=6,loop=True)
    box((0,-.016,.243),(.045,.035,.269),leather)
    box((0,-.038,.232),(.044,.014,.263),'472723')
    box((0,-.025,.405),(.061,.024,.094),wood)
    box((0,-.044,.359),(.045,.007,.006),cream)
    if bass:
        oval((0,-.031,.459),(.026,.019,.024),leather)
        for s in [-1,1]:
            wire([(s*.044,-.043,.04),(s*.061,-.043,.028),(s*.055,-.043,-.013),(s*.066,-.043,-.037),(s*.078,-.043,-.031)],.0034,'23120f')
        stroke([(0,0,-.139),(0,0,-.226)],.004,'504745',mat=1)
        oval((0,0,-.226),(.009,.009,.004),dark)
    else:
        stroke([(0,-.039,.046),(0,-.042,.046)],.036,'2d1911',n=32)
        for radius,color in [(.036,cream),(.04,dark),(.043,'f5c673')]:
            ring((0,-.043,.046),radius,radius,.00138,color,R(pi/2))
        for j in range(1,14):box((0,-.046,.358-.451*(1-2**(-j/12))),(.045,.0014,.0018),silver,1)
    box((0,-.043,-.076),(.09,.012,.021),dark)
    box((0,-.05,-.075),(.073,.005,.004),cream)
    for s in (-1,1):
        for j in range(2):
            z=.389+j*.038
            stroke([(s*.012,-.042,z),(s*.042,-.042,z)],.0032,silver,n=7,mat=1)
            oval((s*.043,-.042,z),(.006,.008,.011),'e0a45b',n=8,h=5)
            stud((s*.015,-.044,z),.005)
    for i in range(4):
        x=(i-1.5)*.009
        stroke([(x*1.36,-.054,-.08),(x,-.048,.361),((1 if x>0 else -1)*.015,-.044,.389 if abs(x)>.01 else .427)],.00095,ivory,n=5)
    for label,point in [('anchor_strap',(0,0,-.153)),('anchor_strum',(0,-.05,.045)),('anchor_neck',(0,-.045,.265))]:
        bone(label,xf@V(point),g)
def instrument(i):
    def anchor(name,pos):bone(name,xf@V(pos),g)
    if i in (1,5):string_instrument(i==5)
    if i==2:
        anchor('anchor_handle',(0,0,.092))
        loft('efbd60',[(-.135,.116,.116),(-.12,.117,.117),(-.112,.1,.1),(-.084,.078,.078),(.004,.053,.053),(.023,.036,.036),(.032,.011,.011)],32,mat=1,cap=False)
        loft('af6b32',[(.028,.017,.017),(.016,.033,.033),(-.015,.052,.052),(-.084,.069,.069),(-.117,.099,.099),(-.135,.116,.116)],32,mat=1,cap=False)
        for z,r in [(-.13,.115),(-.105,.096),(-.01,.059),(.023,.035)]:
            ring((0,0,z),r,r,.004,sun,mat=1)
        stroke([(0,0,.016),(0,0,.159)],[.014,.021],leather,n=16)
        for z in [.032,.05,.145,.158]:disc((0,0,z),.024,.009,gold)
        oval((0,0,.168),(.029,.029,.017),gold,mat=1)
        part('clapper',(0,0,.014))
        stroke([(0,0,.014),(0,0,-.139)],.0045,brass,n=8,mat=1)
        oval((0,0,-.139),.025,brass,mat=1)
    if i==3:
        anchor('anchor_lip',(0,0,.014))
        anchor('anchor_support',(-.188,0,0))
        anchor('anchor_thumb',(-.41,0,-.012))
        stroke([(-.604,0,0),(.076,0,0)],.0118,silver,n=20,mat=1)
        for x in [-.603,-.509,-.463,-.209,-.176,-.114,.07,.077]:
            ring((x,0,0),.014,.014,.0027,ivory,R(0,pi/2),1,18)
        oval((0,0,.008),(.024,.018,.0076),'ede8d8',mat=1)
        oval((0,0,.014),(.007,.005,.002),dark)
        stroke([(-.59,-.012,0),(-.198,-.012,0)],.0025,silver,mat=1)
        for j in range(14):
            x=-.569+.026*j
            stroke([(x,-.012,0),(x,0,.015)],.0025,silver,mat=1)
            oval((x,0,.015),(.009,.01,.003),ivory,10,5,mat=1)
            stud((x,0,.017),.004,gold)
    if i==4:
        anchor('anchor_rim',(.132,0,0))
        anchor('anchor_palm',(-.096,-.035,0))
        stroke([(0,.033,0),(0,-.033,0)],.139,wood,n=32)
        stroke([(0,-.033,0),(0,-.035,0)],.13,cream,n=32)
        for y in [-.034,.034]:
            ring((0,y,0),.136,.136,.008,brass,R(pi/2),1)
        for j in range(9):
            t=j*2*pi/9
            p=(sin(t)*.145,0,cos(t)*.145)
            anchor('axis_jingle_%02d'%j,p)
            for s in [-1,1]:
                oval(off(p,y=s*.008),(.025,.006,.026),gold,n=10,h=5,mat=1)
            stud(off(p,y=-.033),.004,ivory)
    if i==5:
        anchor('anchor_endpin',(0,0,-.23))
        anchor('anchor_pluck',(0,-.05,.045))
    if i==6:
        for side in [-1,1]:
            box((side*.085,0,0),(.03,.04,.302),leather)
        for j in range(5):
            c=['b76843','d58049','de9053','efa657','f6bc65'][j]
            z=(j-2)*.057
            box((0,-.03,z),(.342-j*.038,.034,.05),c)
            for side in [-1,1]:
                stud((side*(.116-j*.012),-.049,z),.006)
            bone('bar_%d'%(j+1),xf@V((0,-.049,z)),g)
    if i==7:
        anchor('anchor_loop',(0,0,.183))
        anchor('anchor_tap',(.106,0,-.071))
        stroke([(-.089,0,-.086),(.104,0,-.086),(.111,0,-.076),(.01,0,.108),(0,0,.114),(-.01,0,.108),(-.111,0,-.072)],.007,silver,n=12,mat=1)
        wire([(-.012,0,.106),(0,0,.183),(.012,0,.106)],.003,leather)
    if i==8:
        anchor('anchor_hit_l',(.08,0,.111))
        anchor('anchor_hit_r',(-.08,0,.111))
        anchor('anchor_strap_l',(.199,0,.09))
        anchor('anchor_strap_r',(-.199,0,.09))
        disc((0,0,0),.197,.202,'ba4b36',0)
        for s in [-1,1]:
            disc((0,0,s*.105),.195,.011,cream,0)
            ring((0,0,s*.109),.198,.198,.012,leather)
            ring((0,0,s*.092),.199,.199,.004,gold,mat=1)
        for j in range(12):
            t=2*pi*j/12
            pts=[(.2*sin(t+b),-.2*cos(t+b),z)for b,z in [(-.18,.095),(0,-.095),(.18,.095)]]
            stroke(pts,.0035,sun,n=5)
            stud(pts[1],.007,gold)
def mallet(a,b,h):
    stroke([a,b],.004 if h==7 else .008,silver if h==7 else 'c8884a',mat=1 if h==7 else 0)
    stroke([mid(a,b,-.14),mid(a,b,.14)],.008 if h==7 else .012,leather)
    if h!=7:oval(b,.02 if h==8 else .023,'ffd48b',n=12,h=7)


# Main, lining, hair, highlights, waist, skin.
PALETTES=[('a17790','6a4261','583224','975437','704633','ffbf91'),
 ('dfa44b','9f6328','75402c','ab6233','6d4931','ffc794'),
 ('789371','445b50','4b2a22','814528','e4ca97','ffc494'),
 ('365d76','224157','3c221d','623326','70442a','cf8355'),
 ('a16c3f','7d492d','d7c3ac','fff0d3','54372a','e29b71'),
 ('ce8a45','904d2d','943f1e','cf642c','805035','f9bb86'),
 ('8c789c','594a6d','302229','5b3538','473543','efac81'),
 ('28595b','1a4044','3c221e','6d3526','49362c','d98858')]
def head(i):
    use('head')
    # Chin, jaw, cheek, brow and hairline profile
    loft(skin,[(1.303,.026,.039,-.069),(1.315,.065,.076,-.048),(1.346,.116,.105,-.037),(1.386,.151,.131,-.018),(1.434,.17,.149,-.007),(1.495,.175,.161), (1.546,.169,.153),(1.609,.119,.128),(1.634,.048,.085)],32)
    oval((0,-.152,1.406),(.012,.012,.013),skin)
    oval((0,-.16,1.398),(.005,.003,.002),tone(skin,.74),10,4)
    use('jaw')
    wire([(-.033,-.144,1.373),(-.017,-.148,1.367),(0,-.149,1.365),(.017,-.148,1.367),(.033,-.144,1.373)], [.001,.0026,.0026,.0026,.001],'8b4033')
    for s in [-1,1]:
        use('head')
        oval((s*.164,0,1.404),(.031,.03,.049),skin)
        oval((s*.183,-.02,1.405),(.013,.011,.027),tone(skin,.7),12,6)
        if i in (2,7):
            stud((s*.18,-.016,1.368),.009)
        wire([(s*.033,-.156,1.491),(s*.065,-.148,1.503),(s*.087,-.14,1.505),(s*.107,-.127,1.497)], [.003,.008,.007,.002],hair)
        for j in range(3):
            x=s*(.084+j*.012)
            oval((x,-.145*sqrt(1-(x/.166)**2)-.0125,1.399+.003*(j%2)),.0026,tone(skin,.54),n=6,h=4)
        # Eyes, dark iris with an amber inner part and clear catchlights.
        side='l' if s>0 else 'r'
        use('eyes_'+side)
        p=(s*.071,-.14,1.445)
        rot=R(0,0,s*.39)
        def eye(x,y,z,rad,color):oval(V(p)+rot@V((x,y,z)),rad,color,16,9,rot)
        eye(0,0,0,(.036,.011,.031),ivory)
        eye(-.002*s,-.008,0,(.023,.007,.029),'62341e' if i not in (3,7) else '324c46')
        eye(-.002*s,-.014,-.012,(.014,.002,.012),'b56d36' if i not in (3,7) else '56847a')
        eye(-.002*s,-.014,.003,(.016,.003,.022),'271918')
        eye(-.009,-.018,.014,(.0065,.002,.0065),'ffffff')
        eye(.008,-.017,-.011,(.0029,.001,.0029),ivory)
        wire([V(p)+rot@V((s*x,-.012,z)) for x,z in [(-.034,.002),(-.022,.023),(-.004,.032),(.021,.029),(.036,.013),(.041,.015)]],[.0015,.004,.005,.0055,.004,.001],dark)
    use('head')
    oval((0,.047,1.535),(.205,.18,.157),hair,24,13)
    oval((0,.103,1.443),(.18,.113,.126),hair,20,9)
    # Curled waxy locks vary between the protagonists.
    rng=random.Random(i*355)
    def lock(pts,r,highlight=False):
        stroke(pts,r,hair if not highlight else tone(hair,1.23),n=9,soft=3,depth=.72)
        if highlight:
            wire([off(p,y=-w*.69) for p,w in zip(pts,r)],[.001,.003,.002,.0006],shine)
    for j in range(13):
        t=1.08+j*(4.12/12)
        a,b=sin(t),-cos(t)
        z=1.32+rng.uniform(-.025,.037)
        if i==7:z=1.302+rng.uniform(-.012,.012)
        if i==6:z+=.06
        drift=rng.uniform(-.05,.038) if i!=7 else -.012
        lock([(.136*a,.12*b,1.617),(.17*a,.156*b,1.54),(.18*a+drift,.16*b+.003,z+.061),(.206*a+drift,.185*b+.019,z)],[.048,.065,.055,.003],j%4==0)
    for s in [-1,1]:
        lock([(s*.018,-.091,1.645),(s*.091,-.137,1.586),(s*.154,-.113,1.533),(s*.198,-.081,1.461)],[.037,.06,.052,.004],True)
        lock([(s*.101,-.091,1.59),(s*.147,-.097,1.535),(s*.16,-.073,1.427),(s*.135,-.075,1.398)],[.035,.052,.031,.002])
        if i!=7:
            lock([(s*.093,-.091,1.6),(s*.132,-.138,1.539),(s*.182,-.112,1.516),(s*.236,-.087,1.539)],[.026,.043,.032,.0025],True)
    lock([(.021,-.096,1.638),(-.022,-.167,1.59),(-.103,-.163,1.531),(-.21,-.105,1.515)],[.027,.057,.036,.002],True)
    lock([(.014,-.107,1.64),(.034,-.168,1.574),(.024,-.185,1.526),(-.016,-.173,1.48)],[.021,.041,.029,.0015],True)
    if i in (4,6):
        for j in range(8):
            t=2*pi*j/8
            lock([(.09*sin(t),.079*cos(t),1.61),(.136*sin(t),.123*cos(t),1.665),(.183*sin(t)+.016,.13*cos(t),1.669),(.21*sin(t)+.052,.16*cos(t),1.725 if j%2 else 1.64)],[.032,.052,.044,.002],j%2==0)
        wire([(-.05,-.001,1.63),(.024,-.02,1.72),(.099,-.014,1.751),(.138,-.005,1.727)],[.021,.012,.006,.0008],hair)
    if i in (1,8):
        transform(T((-.032,.042,1.606))@R(.17,-.23 if i==1 else .12),'head')
        loft(main, [(-.033,.16,.16),(-.026,.191,.191),(-.002,.227,.221),(.038,.233,.218),(.077,.196,.189),(.10,.128,.129),(.112,.034,.032)],32,waves=.022)
        ring((0,0,-.026),.192,.19,.009,lining)
        stroke([(0,0,.104),(.004,.006,.13),(-.009,.006,.149)],[.015,.013,.008],lining,n=12)
        if i==8:oval((0,-.165,-.023),(.158,.071,.017),lining)
        transform(I,'head')
    if i==2:
        oval((0,.204,1.432),(.135,.107,.117),hair,18,9)
        for j in range(7):
            t=j*2*pi/7
            oval((.089*sin(t),.235,1.432+.071*cos(t)),(.051,.071,.053),tone(hair,1+(j%3)*.13))
        ring((0,.173,1.433),.122,.104,.012,gold,R(pi/2),1)
    if i==5:
        oval((0,-.052,1.343),(.152,.114,.083),hair,24,13)
        for s in (-1,1):
            oval((s*.047,-.163,1.391),(.059,.021,.024),shine,14,8,R(0,s*.21,0))
        oval((0,-.158,1.414),(.033,.025,.022),skin)
    if i==7:
        wire([(-.164,-.069,1.539),(-.161,-.063,1.612),(-.084,-.069,1.68),(0,-.073,1.694),(.094,-.065,1.668),(.181,-.053,1.548)],.01,cream)
def boot_and_leg(s,i):
    x=s*(.106 if i not in (5,8) else .123)
    l='l' if s==1 else 'r'
    bone('thigh_'+l,(x,0,.776),'pelvis')
    bone('shin_'+l,(x,-.012,.439),'thigh_'+l)
    bone('foot_'+l,(x,0,.182),'shin_'+l)
    bone('toe_'+l,(x,-.102,.043),'foot_'+l)
    transform(T((x,0,0)),'thigh_'+l)
    short=i==1
    end=.579 if short else .429
    if i in (5,8):end=.41
    if short:oval((0,0,.558),(.064,.067,.16),skin)
    loft(waist,[(end,.088,.098),(end+.028,.101,.106),(end+.055,.098,.113),(end+.107,.107,.111),(.747,.109,.124),(.824,.093,.097)],18,waves=.026)
    loft(tone(waist,1.23),[(end-.012,.089,.101),(end-.007,.102,.108),(end+.033,.104,.11),(end+.04,.095,.106)],18)
    wire([(s*.099,-.042,end+.03),(s*.103,-.04,.69),(s*.092,-.03,.78)],.0025,tone(waist,.67))
    use('shin_'+l)
    if short:
        oval((0,-.009,.435),(.061,.065,.074),skin)
        loft(skin,[(.233,.045,.051),(.325,.058,.066),(.409,.057,.061,-.01),(.448,.061,.061,-.01)],16)
    h=.329 if short else .454
    loft(cream if i not in (4,5,7,8) else waist,[(.158,.044,.045),(.203,.05,.05),(.242,.051,.052),(.269,.056,.057),(h-.03,.064,.069),(h,.061,.063)],18,waves=.022)
    ring((0,0,h-.015),.064,.066,.005,ivory if short else waist)
    if short:
        for j in range(9):
            q=j*pi/8
            stroke([(.051*cos(q),-.053*sin(q),.226),(.062*cos(q),-.066*sin(q),.32)],.0018,ivory,n=5)
    use('foot_'+l)
    shoe=leather if i not in (3,7,8) else dark
    loft('3f251f',[(.003,.069,.111,-.034),(.009,.073,.119,-.038),(.027,.074,.121,-.038),(.033,.072,.119,-.038)],18,squash=.75)
    loft(shoe,[(.029,.071,.117,-.038),(.045,.072,.115,-.038),(.071,.069,.109,-.043),(.086,.068,.101,-.028),(.116,.065,.076,-.005),(.18,.066,.066),(.202,.075,.073)],18,squash=.78)
    ring((0,0,.199),.068,.073,.009,tone(shoe,1.25))
    for k in range(3):
        a=.108+k*.024
        y=-.085+.005*k
        for t in [-1,1]:
            stud((t*.031,y+.008,a),.005,brass)
            stroke([(t*.029,y+.006,a),(0,y-.001,a+.009),(-t*.03,y+.007,a+.018)],.0032,'d29a60',n=6)
    transform(I)
def body(i):
    width=1.19 if i in (5,8) else 1
    use('pelvis')
    oval((0,.013,.775),(.194*width,.131,.106),waist,22,10)
    use('spine')
    loft(cream,[(.801,.165*width,.112),(.886,.154*width,.121),(1.023,.162*width,.124), (1.166,.188*width,.122),(1.217,.164*width,.1),(1.262,.069,.061)],24,waves=.019)
    loft(leather,[(.819,.176*width,.123),(.832,.179*width,.125),(.877,.167*width,.126),(.885,.166*width,.121)],20)
    box((0,-.13,.853),(.067,.018,.045),gold,1);box((0,-.142,.853),(.047,.013,.028),leather)
    for z in (.919,1.015,1.111):stud((0,-.13,z),.009,brass)
    use('neck')
    stroke([(0,0,1.214),(0,0,1.383)],[.074,.061],skin,n=16)
    use('spine')
    clad=main if i not in (2,3,7) else cream
    hem={2:.693,3:.83,5:.582,7:.643}.get(i,.673)
    angle=.32 if i!=8 else .037
    loft(clad,[(hem,.232*width,.155,0,0,.8),(hem+.015,.234*width,.157,0,0,.95),(.862,.208*width,.144),(.963,.198*width,.139),(1.123,.201*width,.15),(1.198,.221*width,.128),(1.236,.152*width,.112),(1.258,.076,.079)],30,waves=.012,angle=(angle,2*pi-angle))
    trim=main if i==1 else gold
    for s in (-1,1):
        wire([(s*.224*width*sin(angle),-.151*cos(angle),hem+.01),(s*.2*width*sin(angle),-.15*cos(angle),.93),(s*.197*width*sin(angle),-.158*cos(angle),1.119),(s*.042,-.108,1.23)],.006,tone(clad,1.35))
        for z in [.758,.898,1.035,1.15]:
            if z>hem:stud((s*.08*width,-.146,z),.012 if s==-1 else .007,gold if s==-1 else tone(clad,.6))
        if i in (1,5,6,8):
            box((s*.136*width,-.124,hem+.112),(.092,.017,.126),tone(main,.91),rot=R(0,0,s*.45))
            box((s*.136*width,-.13,hem+.155),(.105,.018,.031),tone(main,1.14),rot=R(0,0,s*.45))
    if i in (2,3,7):
        loft(main,[(.986,.326,.205,0,0,.8),(1.019,.323,.199),(1.175,.245,.165),(1.236,.177,.139),(1.275,.096,.091)],32,waves=.034,angle=(.242,2*pi-.242))
        for s in [-1,1]:
            wire([(s*.078,-.203,.99),(s*.064,-.194,1.084),(s*.052,-.164,1.181),(s*.027,-.098,1.273)],.005,gold)
            for j in range(5):
                t=.44+j*.163
                oval((s*.305*sin(t),-.207*cos(t),1.032),(.009,.006,.019),sun,n=8,h=4,rot=R(0,s*.7,s*t))
        stud((0,-.133,1.218),.024)
    if i in (4,6):
        ring((0,0,.917),.208*width,.148,.024,'387876' if i==4 else leather,warp=.013)
    if i==1:
        for j in range(2):
            ring((0,0,1.218+j*.039),.17-.02*j,.146,.036,'296e69' if j==0 else '428e82',R(.25-j*.32,.106,0))
        use('scarf')
        stroke([(-.113,.068,1.239),(-.189,.143,1.196),(-.271,.172,1.184),(-.32,.212,1.126),(-.341,.228,1.067)],[.042,.061,.071,.064,.059],'377e77',n=10,soft=4,axis=(1,0,0),depth=.22)
        use('spine')
    if i in (1,6):
        wire([(.146,.155,1.13),(.17,.073,1.216),(.154,-.054,1.253),(.112,-.16,1.17),(-.043,-.173,.98),(-.167,-.119,.845),(-.23,.033,.819),(-.159,.141,.85)],.022,leather)
        box((.059,-.177,1.1),(.056,.015,.029),brass,1,R(0,.65))


def fit(i):
    return {
        1:((-.047,.215,.903),R(.04,-.355,pi),1.18,((-.283,-.05,.641),(.283,-.05,.641))),
        2:((-.27,-.233,.799),R(0,.18,0),1,((-.253,-.233,.887),(.284,-.051,.712))),
        3:((0,-.161,1.352),R(.03,-.09,.27),1,((-.396,-.272,1.328),(-.18,-.212,1.346))),
        4:((.21,-.276,1.035),R(-.16,.2,.12),1,((.072,-.329,1.021),(.326,-.271,1.028))),
        5:((.337,-.29,.575),R(),2.5,((.291,-.444,.687),(.399,-.395,1.248))),
        6:((0,-.20,.919),R(-.20,0,0),1,((-.293,-.325,1.046),(.293,-.325,1.07))),
        7:((.199,-.247,.904),R(0,0,-.1),1,((-.129,-.34,.973),(.197,-.247,1.089))),
        8:((0,-.349,.802),R(.217,0,0),1,((-.279,-.34,1.096),(.279,-.34,1.098)))
    }[i]
def arms(i):
    origin,rot,size,hands=fit(i)
    xf0=T(origin)@rot@Matrix.Scale(size,4)
    bone('instrument',origin,'root' if i==5 else 'spine')
    transform(xf0,'instrument')
    instrument(i)
    transform()
    if i==8:
        use('spine')
        for s in [-1,1]:
            wire([(s*.172,-.22,.883),(s*.165,-.211,1.048),(s*.142,-.12,1.21),(s*.124,.009,1.246),(s*.081,.156,1.094)],.016,leather)
    for s,w in zip([-1,1],hands):
        l='l' if s==1 else 'r'
        sh=(s*(.221 if i in (5,8) else .189),0,1.171)
        if i==3:el=(-.391,-.143,1.084) if s==-1 else (.129,-.245,1.078)
        elif i==5 and s>0:el=(.37,-.12,1.016)
        elif i==1:el=(s*.268,-.003,.913)
        else:el=(s*.296,-.057,.919)
        bone('clavicle_'+l,(s*.07,0,1.188),'spine')
        bone('upper_arm_'+l,sh,'clavicle_'+l)
        bone('elbow_'+l,el,'upper_arm_'+l)
        bone('socket_grip_'+l,w,'elbow_'+l)
        sleeve=cream if i in (2,3,5,8) else main
        use('upper_arm_'+l)
        oval(sh,(.085,.088,.078),sleeve)
        stroke([sh,mid(sh,el,.16),mid(sh,el,.6),el],[.084,.093,.083,.076],sleeve,n=16)
        oval(el,(.076,.078,.076),sleeve)
        use('elbow_'+l)
        cuff=mid(el,w,.74 if i!=5 else .3)
        stroke([el,mid(el,cuff,.26),mid(el,cuff,.687),cuff],[.074,.081,.092,.059],sleeve,n=16)
        stroke([mid(el,cuff,.863),cuff,mid(cuff,w,.12)],[.079,.077,.069],tone(sleeve,1.16),n=16)
        stud(off(cuff,s*.034,-.061),.011)
        stroke([mid(el,w,.37),w],[.055,.033],skin,n=12)
        use('socket_grip_'+l)
        oval(w,(.044,.037,.053),skin)
        for j in range(4):
            st=off(w,x=(j-1.5)*.015,y=-.022,z=-.011)
            bone('finger_%d_'%j+l,st,'socket_grip_'+l)
            use('finger_%d_'%j+l)
            a,b=(.01,.054) if i!=1 else (.001,.077)
            u=off(st,y=-.009,z=-.027)
            v=off(st,y=a,z=-b+abs(j-1.5)*.008)
            stroke([st,u,v],[.012,.011,.008],skin,n=8,soft=2)
            oval(v,.008,skin,n=8,h=4)
        use('socket_grip_'+l)
        oval(off(w,-.038*s,-.013,-.007),(.016,.018,.034),skin,rot=R(0,s*.32))
        if i in [6,8] or (i==7 and s==-1):
            target={6:(s*.079,-.274,.97 if s==1 else .917),7:(.103,-.248,.85),8:(s*.08,-.364,.968)}[i]
            mallet(w,target,i)
            bone('tip_'+l,target,'socket_grip_'+l)

def build(i,char):
    global vertices,uvs,faces,groups,colors,slots,bones,main,lining,hair,shine,waist,skin
    vertices=[];uvs=[];faces=[];groups={};colors=[];slots=[];bones={}
    main,lining,hair,shine,waist,skin=PALETTES[i-1]
    transform()
    bone('root',(0,0,0))
    if char:
        bone('pelvis',(0,0,.78),'root')
        bone('spine',(0,0,.858),'pelvis')
        bone('neck',(0,0,1.219),'spine')
        bone('head',(0,0,1.304),'neck')
        for s in (-1,1):
            bone('eyes_'+('r' if s<0 else 'l'),(s*.071,-.14,1.445),'head')
        bone('jaw',(0,-.085,1.364),'head')
        bone('socket_back',(0,.185,1.116),'spine')
        bone('scarf',(-.103,.068,1.239),'spine')
        body(i);head(i)
        for s in (-1,1):boot_and_leg(s,i)
        arms(i)
    else:
        scale=2.5 if i==5 else (1.18 if i==1 else 1)
        transform(Matrix.Scale(scale,4),'root')
        instrument(i)
        if i==1:
            stroke([(0,0,-.153),(.136,.067,-.158),(.198,.136,-.038),(.139,.156,.151),(.011,.016,.167)],.013,leather,n=10,soft=5,depth=.31)
        if i==8:
            stroke([(-.199,0,.09),(-.193,.051,.329),(-.105,.117,.418),(.112,.117,.418),(.193,.051,.329),(.199,0,.09)],.017,leather,n=10,soft=5,depth=.31)
        transform()
        if i in [6,7,8]:mallet((-.266,0,-.125),(-.266,0,.132),i)
        if i in [6,8]:mallet((.266,0,-.125),(.266,0,.132),i)
        lo,hi=map(V,(map(min,zip(*vertices)),map(max,zip(*vertices))))
        fix=V((-.5*(lo.x+hi.x),-.5*(lo.y+hi.y),-lo.z))
        vertices=[tuple(V(p)+fix) for p in vertices]
        for n in bones:
            if n!='root':bones[n]=(bones[n][0]+fix,bones[n][1])
    mesh=bpy.data.meshes.new('Carved_parts')
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    assert not mesh.validate(verbose=True)
    mesh.polygons.foreach_set('use_smooth',[True]*len(faces))
    for typ,rough,metal in [('Painted_gouache',.69,0),('Polished_metal',.292,.72)]:
        mat=bpy.data.materials.new(typ)
        mat.use_nodes=True
        bs=mat.node_tree.nodes['Principled BSDF']
        bs.inputs['Roughness'].default_value=rough
        bs.inputs['Metallic'].default_value=metal
        vc=mat.node_tree.nodes.new('ShaderNodeVertexColor')
        vc.layer_name='Palette'
        mat.node_tree.links.new(vc.outputs[0],bs.inputs['Base Color'])
        mesh.materials.append(mat)
    mesh.polygons.foreach_set('material_index',slots)
    attr=mesh.color_attributes.new(name='Palette',type='FLOAT_COLOR',domain='POINT')
    attr.data.foreach_set('color',[f for c in colors for f in c])
    uv=mesh.uv_layers.new()
    uv.data.foreach_set('uv',[v for l in mesh.loops for v in uvs[l.vertex_index]])
    obj=bpy.data.objects.new(asset+'_mesh',mesh)
    scene.collection.objects.link(obj)
    if not char:
        for n,(p,parent) in bones.items():
            marker=bpy.data.objects.new(n,None);marker.location=p;marker.empty_display_size=.01
            marker.parent=obj;scene.collection.objects.link(marker)
        return
    data=bpy.data.armatures.new('Musician')
    rig=bpy.data.objects.new(asset+'_rig',data)
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name,(pos,parent) in bones.items():
        b=data.edit_bones.new(name)
        b.head=pos;b.tail=pos+V((0,.045,0))
        if parent:b.parent=data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    for name,idx in groups.items():obj.vertex_groups.new(name=name).add(idx,1.0,'REPLACE')
    obj.parent=rig
    mod=obj.modifiers.new('Musician skin','ARMATURE');mod.object=rig
    rig.show_in_front=False
    animate(i,rig)

def reach(move,s,l,target,amount):
    """Analytical two-joint IK in chest space, baked down to portable FK keys."""
    upper, fore, grip = ('upper_arm_'+l, 'elbow_'+l, 'socket_grip_'+l)
    shoulder, elbow, wrist = (bones[b][0] for b in (upper,fore,grip))
    a,b = elbow-shoulder, wrist-elbow
    axis = target-shoulder
    d = axis.length
    assert abs(a.length-b.length) < d < a.length+b.length
    axis.normalize()
    normal = V((s*.91,-.12,-.8))
    pole = (normal-axis*normal.dot(axis)).normalized()
    h = (d*d+a.length_squared-b.length_squared)/(2*d)
    bend = shoulder + h*axis + sqrt(max(0,a.length_squared-h*h))*pole
    rot = a.rotation_difference(bend-shoulder)
    rot2 = b.rotation_difference(target-bend)
    for key, q in ((upper,rot),(fore,rot.inverted() @ rot2),(grip,rot2.inverted())):
        move(key,Quaternion().slerp(q,amount))

def animate(i,rig):
    ctx=bpy.context
    rig.animation_data_create()
    lengths={'idle':170,'blink':7,'walk':28,'run':19,'look':67,'talk':51,'think':70,'play_prepare':18,'strike':28,'release':18,'joy':44,'surprise':39}
    if i==1:lengths.update(equip=40,stow=40)
    scene.render.fps=50
    for name,duration in lengths.items():
        a=bpy.data.actions.new(name)
        rig.animation_data.action=a
        for b in rig.pose.bones:b.matrix_basis=I
        for frame in range(duration+1):
            t=frame/duration
            if name=='stow':t=1-t
            phi=2*pi*t;v=sin(phi);ease=sin(pi*t)**2
            def move(bone,r=(0,0,0),p=None,scale=None):
                b=rig.pose.bones[bone]
                b.rotation_quaternion=Euler(r).to_quaternion() if isinstance(r,tuple) else r
                b.keyframe_insert('rotation_quaternion',frame=frame)
                if p is not None:
                    b.location=p;b.keyframe_insert('location',frame=frame)
                if scale is not None:
                    b.scale=scale;b.keyframe_insert('scale',frame=frame)
            if name in ('walk','run'):
                speed=1 if name=='walk' else 1.48
                # Contacts at phase 0 and 1/2. Compensate hip height using the
                # standing leg's projected femur + tibia so the sole stays down.
                phi+=pi/2;v=sin(phi)
                stride=v*.44*speed
                move('pelvis',(0,0,.05*v),p=(0,0,.594*(cos(stride)-1)))
                move('spine',(.035*speed,0,-.097*v))
                for s,l in [(-1,'r'),(1,'l')]:
                    f=cos(phi)*s
                    bend=max(0,f)*.85*speed
                    ang=s*v*.44*speed+bend*.46
                    move('thigh_'+l,(-ang,0,0));move('shin_'+l,(bend,0,0))
                    move('foot_'+l,(ang-bend,0,0))
                    if i==1:
                        move('upper_arm_'+l,(s*v*.44*speed,0,0))
                        move('elbow_'+l,(-.124*(1+s*v),0,0))
                move('scarf',(-.15*v-.26*speed,.084*cos(phi),0))
                move('head',(0,.032*v,.027*v))
            elif name in ('idle','blink'):
                blink=sin(min(1,t*duration/7)*pi)
                for l in 'rl':move('eyes_'+l,scale=(1,1,1-.967*blink))
                if name=='idle':
                    move('spine',(.012*v,.014*v,0),p=(0,0,.004*v))
                    move('head',(.014*v,0,.047*v))
                    move('scarf',(.065*v,.038*cos(phi),.027*v))
            elif name in ('joy','surprise','think','talk','look'):
                if name=='talk':move('jaw',(.144*sin(phi*2)**2,0,0))
                if name in ('joy','surprise'):
                    for l in 'rl':move('eyes_'+l,scale=(1,1,1+(.16 if name=='surprise' else -.76)*ease))
                move('head',((-.18 if name=='surprise' else .11)*ease,.127*ease if name=='think' else 0,.51*v if name=='look' else .058*v))
            else:
                a1=1 if name=='strike' else (1-t if name=='release' else t)
                impact=ease if name=='strike' else 0
                if i==1:
                    angle=a1*pi
                    start=V(fit(1)[0]); end=V((-.093,-.234,.969))
                    diff=start.lerp(end,a1)-start
                    diff.x+=.534*sin(angle);diff.z+=.085*sin(angle)
                    orient=R(0,1.04)
                    diffrot=(orient@fit(1)[1].inverted()).to_quaternion()
                    rotation=Quaternion().slerp(diffrot,a1)
                    move('instrument',rotation,p=diff)
                    for s,l in [(-1,'r'),(1,'l')]:
                        local=V((-.038+.063*impact,-.074,.045) if s<0 else (.003,-.044,.265))
                        if s>0:
                            # Carry the body of the instrument around the left
                            # arm, then slide the support hand up to the neck.
                            slide=max(0,(a1-.58)/.42)
                            hold=V((.001,-.046,.015)).lerp(local,slide)
                            q=start+diff+rotation@(fit(1)[1]@hold)*fit(1)[2]
                            reach(move,s,l,q,min(1,a1/.21))
                        else:
                            reach(move,s,l,end+orient@local*fit(1)[2],a1)
                        for k in range(4):move(f'finger_{k}_'+l,(.43*a1,0,0))
                elif i in (6,8,7):
                    for s,l in [(-1,'r'),(1,'l')]:
                        if i==7 and s>0:continue
                        tap=(ease if s<0 else sin(phi)**2) if name=='strike' else 0
                        if i==8:
                            # The nominal tips sit 50 mm above the drum skin.
                            turn=s*(.21*a1-.392*tap)
                        else:
                            turn=-s*(.25*a1-.34*tap)
                        move('socket_grip_'+l,(0,turn,0))
                elif i==2:
                    roll=(-.22*a1+.25*impact,0,0)
                    pivot=bones['elbow_r'][0]
                    arm=bones['instrument'][0]-pivot
                    move('elbow_r',roll)
                    move('instrument',roll,p=R(*roll)@arm-arm)
                    move('clapper',(.35*impact,0,0))
                else:
                    move('socket_grip_r',(-.13*a1+.31*impact,0,.063*v))
                    if i==3:
                        for k in range(4):move(f'finger_{k}_l',(.28*sin(pi*t+k)**2*impact,0,0))
                    if i==4:move('instrument',(.14*v,0,.08*v))
        a.use_fake_user=True
        rig.animation_data.action=None
    for b in rig.pose.bones:b.matrix_basis=I
    rig.animation_data.action=bpy.data.actions['idle']
    scene.frame_set(0)
for asset in ids:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    scene=bpy.context.scene
    build(int(asset[1:]),asset[0]=='C')
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(asset+'.blend')),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(out/(asset+'.glb')),export_format='GLB',export_yup=True,
        export_animations=asset[0]=='C',export_animation_mode='ACTIONS',export_force_sampling=False,
        export_morph=False,export_vertex_color='ACTIVE',export_skins=True,export_optimize_animation_size=True)
    print('finished',asset,len(vertices),'verts',len(faces),'faces',flush=True)
