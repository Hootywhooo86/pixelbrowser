from pixelkit import *
def bitter(n,state='idle'):
    k=n/64; I=Icon(n); S=lambda *a:[v*k for v in a]
    def rr(x0,y0,x1,y1,r): return I.mask(lambda d:d.rounded_rectangle(S(x0,y0,x1,y1),radius=max(1,r*k),fill=255))
    def el(x0,y0,x1,y1): return I.mask(lambda d:d.ellipse(S(x0,y0,x1,y1),fill=255))
    up = -2 if state=='happy' else 0
    # feet, arms, body
    I.part(rr(20,55,30,62,3),'teal',0,3); I.part(rr(34,55,44,62,3),'teal',0,3)
    if state=='happy': I.part(rr(7,32,15,46,4),'teal',2,5); I.part(rr(49,32,57,46,4),'teal',1,4)
    elif state=='thinking': I.part(rr(10,42,18,55,4),'teal',2,5); I.part(rr(45,38,53,50,4),'teal',1,4)
    else: I.part(rr(9,42,17,56,4),'teal',2,5); I.part(rr(47,42,55,56,4),'teal',1,4)
    I.part(rr(17,38,47,58,8),'teal',2,5,round_=True)
    # chest plate + light
    I.part(rr(24,44,40,54,3),'night',2,4,rim=False)
    lamp={'idle':'amber','thinking':'violet','sleep':'steel','error':'rose','happy':'amber','talk':'amber'}[state]
    I.part(el(28,45,36,53),lamp,2,5,round_=True,outline=False)
    # ears
    I.part(rr(3,20,10,32,3),'amber',1,4); I.part(rr(54,20,61,32,3),'amber',0,3)
    # antenna
    I.part(rr(30,5,34,12,1),'steel',1,4); I.part(el(27,-1,37,8),lamp,1,5,round_=True)
    # head
    I.part(rr(7,10,57,41,12),'teal',2,6,round_=True)
    # face screen
    I.part(rr(13,16,51,35,7),[R['night'][i] for i in(0,1,2,3,3,4,5)],1,2,rim=False)
    d=I.d(); T=R['teal']; q=lambda x0,y0,x1,y1,c:d.rectangle([round(x0*k),round(y0*k),max(round(x0*k),round(x1*k)-1),max(round(y0*k),round(y1*k)-1)],fill=c)
    # screen glare
    if n>=48:
        for i in range(5): q(42+i,18+i*0,43+i,19,R['night'][4]) if i<4 else None
        for i in range(6): q(47-i,17+i,48-i,18+i,R['night'][3])
    ex=((21,28),(36,43))
    if state in('idle','talk'):
        for a,b in ex: q(a,20,b,29,T[4]); q(a,20,b,22,T[5]); q(a,20,a+3,23,T[6])
        if state=='idle': q(29,30,35,32,T[3]); q(28,29,29.6,30.6,T[3]); q(34.4,29,36,30.6,T[3])
        else: q(28,29,36,33,T[3])
    if state=='thinking':
        for a,b in ex: q(a,18,b,24,T[4]); q(a,18,b,20,T[5]); q(a,24,b,26,T[2])
        q(29,30,35,32,T[3])
    if state=='sleep':
        for a,b in ex: q(a,25,b,27,T[2])
        q(30,30,34,32,T[1])
    if state=='error':
        A=R['rose']
        for a,b in ex:
            for i in range(7): q(a+i,20+i,a+i+1.6,21.6+i,A[4]); q(b-i-1,20+i,b-i+.6,21.6+i,A[4])
        q(28,31,31,33,A[3]); q(31,30,34,32,A[3]); q(34,31,37,33,A[3])
    if state=='happy':
        for a,b in ex: q(a+1,20,b-1,22,T[5]); q(a,21,a+2,26,T[5]); q(b-2,21,b,26,T[4])
        q(28,28,36,30,T[4]); q(29,30,35,32,R['rose'][3])
    return I.im
if __name__=='__main__':
    D='/tmp/claude-0/s/375813672503/scratchpad/design'
    ss=['idle','talk','thinking','happy','error','sleep']
    sh=Image.new('RGB',(66*6*3,66*3*2),R['night'][2])
    for i,s in enumerate(ss):
        a=bitter(64,s); a.save(f'{D}/art/bitter-{s}.png'); b=a.resize((192,192),0); sh.paste(b,(i*198,0),b)
        a=bitter(32,s); a.save(f'{D}/art/bitter32-{s}.png'); b=a.resize((192,192),0); sh.paste(b,(i*198,198),b)
    sh.save(f'{D}/_bitter.png')
