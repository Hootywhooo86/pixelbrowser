import sys; from pixelkit import *; from bitter import bitter
D='/tmp/claude-0/s/375813672503/scratchpad/design'
def mk(name,n):
    k=n/32; I=Icon(n); S=lambda a:[v*k for v in a]
    pr=lambda f:I.mask(f)
    rr=lambda x0,y0,x1,y1,r=2:pr(lambda d:d.rounded_rectangle(S((x0,y0,x1,y1)),radius=r*k,fill=255))
    el=lambda x0,y0,x1,y1:pr(lambda d:d.ellipse(S((x0,y0,x1,y1)),fill=255))
    ring=lambda x0,y0,x1,y1,w:pr(lambda d:d.ellipse(S((x0,y0,x1,y1)),outline=255,width=max(2,round(w*k))))
    pg=lambda *p:pr(lambda d:d.polygon([(x*k,y*k) for x,y in p],fill=255))
    ln=lambda p,w:pr(lambda d:d.line([(x*k,y*k) for x,y in p],fill=255,width=max(1,round(w*k)),joint='curve'))
    U=lambda *m:__import__('functools').reduce(ImageChops.lighter,m); X=lambda a,b:ImageChops.subtract(a,b)
    P=I.part
    paper=R['steel'][2:]+[(255,255,255)]
    def page(x0=6,y0=3,x1=25,y1=28): P(rr(x0,y0,x1,y1,1),paper,2,4)
    def lines(x0,x1,ys,c='steel',i=2,w=1.4): [P(ln([(x0,y),(x1,y)],w),c,flat=i,outline=False,rim=False) for y in ys]
    if name=='back': P(pg((4,16),(16,5),(16,11),(28,11),(28,20),(16,20),(16,27)),'steel',2,6)
    if name=='forward': P(pg((28,16),(16,5),(16,11),(4,11),(4,20),(16,20),(16,27)),'steel',2,6)
    if name=='newtab': P(rr(3,6,28,27),'teal',1,4); P(rr(5,11,26,25,1),'night',1,3,rim=False); P(U(rr(14,12,17,24,0),rr(9,16,22,19,0)),'amber',3,5)
    if name=='private':
        P(pg((9,5),(22,5),(24,14),(7,14)),'violet',1,4); P(rr(3,13,28,16,1),'violet',2,5); P(rr(8,11,23,13,0),'violet',0,1,rim=False,outline=False)
        P(ring(4,18,14,28,3),'violet',3,5); P(ring(17,18,27,28,3),'violet',3,5); P(rr(14,21,17,23,0),'violet',3,5)
    if name in('star','bookmarks'):
        if name=='bookmarks':
            P(rr(5,4,26,28),'rose',1,4); P(rr(8,24,26,27,0),paper,2,5,rim=False); P(rr(5,4,9,28,1),'rose',0,2,rim=False)
            pts=[];cx,cy,a,b=17.5,13.5,7,3
        else: pts=[];cx,cy,a,b=16,17,14,6.2
        for i in range(10):
            q=a if i%2==0 else b; an=-math.pi/2+i*math.pi/5; pts.append((cx+q*math.cos(an),cy+q*math.sin(an)))
        P(pg(*pts),'amber',2,5)
    if name=='share': P(ln([(8,16),(24,7)],3),'steel',2,4); P(ln([(8,16),(24,25)],3),'steel',2,4); [P(el(x-5,y-5,x+4,y+4),c,2,5,round_=True) for x,y,c in((8,16,'teal'),(25,7,'amber'),(25,25,'rose'))]
    if name in('find','search'): P(ln([(20,20),(27,27)],5),'amber' if name=='find' else 'steel',2,5); P(el(4,4,22,22),'steel',2,6,round_=True); P(el(7,7,19,19),'sky',2,5,round_=True,rim=False); 
    if name=='reader': P(pg((3,7),(15,9),(15,27),(3,25)),paper,3,5); P(pg((28,7),(16,9),(16,27),(28,25)),paper,1,4); lines(6,12,(13,17,21)); lines(19,25,(13,17,21)); P(pg((22,6),(25,6),(25,15),(23.5,13),(22,15)),'rose',2,4)
    if name=='translate': P(rr(3,4,19,19),'teal',1,4); P(rr(13,13,28,28),'amber',2,5); P(U(ln([(7,16),(11,7),(15,16)],2),ln([(9,13),(13,13)],2)),'night',flat=9,outline=False,rim=False); P(U(ln([(17,18),(25,18)],2),ln([(21,16),(21,18)],2),ln([(24,18),(18,25)],2),ln([(19,20),(24,25)],2)),'amber',flat=0,outline=False,rim=False)
    if name in('later','history'): 
        c='violet' if name=='later' else 'sky'; P(el(3,3,28,28),c,1,4,round_=True); P(el(7,7,24,24),paper,3,5,round_=True,rim=False); P(U(ln([(16,10),(16,16)],2),ln([(16,16),(20,19)],2)),'night',flat=1,outline=False,rim=False); P(rr(15,15,17,17,0),'rose',flat=3,outline=False,rim=False)
        if name=='history': P(pg((1,8),(11,8),(6,15)),'amber',3,5)
    if name=='hide': P(pg((2,16),(9,8),(16,6),(23,8),(30,16),(23,24),(16,26),(9,24)),paper,2,5); P(el(10,10,22,22),'teal',1,5,round_=True); P(el(13,13,18,18),'night',flat=0,outline=False,rim=False); P(ln([(5,27),(27,5)],4),'rose',2,4)
    if name=='pdf': page(); P(pg((19,3),(25,9),(19,9)),paper,1,2,rim=False); lines(9,17,(8,12)); P(rr(3,16,25,25,1),'rose',1,4); lines(7,21,(20.5,),'rose',5,2.4)
    if name=='print': P(rr(9,3,22,12,0),paper,3,5); P(rr(3,10,28,22),'steel',1,4); P(rr(8,18,23,28,0),paper,3,5); lines(11,20,(22,25)); P(rr(23,13,25,15,0),'teal',flat=4,outline=False,rim=False)
    if name=='desktop': P(rr(13,22,18,27,0),'steel',1,3); P(rr(8,26,23,28,0),'steel',2,4); P(rr(2,4,29,23),'steel',2,5); P(rr(5,7,26,20,0),'sky',0,4,rim=False); P(pg((8,20),(14,12),(18,17),(21,14),(26,20)),'teal',2,4,outline=False,rim=False)
    if name=='site':
        for y,x,c in((8,20,'teal'),(16,10,'amber'),(24,18,'rose')): P(rr(3,y-1,28,y+1,0),'steel',1,3); P(rr(x-3,y-4,x+3,y+3,1),c,2,5)
    if name=='downloads': P(pg((12,3),(19,3),(19,12),(25,12),(16,21),(7,12),(12,12)),'teal',2,5); P(X(rr(3,18,28,28),rr(8,15,23,23,0)),'steel',1,5)
    if name=='notes': P(rr(5,4,25,28,1),'amber',3,5); P(rr(5,4,25,8,0),'amber',1,3); lines(8,21,(13,17,21),'amber',1); P(pg((27,10),(30,13),(19,25),(15,26),(16,22)),'teal',1,4)
    if name=='packages': P(pg((3,10),(16,15),(16,29),(3,23)),'amber',2,4); P(pg((29,10),(16,15),(16,29),(29,23)),'amber',0,2); P(pg((3,10),(16,4),(29,10),(16,15)),'amber',3,5); P(pg((8,7.6),(11,6.4),(24,12),(21,13.4)),'rose',3,5,outline=False,rim=False)
    if name=='settings':
        m=el(6,6,25,25)
        for i in range(8):
            an=i*math.pi/4+.0; m=U(m,ln([(15.5+8*math.cos(an),15.5+8*math.sin(an)),(15.5+13*math.cos(an),15.5+13*math.sin(an))],5.5))
        P(m,'steel',1,5,round_=True); P(el(10,10,21,21),'night',1,2,rim=False); P(el(12.5,12.5,18.5,18.5),'teal',2,5,round_=True,outline=False)
    if name=='panic': P(pg((16,3),(30,27),(2,27)),'rose',1,4); P(U(rr(14.5,11,17,19,0),rr(14.5,21.5,17,24,0)),'rose',flat=6,outline=False,rim=False)
    if name=='qr':
        P(rr(3,3,28,28,1),paper,3,5)
        for x,y in((5,5),(18,5),(5,18)): P(rr(x,y,x+7,y+7,0),'night',flat=1,outline=False,rim=False); P(rr(x+2,y+2,x+5,y+5,0),paper,flat=4,outline=False,rim=False); P(rr(x+3,y+3,x+4,y+4,0),'night',flat=1,outline=False,rim=False)
        for x,y in((18,18),(22,18),(20,22),(24,22),(18,25),(24,25)): P(rr(x,y,x+1.5,y+1.5,0),'teal',flat=2,outline=False,rim=False)
    if name=='home': P(rr(6,14,25,28,0),paper,2,4); P(pg((16,3),(30,16),(2,16)),'rose',1,4); P(rr(13,19,18,28,0),'teal',1,3)
    if name=='shield': P(pg((4,5),(16,2),(28,5),(28,16),(24,23),(16,29),(8,23),(4,16)),'teal',1,5); P(pg((8,9),(16,7),(16,24),(11,20),(8,15)),'teal',4,6,outline=False,rim=False); P(ln([(10,15),(15,20),(23,10)],3.4),'night',flat=0,outline=False,rim=False) if n>=32 else P(ln([(10,14),(15,19),(22,10)],3),'teal',flat=0,outline=False,rim=False)
    if name=='lock': P(X(rr(9,3,22,20,6),rr(12.5,7,18.5,20,3)),'steel',2,5); P(rr(5,13,26,28),'amber',1,5); P(U(el(13,17,18,22),rr(14.5,20,16.5,25,0)),'amber',flat=0,outline=False,rim=False)
    if name=='reload':
        m=X(el(4,4,27,27),el(9.5,9.5,21.5,21.5)); m=X(m,pg((16,16),(32,2),(32,17))); P(m,'steel',2,6); P(pg((19,14),(30,14),(30,3)),'steel',3,6)
    if name=='close': P(U(ln([(6,6),(25,25)],5),ln([(25,6),(6,25)],5)),'steel',2,6)
    if name=='mic': P(X(el(6,8,25,24),U(el(9.5,8,21.5,20.5),rr(0,0,32,15,0))),'steel',2,4); P(rr(14,23,17,28,0),'steel',2,4); P(rr(9,27,22,29,0),'steel',2,4); P(rr(11,2,20,19,4),'rose',1,5)
    if name=='menu':
        for x,y,c in((4,4,'teal'),(18,4,'amber'),(4,18,'rose'),(18,18,'violet')): P(rr(x,y,x+9,y+9,1.5),c,2,5)
    if name=='plus': P(U(rr(13,4,18,27,0),rr(4,13,27,18,0)),'teal',3,5)
    if name=='key': P(ring(3,8,18,23,5),'amber',2,5); P(U(rr(16,14,29,17,0),rr(25,16,28,22,0),rr(20,16,22,20,0)),'amber',2,4)
    if name=='globe': P(el(3,3,28,28),'teal',1,5,round_=True); P(U(ln([(3,16),(28,16)],1.5),pr(lambda d:d.ellipse(S((10,3,21,28)),outline=255,width=1))),'teal',flat=1,outline=False,rim=False)
    if name=='sync': 
        P(X(X(el(3,3,28,28),el(9,9,22,22)),U(rr(16,14,32,32,0),rr(0,0,8,14,0))),'teal',2,5); P(X(X(el(3,3,28,28),el(9,9,22,22)),U(rr(0,0,16,17,0),rr(22,16,32,32,0),rr(16,0,32,15,0))),'amber',2,5); P(pg((23,2),(31,12),(19,13)),'teal',3,5); P(pg((8,30),(0,20),(12,18)),'amber',3,5)
    if name=='palette': P(X(el(2,5,30,28),el(18,19,25,26)),paper,2,5); [P(el(x-2.6,y-2.6,x+2.6,y+2.6),c,2,5,round_=True) for x,y,c in((9,14,'teal'),(15,10,'amber'),(22,12,'rose'),(10,21,'violet'))]
    if name=='news': page(4,4,27,27); P(rr(7,7,15,14,0),'sky',1,4,outline=False,rim=False); lines(18,24,(8,11,14)); lines(7,24,(18,21,24))
    if name=='mail': P(rr(3,7,28,25,1),paper,2,4); P(pg((3,7),(28,7),(16,18)),'rose',2,4)
    if name=='video': P(rr(3,5,28,27,1),'violet',1,4); [P(rr(x,y,x+1.6,y+2,0),'violet',flat=5,outline=False,rim=False) for x in(4.6,25) for y in(8,12.5,17,21.5)]; P(pg((12,10),(21,16),(12,22)),'violet',flat=6,outline=False,rim=False)
    if name=='code': P(rr(2,5,29,27),'night',2,5); P(U(ln([(11,12),(6,16),(11,20)],2.4),ln([(20,12),(25,16),(20,20)],2.4)),'teal',flat=4,outline=False,rim=False); P(ln([(17,10),(14,22)],2.4),'amber',flat=3,outline=False,rim=False)
    if name=='music': P(U(rr(10,5,13,24,0),rr(23,3,26,21,0),pg((10,5),(26,2),(26,8),(10,11))),'violet',2,5); P(el(4,19,13,27),'violet',2,5,round_=True); P(el(17,17,26,25),'violet',2,5,round_=True)
    if name=='map': P(pg((2,7),(11,4),(11,25),(2,28)),'leaf',2,5); P(pg((11,4),(20,7),(20,28),(11,25)),'leaf',1,4); P(pg((20,7),(29,4),(29,25),(20,28)),'leaf',2,5); P(pg((16,20),(11,11),(12,6),(16,4),(20,6),(21,11)),'rose',2,4); P(el(14,7,18,11),'rose',flat=6,outline=False,rim=False)
    if name=='shop': P(X(rr(10,3,21,15,5),rr(13,6,18,15,2)),'amber',1,4); P(pg((5,10),(26,10),(28,28),(3,28)),'amber',1,5); P(rr(10,13,12,15,0),'amber',flat=0,outline=False,rim=False);P(rr(19,13,21,15,0),'amber',flat=0,outline=False,rim=False)
    return I.im
N32='newtab private star bookmarks share find reader translate later history hide pdf print desktop site downloads notes packages settings panic qr home shield lock key globe sync palette news mail video code music map shop'.split()
N24='back forward reload close search mic menu shield lock plus star later'.split()
def frame(name,hi,face,lo,out,drop=True,inset=False):
    """16x16 9-slice, 6px slices, stepped corners"""
    n=16; im=Image.new('RGBA',(n,n),(0,0,0,0)); 
    def oct_(x0,y0,x1,y1,c,cut=2):
        for y in range(y0,y1+1):
            for x in range(x0,x1+1):
                a=min(x-x0,x1-x); b=min(y-y0,y1-y)
                if a+b>=cut: im.putpixel((x,y),(*c,255))
    b=15 if not drop else 14
    if drop: oct_(0,1,15,15,R['night'][0])
    oct_(0,0,15,b,out); oct_(1,1,14,b-1,lo); 
    for y in range(1,b-1):
        for x in range(1,14):
            if min(x-1,14-x)+min(y-1,b-1-y)>=2: im.putpixel((x,y),(*hi,255))
    oct_(2,2,13,b-2,face,1)
    im.save(f'{D}/art/frame-{name}.png')
if __name__=='__main__':
    for l,n in((N32,32),(N24,24)):
        for i in l: mk(i,n).save(f'{D}/art/{i}{n}.png')
    v,t,a,r_,vi=(R[k] for k in('night','teal','amber','rose','violet'))
    frame('panel',v[5],v[3],v[2],v[0]); frame('panel2',v[4],v[2],v[1],v[0]); frame('btn',v[6],v[4],v[2],v[0]); frame('press',v[2],v[3],v[4],v[0],False)
    frame('inset',v[0],v[1],v[4],v[0],False); frame('focus',t[4],v[1],t[4],t[0],False); frame('hot',t[5],t[4],t[2],t[0]); frame('amber',a[5],a[3],a[2],a[0]); frame('rose',r_[4],r_[2],r_[1],r_[0]); frame('violet',vi[4],vi[2],vi[1],vi[0])
    frame('card',v[5],v[2],v[1],v[0]); frame('cardon',t[5],t[3],t[2],t[0])
    sh_=Image.new('RGB',(12*106,5*106),v[2])
    for i,(nm,n) in enumerate([(x,32) for x in N32]+[(x,24) for x in N24]):
        z=Image.open(f'{D}/art/{nm}{n}.png'); q=96 if n==32 else 72; z=z.resize((q,q),0); sh_.paste(z,((i%12)*106+4,(i//12)*106+4),z)
    sh_.save(f'{D}/_icons.png')
