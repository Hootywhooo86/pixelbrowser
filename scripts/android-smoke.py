#!/usr/bin/env python3
"""Runs the real APK on an Android emulator, the way people get it: the last
release is installed and used first, then the new APK goes on top.

usage: android-smoke.py NEW.apk [OLD.apk]   (an emulator must be running)
Screenshots and the log go to smoke/. Exits 1 if a check fails."""
import http.server, os, re, subprocess, sys, threading, time
import xml.etree.ElementTree as ET

PKG = os.environ.get('BIT_PKG', 'com.pixelbrowser.app')
OUT = 'smoke'
os.makedirs(OUT, exist_ok=True)
failed = []
hits = []

# Pages and their buttons are told apart by colour in a real screenshot: Android's
# list of what's on screen (uiautomator) sometimes leaves out what's inside a page.
BANDS = {'/': 'e01020', '/two': '10a040', '/three': '2040e0', '/popup': 'c010c0', '/four': '00b0e0', '/five': '704000'}
BUTTONS = {'CALLTHEM': '806000', 'NEXTPAGE': '008080', 'NEWWINDOW': '804080', 'SMALLPOPUP': '606060', 'GETFILE': 'a05010'}

PAGE = """<!doctype html><meta name=viewport content="width=device-width"><title>Test page PATH</title>
<style>body{margin:0}h1{margin:0;padding:12px;color:#fff;background:#BAND}a,button{display:block;box-sizing:border-box;width:90%;height:56px;margin:12px 5%;font:20px/56px sans-serif;text-align:center;border:0;padding:0;color:#fff}</style>
<h1>Page PATH</h1><a style="background:#806000" href="tel:7805550100">CALLTHEM</a><a style="background:#008080" href="NEXT">NEXTPAGE</a><a style="background:#804080" href="/three" target=_blank>NEWWINDOW</a>
<button style="background:#606060" onclick="window.open('/popup','p','width=300,height=300')">SMALLPOPUP</button><a style="background:#a05010" href="/file.pdf">GETFILE</a>
<script>if(location.pathname=='/')setTimeout(function(){window.open('/ad')},800)</script>"""

# What only the engine can do. Each page's band turns green when it works.
GREEN = '00c853'
TRY = """<!doctype html><meta name=viewport content="width=device-width"><title>Try</title>
<style>body{margin:0}h1{margin:0;padding:60px 12px;color:#fff;background:#b00020}button,select{display:block;width:90%;height:80px;margin:12px 5%;border:0;font-size:20px;background:#606060;color:#fff}</style>
<h1>Trying</h1>BODY<script nonce=bit>function good(){document.querySelector('h1').style.background='#00c853'}
CODE</script>"""
TRIES = {
    # The app's scripts run, also under a strict content policy and in frames.
    '/scripts': ('<iframe src="/inner"></iframe>', "var top_=!!window.ReactNativeWebView;addEventListener('message',function(e){if(top_&&e.data==='inner ok')good()})"),
    '/inner': ('', "parent.postMessage(window.ReactNativeWebView?'inner ok':'no','*')"),
    # An ad address is stopped while an ordinary one gets through. The rules are
    # downloaded when the app first runs, so keep trying.
    '/ads': ('', "function get(u){return fetch(u,{mode:'no-cors',cache:'no-store'}).then(function(){return 1},function(){return 0})}setInterval(function(){Promise.all([get('https://securepubads.g.doubleclick.net/tag/js/gpt.js'),get('https://example.com/')]).then(function(a){if(!a[0]&&a[1])good()})},3000)"),
    # A sign-in window: tells the page that opened it, then closes itself.
    '/signin': ('<button>SIGNIN</button>', "document.querySelector('button').onclick=function(){window.open('/signed','s','width=400,height=500')};addEventListener('message',function(e){if(e.data==='signed in')good()})"),
    '/signed': ('', "setTimeout(function(){opener.postMessage('signed in','*');window.close()},1500)"),
    '/choose': ('<select><option>Option one<option>Option two</select>', "document.querySelector('select').onchange=function(e){if(e.target.selectedIndex===1)good()}"),
}


def make_pdf():
    """One page filled with a colour the check can look for."""
    draw = b'0.5 0 0.25 rg 0 0 200 200 re f'
    parts = [b'<</Type/Catalog/Pages 2 0 R>>', b'<</Type/Pages/Kids[3 0 R]/Count 1>>',
             b'<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Resources<<>>/Contents 4 0 R>>',
             b'<</Length %d>>stream\n%s\nendstream' % (len(draw), draw)]
    out, at = b'%PDF-1.4\n', []
    for i, p in enumerate(parts, 1):
        at.append(len(out))
        out += b'%d 0 obj%s endobj\n' % (i, p)
    xref = len(out)
    out += b'xref\n0 5\n0000000000 65535 f \n' + b''.join(b'%010d 00000 n \n' % a for a in at)
    return out + b'trailer<</Size 5/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF' % xref


class Web(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        hits.append(self.path)
        pdf = self.path.endswith('.pdf')
        body = make_pdf() if pdf else PAGE.replace('BAND', BANDS.get(self.path, '000000')).replace('PATH', self.path).replace('NEXT"', ('/five' if self.path == '/four' else '/two') + '"').encode()
        if self.path in TRIES:
            html, code = TRIES[self.path]
            body = TRY.replace('BODY', html).replace('CODE', code).encode()
        self.send_response(200)
        if self.path in ('/scripts', '/inner'):
            self.send_header('Content-Security-Policy', "script-src 'nonce-bit'")
        self.send_header('Content-Type', 'application/pdf' if pdf else 'text/html')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


def adb(*a, check=False, raw=False, timeout=120):
    r = subprocess.run(['adb', *a], capture_output=True, timeout=timeout)
    if check and r.returncode:
        raise SystemExit(f'adb {a}: {r.stdout.decode()} {r.stderr.decode()}')
    return r.stdout if raw else r.stdout.decode(errors='replace')


def shot(name):
    open(f'{OUT}/{name}.png', 'wb').write(adb('exec-out', 'screencap', '-p', raw=True))


def nodes():
    # A failed look must not reread the last one.
    adb('shell', 'rm', '-f', '/sdcard/ui.xml')
    adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml')
    try:
        return list(ET.fromstring(adb('exec-out', 'cat', '/sdcard/ui.xml')).iter('node'))
    except ET.ParseError:
        return []


def find(pattern, wait=20):
    end = time.time() + wait
    while True:
        for n in nodes():
            if re.search(pattern, n.get('text') or '') or re.search(pattern, n.get('content-desc') or ''):
                x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds')))
                if x2 > x1 and y2 > y1:
                    return (x1 + x2) // 2, (y1 + y2) // 2
        if time.time() > end:
            return None
        time.sleep(1)


def tap(pattern, wait=20):
    at = find(pattern, wait)
    if at:
        adb('shell', 'input', 'tap', str(at[0]), str(at[1]))
        time.sleep(2)
    return bool(at)


def colour(want, least=0.02):
    """Middle of this colour on the screen, if it covers enough of it."""
    raw = adb('exec-out', 'screencap', raw=True)
    w, h = int.from_bytes(raw[0:4], 'little'), int.from_bytes(raw[4:8], 'little')
    start, rgb = len(raw) - w * h * 4, bytes.fromhex(want)
    hit = []
    for y in range(0, h, 6):
        for x in range(0, w, 12):
            i = start + (y * w + x) * 4
            if abs(raw[i] - rgb[0]) < 6 and abs(raw[i + 1] - rgb[1]) < 6 and abs(raw[i + 2] - rgb[2]) < 6:
                hit.append((x, y))
    if len(hit) < least * (h // 6) * (w // 12):
        return None
    ys = sorted(y for _, y in hit)
    return w // 2, ys[len(ys) // 2]


def shows(path, wait=20):
    end = time.time() + wait
    while time.time() < end:
        if colour(BANDS[path]):
            return True
        time.sleep(1)
    return False


def press(name):
    # The left part of the button: the words are in the middle.
    at = colour(BUTTONS[name])
    if at:
        adb('shell', 'input', 'tap', str(at[0] // 3), str(at[1]))
        time.sleep(3)
    else:
        print('      no button', name)


def hold(name):
    at = colour(BUTTONS[name])
    if at:
        x, y = str(at[0] // 3), str(at[1])
        adb('shell', 'input', 'swipe', x, y, x, y, '1200')
        time.sleep(2)
    else:
        print('      no button', name)


def ok(name, good):
    print(('ok    ' if good else 'FAIL  ') + name, flush=True)
    shot(re.sub(r'\W+', '-', name.lower()))
    if not good:
        failed.append(name)
        print('      on screen:', [n.get('text') or n.get('content-desc') for n in nodes() if n.get('text') or n.get('content-desc')][:40], flush=True)
    return good


def view(url):
    adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', url, PKG)
    time.sleep(3)


def launch():
    adb('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1')
    time.sleep(8)


def front():
    m = re.search(r'topResumedActivity.*?\s(\S+)/', adb('shell', 'dumpsys', 'activity', 'activities'))
    return m[1] if m else ''


new, old = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else None)
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', 8099), Web).serve_forever, daemon=True).start()
adb('reverse', 'tcp:8099', 'tcp:8099', check=True)
SITE = 'http://127.0.0.1:8099'

if old:
    adb('install', '-r', old, check=True, timeout=300)
    launch()
    ok('old version starts', front() == PKG)
    view(SITE + '/two')
    ok('old version opens a page', shows('/two'))
    if tap('^Menu$') and not tap('(?i)^pin (this )?tab$', 5):
        adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
    time.sleep(4)
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
    time.sleep(2)

adb('logcat', '-c')
r = subprocess.run(['adb', 'install', '-r', new], capture_output=True, timeout=300)
ok('installs over the last version', r.returncode == 0)
adb('shell', 'pm', 'grant', PKG, 'android.permission.POST_NOTIFICATIONS')
launch()
alive = front() == PKG
shot('homepage-moving')
# uiautomator waits for a still screen, and the homepage's weather never stops.
# From here the phone asks for less motion, like Android's "Remove animations".
adb('shell', 'settings', 'put', 'global', 'transition_animation_scale', '0')
time.sleep(2)
ok('starts', alive and front() == PKG and bool(find('^Menu')))
if PKG.endswith('.test'):
    ok('the test build starts in the Dungeon', bool(find('^Floor 1$', 10)))
if old:
    kept = find('Tabs, [2-9]', 2) or (tap('^Tabs') and find('Test page|127.0.0.1', 8))
    ok('keeps the pinned tab from before the update', bool(kept))
    launch_again = tap('^(DONE|Done)$', 3)

hits.clear()
view(SITE + '/')
ok('opens a page', shows('/'))
ok('no pop-up without a tap', '/ad' not in hits)
press('CALLTHEM')
time.sleep(3)
number = find('780.*555.*0100', 8)
ok('call link opens the phone app with the number', 'dialer' in front() or bool(number))
adb('shell', 'am', 'force-stop', 'com.google.android.dialer')
adb('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(3)
press('NEXTPAGE')
ok('follows a link', shows('/two'))
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
ok('Back returns to the page', shows('/'))
press('NEWWINDOW')
ok('new-window link opens', shows('/three'))
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
ok('Back from the new tab returns', shows('/'))
hold('NEXTPAGE')
ok('long-press on a link shows the menu', bool(find('^Open in background tab$', 8)) and bool(find('127.0.0.1.*/two', 3)))
hits.clear()
tap('^Open in background tab$', 3)
time.sleep(3)
ok('a background tab loads while this page stays', '/two' in hits and shows('/', 5))
press('SMALLPOPUP')
ok('tapped pop-up opens', shows('/popup'))
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
ok('closing the pop-up shows the page', shows('/'))
press('GETFILE')
for _ in range(15):
    if colour('800040'):
        break
    time.sleep(1)
ok('a PDF can be seen in the viewer', bool(colour('800040')))
ok('file link downloads', '/file.pdf' in hits and front() == PKG)
ok("the file is in the phone's Downloads", 'file' in adb('shell', 'ls', '/sdcard/Download'))
ok('a finished notification is shown', 'bit-downloads-done' in adb('shell', 'dumpsys', 'notification', '--noredact'))
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
view('http://127.0.0.1:1/')
ok('a dead address shows the error page', bool(find('(?i)^try again$')))
ok('the error page covers the whole page', not colour('ffffff', 0.05))
tall = [int(b[3]) - int(b[1]) for n in nodes() if re.search('(?i)^try again$', n.get('content-desc') or '') for b in [re.findall(r'\d+', n.get('bounds'))]]
ok('its buttons are a normal size', bool(tall) and max(tall) < 220)
view(SITE + '/two')
shows('/two')
adb('shell', 'am', 'force-stop', PKG)
launch()
ok('starts again after being closed', front() == PKG and bool(find('^Menu')))
view(SITE + '/four')
shows('/four')
press('NEXTPAGE')
shows('/five')
time.sleep(3)
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
time.sleep(3)
adb('shell', 'am', 'force-stop', PKG)
launch()
tap('^Tabs')
tap('^Test page /five', 10)
ok('a tab comes back after a restart', shows('/five'))
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
ok('its Back button still knows the page before', shows('/four'))
adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'pixelbrowser://search', PKG)
ok('the widget address opens the search box', bool(find('^Address and search bar$', 10)))
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
tap('^Menu')
tap('^Routines$', 8)
tap('^New routine$', 8)
ok('Routines opens and a new one can be written', bool(find('^What should Bitter do', 8)))
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
time.sleep(1)
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
time.sleep(1)
tap('^Menu')
tap('^Devices$', 8)
ok('Devices opens', bool(find('^Pick up where you left off$', 8)))
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
time.sleep(1)
tap('^Menu')
if tap('(?i)private tab', 8):
    ok('private tab opens', front() == PKG and bool(find('^Menu')))
    tap('(?i)^(address and search bar|search, url|search or)')
    adb('shell', 'input', 'text', SITE + '/three')
    adb('shell', 'input', 'keyevent', 'KEYCODE_ENTER')
    ok('private tab loads a page', shows('/three'))
else:
    ok('private tab opens', False)

def green(wait=15):
    end = time.time() + wait
    while time.time() < end:
        if colour(GREEN):
            return True
        time.sleep(1)
    return False


launch()
view(SITE + '/scripts')
ok("the app's page scripts run under a strict policy and in frames", green())
view(SITE + '/signin')
at = colour('606060')
if at:
    adb('shell', 'input', 'tap', str(at[0] // 3), str(at[1]))
ok('a sign-in window reports back and closes itself', green())
view(SITE + '/choose')
at = colour('606060')
if at:
    adb('shell', 'input', 'tap', str(at[0] // 3), str(at[1]))
tap('^Option two$', 8)
ok('a list on a page can be chosen from', green())
view(SITE + '/ads')
ok('ads are blocked and ordinary addresses are not', green(120))
ok('the shield counts what it blocked', bool(find('^Shields on. [1-9][0-9]* blocked', 10)))
view('https://accounts.google.com/')
ok("Google's sign-in page opens", bool(find('(?i)email or phone|sign in', 40)) and not find("(?i)couldn.t sign you in|may not be secure", 2))
log = adb('logcat', '-d')
open(f'{OUT}/logcat.txt', 'w').write(log)
# Only Bit Browser's own crashes: Java, native, frozen. The checking tools can crash too.
name = re.escape(PKG)
crash = [l for l in log.splitlines() if re.search(rf'AndroidRuntime: Process: {name}\b|>>> {name}\S* <<<|ANR in {name}\b', l)]
print('\n'.join([l for l in log.splitlines() if 'FATAL EXCEPTION' in l or ('ReactNativeJS' in l and ' E ' in l)][:20] + crash))
ok('no crashes in the log', not crash)
print(f'{len(failed)} failed', failed)
sys.exit(1 if failed else 0)
