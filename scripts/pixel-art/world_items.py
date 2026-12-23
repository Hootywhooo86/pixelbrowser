"""The things that move into Bitter's world as you level up, each a small shaded
sprite lit from the top left, tinted for the time of day. Sprites are drawn as
letters (see KEY) or with the same mask painter as the icons.

items(time) -> {cell: RGBA image}. A cell named 'x~winter' is x in winter;
'x~snow' is only the snow that lies on x.
"""
from pixelkit import *
from scene import toward
def H_(s): return [hx(c) for c in s.split()]
WOOD=H_('#2a1420 #4a2430 #74403a #a5664a #d79a62 #f0bd84')
KEY={}
def ramp(chars,cols):
    for c,v in zip(chars,cols): KEY[c]=v
ramp('012345',WOOD)
ramp('abcde',R['amber'][1:6]); ramp('ghijkl',R['rose'][:6]); ramp('mnopq',R['teal'][1:6]); ramp('rstuv',R['leaf'][1:6])
ramp('DEFGHIJ',R['steel']); ramp('NOPQ',R['violet'][1:5]); ramp('UVWXY',R['sky'][1:6]); KEY['K']=R['night'][0]
# Glass and lamps: sky colours by day, lit after dark. Fire always glows.
LAMP={'%':(2,2),'#':(3,3),'!':(4,4),'@':(5,6)}
FIRE={'^':R['teal'][4],'*':R['rose'][3],'$':R['amber'][3],'&':R['amber'][5]}

TINT=dict(day=((1,1,1),(0,0,0),0),dawn=((.86,.72,.86),hx('#6a3f86'),.12),dusk=((.74,.6,.78),hx('#40277c'),.14),night=((.62,.62,.84),hx('#1e1b46'),.12))
SNOW=dict(day=H_('#a9c8e4 #dcecf8 #ffffff'),dawn=H_('#a98abb #e6c0d0 #ffe9e2'),dusk=H_('#75609f #b893bd #f3c3c6'),night=H_('#4a5a90 #8296c8 #c3d3f2'))
def tint(c,time):
    m,to,k=TINT[time]; return tuple(int(round(max(0,min(255,c[i]*m[i]*(1-k)+to[i]*k)))) for i in range(3))

def art(text,time):
    rows=[r for r in text.strip('\n').split('\n')]; w=max(map(len,rows)); im=Image.new('RGBA',(w,len(rows)),(0,0,0,0))
    for y,r in enumerate(rows):
        for x,c in enumerate(r):
            if c in' .': continue
            if c in LAMP: d,n=LAMP[c]; v=R['sky'][d] if time=='day' else R['amber'][n]
            elif c in FIRE: v=FIRE[c]
            else: v=tint(KEY[c],time)
            im.putpixel((x,y),(*v,255))
    return im
def tinted(im,time,deep=0):
    """deep: 0 to 1, how far toward the darker light the hills and pines are in."""
    a=np.array(im)
    for y,x in zip(*np.where(a[...,3]>0)):
        c=tuple(int(v) for v in a[y,x,:3]); p,q=tint(c,time),toward(c,time); a[y,x,:3]=[round(p[i]*(1-deep)+q[i]*deep) for i in range(3)]
    return Image.fromarray(a)
def crop(im): return im.crop(im.getbbox())

# ---------- drawn with letters ----------
T={}
T['path']='''
.HIH...........
.EFE.HIH.......
.....FGE.......
.........HIIH..
.........FGGE..
....HIIH.......
...GHHHGE......
....EFEE.......
..........HIIH.
.........GHHHGE
..........EFFE.
..HIIIH........
.GHHHHHGE......
.GGHHGGFE......
..EEFEEE.......
'''
T['dock']='''
..3.........3.........3.
..2.........2.........2.
4544545445445454454544544
3433434334334343343433433
3233323323332332333233323
0000000000000000000000000
..21........21.......21..
..21........21.......21..
..10........10.......10..
.WXXW......WXXW.....WXW..
'''
T['fence']='''
.5.......5.......5......
.43......43......43.....
.43......43......43.....
545454454545454454545454
.32222222322222223222222
.43......43......43.....
545454454545454454545454
.32222222322222223222222
.32......32......32.....
.21......21......21.....
'''
T['mailbox']='''
...jk....
..khhh...
.jjiiih.b
jjiiiihhb
jiKKiihhb
jiiiiihh.
hhhhhhhg.
...32....
...32....
...32....
...32....
...21....
...21....
'''
T['boat']='''
.........4......
........J43.....
.......IJ43.....
......IJJ43h....
.....HIJJ43ih...
....HIJJJ43iih..
...GHIIJJ43hiih.
.........43.....
5444444444444445
.33232333233233.
..222222222222..
...1111111111...
.WXXWWXXXWWXXXW.
'''
T['lantern']='''
..KK..
.KabK.
.b!!b.
.a@!b.
.a!!a.
.a!#a.
.KKKK.
..GE..
..GE..
..GE..
..GE..
..FE..
..FE..
..FE..
.FFEE.
'''
T['campfire']='''
.....*......
.....$*.....
...*.$$.....
...$$&$*....
..*$&&$$....
..$$&&&$*...
..$&&&&$$...
.4532&&2354.
.3221331223.
GHF1100021GH
FFE.EFFE.FFE
'''
T['tent']='''
..........4..........
.........5d3.........
........eddcb........
.......eddccbb.......
......eddcc3bbb......
.....eddccb0abbb.....
....eddcccb00abbb....
....eddccb1000abbb...
...eddcccb10000abb...
..eddcccb110000abbb..
..eddccca100000aabbb.
.eddcccb11000000abbb.
.ddccccb11$&$000aabbb
eddcccb111$&&$00aabbb
bbbbbba10000000000aaa
'''
T['ducks']='''
..tu...............
.bsKs........tu....
bbss.........sKb...
..II...I.....ssb...
..IJIIJJ.4..4.II...
..HIIIII.3444443...
..GHIIIH.2333332...
.WXXXXXXWWXXXXXXW..
...WW......WW......
'''
T['garden']='''
..tu.....tu......tu.
.tuut...tuut....uvut
.stus.v.stus.u..stut
..ss.vtu.ss.vtu..ss.
.bdc..s.kji..s.bdcb.
.acb.ts.hih.ts.acba.
54444444444444444443
31212121121212121212
32222222222222222221
10101101011010110101
'''
T['garden~winter']='''
....................
....................
..t......t.......t..
..ts.v...ts..u...st.
...s.tu...s.vtu..s..
.....s.......s......
54444444444444444443
32222222222222222222
32222222222222222221
10101101011010110101
'''
T['balloon']='''
.....kkjjjh.....
...llkjjdcbih...
..lkkjjeddcbih..
.llkkjeedccbbih.
.lkkjjeedccbbih.
llkkjjeedccbbiih
lkkkjjeedccbbiih
lkkjjjeddccbbiih
kkkjjjeddccbbihh
.kkjjjeddccbbih.
.jkjjjedccbbiih.
..jjjjedccbbih..
...jjiidcbbih...
....iiidcbih....
.....G.hbh.E....
.....G.....E....
......G...E.....
......44432.....
......53532.....
......32321.....
.......111......
'''
T['bench']='''
.544444443..
.332332332..
.544444443..
.2.......1..
5444444444..
33333333332.
.21.....21..
.21.....21..
'''
T['farcabin']='''
.........32..
..iiiiii.32..
.kjijijih32..
kjijijiihhh..
hhhhhhhhhhhh.
.4333222221..
.3!@22!@21...
.4!!32!!21...
.3222 2221...
.4333111221..
'''.replace(' ','1')
T['rabbits']='''
..IkI.......4.4
..III.......4k4
.IJKJ.......444
.IJJJk.....4K54
..IIJ......k555
.IJJIH...3444..
.IJJIIH.344445.
JIJJIIH.344444.
J.HIIH.5333444.
..GH.GH..32.32.
'''
T['well']='''
......4......
....45443....
...4j5jihh...
..4jjijiihh..
.4jijijiihhh.
hhhhhhhhhhhhh
..5.......2..
..5...G...2..
..5...G...2..
..4..444..2..
..4..323..2..
.HIIHIIHIIHG.
.GKKKUVUKKKF.
.HIHGIHGFHGE.
.GGHFGGFEGFE.
.HGFHGFEFGEE.
..FEEFEEEEE..
'''
T['telescope']='''
...........pq.
..........poop
........dcoonn
.......edconn.
.....pqdcbn...
....pqoobn....
...qpoon......
..IHonn.......
..HG.FE.......
.....IGE......
....HF.GE.....
....HF..GE....
...HG...FE....
...HF....FE...
..HG.....FE...
'''
T['bridge']='''
........4444444........
.....544.......443.....
...54..3..3..3...3443..
.54.3..3..3..3...3..43.
.4..3.5454545454.3...3.
.4..5434343434343453.3.
.54543222111112223454 3
.43321...........123432
.321..WXWWXXWWXWW..1232
.21..VWWXXWWWXWWWV..121
....VWWWWWXXWWWXWWV....
'''.replace(' ','4')
T['deer']='''
4..4...........
4.44..4........
.44.444........
..444..........
.3454..........
4K455..........
Y54434.........
..34444444443..
...444J444443J.
...3444J44J433.
...33444444332.
...32..22.32.2.
...32..2..32.2.
...32..2..32.2.
...21..1..21.1.
'''
T['lighthouse']='''
...h....
..jih...
.kjiih..
KKKKKKK.
.%@!%K..
.%@!%K..
FGGFFEE.
.IIHGF..
.IJIHF..
.jkjih..
.jkjih..
.IJIHG..
.IJIHG..
.IJIHG..
.jkjih..
jkjjiih.
IIJIHHG.
IIJIHGG.
IJJ21HG.
IJJ21HGG
FHGFGFEE
'''
T['lights']='''
E.....E......E......E.....E...
.EEEEE.EEEEEE.EEEEEE.EEEEE.EEE
.$..^...*..$...^..*...$..^..*.
'''
T['chest']='''
..455555443.
.4c5444c4432
.3c4333c3332
.2b3222b3221
KKKKK&eKKKKK
.4c44$$4c432
.3c33bb3c332
.3b32aa2b321
.22222222211
'''
T['airship']='''
......qppppppooo........
...qqqppppppooooonn.....
..qqpppppppooooooonnm.nn
.qqpdddddddcccccccbbmnnm
.qpppppppppoooooonnnmmm.
.ppppppppoooooooonnmnnm.
..pppppooooooooonnm..nnm
...ooooooooonnnnnm......
......nnnnnnnmmm........
.......G...G..E.........
.......5444443..........
.......3!3!3!2.........
........22221...........
'''
T['planet']='''
.....llkkj......
...llkkkjjii....
..lkkkjjjiiih...
..kkkjjkjiiihQP.
.lkkjjjjiiihQOhN
.kkjjiijiQPPOhN.
.kjjjiQQPPOhhN..
.jjQQPPOiiihh...
QQPOOiiihhhh....
PO.hhiihhhg.....
.....hhgg.......
'''
T['castle']='''
...........jj.........
...........jjh........
...........G..........
...........i..........
..........kih.........
..........jihh........
.........kjihh....jj..
....jj...IHGFF....G...
....G....IHGFF....i...
....i....I%GFF...kih..
...kih...I!GFF...jih..
...jih...IHGFF..kjihh.
..kjihh..IHGFF..IHGFF.
..IHGFF.IJIHGGF.IHGFF.
..I%GFFI.IHGFGF.I%GFF.
..I!GFFIHIHGFFF.I!GFF.
..IHGFFJIHHGGFFFIHGFF.
..IHGFFIHHGGGFFFIHGFF.
..IHGFFIHG%!GGFFIHGFF.
..IHGFFIHG%!GGFFHGGFE.
.tuHGFFIGFKKFGFFHGFEtt
stutuFFHGFKKFGFEtuustt
.stttustGFKKFGtustttss
..rsssttssrrssttssssr.
'''
T['pole']='''
..d..
.dcb.
..b..
'''+'..H..\n..G..\n'*15+'..G..\n..F..\n.HGF.\nHGGFE'
FLAGC=['i','c','o','V','P','j','t','d','W']; FLAGL=['k','e','q','X','Q','l','v','e','Y']
def flags():
    """Nine little flags, three rows each, either side of the pole."""
    g=[['.']*13 for _ in range(27)]
    for i in range(9):
        for r,n in((0,5),(1,4),(2,2)):
            for k in range(n):
                x=7+k if i%2==0 else 5-k
                g[i*3+r][x]=FLAGL[i] if r==0 else FLAGC[i]
    return '\n'.join(map(''.join,g))
T['flags']=flags()
FL='''
.k........d.......j.......
kjk..q...dbd..Q..jcj..k...
.k..qoq...d..QPQ..j..kjk..
.t.t.q..t.t...Q.t.t...k...
ut.tu.u.t.tu.u..tut.u.t.u.
.tut.tut.tu.tut..ut.tut.tu
'''
T['flowers']=FL
T['flowers~autumn']=FL.replace('k','d').replace('j','c').replace('q','c').replace('o','b').replace('Q','j').replace('P','i').replace('t','a').replace('u','b')
T['flowers~winter']='''
.J........J.......J.......
JIJ..J...JIJ..J..JIJ..J...
.J..JIJ...J..JIJ..J..JIJ..
.t.t.J..t.t...J.t.t...J...
st.ts.s.t.ts.s..tst.s.t.s.
.sts.sts.ts.sts..st.sts.ts
'''

# ---------- the birch: three sizes, four seasons ----------
LEAFY=dict(summer=R['leaf'][1:6],spring=[hx('#8a1f4e'),hx('#d16a94'),hx('#ff9cb8'),hx('#ffc4d5'),hx('#ffeaf0')],autumn=[hx('#7a3e00'),hx('#b9600f'),hx('#f0911f'),hx('#ffc04d'),hx('#ffe08a')])
def birch(size,season):
    w,h={1:(9,14),2:(15,25),3:(23,35)}[size]; n=40; I=Icon(n); cx=20; top=n-1-h
    tr=[hx('#5a5478'),hx('#8e88ac'),hx('#c9c4de'),hx('#efecfa')]; im=I.im; r=random.Random(size)
    tw={1:1,2:2,3:3}[size]
    for y in range(top+h//3,n-1):
        for k in range(tw):
            c=tr[3 if k==0 else 2 if k<tw-1 else 1]
            if tw==1:c=tr[2]
            if (y*7+k*3)%11 in(0,1) and tw>1: c=tr[0]
            im.putpixel((cx+k-tw//2,y),(*c,255))
    if season=='winter' or size==3:
        d=ImageDraw.Draw(im); s=h/35
        for a,b,x1,y1 in((.62,0,-7,.40),(.5,0,7,.28),(.42,0,-5,.14),(.34,0,4,.08),(.75,0,5,.6)):
            if season=='winter' or a>.6:
                d.line([cx,int(top+h*a),cx+round(x1*s),int(top+h*y1)],fill=(*tr[1],255)); 
        if season=='winter':
            d.line([cx,top+1,cx,top+h//2],fill=(*tr[2],255))
            for x1,y1 in((-9,.3),(9,.2),(-3,.05),(-8,.5),(8,.5)):
                d.line([cx+round(x1*s*.6),int(top+h*(y1+.12)),cx+round(x1*s),int(top+h*y1)],fill=(*tr[1],255))
    if season!='winter':
        rp=LEAFY[season]; S=h/35
        blobs=[(0,.40,8),(-6,.46,5.5),(6,.44,5.5),(-3.5,.27,6),(4,.25,6),(0,.13,5)] if size>1 else [(0,.38,3.6),(-1.5,.2,2.6),(1.4,.24,2.6)]
        k=S if size>1 else 1
        yy,xx=np.mgrid[0:n,0:n]; best=np.full((n,n),-9.); a=np.zeros((n,n),bool)
        for bx,by,rad in blobs:
            X=cx+bx*k; Y=top+h*by; q=rad*k
            d_=np.hypot(xx-X,(yy-Y)*1.1)/q; m=d_<=1; a|=m
            v=2.9-1.9*np.hypot((xx-X)/q+.45,(yy-Y)/q+.55)/1.45*1.25
            best=np.where(m,v,best)          # later clumps sit in front
        nz=np.array([[r.random() for _ in range(n)] for _ in range(n)])
        # nibble the edge so it isn't a perfect circle
        ed=a&~(sh(a,1,0)&sh(a,-1,0)&sh(a,0,1)&sh(a,0,-1)); a&=~(ed&(nz<.28))
        i=np.floor(best+1+(bay(n,n)-.5)*.9+(nz>.9)*1+.3).clip(0,4).astype(int)
        px=np.array(im); px[a]=np.concatenate([np.array(rp,np.uint8)[i],np.full((n,n,1),255,np.uint8)],2)[a]; im=Image.fromarray(px)
    return crop(im)

# ---------- the windmill ----------
def windmill():
    I=Icon(40); d=I.d(); im=I.im
    for y in range(12,38):                       # plastered tower, wider at the foot
        hw=4+(y-12)*.17; x0,x1=round(20-hw),round(20+hw)
        for x in range(x0,x1+1):
            t=(x-x0)/(x1-x0); i=5.6-t*3.6+(bay(40,40)[y,x]-.5)*1.1; i=int(max(2,min(6,round(i))))
            if (y%6==0) and (x+y)%5<3: i-=1
            im.putpixel((x,y),(*R['steel'][i],255))
    for y in range(34,38):
        hw=4+(y-12)*.17
        for x in range(round(20-hw),round(20+hw)+1): im.putpixel((x,y),(*R['steel'][(3 if x<20 else 2)-(y%2)*((x+y//2)%3==0)],255))
    cap=[(20,6),(19,7),(17,8),(16,9),(15,10),(14,11)]
    for x0,y in cap:
        for x in range(x0,41-x0+(1 if x0>19 else 0)): im.putpixel((x,y),(*R['rose'][4 if x==x0 else 3 if x<19 else 2 if x<23 else 1],255))
    d.line([14,12,26,12],fill=R['rose'][0])
    d.rectangle([18,30,21,37],fill=WOOD[0]); d.rectangle([19,31,20,37],fill=WOOD[2]); d.point((20,34),fill=R['amber'][4])
    return im
def blades(turn):
    n=33; c=16; im=Image.new('RGBA',(n,n),(0,0,0,0)); p=lambda x,y,v:0<=x<n and 0<=y<n and im.putpixel((x,y),(*v,255))
    if turn==0:                                  # upright cross
        for k in range(1,15):
            for s,(dx,dy,ox,oy) in enumerate(((0,-1,1,0),(1,0,0,1),(0,1,-1,0),(-1,0,0,-1))):
                p(c+dx*k,c+dy*k,WOOD[2])
                if k>3:
                    for q in(1,2,3): p(c+dx*k+ox*q,c+dy*k+oy*q,WOOD[3] if k in(4,14) or q==3 or k%4==0 else R['steel'][6 if s in(0,3) else 5])
    else:                                        # turned 45 degrees
        for k in range(1,11):
            for s,(dx,dy) in enumerate(((1,-1),(1,1),(-1,1),(-1,-1))):
                p(c+dx*k,c+dy*k,WOOD[2])
                if k>2:
                    ox,oy=-dy,dx
                    for q in(1,2,3):
                        x,y=c+dx*k+(ox*q if q!=3 else ox*2),c+dy*k+(oy*q if q!=3 else oy*2)
                        x,y=c+dx*k+ox*((q+1)//2),c+dy*k+oy*(q//2)
                        p(x,y,WOOD[3] if k in(3,10) or q==3 else R['steel'][6 if s in(0,3) else 5])
    for x,y,v in((c,c,R['amber'][4]),(c-1,c,WOOD[4]),(c+1,c,WOOD[1]),(c,c-1,WOOD[4]),(c,c+1,WOOD[1])): p(x,y,v)
    return im

# Snow settles on anything outdoors that has a flat enough top.
SNOWY=['dock','fence','mailbox','lantern','tent','bench','farcabin','well','telescope','bridge','lighthouse','chest','castle','windmill','boat','campfire','path']
def snow_on(im,time,deep=2):
    a=np.array(im)[...,3]>0; h,w=a.shape; out=np.zeros((h,w,4),np.uint8); c=SNOW[time]
    for x in range(w):
        ys=np.where(a[:,x])[0]
        if not len(ys): continue
        y=ys[0]; nb=[np.where(a[:,k])[0] for k in(x-1,x+1) if 0<=k<w]
        if not any(len(q) and abs(q[0]-y)<=1 for q in nb): continue   # thin poles stay bare
        run=0
        while y+run<h and a[y+run,x]: run+=1
        dep=min(deep if run>4 else 1,run)
        for k in range(dep): out[y+k,x]=(*c[2 if k==0 else 1 if x<w*.7 else 0],255)
    return Image.fromarray(out)

def cells(time):
    C={k:art(v,time) for k,v in T.items()}
    for s in(1,2,3):
        for q in('summer','spring','autumn','winter'): C[f'birch{s}'+('' if q=='summer' else '~'+q)]=tinted(birch(s,q),time,.5)
    C['windmill']=tinted(crop(windmill()),time); C['blades1']=tinted(blades(0),time); C['blades2']=tinted(blades(1),time)
    for k in SNOWY: C[k+'~snow']=snow_on(C[k],time)
    for s in(1,2,3): C[f'birch{s}~snow']=snow_on(C[f'birch{s}~winter'],time,1)
    return C

def pack(C,width=200):
    """Shelf packing, one clear pixel between cells."""
    pos={}; x=y=row=0
    for k in sorted(C,key=lambda k:(-C[k].height,k)):
        im=C[k]
        if x+im.width>width: x=0; y+=row+1; row=0
        pos[k]=(x,y,im.width,im.height); x+=im.width+1; row=max(row,im.height)
    s=Image.new('RGBA',(width,y+row),(0,0,0,0))
    for k,(x,y,_,_) in pos.items(): s.paste(C[k],(x,y))
    return s,pos
