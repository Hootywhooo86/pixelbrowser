"""Bitter's growing world: seasons, weather and everything you unlock.
Runs at the end of build.py, or alone: python3 scripts/pixel-art/world.py

Writes assets/pixel/world/*.png and src/pixel/world-sprites.js. Kept small:
a season is only the pixels that differ from the summer scene, and all the
unlocked things for one time of day share one picture.
"""
import os, shutil, struct, sys, zlib
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from pixelkit import *
from scene import scene, W, H, BLOOM, GOLD, RUST, toward
from world_items import cells, pack
ROOT=os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../apps/mobile'))
OUT=os.path.join(ROOT,'assets/pixel/world')
SCALES=(2,3,4,5,6,7,8)
TIMES=('dawn','day','dusk','night')

def png(im,k):
    """Palette PNG of `im` enlarged k times. Repeated rows use the Up filter, so they cost next to nothing."""
    a=np.array(im.convert('RGBA')); a[a[...,3]==0]=0
    cols,inv=np.unique(a.reshape(-1,4),axis=0,return_inverse=True); n=len(cols)
    assert n<=256,n
    order=np.argsort(cols[:,3],kind='stable'); rank=np.empty(n,int); rank[order]=np.arange(n); cols=cols[order]   # see-through colours first
    idx=np.repeat(rank[inv].reshape(a.shape[:2]).astype(np.uint8),k,axis=1); h,w=idx.shape
    bits=1 if n<=2 else 2 if n<=4 else 4 if n<=16 else 8
    if bits<8:
        per=8//bits; idx=np.pad(idx,((0,0),(0,-w%per)))
        idx=sum(idx[:,i::per].astype(int)<<(8-bits*(i+1)) for i in range(per)).astype(np.uint8)
    zero=b'\x02'+bytes(idx.shape[1])
    best=None
    for up in(True,False):
        raw=b''.join((b'\x00'+r.tobytes())+(zero if up else b'\x00'+r.tobytes())*(k-1) for r in idx)
        for st in(zlib.Z_DEFAULT_STRATEGY,zlib.Z_FILTERED,zlib.Z_RLE):
            for mem in(8,9):
                z=zlib.compressobj(9,zlib.DEFLATED,15,mem,st); d=z.compress(raw)+z.flush()
                if best is None or len(d)<len(best): best=d
    chunk=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
    al=cols[:,3].astype(np.uint8); al=al[:int((al<255).sum())].tobytes()
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h*k,bits,3,0,0,0))+chunk(b'PLTE',cols[:,:3].astype(np.uint8).tobytes())+(chunk(b'tRNS',al) if al else b'')+chunk(b'IDAT',best)+chunk(b'IEND',b'')

entries=[]
def add(name,im,x=0,y=0,scales=SCALES):
    os.makedirs(OUT,exist_ok=True)
    for k in scales: open(f'{OUT}/{name}_x{k}.png','wb').write(png(im,k))
    entries.append((f'world/{name}',im.width,im.height,x,y,list(scales)))

# ---------- weather, one colour each (the app tints it) ----------
def blank(w,h): return Image.new('RGBA',(w,h),(0,0,0,0))
WHITE=(255,255,255,255)
def tile(w,h,shift,draw):
    """A tile whose copies meet when each row of tiles sits `shift` further left."""
    im=blank(w,h)
    def dot(x,y,c=WHITE):
        while y>=h: y-=h; x+=shift
        while y<0: y+=h; x-=shift
        im.putpixel((x%w,y),c)
    draw(dot); return im
def rain(dot):
    r=random.Random(4)
    for i in range(44):
        x=(i*37+r.randrange(9))%128; y=r.randrange(93)
        for k in range(r.choice((4,5,6))): dot(x-k//3,y+k)
def snow(n,big,w,h,seed):
    def f(dot):
        r=random.Random(seed)
        for i in range(n):
            x,y=r.randrange(w),r.randrange(h); dot(x,y)
            if big and r.random()<.5:
                for d in((1,0),(0,1),(1,1)): dot(x+d[0],y+d[1])
    return f
def leaves(cols,n,shapes,seed):
    def f(dot):
        r=random.Random(seed)
        for i in range(n):
            x,y=(i*160//n+r.randrange(12)),r.randrange(64); s=r.choice(shapes); hi,lo=r.choice(cols)
            for a,b,q in s: dot(x+a,y+b,(*(hi if q else lo),255))
    return f
LEAF=[((0,0,1),(1,0,1),(1,1,0),(2,1,0)),((0,1,1),(1,0,1),(1,1,0)),((0,0,1),(1,1,0),(2,1,0))]
PETAL=[((0,0,1),(1,0,0)),((0,0,1),(0,1,0)),((0,0,1),(1,1,0))]
FLUFF=[((0,0,1),),((0,0,1),(1,0,1)),((1,0,1),(0,1,0))]
def fog():
    im=blank(W,54); yy,xx=np.mgrid[0:54,0:W]; w=2*np.pi/W
    v=.60*np.exp(-((yy-20+4*np.sin(xx*w*2+1))/7.)**2)*(.65+.35*np.sin(xx*w*3))+.80*np.exp(-((yy-39+3*np.sin(xx*w*3+4))/8.)**2)*(.7+.3*np.sin(xx*w*2+2.2))
    a=np.array(im); a[v>bay(54,W)*.92+.10]=WHITE; return Image.fromarray(a)
def aurora():
    h=66; yy,xx=np.mgrid[0:h,0:W]; w=2*np.pi/W; a=np.zeros((h,W,4),np.uint8); b=bay(h,W)
    for base,amp,ph,tall,cols in((34,8,0.4,30,(R['violet'][2],R['teal'][2],R['teal'][3],R['teal'][5])),(54,6,2.6,34,(R['violet'][2],R['violet'][3],R['teal'][3],R['teal'][4]))):
        foot=base+amp*np.sin(xx*w*2+ph)+3*np.sin(xx*w*5+ph*2)          # the bright lower edge
        up=(foot-yy)/tall
        rays=.78+.24*np.sin(xx*w*14+ph)+.16*np.sin(xx*w*6+ph*3)
        v=np.where((up>=0)&(up<=1),np.clip(1-up,0,1)**.95*rays,np.where((up<0)&(up>-.07),.5,0))
        m=v>b*.95+.03; i=np.clip(np.floor((1-up)*4.0+(b-.5)*1.1),0,3).astype(int)
        a[m]=np.concatenate([np.array(cols,np.uint8)[i],np.full((h,W,1),255,np.uint8)],2)[m]
    return Image.fromarray(a)
def fireflies(seed):
    im=blank(W,62); r=random.Random(seed); A=R['amber']
    for i in range(11):
        x=6+(i*19+r.randrange(12))%(W-12); y=r.randrange(3,58)
        for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): im.putpixel((x+dx,y+dy),(*A[2],140))
        im.putpixel((x,y),(*A[5],255))
    return im

def ground_shadow(im):
    """One row of soft shade under the thing, thrown a little to the right."""
    a=np.array(im); out=np.zeros((a.shape[0]+1,a.shape[1]+2,4),np.uint8); out[:-1,:-2]=a
    for y in range(max(0,a.shape[0]-2),a.shape[0]):
        for x in np.where(a[y,:,3]>0)[0]:
            for q in(x+1,x+2):
                if out[y+1,q,3]==0: out[y+1,q]=(*R['night'][0],105)
    return Image.fromarray(out)
SHADOW=('fence','mailbox','lantern','campfire','tent','garden','garden~winter','bench','rabbits','well','telescope','deer','chest','pole','windmill','farcabin')

def build():
    shutil.rmtree(OUT,ignore_errors=True); entries.clear()
    for t in TIMES:
        base=scene(t)[1]['front']
        for s in('spring','autumn','winter'):
            f=scene(t,season=s)[1]['front']; d=(f!=base).any(2); assert (f[d][:,3]==255).all(),(t,s)
            o=np.where(d[...,None],f,0).astype(np.uint8); im=Image.fromarray(o); b=im.getbbox()
            add(f'{t}-{s}',im.crop(b),b[0],b[1])
    pos=None
    for t in TIMES:
        C=cells(t)
        for k in list(C):
            if k in SHADOW or (k.startswith('birch') and '~snow' not in k): C[k]=ground_shadow(C[k])
        sheet,p=pack(C); assert pos in(None,p); pos=p
        add(f'items-{t}',sheet)
        T_=lambda c:toward(c,t)
        add(f'wind-spring-{t}',tile(160,64,0,leaves([(T_(BLOOM[3]),T_(BLOOM[2])),(T_(BLOOM[4]),T_(BLOOM[2]))],20,PETAL,2)))
        add(f'wind-autumn-{t}',tile(160,64,0,leaves([(T_(GOLD[3]),T_(GOLD[2])),(T_(RUST[3]),T_(RUST[2])),(T_(GOLD[4]),T_(GOLD[1]))],18,LEAF,6)))
    add('wind-summer',tile(160,64,0,leaves([((255,)*3,(214,210,242))],15,FLUFF,9)))
    add('rain',tile(128,93,32,rain)); add('snow1',tile(96,62,16,snow(26,False,96,62,3))); add('snow2',tile(128,93,24,snow(26,True,128,93,8)))
    add('fog',fog()); add('aurora',aurora()); add('fireflies1',fireflies(1)); add('fireflies2',fireflies(5))
    lines=['// Made by scripts/pixel-art/world.py. Do not edit by hand.','// Same shape as sprites.js: name: [width, height, x, y, { scale: file }] in art pixels.','','export const WORLD_SPRITES = {']
    for n,w,h,x,y,ks in entries: lines.append(f"  '{n}': [{w}, {h}, {x}, {y}, {{ "+', '.join(f"{k}: require('../../assets/pixel/{n}_x{k}.png')" for k in ks)+' }],')
    lines+=['}','']
    open(f'{ROOT}/src/pixel/world-sprites.js','w').write('\n'.join(lines))
    lines=['// Made by scripts/pixel-art/world.py. Do not edit by hand.','// Where each thing sits in the items-<time> pictures: [x, y, width, height] in art pixels.','','export const CELLS = {']
    lines+=[f"  '{k}': {list(v)}," for k,v in sorted(pos.items())]+['}','']
    open(f'{ROOT}/src/pixel/world-cells.js','w').write('\n'.join(lines))
    by={}
    for f in os.listdir(OUT): g=f.split('_x')[0].split('-')[-1 if f[0] in'dn' and 'items' not in f else 0]; by[g]=by.get(g,0)+os.path.getsize(f'{OUT}/{f}')
    print(f'world: {len(os.listdir(OUT))} files, {sum(by.values())/1e3:.0f} KB',{k:round(v/1e3) for k,v in by.items()})
if __name__=='__main__': build()
