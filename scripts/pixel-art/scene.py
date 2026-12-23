"""The home scene (208x186) in four times of day, drawn as layers:
back (sky and stars), front (land), and small moving parts: drift (one cloud),
twinkle (bright stars) and shimmer (lake glints and fireflies)."""
import os
from pixelkit import *
LOGO=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../apps/mobile/assets/logo.png')
W,H=208,186
def H_(*a): return [hx(c) for c in a]
# The ground in winter and autumn: near and middle hills for each time of day.
SEASON=dict(
 winter=dict(
  dawn=dict(near=H_('#2c2350','#54427f','#8f74ac','#d3a9c4','#ffe9e2'),mid=H_('#4a3a78','#7b5f9c','#b08ab4','#f0c4c8')),
  day=dict(near=H_('#35517a','#6f93bd','#a9c8e4','#dcecf8','#ffffff'),mid=H_('#5f86b4','#8fb4d8','#c3dcf0','#f4fbff')),
  dusk=dict(near=H_('#191538','#352b61','#5f4c8c','#9c7ab0','#f0b4b8'),mid=H_('#33285f','#55427f','#80609a','#cf93a8')),
  night=dict(near=H_('#0c0d22','#1b2145','#33406f','#5a6ca0','#b4c6ee'),mid=H_('#1c2148','#2f3866','#4a578c','#8396c8'))),
 autumn=dict(
  dawn=dict(near=H_('#1c1030','#3a1d3c','#6b3547','#a35a50','#e8a06a'),mid=H_('#4a2450','#7a3f58','#b0685a','#eba06c')),
  day=dict(near=H_('#3a1f1c','#6f3d1c','#a8661f','#d9962e','#f7d068'),mid=H_('#5a4a34','#8a6a34','#c08a38','#ecc05c')),
  dusk=dict(near=H_('#120a1c','#2a1430','#4f2438','#85403f','#cf8050'),mid=H_('#2c1640','#4a2348','#753a50','#a85a52')),
  night=dict(near=H_('#0a0812','#1a1222','#33202f','#54383c','#8f6a52'),mid=H_('#1a1430','#2a1e3a','#443044','#6a4c50'))))
SNOW=dict(dawn=H_('#a98abb','#ffe9e2'),day=H_('#b4d0ea','#ffffff'),dusk=H_('#75609f','#f3c3c6'),night=H_('#4a5a90','#c3d3f2'))
def toward(c,time):
    """A daylight colour as it looks at another time of day."""
    m,to,k=dict(day=((1,1,1),(0,0,0),0),dawn=((.86,.68,.84),hx('#6a3f86'),.16),dusk=((.72,.55,.74),hx('#40277c'),.2),night=((.44,.44,.66),hx('#1e1b46'),.24))[time]
    return tuple(int(round(min(255,c[i]*m[i]*(1-k)+to[i]*k))) for i in range(3))
def roundtree(l,x,y,r_,cols,seed):
    """A small leafy tree, base at y: blossom in spring, gold in autumn."""
    rr=random.Random(seed); b=bay(H,W); cy=y-r_-2
    for k in range(4):
        if 0<=x<W: l[y-k,x]=(*cols[0],255)
    for Y in range(cy-r_-1,cy+r_+1):
        for X in range(x-r_-1,x+r_+2):
            q=math.hypot((X-x)*.92,(Y-cy)*1.05)/(r_+.3)
            if q>1 or not(0<=X<W and 0<=Y<H) or (q>.8 and rr.random()<.25): continue
            v=3.4-2.6*math.hypot((X-x)/r_+.5,(Y-cy)/r_+.6)/1.5+(b[Y,X]-.5)*1.1
            l[Y,X]=(*cols[max(0,min(4,int(v+.7)))],255)
BLOOM=H_('#8a1f4e','#d16a94','#ff9cb8','#ffc4d5','#ffeaf0'); GOLD=H_('#7a3e00','#b9600f','#f0911f','#ffc04d','#ffe08a'); RUST=H_('#5e1a22','#93301f','#cf5226','#f08040','#ffb070')
TOD=dict(
 dawn=dict(sky=H_('#2b2260','#4b2f7f','#83418f','#c65a8b','#f5837a','#ffb47a','#ffe0a0'),far=H_('#5b3a7e','#7a4a92','#a8629e','#e08c9f','#ffd3b8'),mid=H_('#2f2358','#43306f','#5f4286','#8a5a97'),near=H_('#120f28','#1b1a3c','#2a2a55','#3e4470','#6b6a90'),cloud=H_('#7a4a92','#c06a98','#f59a96','#ffd0a8'),star=.25,water=H_('#3a2a6b','#7a4488','#d87590','#ffc49a'),lamp=1),
 day=dict(sky=H_('#1f5fb8','#2f7fd6','#4a9ce8','#74bbf5','#a3d7fb','#cfecfd','#eef9ff'),far=H_('#4a72a8','#6a93c4','#8fb4dc','#c0dcf2','#ffffff'),mid=H_('#1c5a58','#24766a','#379a72','#6fc27a'),near=H_('#0e3436','#175046','#247350','#43a158','#8fd46a'),cloud=H_('#8fb9e2','#c3dff5','#eaf6ff','#ffffff'),star=0,water=H_('#1f5fa8','#3f8cd0','#86c6f2','#e6f7ff'),lamp=0),
 dusk=dict(sky=H_('#141238','#231b58','#40277c','#743a92','#b84d8c','#f0736f','#ffb35c'),far=H_('#2e2362','#43307c','#6a4394','#a85c98','#f59a8c'),mid=H_('#1b1742','#282056','#3a2d6d','#5c4286'),near=H_('#0a0918','#13132c','#1d2242','#2c3a5a','#4f6a7c'),cloud=H_('#40277c','#7c3f92','#c85f8e','#ff9d78'),star=.6,water=H_('#1f1a50','#4d2f80','#b0558c','#ffab70'),lamp=1),
 night=dict(sky=H_('#07060f','#0c0b1e','#14122f','#1e1b46','#2b2862','#3a3a80','#4c549c'),far=H_('#1b1a42','#26265a','#363c78','#5261a0','#b4c6ee'),mid=H_('#0f1030','#171a42','#212a58','#334274'),near=H_('#07060f','#0d1020','#121c34','#1a2d48','#2d4a62'),cloud=H_('#1b1a42','#2b2b60','#40447f','#6a74ac'),star=1,water=H_('#0e0e2a','#1b1e4a','#33407c','#8fa8e0'),lamp=1))
def noise(seed,n,step):
    r=random.Random(seed); pts=[r.random() for _ in range(n//step+3)]
    return np.array([pts[x//step]*(1-(x%step)/step)+pts[x//step+1]*(x%step)/step for x in range(n)])
def blank(): return np.zeros((H,W,4),np.uint8)
def put(l,m,c): l[m]=(*c,255)
def mountains(peaks,cols,base,seed,snow=0):
    l=blank(); r=random.Random(seed); X=np.arange(W)
    hs=[]
    for px,top,sl in peaks:
        j=noise(seed+px,W,3)*2+noise(seed+px+9,W,9)*4
        hs.append(top+np.abs(X-px)*sl+j*np.minimum(1,np.abs(X-px)/6)-2)
    hs=np.array(hs); own=hs.argmin(0); top=hs.min(0).round().astype(int)
    b=bay(H,W)
    for x in range(W):
        px,pt,sl=peaks[own[x]]
        for y in range(max(0,top[x]),base):
            ridge=px+math.sin((y-pt)*.33+px)*2.2+math.sin((y-pt)*.13+px)*4
            depth=(y-pt)/max(1,(base-pt))
            lit=x<ridge
            # secondary folds
            fold=math.sin((x-px)*.55*(1 if lit else -1)+(y-pt)*.38+px)
            v=(2.35 if lit else .7)+ (.75 if fold>.45 else 0)-depth*.9
            if snow and (y-pt)<snow+math.sin(x*1.3+px)*3+math.sin(x*.5)*3: v=4 if lit else 2.6
            # haze to the bottom
            i=int(np.floor(v+(b[y,x]-.5)*.7+.5)); i=max(0,min(len(cols)-1,i))
            if lit and y==top[x]: i=min(len(cols)-1,i+1)
            l[y,x]=(*cols[i],255)
    return l
def pine(l,x,y,h,c,lit=True,snow=None):
    """tiered pine, base at y; snow: [shade, light] to settle on each tier"""
    put_=lambda X,Y,k:(0<=X<W and 0<=Y<H) and l.__setitem__((Y,X),(*c[k],255))
    for k in range(max(1,h//8)): put_(x,y-k,0)
    tiers=max(2,h//5)
    for i in range(h-1):
        yy=y-h+i+ (0); t=i/(h-1)
        w=(i%5)*.55+t*h*.24
        w=int(round(w))
        for dx in range(-w,w+1):
            k=2 if dx<-w*.25 else 1
            if dx==-w and w>0: k=3 if lit else 2
            if dx>w*.5: k=0
            if i%5==0 and i>2: k=max(0,k-1)
            put_(x+dx,yy,k)
            if snow and (i%5 in(0,1) and i>1 or i<2) and 0<=x+dx<W and 0<=yy<H and dx<=w*.55 and (i%5==0 or i<2 or (dx+i)%3): l[yy,x+dx]=(*snow[1 if dx<w*.15 else 0],255)
def hill(cols,fn,seed,trees=(),tex=True,tree=None,snow=None):
    l=blank(); r=random.Random(seed); b=bay(H,W)
    for x in range(W):
        t=int(round(fn(x))); sl=fn(x-2)-fn(x+2)
        for y in range(t,H):
            d=y-t; v=2.9-d*.1+(.6 if sl<0 else -.3)*0+ (.7*-math.copysign(1,-sl) if abs(sl)>.4 else 0)*-.6
            i=int(np.floor(v+(b[y,x]-.5)*.9+.5)); i=max(0,min(3,i))
            if d==0: i=min(len(cols)-1,4 if len(cols)>4 else 3)
            l[y,x]=(*cols[i],255)
    if tex:
        for _ in range(170):
            x=r.randrange(W); y=int(fn(x))+r.randrange(1,40)
            if y<H-1:
                i=3 if y-fn(x)<14 else 2
                l[y,x]=(*cols[i],255)
                if r.random()<.5: l[y-1,x]=(*cols[min(len(cols)-1,i+1)],255) if y-1>fn(x) else l[y-1,x]
    for x,h,*c in trees: pine(l,x,int(fn(x))+2,h,c[0] if c else tree or cols,snow=snow)
    return l
def cloud(l,cx,cy,s,c,seed):
    r=random.Random(seed); m=Image.new('L',(W,H),0); d=ImageDraw.Draw(m)
    n=5+s//8
    for i in range(n):
        t=i/(n-1)*2-1; rr=s*.30*(1-abs(t)*.72)+r.random()*2.5
        x=cx+t*s; d.ellipse([x-rr*1.35,cy-rr*1.5,x+rr*1.35,cy+rr*.6],fill=255)
    d.rectangle([0,cy+1,W,H],fill=0)
    a=np.array(m)>127; b=bay(H,W)
    up=a&~np.roll(a,1,0); ul=a&~np.roll(np.roll(a,1,0),1,1)
    ys=np.where(a)[0]; y0,y1=ys.min(),ys.max()
    yy=np.mgrid[0:H,0:W][0]; v=2.7-(yy-y0)/(y1-y0+1)*2.7
    # per-column depth so each puff is shaded
    dep=np.cumsum(a,0)*a; v=np.where(dep<4,v+.8,v-.2)
    i=np.floor(v+(b-.5)*.8+.5).clip(0,3).astype(int); i[ul]=3
    col=np.array(c,np.uint8)[i]; l[a]=np.concatenate([col,np.full((H,W,1),255,np.uint8)],2)[a]
def scene(name,globe=True,layers=False,bitter=None,season='summer'):
    p=TOD[name]; HZ=126; own=p
    winter,autumn,spring=(season==s for s in('winter','autumn','spring'))
    if season in SEASON: p={**p,**SEASON[season][name]}
    snow=SNOW[name] if winter else None; T_=lambda cs:[toward(c,name) for c in cs]
    yy,xx=np.mgrid[0:H,0:W]
    t=np.clip(yy/(HZ),0,1)**1.15
    gx,gy=104,60
    hal=np.clip(1-np.hypot((xx-gx),(yy-gy))/86,0,1)*(.16 if name!='day' else .12)
    sky=np.dstack([ramp_dither(t*.93+hal,p['sky'],.95),np.full((H,W),255,np.uint8)]).astype(np.uint8)
    r=random.Random(7); st=blank(); tw=blank()
    for _ in range(int(95*p['star'])):
        x,y=r.randrange(W),int(r.random()**1.4*95); k=r.random()
        c=[(127,121,189),(214,210,242),(255,247,220)][min(2,int(k*3))]
        st[y,x]=(*c,255)
        if k>.93 and 0<y<H-1 and 0<x<W-1:
            for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): tw[y+dy,x+dx]=(*R['steel'][3],255)
            tw[y,x]=(*c,255)
        elif k>.72: tw[y,x]=(*c,255); st[y,x]=(*R['steel'][2],255)
    cl=blank(); dr=blank()
    cloud(cl,22,78,22,p['cloud'],3); cloud(cl,192,64,24,p['cloud'],5); cloud(dr,44,30,13,p['cloud'],14); 
    clf=blank(); cloud(clf,146,112,17,p['cloud'],8); cloud(clf,66,113,13,p['cloud'],11)
    far=mountains([(20,82,.95),(56,96,.8),(92,108,.6),(128,101,.75),(168,80,.95),(206,94,.85)],p['far'],HZ+2,4,snow=11)
    midf=lambda x:118+5*math.sin(x*.045+1.2)+2*math.sin(x*.13)
    mid=hill(p['mid'],midf,5,[(x,8+(x*7)%6) for x in list(range(-1,62,5))+list(range(140,210,5))],tex=False,tree=own['mid'],snow=snow)
    if spring or autumn:
        for i,x in enumerate((3,13,24,33,47,57,144,154,176,187,197,206)):
            roundtree(mid,x,int(midf(x))+2,3+i%2,T_(BLOOM if spring else GOLD if i%3 else RUST),x)
    # lake
    wt=blank(); y0,y1=HZ,152
    t=(yy-y0)/(y1-y0); wt[y0:y1]=np.dstack([ramp_dither(.55-t*.5+np.clip(1-np.abs(xx-gx)/70,0,1)*.42,p['water'],1.0),np.full((H,W),255,np.uint8)])[y0:y1]
    r=random.Random(12); gl=blank()
    for _ in range(46):
        y=r.randrange(y0+1,y1-1); x=int(r.gauss(gx,42)); w=r.randrange(2,5+(y-y0)//3); lit=r.random()<.45; c=p['water'][3 if lit else 0]
        (gl if lit else wt)[y,max(0,x):max(0,min(W,x+w))]=(*c,255)
        if lit and r.random()<.5: wt[y,max(0,x+1):max(0,min(W,x+w-1))]=(*p['water'][2],255)
    # amber reflection of the ring
    for k in range(7):
        y=y0+3+k*3; w=11-k; x=gx-w//2+int(math.sin(k*1.9)*4); wt[y,x:x+w]=(*R['amber'][4 if k<4 else 3],255)
    # reflected treeline
    for x in range(W):
        dd=max(68-x,x-134)
        if dd>0:
            for y in range(y0,y0+int(min(9,dd*.35))+(x*5)%3): wt[y,x]=(*p['mid'][0],255)
    nf=lambda x:141+7*math.sin(x*.034+3.9)+ (np.clip((x-120)/60,0,1)**1.5)*-10+(np.clip((70-x)/70,0,1)**1.4)*-9+1.2*math.sin(x*.21)
    larch=(T_(GOLD),) if autumn else ()
    near=hill(p['near'],nf,9,[(4,30),(15,38),(25,26,*larch),(36,18),(200,40),(190,30),(207,28),(180,20,*larch)],tree=own['near'],snow=snow)
    # cabin
    im=Image.fromarray(near); d=ImageDraw.Draw(im); cx=148; cy=int(nf(cx+10))+3
    wd=H_('#2a1420','#4a2430','#74403a','#a5664a','#d79a62') if name!='day' else H_('#3a1c22','#63342f','#965440','#c98658','#f0bd84')
    rf=[p['near'][0]]+H_('#3b1a3e','#6b2a56','#a83f66','#e06a78')
    d.rectangle([cx-1,cy-13,cx+20,cy],fill=R['night'][0])
    for x in range(cx,cx+20):
        for y in range(cy-12,cy):
            k=2 if x<cx+7 else 1
            if y%3==0:k-=1
            if y%3==1 and x<cx+7:k+=1
            im.putpixel((x,y),(*wd[k],255))
    for i in range(10):   # roof
        for x in range(cx-4+i,cx+24-i//2*1):
            k=3 if (x+i*2)%5 else 2
            if i in(3,6,9):k-=1
            if x>cx+13:k-=1
            if i==9:k=4
            white=snow and i>=3 and (i>4 or (x*5)%7<4)
            im.putpixel((x,cy-12-i),(*(snow[1 if x<cx+13 and i!=6 else 0] if white else rf[max(0,k)]),255))
    d.line([cx-5,cy-11,cx+24,cy-11],fill=R['night'][0]); 
    d.rectangle([cx+15,cy-27,cx+18,cy-20],fill=wd[2]); d.line([cx+15,cy-27,cx+15,cy-20],fill=wd[4]); d.line([cx+14,cy-28,cx+19,cy-28],fill=wd[1])
    g=R['amber'] if p['lamp'] else R['sky']
    for wx in(cx+2,cx+13): d.rectangle([wx-1,cy-9,wx+4,cy-4],fill=wd[0]); d.rectangle([wx,cy-8,wx+3,cy-5],fill=g[4]); d.point([(wx,cy-8),(wx+1,cy-8)],fill=g[6]); d.point([(wx+3,cy-5),(wx+2,cy-5)],fill=g[3])
    d.rectangle([cx+8,cy-8,cx+11,cy-1],fill=wd[0]); d.rectangle([cx+9,cy-7,cx+10,cy-1],fill=wd[1])
    if p['lamp']:
        for x in range(cx-4,cx+20):
            for y in range(cy,cy+7):
                q=1-np.hypot((x-cx-6)/14,(y-cy)/7)
                if q>BAY[y%4,x%4]*1.1 : im.putpixel((x,y),(*g[2 if q<.55 else 3],255))
    # smoke
    sm=[(cx+17,cy-31,1),(cx+19,cy-35,2),(cx+21,cy-40,1)]
    for x,y,q in sm: d.ellipse([x-q,y-q,x+q,y+q],fill=p['cloud'][2]); d.arc([x-q,y-q,x+q,y+q],0,120,fill=p['cloud'][1])
    near=np.array(im)
    # foreground framing: dark foliage + flowers, melts into the page
    ff=lambda x:H-13-6*np.clip(abs(x-104)/104,0,1)**2+2*math.sin(x*.11)
    if spring:                     # blossom scattered over the grass
        near=np.array(im); q=random.Random(21)
        for _ in range(120):
            x=q.randrange(1,W-1); y=int(nf(x))+q.randrange(3,26)
            if y<H-14 and tuple(near[y,x,:3]) in [tuple(v) for v in p['near'][1:4]]:
                h=toward(q.choice([BLOOM[2],BLOOM[4],R['amber'][4],R['violet'][4]]),name); near[y,x]=(*h,255)
                if q.random()<.4: near[y,x+1]=(*toward(BLOOM[3],name),255)
        im=Image.fromarray(near)
    near=np.array(im)
    fg=blank(); r=random.Random(3); c=p['near']
    for x in range(W):
        for y in range(int(ff(x)),H): fg[y,x]=(*c[1 if y-ff(x)<5 and (x+y)%2 else 0],255)
    for _ in range(120):
        x=r.randrange(W); h=r.randrange(3,9); y=int(ff(x)); ln=r.choice([-1,0,1])
        for k in range(h):
            X=x+(ln if k>h*.55 else 0)
            if 0<=X<W: fg[y-k,X]=(*c[2 if k>h*.6 else 1],255)
    for _ in range(13):
        x=r.randrange(4,W-4); y=int(ff(x))-r.randrange(4,8); q=r.choice(['amber','rose','teal'])
        if winter: continue
        if autumn and q=='teal': q='amber'
        for dx,dy,k in((0,0,5),(1,0,3),(-1,0,4),(0,1,2),(0,-1,4)): fg[y+dy,x+dx]=(*R[q][k],255)
        fg[y+2:int(ff(x))+1,x]=(*c[2],255)
    # fireflies
    fly=[]
    if p['lamp']:
        for _ in range(9):
            x=r.randrange(5,W-5); y=r.randrange(138,168); gl[y,x]=(*R['amber'][5],255); fly.append((y,x))
    out=Image.fromarray(sky)
    L=[('sky',sky),('stars',st)]
    gi=blank(); G=Image.open(LOGO).convert('RGBA'); ga=np.array(G); q=(ga[...,:3].sum(-1)<40)&(ga[...,3]>0); ed=q&~(sh(ga[...,3]>0,2,0)&sh(ga[...,3]>0,-2,0)&sh(ga[...,3]>0,0,2)&sh(ga[...,3]>0,0,-2)); ga[ed]=(*R['teal'][0],255); G=Image.fromarray(ga)
    tmp=Image.fromarray(gi)
    if globe: tmp.paste(G,(gx-64,gy-64),G)
    # glints never show through the land or the plants in front of them
    keep=np.zeros((H,W),bool)
    for y,x in fly: keep[y,x]=True
    gl[((near[...,3]>0)|(fg[...,3]>0))&~keep]=0
    # the bottom rows dissolve into whatever page colour is behind
    fade=np.clip((H-np.arange(H))/14,0,1)[:,None]
    def flat(ls):
        im=Image.fromarray(blank())
        for l in ls: im.alpha_composite(Image.fromarray(l))
        return np.array(im)
    front=flat([cl,far,clf,mid,wt,near,fg]); front[np.broadcast_to(fade,(H,W))<=bay(H,W)]=0
    back=np.concatenate([flat([sky,st])[:HZ+4],np.zeros((H-HZ-4,W,4),np.uint8)])
    parts=dict(back=back,front=front,drift=dr,twinkle=tw,shimmer=gl)
    order=[back,tw]+([np.array(tmp)] if globe else [])+[dr,front,gl]
    if bitter is not None:
        t_=Image.fromarray(blank()); t_.paste(bitter,(80,int(nf(96))-27),bitter); order.append(np.array(t_))
    return Image.fromarray(flat(order)),parts,int(nf(96))-27
