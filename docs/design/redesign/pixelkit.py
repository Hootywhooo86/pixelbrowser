"""Mock-up art engine: hue-shifted ramps, Bayer dithering, auto-shaded masks. Light = top-left."""
import numpy as np, math, random
from PIL import Image, ImageDraw, ImageFilter, ImageChops
hx=lambda h:tuple(int(h[i:i+2],16) for i in(1,3,5))
R={k:[hx(c) for c in v.split()] for k,v in dict(
 night='#07060f #0f0d1f #1a1733 #28244d #3b366e #565096 #7f79bd #aaa5d8 #d6d2f2 #f4f1ff',
 teal='#04302f #084a42 #0e7c6f #1ba894 #2dd4bf #96f5e1 #e6fffa',
 amber='#4a1f08 #7a3e00 #c46c0a #ff9f1c #ffc65a #ffe6a8 #fff7dc',
 rose='#4a0f2e #8a1f4e #d13a72 #ff5d8f #ff9cb8 #ffd9e4 #fff2f6',
 violet='#24124a #3d1f63 #6b3fa8 #9a68e0 #c084fc #e3c6ff #f8efff',
 sky='#12264d #1f4689 #2f74c8 #55a6f0 #93d1ff #d3efff #f4fbff',
 leaf='#0b2a2b #12453a #1f6b45 #3c9a4f #7cc95c #c8ec86 #f2ffd0',
 steel='#1a1733 #3b366e #565096 #7f79bd #aaa5d8 #d6d2f2 #f4f1ff').items()}
BAY=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]])/16.0+1/32
def bay(h,w): return np.tile(BAY,(h//4+1,w//4+1))[:h,:w]
def ramp_dither(t,cols,amt=1.0):
    """t: HxW 0..1 -> dithered rgb through cols"""
    h,w=t.shape; n=len(cols)-1; v=np.clip(t,0,1)*n
    i=np.floor(v+ (bay(h,w)-0.5)*amt+0.5).clip(0,n).astype(int)
    return np.array(cols,np.uint8)[i]
def sh(a,dx,dy):
    b=np.roll(np.roll(a,dy,0),dx,1)
    if dy>0:b[:dy]=0
    if dy<0:b[dy:]=0
    if dx>0:b[:,:dx]=0
    if dx<0:b[:,dx:]=0
    return b
class Icon:
    """Supersampled-free mask painter. Each part: mask + ramp -> outline, bands, rim light, core shadow."""
    def __init__(s,n): s.n=n; s.im=Image.new('RGBA',(n,n),(0,0,0,0))
    def mask(s,fn):
        m=Image.new('L',(s.n,s.n),0); fn(ImageDraw.Draw(m)); return m
    def part(s,m,ramp,lo=1,hi=5,outline=True,round_=False,rim=True,flat=None):
        n=s.n; a=np.array(m)>127
        if not a.any(): return s
        if isinstance(ramp,str): ramp=R[ramp]
        ys,xs=np.where(a); y0,y1,x0,x1=ys.min(),ys.max(),xs.min(),xs.max()
        yy,xx=np.mgrid[0:n,0:n]
        u=(xx-x0)/max(1,x1-x0); v=(yy-y0)/max(1,y1-y0)
        if round_:
            t=1-np.clip(np.hypot(u-.33,v-.28)/.92,0,1)
        else: t=1-(u*.35+v*.65)
        t=lo+(hi-1-lo)*t if flat is None else np.full((n,n),flat,float)
        idx=np.floor(t+(bay(n,n)-.5)*.55+.5).clip(0,len(ramp)-1).astype(int)
        er=lambda dx,dy:a&~sh(a,dx,dy)
        if rim:
            tl=er(1,1)|er(1,0)|er(0,1); br=er(-1,-1)|er(-1,0)|er(0,-1)
            idx=np.where(br,np.maximum(idx-1,0),idx); idx=np.where(tl,np.minimum(np.maximum(idx+1,hi),len(ramp)-1),idx)
        px=np.array(s.im)
        if outline:
            big=np.zeros_like(a)
            for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): big|=sh(a,dx,dy)
            px[big&~a]=(*R['night'][0],255)
        px[a]=np.concatenate([np.array(ramp,np.uint8)[idx],np.full((n,n,1),255,np.uint8)],2)[a]
        s.im=Image.fromarray(px); return s
    def d(s): return ImageDraw.Draw(s.im)
