"""The Dungeon look: a torch-lit hall with a portal, what each floor adds to it,
loot boxes, and Bitter in a dented bucket with a candle on top. All of it is our own.
Runs at the end of build.py, or alone: python3 scripts/pixel-art/dungeon.py

Writes assets/pixel/dungeon/*.png and src/pixel/dungeon-sprites.js.
"""
import os, shutil, sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from pixelkit import *
from bitter import bitter, STATES
from scene import W, H, H_
import world
OUT=os.path.join(world.ROOT,'assets/pixel/dungeon')
SCENE=(2,3,4,5,6,7,8); UI=(1,2,3,4); BIG=(1,2,3,4,5,6,7,8)
STONE=H_('#07060c','#100e18','#1b1826','#2a2638','#3c374e','#565069','#787190','#a19ab4')
WARM=H_('#0a0608','#1a0f12','#33201e','#553527','#80502d','#b0713a','#dc9a52','#ffcf86')
GLOW=H_('#07060c','#0a1022','#0f2140','#15406a','#1f7398','#37b8d0','#8df3f0','#e6fffa')
R['iron']=H_('#0c0b14','#23212f','#3d3a4c','#5d596e','#86829a','#b6b2c8','#e8e6f2')
R['wood']=H_('#1c0f0c','#38200f','#5c3717','#85552a','#b07c42','#d8ab6c','#f3d9a4')
R['bone']=H_('#2a2430','#5a5058','#8f8478','#bfb59c','#e2dabd','#f6f1de','#ffffff')
R['slime']=H_('#0b2a18','#125a2a','#1f8f38','#43c94a','#8cf05c','#d2ff9a','#f6ffe0')
R['cyan']=GLOW[1:]
TORCH=((36,58),(172,58)); CX,CY=104,62
def light(X,Y):
    """Warm light from the torches and cool light from the portal, 0 to 1."""
    warm=sum(np.clip(1-np.hypot((X-x)*1.0,(Y-y)*.82)/64,0,1)**1.35 for x,y in TORCH)
    cool=np.clip(1-np.hypot(X-CX,(Y-104)*1.15)/74,0,1)**1.4
    return np.clip(warm,0,1),cool
def shade(base,X,Y,b):
    """base: how pale the stone is (0..1). Dithered through three ramps, by which light wins."""
    warm,cool=light(X,Y); v=base*(.34+.95*np.maximum(warm,cool*.75))*7
    i=np.floor(v+(b-.5)*.8+.5).clip(0,7).astype(int)
    out=np.array(STONE,np.uint8)[i]
    m=(warm+(b-.5)*.3>.32)&(warm>cool); out[m]=np.array(WARM,np.uint8)[i][m]
    m=(cool+(b-.5)*.3>.42)&(cool>=warm); out[m]=np.array(GLOW,np.uint8)[(i).clip(0,6)][m]
    return out
def hall():
    r=random.Random(12); b=bay(H,W); Y,X=np.mgrid[0:H,0:W]; base=np.full((H,W),.5)
    # the wall: courses of worn blocks, narrower ones here and there
    y=-3; row=0
    while y<128:
        h=(11,9,12,10)[row%4]; x=-r.randrange(16)
        while x<W:
            w=r.choice((15,18,21,24)); t=.5+r.random()*.2
            ys,xs=slice(max(0,y),max(0,min(128,y+h))),slice(max(0,x),max(0,min(W,x+w)))
            base[ys,xs]=t
            if y>=0: base[y:y+1,xs]=t+.17
            if x>=0: base[ys,x:x+1]=t+.1
            base[max(0,min(127,y+h-2)):max(0,min(128,y+h-1)),xs]=t-.13
            base[max(0,min(127,y+h-1)):max(0,min(128,y+h)),xs]=.13
            if 0<x+w-1<W: base[ys,x+w-1:x+w]=.13
            for _ in range(r.choice((0,1,3))):       # chips and cracks
                cx,cy=x+r.randrange(2,w-2),y+r.randrange(2,h-2)
                for k in range(r.randrange(1,4)):
                    if 0<=cx+k<W and 0<=cy+k//2<127: base[cy+k//2,cx+k]=t-.2
            x+=w
        y+=h; row+=1
    # the floor: slabs that widen toward the viewer
    ys=[128,133,140,149,161,176,193]
    for k in range(6):
        t0,t1=ys[k],min(H,ys[k+1]); off=.5 if k%2 else 0
        for yy in range(t0,t1):
            wide=17+(yy-128)*.42
            u=(np.arange(W)-CX)/wide+off; cell=np.floor(u); f=u-cell
            tone=.86+.14*np.sin(cell*12.9+k*7.3)
            base[yy]=tone
            base[yy][f*wide<1]=.18; base[yy][(f*wide>=1)&(f*wide<2)]+=.12
            if yy==t0: base[yy]=.18
            if yy==t0+1: base[yy]+=.14
    base[161:]*=np.linspace(1,.6,H-161)[:,None]
    base[:14]*=np.linspace(.35,1,14)[:,None]
    rgb=shade(np.clip(base,0,1),X,Y,b)
    # the arch
    d=np.hypot(X-CX,Y-CY); up=Y<=CY; side=np.abs(X-CX)
    dist=np.where(up,d,side); inside=(dist<51)&(Y<126); ring=(dist>=51)&(dist<61)&(Y<128)
    ang=np.where(up,(np.degrees(np.arctan2(CY-Y,X-CX))/15),13+(Y-CY)/12); part=ang-np.floor(ang)
    tone=.78-.03*(dist-51); tone=np.where((dist<52)|(dist>=60),.12,tone); tone=np.where(dist//1==52,1,tone)
    tone=np.where(part<.09,.15,tone); arch=shade(np.clip(tone,0,1),X,Y,b); rgb[ring]=arch[ring]
    # inside: a portal, bright at the rim, deep in the middle
    sw=np.where(up,d,np.hypot(side,(Y-CY)*.55))/51
    twist=np.sin(np.arctan2(Y-CY,X-CX)*3+sw*7)*.12
    v=np.clip((sw+twist-.35)/.65,0,1)**1.5*6; i=np.floor(v+(b-.5)*1.1+.5).clip(0,6).astype(int)
    rgb[inside]=np.array(GLOW,np.uint8)[i][inside]
    violet=np.array([GLOW[0],hx('#140a2a'),hx('#2a1250'),hx('#4d1f7c'),hx('#8a35b0'),hx('#d058d8'),hx('#ffb0f0')],np.uint8)
    m=inside&(np.sin(np.arctan2(Y-CY,X-CX)*2-sw*5)+(b-.5)*.8>.35); rgb[m]=violet[i][m]
    # two steps
    for x0,x1,y0,y1 in((50,158,121,126),(44,164,126,132)):
        q=np.full((H,W),.62); q[y0]=1; q[y0+1]=.8; q[y1-1]=.14
        s=shade(q,X,Y,b); rgb[y0:y1,x0:x1]=s[y0:y1,x0:x1]; rgb[y0:y1,x0]=STONE[1]; rgb[y0:y1,x1-1]=STONE[1]
    im=Image.fromarray(rgb).convert('RGBA'); D=ImageDraw.Draw(im)
    # torch brackets, chains and a few cobwebs
    for x,y in TORCH:
        D.rectangle([x-4,y+7,x+4,y+9],fill=STONE[0]); D.rectangle([x-3,y+7,x+3,y+7],fill=R['iron'][5]); D.rectangle([x-3,y+8,x+3,y+8],fill=R['iron'][3])
        D.polygon([(x-3,y+10),(x+3,y+10),(x+1,y+24),(x-1,y+24)],fill=R['wood'][2],outline=STONE[0]); D.line([x-1,y+11,x,y+22],fill=R['wood'][4])
        D.rectangle([x-2,y+15,x+2,y+16],fill=R['iron'][4])
    for x,n in((14,17),(194,13)):
        for k in range(n):
            if k%3<2: D.point([(x-(k%3==0),k),(x+(k%3==0),k)],fill=R['iron'][3 if k%3 else 4])
    for x0,s in((0,1),(W-1,-1)):
        for a in range(5): D.line([x0,0,x0+s*(20-a*4),a*4],fill=STONE[4])
        for q in(8,14): D.arc([x0-q,-q,x0+q,q],0,180,fill=STONE[4])
    return im
def neon():
    """The light tube round the arch: a pulse of its own."""
    a=np.zeros((H,W,4),np.uint8); Y,X=np.mgrid[0:H,0:W]; up=Y<=CY; dist=np.where(up,np.hypot(X-CX,Y-CY),np.abs(X-CX))
    a[(dist>=61.2)&(dist<63)&(Y<122)]=(*hx('#ff4fc8'),255); a[(dist>=61.2)&(dist<62)&(Y<122)]=(*hx('#ffc0f0'),255)
    b=bay(H,W); a[(dist>=63)&(dist<67)&(Y<122)&(b>.72)]=(*hx('#a02a88'),255)
    return Image.fromarray(a)
def flames(f):
    im=Image.new('RGBA',(W,H),(0,0,0,0)); p=im.load(); b=bay(H,W)
    for n,(x,y) in enumerate(TORCH):
        f_=(f+n)%2; tip=(-14,-11)[f_]; lean=(1,-1)[f_]
        for yy in range(tip,8):
            t=(yy-tip)/(8-tip); w=4.9*math.sin(min(1,t*1.15)*math.pi*.62)*(1-.35*max(0,t-.75)*4)
            cx=x+lean*(1-t)*2.2+math.sin(yy*.9+f_*2)*.6
            for xx in range(int(cx-w-1),int(cx+w+2)):
                q=abs(xx-cx)/max(.6,w)
                if q>1: continue
                k=q*.75+(1-t)*.55
                p[xx,y+yy]=(*hx('#fff7dc' if k<.28 else '#ffe08a' if k<.5 else '#ffb02e' if k<.78 else '#f0691c' if k<1.02 else '#a82a1c'),255)
        for k in range(3):                                        # sparks
            r=random.Random(n*9+k*3+f_); p[x+r.randrange(-7,8),y+tip-2-r.randrange(9)]=(*hx('#ffb02e'),255)
    return im
def motes():
    im=Image.new('RGBA',(W,H),(0,0,0,0)); p=im.load(); r=random.Random(3)
    for k in range(26):
        x,y=r.randrange(48,160),r.randrange(112,164); p[x,y]=(*hx(r.choice(('#8df3f0','#37b8d0','#ff7ad8'))),255)
    for x,y in((66,40),(142,34),(82,22),(126,100),(74,96)): p[x,y]=(*hx('#e6fffa'),255)
    return im
def drone():
    """The show's flying camera."""
    I=Icon(26); E=lambda *a:I.mask(lambda d:d.ellipse(a,fill=255)); Q=lambda *a:I.mask(lambda d:d.rounded_rectangle(a,2,fill=255))
    I.part(Q(1,6,8,9),'iron',2,5); I.part(Q(17,6,24,9),'iron',1,4); I.part(Q(11,2,14,8),'iron',1,4)
    I.part(E(5,6,20,20),'iron',2,5,round_=True); I.part(E(8,9,17,18),'night',0,2,round_=True); I.part(E(10,11,15,16),'cyan',2,5,round_=True,outline=False)
    d=I.d(); d.point([(11,12),(12,12)],fill=(255,255,255)); d.rectangle([12,1,13,2],fill=hx('#ff3b5c')); d.line([2,4,7,4],fill=R['iron'][6]); d.line([18,4,23,4],fill=R['iron'][5]); return I.im
# ---------- what the floors add ----------
def art(n):
    I=Icon(n); m=I.mask
    return I,(lambda *a:m(lambda d:d.ellipse(a,fill=255))),(lambda *a:m(lambda d:d.rectangle(a,fill=255))),(lambda *p:m(lambda d:d.polygon(p,fill=255)))
def mushrooms():
    I,E,Q,P=art(24)
    for x,y,s in((6,12,1),(16,8,1.35),(11,16,.8)):
        I.part(Q(x-1,y,x+1,22),'bone',2,5); I.part(I.mask(lambda d:d.pieslice([x-5*s,y-5*s,x+5*s,y+5*s],180,360,fill=255)),'cyan',2,5,round_=True); I.d().point([(int(x-2*s),int(y-2*s)),(int(x+s),int(y-3*s))],fill=(255,255,255))
    return I.im
def visitor():
    I,E,Q,P=art(32)
    for x0,y0,x1,y1 in((4,27,17,29),(14,25,28,28)): I.part(I.mask(lambda d:d.line([x0,y0,x1,y1],fill=255,width=2)),'bone',2,4)
    I.part(E(8,11,23,24),'bone',2,5,round_=True); I.part(Q(11,22,20,27),'bone',2,4)
    d=I.d()
    for x in(11,17): d.rectangle([x,17,x+3,20],fill=R['bone'][0])
    d.point([(15,21),(16,21)],fill=R['bone'][0])
    for x in(13,15,17,19): d.line([x,24,x,26],fill=R['bone'][1])
    I.part(P((6,12),(24,8),(25,11),(7,15)),'rose',1,4); I.part(P((9,12),(12,3),(20,2),(22,9)),'rose',2,5)   # a party hat gone flat
    return I.im
def chest():
    I,E,Q,P=art(32); I.part(Q(4,16,27,28),'wood',1,4); I.part(I.mask(lambda d:d.rounded_rectangle([3,7,28,17],4,fill=255)),'wood',2,5)
    for x in(7,22): I.part(Q(x,8,x+2,28),'iron',2,5,outline=False)
    d=I.d(); d.rectangle([4,16,27,18],fill=STONE[0])
    for x in range(6,27,4): d.polygon([(x,16),(x+2,16),(x+1,18)],fill=R['bone'][5])   # teeth
    d.rectangle([10,16,12,17],fill=hx('#ff4fc8')); d.rectangle([19,16,21,17],fill=hx('#ff4fc8')); I.part(Q(14,18,17,22),'amber',2,5); return I.im
def banner():
    I,E,Q,P=art(48); I.part(Q(14,4,34,6),'wood',2,5); I.part(P((16,7),(32,7),(32,40),(24,34),(16,40)),'violet',1,4)
    d=I.d()
    for a in((20,13,22,28),(20,13,27,15),(20,19,27,21),(20,26,27,28),(26,14,28,19),(26,21,28,27)): d.rectangle(a,fill=R['amber'][4])
    return I.im
def cauldron():
    I,E,Q,P=art(32); I.part(Q(7,24,10,29),'iron',1,3); I.part(Q(21,24,24,29),'iron',1,3); I.part(E(4,9,27,28),'iron',1,4,round_=True); I.part(E(4,8,27,14),'slime',2,5); I.part(E(9,3,15,9),'slime',3,5,round_=True); I.part(E(18,5,22,9),'slime',3,5,round_=True); return I.im
def slime():
    I,E,Q,P=art(24); I.part(I.mask(lambda d:(d.ellipse([3,7,20,26],fill=255),d.rectangle([0,22,24,24],fill=0))),'slime',2,5,round_=True); d=I.d()
    for x in(8,14): d.rectangle([x,12,x+1,15],fill=STONE[0]); d.point([(x,12)],fill=(255,255,255))
    d.line([10,18,14,18],fill=STONE[0]); I.part(P((11,19),(13,19),(12,22)),'rose',2,4); return I.im
def crystals():
    I,E,Q,P=art(32)
    for pts,rr in((((6,29),(3,18),(7,12),(11,18),(11,29)),'violet'),(((20,29),(21,15),(25,9),(29,16),(27,29)),'violet'),(((10,30),(10,10),(15,2),(20,10),(21,30)),'cyan')): I.part(P(*pts),rr,2,5)
    d=I.d(); d.line([14,6,13,26],fill=GLOW[7]); return I.im
def gold():
    I,E,Q,P=art(24); r=random.Random(5)
    for k,(y,a,z) in enumerate(((13,9,14),(15,6,17),(18,4,20),(20,3,21))):
        for x in range(a,z,3): I.part(E(x-2,y-1,x+3,y+2),'amber',2,5)
    I.d().point([(12,11),(6,16),(18,15)],fill=(255,255,255)); return I.im
def sword():
    I,E,Q,P=art(48); I.part(P((10,44),(13,34),(20,30),(30,31),(36,37),(38,44)),'steel',1,4); I.part(Q(22,8,25,33),'iron',3,6); I.part(Q(16,8,31,10),'amber',2,5); I.part(Q(22,2,25,7),'wood',2,4); I.part(E(21,-1,26,3),'rose',2,5,round_=True); I.d().line([24,12,24,29],fill=R['iron'][2]); return I.im
def egg():
    I,E,Q,P=art(32); I.part(Q(8,24,23,29),'steel',1,4); I.part(Q(11,20,20,24),'steel',1,4); I.part(E(8,2,23,23),'rose',1,5,round_=True); d=I.d()
    for x,y in((12,9),(18,7),(16,14),(11,16),(20,13),(15,19)): d.polygon([(x-1,y),(x,y-1),(x+1,y),(x,y+1)],fill=R['amber'][4])
    d.line([13,5,16,8,14,10],fill=R['rose'][0]); return I.im
def shelf():
    I,E,Q,P=art(32); I.part(Q(4,20,27,23),'wood',2,5)
    for x,rr,h in((8,'amber',9),(16,'steel',7),(23,'rose',8)): I.part(P((x-3,20-h),(x+3,20-h),(x+1,15),(x+1,17),(x+2,19),(x-2,19),(x-1,17),(x-1,15)),rr,2,5)
    return I.im
# id, picture, middle x, foot y. The order is the order they're drawn in.
ITEMS=[('banner',banner,18,58),('shelf',shelf,190,46),('visitor',visitor,25,143),('crystals',crystals,168,137),('sword',sword,62,150),('gold',gold,125,150),('cauldron',cauldron,189,153),('mushrooms',mushrooms,18,162),('slime',slime,43,162),('mimic',chest,146,161),('egg',egg,168,163)]
TIER=dict(bronze=H_('#2b1008','#5e2a12','#94491f','#c87034','#eea05c','#ffd3a0','#fff0dc'),silver=H_('#23212f','#4a4760','#77748f','#a3a0ba','#cfccdf','#eeecf6','#ffffff'),gold=R['amber'],neon=H_('#2a0a3a','#5c1470','#a02a98','#f04fc8','#ff90e4','#ffd0f6','#ffffff'))
def box(tier,open_):
    I,E,Q,P=art(64); T_=TIER[tier]; rr=lambda *a:I.mask(lambda d:d.rounded_rectangle(a,4,fill=255))
    if open_:
        for k in range(9):
            a=math.radians(200+k*17.5); I.part(P((32,34),(32+34*math.cos(a-.07),34+34*math.sin(a-.07)),(32+34*math.cos(a+.07),34+34*math.sin(a+.07))),'cyan' if k%2 else 'amber',4,5,outline=False,rim=False)
        I.part(P((8,30),(12,18),(52,18),(56,30)),T_,1,3); I.part(E(14,24,50,37),'amber',4,6,round_=True,outline=False)
    else: I.part(rr(7,15,57,33),T_,2,5)
    I.part(rr(9,31,55,58),T_,1,4)
    for x in(14,45): I.part(Q(x,33 if open_ else 16,x+5,58),'iron',2,5,outline=False)
    I.part(Q(9,31,55,34),'night',1,3)
    I.part(E(24,33,40,49),'night',0,2,round_=True); I.part(E(27,36,37,46),'cyan',2,5,round_=True,outline=False)   # it's watching
    d=I.d(); d.rectangle([31,38,33,44],fill=STONE[0]); d.rectangle([29,37,30,38],fill=(255,255,255)); return I.im
def bucket(n,state):
    """Bitter wearing a dented bucket with a lit candle."""
    im=bitter(n,state); a=np.array(im); cut=round(12*n/64); a[:cut]=0; I=Icon(n); I.im=Image.fromarray(a); k=n/64; S=lambda *q:[v*k for v in q]
    I.part(I.mask(lambda d:d.polygon([tuple(S(*p)) for p in((14,8),(50,6),(55,14),(9,15))],fill=255)),'iron',2,5)
    I.part(I.mask(lambda d:d.rounded_rectangle(S(5,13,59,16),radius=1,fill=255)),'iron',3,6)
    d=I.d(); q=lambda x0,y0,x1,y1,c:d.rectangle([round(x0*k),round(y0*k),max(round(x0*k),round(x1*k)-1),max(round(y0*k),round(y1*k)-1)],fill=c)
    q(41,8,46,12,R['iron'][1]); q(42,11,48,13,R['iron'][2])                 # the dent
    q(29,4,36,9,R['bone'][5]); q(34,4,36,9,R['bone'][3]); q(30,0,35,4,hx('#ffb02e')); q(31,1,34,4,hx('#fff7dc')); return I.im

entries=[]
def add(name,im,scales,x=0,y=0,trim=False):
    if trim:
        b=im.getbbox(); im=im.crop(b); x+=b[0]; y+=b[1]
    for k in scales: open(f'{OUT}/{name}_x{k}.png','wb').write(world.png(im,k))
    entries.append((f'dungeon/{name}',im.width,im.height,x,y,list(scales)))
def build():
    shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT); entries.clear()
    back=hall(); add('back',back,SCENE)
    layers=[('neon',neon()),('flame1',flames(0)),('flame2',flames(1)),('motes',motes())]
    for n,im in layers: add(n,im,SCENE,trim=True)
    add('drone',drone(),SCENE,52,3,trim=True)
    full=back.copy()
    for n,im in layers[:2]: full.alpha_composite(im)
    full.alpha_composite(bucket(32,'idle'),(80,120)); add('thumb',full,UI)
    for n,f,mx,foot in ITEMS:
        im=f(); im=im.crop(im.getbbox()); add(n,im,(1,)+SCENE,mx-im.width//2,foot-im.height)
    for t in TIER:
        for o in(0,1): add(f'box-{t}'+('-open' if o else ''),box(t,o),UI)
    for s in STATES:
        for n in(32,64): add(f'b{n}-{s}',bucket(n,s),BIG)
    lines=['// Made by scripts/pixel-art/dungeon.py. Do not edit by hand.','// name: [width, height, x, y, { scale: file }], like sprites.js.','','export const DUNGEON_SPRITES = {']
    for n,w,h,x,y,ks in entries: lines.append(f"  '{n}': [{w}, {h}, {x}, {y}, {{ "+', '.join(f"{k}: require('../../assets/pixel/{n}_x{k}.png')" for k in ks)+' }],')
    open(f'{world.ROOT}/src/pixel/dungeon-sprites.js','w').write('\n'.join(lines+['}','']))
    tot=sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)); print(f'dungeon: {len(entries)} sprites, {tot/1e6:.2f} MB'); return full
if __name__=='__main__': build()
