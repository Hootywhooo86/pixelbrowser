"""Export every Bit Browser pixel sprite: python3 scripts/pixel-art/build.py

Writes apps/mobile/assets/pixel/<group>/<name>_x<k>.png, each sprite enlarged k
times with nearest neighbour, and apps/mobile/src/pixel/sprites.js, the static
require map PixelImage reads. Android must never scale pixel art itself, so a
screen picks the file that matches its density exactly.
Needs Pillow and numpy.
"""
import os, shutil, sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from pixelkit import *
from icons import mk, N32, N24
from bitter import bitter, STATES
from scene import scene, LOGO, W, H

ROOT=os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../apps/mobile'))
OUT=os.path.join(ROOT,'assets/pixel')

def save(im,path):
    """Smallest lossless PNG: an exact palette (all this art has far under 256 colours)."""
    a=np.array(im.convert('RGBA')); a[a[...,3]==0]=0
    cols,inv=np.unique(a.reshape(-1,4),axis=0,return_inverse=True)
    if len(cols)>256: raise SystemExit(f'{path}: {len(cols)} colours')
    p=Image.fromarray(inv.reshape(a.shape[:2]).astype(np.uint8),'P'); p.putpalette(cols[:,:3].astype(np.uint8).tobytes())
    p.save(path,optimize=True,transparency=bytes(cols[:,3].astype(np.uint8)),bits=8 if len(cols)>16 else 4 if len(cols)>4 else 2)

entries=[]
def add(group,name,im,scales,x=0,y=0):
    os.makedirs(f'{OUT}/{group}',exist_ok=True)
    for k in scales: save(im.resize((im.width*k,im.height*k),0),f'{OUT}/{group}/{name}_x{k}.png')
    entries.append((f'{group}/{name}',im.width,im.height,x,y,list(scales)))

def crop(a):
    """Trim empty edges; returns the sprite and where it sits in the scene."""
    im=Image.fromarray(a); b=im.getbbox()
    return (None,0,0) if b is None else (im.crop(b),b[0],b[1])

shutil.rmtree(OUT,ignore_errors=True)
UI=(1,2,3,4)            # 1 art pixel = 1 dp
BIG=(1,2,3,4,5,6,7,8)   # 1 art pixel = 1 or 2 dp
SCENE=(2,3,4,5,6,7,8)   # 1 art pixel = 2 dp
for n in N32: add('i32',n,mk(n,32),UI)
for n in N24: add('i24',n,mk(n,24),UI)
for s in STATES: add('b32',s,bitter(32,s),BIG); add('b64',s,bitter(64,s),BIG)
logo=Image.open(LOGO).convert('RGBA'); a=np.array(logo); a[...,3]=np.where(a[...,3]>127,255,0)
add('scene','globe',Image.fromarray(a),SCENE)
B=bitter(32,'idle')
for t in ('dawn','day','dusk','night'):
    full,parts,by=scene(t,bitter=B)
    add('thumb',t,full,UI)
    for k,l in parts.items():
        im,x,y=crop(l)
        if im: add('scene',f'{t}-{k}',im,SCENE,x,y)
BITTER_Y=by

lines=['// Made by scripts/pixel-art/build.py. Do not edit by hand.','// name: [width, height, x, y, { scale: file }] in art pixels; x and y place scene parts.','',f'export const SCENE_SIZE = {{ w: {W}, h: {H}, globeX: 40, globeY: -4, bitterX: 80, bitterY: {BITTER_Y} }}','','export const SPRITES = {']
for n,w,h,x,y,ks in entries:
    lines.append(f"  '{n}': [{w}, {h}, {x}, {y}, {{ "+', '.join(f"{k}: require('../../assets/pixel/{n}_x{k}.png')" for k in ks)+' }],')
lines+=['}','']
os.makedirs(f'{ROOT}/src/pixel',exist_ok=True); open(f'{ROOT}/src/pixel/sprites.js','w').write('\n'.join(lines))
tot=0; by_={}
for d,_,fs in os.walk(OUT):
    for f in fs: s=os.path.getsize(f'{d}/{f}'); tot+=s; g=os.path.basename(d); by_[g]=by_.get(g,0)+s
print(f'{len(entries)} sprites, {sum(len(e[5]) for e in entries)} files, {tot/1e6:.2f} MB',{k:round(v/1e3) for k,v in by_.items()})
import world; world.build()
import dungeon; dungeon.build()
