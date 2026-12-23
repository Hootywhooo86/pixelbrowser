"""Icons for meanings the mock-ups didn't draw. Each function gets the painter
namespace from icons.mk: P(mask, ramp, lo, hi), shape makers (rr el ring pg ln
U X) on a 32-unit grid, `paper`, `page()` and `lines()`."""
import math
F = dict(outline=False, rim=False)
def flat(o, m, ramp, i): o.P(m, ramp, flat=i, **F)

def shield_off(o):
    o.P(o.pg((4,5),(16,2),(28,5),(28,16),(24,23),(16,29),(8,23),(4,16)),'steel',0,3)
    o.P(o.ln([(5,27),(27,5)],4),'rose',2,4)
def unlock(o):
    o.P(o.X(o.U(o.rr(9,2,22,15,6),o.rr(9,8,13,15,0)),o.U(o.rr(12.5,6,18.5,20,3),o.rr(17,9,32,16,0))),'steel',2,5)
    o.P(o.rr(5,13,26,28),'rose',1,4); flat(o,o.U(o.el(13,17,18,22),o.rr(14.5,20,16.5,25,0)),'rose',0)
def stop(o): o.P(o.pg((10,3),(21,3),(28,10),(28,21),(21,28),(10,28),(3,21),(3,10)),'rose',1,4); flat(o,o.rr(9,13,22,18,0),'rose',6)
def tabs(o):
    o.P(o.rr(9,3,28,20),'steel',1,4); o.P(o.rr(3,10,23,28),'steel',3,6); o.P(o.rr(6,16,20,25,0),'night',0,2,rim=False); o.P(o.rr(6,12,12,14,0),'teal',3,5,**F)
def trophy(o):
    o.P(o.ring(2,5,14,16,3),'amber',1,4); o.P(o.ring(17,5,29,16,3),'amber',0,3)
    o.P(o.rr(13,18,18,25,0),'amber',1,3); o.P(o.rr(9,24,22,28,0),'violet',1,4)
    o.P(o.pg((8,3),(23,3),(23,12),(19,19),(12,19),(8,12)),'amber',2,5); flat(o,o.rr(14,7,17,14,0),'amber',6)
def pin(o):
    o.P(o.ln([(16,18),(16,29)],2.6),'steel',2,5); o.P(o.rr(9,3,22,7,0),'rose',2,5); o.P(o.rr(11,6,20,15,0),'rose',1,4); o.P(o.pg((11,14),(20,14),(25,20),(6,20)),'rose',1,4)
def edit(o):
    o.P(o.pg((22,3),(28,9),(11,26),(5,20)),'amber',2,5); o.P(o.pg((5,20),(11,26),(3,28)),o.paper,3,5); o.P(o.pg((22,3),(24,2),(29,7),(28,9)),'rose',2,4)
def trash(o):
    o.P(o.X(o.rr(11,2,20,8,1),o.rr(13,4,18,9,0)),'steel',2,4); o.P(o.pg((6,9),(25,9),(23,28),(8,28)),'steel',1,4); o.P(o.rr(4,6,27,10,0),'rose',2,4)
    for x in (12,16,20): flat(o,o.rr(x-.6,13,x+.6,24,0),'steel',0)
def copy(o): o.P(o.rr(4,3,19,21,1),'steel',1,4); o.P(o.rr(11,9,27,28,1),o.paper,3,5); o.lines(14,24,(14,18,22))
def check(o): o.P(o.ln([(5,16),(13,24),(27,7)],5.5),'teal',3,5)
def more(o): [o.P(o.el(x-3.4,12.5,x+3.4,19.5),'steel',3,6,round_=True) for x in (6,16,26)]
def send(o): o.P(o.pg((3,14),(28,3),(20,28),(14,18)),'teal',2,5); o.P(o.pg((14,18),(28,3),(12,26)),'teal',0,2)
def eye(o):
    o.P(o.pg((2,16),(9,8),(16,6),(23,8),(30,16),(23,24),(16,26),(9,24)),o.paper,2,5); o.P(o.el(10,10,22,22),'sky',1,4,round_=True); flat(o,o.el(13.5,13.5,18.5,18.5),'night',0); flat(o,o.rr(14,12,15.5,14,0),'night',9)
def undo(o):
    o.P(o.X(o.X(o.el(6,6,28,28),o.el(12,12,22,22)),o.rr(0,17,14,32,0)),'teal',2,5); o.P(o.pg((2,13),(12,3),(13,17)),'teal',3,5)
def up(o): o.P(o.pg((16,7),(28,19),(24,24),(16,16),(8,24),(4,19)),'steel',3,6)
def down(o): o.P(o.pg((16,25),(28,13),(24,8),(16,16),(8,8),(4,13)),'steel',3,6)
def folder(o): o.P(o.pg((3,6),(13,6),(16,9),(28,9),(28,26),(3,26)),'amber',1,3); o.P(o.rr(3,12,28,27,1),'amber',2,5)
def update(o): o.P(o.pg((16,2),(27,14),(20,14),(20,22),(11,22),(11,14),(4,14)),'leaf',2,5); o.P(o.rr(11,25,20,28,0),'leaf',2,5)
def devices(o):
    o.P(o.rr(2,5,23,20),'steel',1,4); o.P(o.rr(5,8,20,17,0),'sky',1,4,rim=False); o.P(o.rr(1,20,24,24,1),'steel',2,5)
    o.P(o.rr(18,11,30,29,2),'violet',2,5); o.P(o.rr(21,14,27,24,0),'teal',2,4,rim=False); flat(o,o.rr(23,25.5,25,27,0),'amber',5)
def routines(o):
    o.P(o.X(o.ring(3,3,28,28,5),o.pg((16,16),(32,4),(32,15))),'violet',2,5); o.P(o.pg((20,13),(31,13),(26,3)),'violet',3,5)
    o.P(o.pg((12,9),(23,16),(12,23)),'amber',2,5)
def warning(o): o.P(o.pg((16,3),(30,27),(2,27)),'amber',2,4); flat(o,o.U(o.rr(14.5,11,17,19,0),o.rr(14.5,21.5,17,24,0)),'amber',0)
def info(o): o.P(o.el(3,3,28,28),'sky',1,4,round_=True); flat(o,o.U(o.rr(14,8,17,11,0),o.rr(14,14,17,23,0)),'sky',6)
def play(o): o.P(o.pg((8,4),(27,16),(8,28)),'teal',2,5)
def expand(o):
    for p in (((3,3),(13,3),(3,13)),((28,3),(18,3),(28,13)),((3,28),(13,28),(3,18)),((28,28),(18,28),(28,18))): o.P(o.pg(*p),'steel',3,6)
def command(o): o.P(o.rr(2,5,29,27),'night',2,5); flat(o,o.ln([(7,11),(12,16),(7,21)],2.6),'teal',5); flat(o,o.rr(15,20,23,22,0),'amber',3)
def clip(o):
    o.P(o.ring(4,18,14,28,3),'rose',2,5); o.P(o.ring(17,18,27,28,3),'rose',2,4); o.P(o.ln([(12,20),(23,4)],3.4),'steel',3,6); o.P(o.ln([(19,20),(8,4)],3.4),'steel',2,5); flat(o,o.el(14.4,13.5,17,16),'night',1)
def tv(o):
    o.P(o.ln([(16,8),(9,2)],2),'steel',2,4); o.P(o.ln([(16,8),(23,2)],2),'steel',2,4); o.P(o.rr(3,8,28,27),'violet',1,4); o.P(o.rr(6,11,21,24,1),'sky',0,4,rim=False); o.P(o.rr(23.4,12,25.6,14,0),'amber',3,5,**F); o.P(o.rr(23.4,17,25.6,19,0),'amber',2,4,**F)
def twofa(o):
    o.P(o.rr(3,8,28,24,2),'violet',1,4); o.P(o.rr(5.5,11,25.5,21,0),'night',0,2,rim=False)
    for x in (8,13,18): flat(o,o.rr(x,14,x+2.6,18,0),'teal',5)
    flat(o,o.rr(22,14,23.6,18,0),'amber',4)
def package_check(o):
    o.P(o.pg((3,10),(16,15),(16,29),(3,23)),'amber',2,4); o.P(o.pg((29,10),(16,15),(16,29),(29,23)),'amber',0,2); o.P(o.pg((3,10),(16,4),(29,10),(16,15)),'amber',3,5); o.P(o.ln([(13,20),(19,26),(29,14)],4),'leaf',3,5)
def refresh_list(o): o.lines(4,18,(7,13,19),'steel',4,2.6); o.P(o.X(o.X(o.el(14,13,30,29),o.el(19,18,25,24)),o.pg((22,21),(32,10),(32,20))),'teal',2,5)
def imports(o): o.P(o.X(o.rr(11,3,29,28),o.rr(14.5,7,25,24,0)),'steel',1,5); o.P(o.pg((2,12),(12,12),(12,6),(23,16),(12,25),(12,19),(2,19)),'amber',2,5)
def backup(o):
    o.P(o.pg((3,3),(24,3),(28,7),(28,28),(3,28)),'sky',1,4); o.P(o.rr(9,3,21,11,0),'steel',2,5); flat(o,o.rr(16,4.5,18.5,9,0),'night',1); o.P(o.rr(7,16,24,28,0),o.paper,3,5); o.lines(10,21,(20,24))
def keycheck(o):
    o.P(o.rr(5,4,26,28,1),'violet',1,4); o.P(o.rr(8,8,23,26,0),o.paper,3,5); o.P(o.rr(11,2,20,8,1),'steel',2,5); o.P(o.ln([(11,17),(15,21),(21,13)],3),'teal',2,4,rim=False)
def readinglist(o):
    o.P(o.rr(4,21,28,28,1),'rose',1,4); o.P(o.rr(2,13,25,20,1),'teal',1,4); o.P(o.rr(6,5,29,12,1),'violet',1,4)
    for x,y in ((23,23),(20,15),(24,7)): flat(o,o.rr(x,y,x+2,y+3,0),'amber',4)
def alias(o):
    o.P(o.rr(3,8,28,26,1),o.paper,2,4); o.P(o.pg((3,8),(28,8),(16,18)),o.paper,1,3)
    o.P(o.pg((4,14),(15,16),(17,16),(28,14),(27,22),(20,24),(16,20),(12,24),(5,22)),'violet',1,4)
    flat(o,o.U(o.rr(8,17.5,12.5,20,0),o.rr(19.5,17.5,24,20,0)),'violet',6)
def people(o):
    o.P(o.pg((14,28),(15,20),(20,17),(26,20),(28,28)),'violet',1,4); o.P(o.el(16,7,26,17),'amber',2,5,round_=True)
    o.P(o.pg((2,28),(4,19),(10,16),(16,19),(18,28)),'teal',1,4); o.P(o.el(5,4,16,15.5),'amber',3,5,round_=True)
def umbrella(o):
    o.P(o.X(o.ln([(16,4),(16,26),(20,28),(23,25)],2.6),o.rr(0,0,1,1,0)),'steel',2,5); o.P(o.X(o.el(2,4,30,30),o.rr(0,17,32,32,0)),'teal',1,5,round_=True)
    flat(o,o.X(o.X(o.el(10,4,22,30),o.el(11.5,5,20.5,30)),o.rr(0,17,32,32,0)),'teal',1)
def laptop(o): o.P(o.rr(5,4,26,21,1),'steel',2,5); o.P(o.rr(7.5,7,23.5,18,0),'night',0,2,rim=False); flat(o,o.U(o.rr(11,10,14,14,0),o.rr(17,10,20,14,0)),'teal',4); o.P(o.pg((4,22),(27,22),(30,27),(1,27)),'steel',2,5)
def account(o): o.P(o.pg((3,28),(5,20),(12,17),(19,17),(26,20),(28,28)),'teal',1,4); o.P(o.el(9,3,22,17),'amber',2,5,round_=True); flat(o,o.U(o.rr(12.4,9,14,11.4,0),o.rr(17,9,18.6,11.4,0)),'amber',0)
def balloon(o): o.P(o.ln([(16,20),(14,25),(17,29)],1.4),'steel',3,5); o.P(o.el(6,1,26,21),'rose',1,5,round_=True); o.P(o.pg((14,20),(18,20),(19,23),(13,23)),'rose',1,3)
def report(o): o.P(o.rr(3,16,9,28,0),'teal',2,5); o.P(o.rr(12.5,9,18.5,28,0),'amber',2,5); o.P(o.rr(22,3,28,28,0),'rose',2,4)
def bell(o): o.P(o.el(12,22,20,30),'amber',1,3,round_=True); o.P(o.rr(14,1.5,17,6,0),'amber',2,4); o.P(o.pg((11,5),(20,5),(24,11),(24,18),(28,24),(3,24),(7,18),(7,11)),'amber',2,5)
def flag(o): o.P(o.rr(5,3,8,29,0),'steel',2,5); o.P(o.pg((8,4),(18,4),(18,6),(28,6),(25,12),(28,18),(16,18),(16,16),(8,16)),'leaf',2,4)
def textsize(o):
    m=lambda x,y,w,h,t:o.U(o.ln([(x,y+h),(x+w/2,y),(x+w,y+h)],t),o.ln([(x+w*.22,y+h*.62),(x+w*.78,y+h*.62)],t))
    o.P(m(3,5,15,21,3.6),'sky',2,5); o.P(m(20,15,9,11,2.6),'amber',2,5)
def autofill(o): o.P(o.rr(3,5,28,14,1),o.paper,3,5); o.P(o.rr(3,18,19,27,1),'steel',1,4); flat(o,o.rr(6,8,17,11,0),'teal',3); o.P(o.pg((25,14),(29,18),(20,28),(15,29),(17,24)),'amber',2,5)
def card(o): o.P(o.rr(2,7,29,26),'sky',1,4); flat(o,o.rr(2,11,29,14,0),'night',1); o.P(o.rr(5,18,11,22,0),'amber',3,5,**F); flat(o,o.rr(19,20,26,22,0),'sky',5)
def mailbox(o): o.P(o.rr(13,20,17,29,0),'amber',0,2); o.P(o.U(o.rr(2,8,28,21,1),o.el(2,5,14,18)),'sky',1,4); o.P(o.U(o.el(3,6,13,16),o.rr(3,11,13,20,0)),'sky',0,2); o.P(o.U(o.rr(20,2,22,12,0),o.rr(20,2,27,6,0)),'rose',2,4)
def briefcase(o): o.P(o.X(o.rr(10,4,21,12,1),o.rr(12.5,6.5,18.5,13,0)),'amber',1,3); o.P(o.rr(3,9,28,27,1),'amber',1,4); flat(o,o.rr(3,17,28,18,0),'amber',0); o.P(o.rr(14,15.5,17,20,0),'steel',4,6)
def bug(o):
    for y,d in ((12,-3),(18,0),(23,4)): o.P(o.ln([(4,y+d),(10,y),(21,y),(27,y+d)],2),'night',4,6,rim=False)
    o.P(o.el(11,3,20,11),'night',3,6,round_=True); o.P(o.el(8,7,23,28),'rose',1,4,round_=True); flat(o,o.rr(15,9,16,28,0),'rose',0)
    for x,y in ((11,14),(18,14),(12,20),(18,20)): flat(o,o.rr(x,y,x+2,y+2,0),'rose',0)
def database(o):
    for y in (19,11,3): o.P(o.U(o.el(5,y,26,y+7),o.rr(5,y+3,26,y+7,0)),'sky',1,4); o.P(o.rr(20,y+4.5,22.5,y+6,0),'teal',4,6,**F)
def scroll(o): o.P(o.rr(6,4,25,28,0),o.paper,2,4); o.lines(10,21,(10,14,18,22)); o.P(o.rr(3,2,28,6,1),'amber',2,5); o.P(o.rr(3,25,28,29,1),'amber',1,4)
def spaces(o):
    o.P(o.el(6,6,25,25),'violet',1,5,round_=True); o.P(o.X(o.X(o.el(0,11,31,21),o.el(3,13,28,19)),o.rr(9,8,23,15.6,0)),'amber',2,5)
def coin(o): o.P(o.el(3,3,28,28),'amber',1,5,round_=True); o.P(o.el(7,7,24,24),'amber',2,4,round_=True,outline=False,rim=False); flat(o,o.U(o.rr(14.5,8,17,23,0),o.rr(11,10,20,12,0),o.rr(11,14.5,20,16.5,0),o.rr(11,19,20,21,0),o.rr(11,10,13,16,0),o.rr(18,15,20,21,0)),'amber',0)
def phone(o): o.P(o.rr(8,2,23,29),'steel',1,4); o.P(o.rr(10,6,21,24,0),'sky',0,4,rim=False); flat(o,o.rr(14.5,25.6,16.8,27.4,0),'steel',5)
def scan(o):
    for x,y,a,b in ((3,3,1,1),(28,3,-1,1),(3,28,1,-1),(28,28,-1,-1)): o.P(o.U(o.ln([(x,y),(x+a*7,y)],3),o.ln([(x,y),(x,y+b*7)],3)),'steel',3,6)
    o.P(o.rr(9,9,14,14,0),o.paper,3,5); o.P(o.rr(18,9,23,14,0),o.paper,3,5); o.P(o.rr(9,18,14,23,0),o.paper,3,5); o.P(o.rr(19,19,22,22,0),'teal',3,5); flat(o,o.rr(3,15.4,28,16.6,0),'rose',3)
def addhome(o): o.P(o.rr(4,2,20,28),'steel',1,4); o.P(o.rr(6.5,6,17.5,23,0),'sky',0,4,rim=False); o.P(o.el(14,14,30,30),'night',1,3,round_=True); o.P(o.U(o.rr(20.5,17,23,27,0),o.rr(17,20.5,27,23,0)),'teal',3,5,outline=False)
def takeover(o): o.P(o.pg((11,2),(11,24),(16,20),(19,28),(23,26),(20,18),(27,18)),o.paper,3,5); o.P(o.pg((5,4),(6.5,8),(10,9),(6.5,10.5),(5,14),(3.6,10.5),(0,9),(3.6,8)),'amber',4,6); o.P(o.pg((25,3),(26,6),(29,7),(26,8),(25,11),(24,8),(21,7),(24,6)),'teal',4,6)
def headphones(o): o.P(o.X(o.el(4,3,27,28),o.U(o.el(8,7,23,28),o.rr(0,17,32,32,0))),'steel',2,5); o.P(o.rr(3,15,10,27),'rose',1,4); o.P(o.rr(21,15,28,27),'rose',1,4)
def onion(o): o.P(o.pg((16,1),(18,7),(26,14),(27,21),(22,28),(9,28),(4,21),(5,14),(13,7)),'violet',1,4,round_=True); [flat(o,o.ln(p,1.2),'violet',5) for p in ([(16,8),(9,17),(12,27)],[(16,8),(22,17),(19,27)])]; o.P(o.pg((14,7),(13,1),(16,4),(19,1),(18,7)),'leaf',2,5)
def moon(o): o.P(o.X(o.el(4,3,29,28),o.el(12,0,33,21)),'amber',3,5); flat(o,o.U(o.rr(21,6,23,8,0),o.rr(26,12,27.4,13.4,0)),'amber',6)
def cookie(o): o.P(o.X(o.el(3,3,28,28),o.U(o.el(22,0,32,10),o.el(27,9,33,15))),'amber',1,4,round_=True); [flat(o,o.rr(x,y,x+2.6,y+2.6,0),'amber',0) for x,y in ((10,8),(8,16),(15,14),(14,21),(21,18))]
def fingerprint(o):
    [o.P(o.X(o.ring(4+k*4,3+k*4,28-k*4,31-k*4,2.4),o.rr(0,25-k,32,32,0)),'teal',3,5,outline=False) for k in range(3)]; flat(o,o.rr(15,16,17,26,0),'teal',4)
def speaker(o): o.P(o.pg((3,12),(9,12),(17,4),(17,28),(9,20),(3,20)),'steel',2,5); flat(o,o.ln([(21,11),(23,16),(21,21)],2.4),'teal',4); flat(o,o.ln([(25,7),(28,16),(25,25)],2.4),'teal',3)
def hourglass(o): o.P(o.rr(6,3,25,6,0),'amber',2,5); o.P(o.rr(6,26,25,29,0),'amber',1,4); o.P(o.pg((8,6),(23,6),(17,16),(23,26),(8,26),(14,16)),'sky',3,5); flat(o,o.U(o.pg((11,10),(20,10),(16,15)),o.pg((11,25),(20,25),(16,20))),'amber',4)
def link(o): o.P(o.ring(2,11,17,22,4),'steel',3,6); o.P(o.ring(14,11,29,22,4),'teal',2,5)
MORE={
 'shield-off':shield_off,'unlock':unlock,'stop':stop,'tabs':tabs,'trophy':trophy,'pin':pin,'edit':edit,'trash':trash,'copy':copy,'check':check,'more':more,'send':send,'eye':eye,'undo':undo,'up':up,'down':down,'folder':folder,'update':update,'warning':warning,'info':info,'play':play,'expand':expand,'command':command,'clip':clip,'tv':tv,'twofa':twofa,'package-check':package_check,'refresh-list':refresh_list,
 'import':imports,'backup':backup,'keycheck':keycheck,'readinglist':readinglist,'alias':alias,'people':people,'umbrella':umbrella,'laptop':laptop,'account':account,'balloon':balloon,'report':report,'bell':bell,'flag':flag,'textsize':textsize,'autofill':autofill,'card':card,'mailbox':mailbox,'briefcase':briefcase,'bug':bug,'database':database,'log':scroll,'spaces':spaces,'coin':coin,'phone':phone,'scan':scan,'addhome':addhome,'takeover':takeover,'headphones':headphones,'onion':onion,'moon':moon,'cookie':cookie,'fingerprint':fingerprint,'speaker':speaker,'hourglass':hourglass,'link':link,'devices':devices,'routines':routines}
