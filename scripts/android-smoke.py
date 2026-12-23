#!/usr/bin/env python3
"""Runs the real APK on an Android emulator, the way people get it: the last
release is installed and used first, then the new APK goes on top.

usage: android-smoke.py NEW.apk [OLD.apk]   (an emulator must be running)
Screenshots and the log go to smoke/. Exits 1 if a check fails."""
import http.server, os, re, subprocess, sys, threading, time
import xml.etree.ElementTree as ET

PKG = 'com.pixelbrowser.app'
OUT = 'smoke'
os.makedirs(OUT, exist_ok=True)
failed = []
hits = []

PAGE = """<!doctype html><meta name=viewport content="width=device-width"><title>Test page</title>
<style>a,button{display:block;width:90%%;font:22px sans-serif;margin:14px 5%%;padding:14px 0;text-align:center;border:1px solid}</style>
<h1>%s</h1><a href="tel:7805550100">CALLTHEM</a><a href="/two">NEXTPAGE</a><a href="/three" target=_blank>NEWWINDOW</a>
<button onclick="window.open('/popup','p','width=300,height=300')">SMALLPOPUP</button><a href="/file.pdf">GETFILE</a><p id=t></p>
<script>if(location.pathname=='/')setTimeout(function(){window.open('/ad')},800)</script>"""


class Web(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        hits.append(self.path)
        pdf = self.path.endswith('.pdf')
        body = b'%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF' if pdf else (PAGE % ('Page ' + self.path)).encode()
        self.send_response(200)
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
    ok('old version opens a page', bool(find('Page /two')))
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
ok('starts', front() == PKG and bool(find('^Menu')))
if old:
    kept = find('Tabs, [2-9]', 2) or (tap('^Tabs') and find('Test page|127.0.0.1', 8))
    ok('keeps the pinned tab from before the update', bool(kept))
    launch_again = tap('^(DONE|Done)$', 3)

hits.clear()
view(SITE + '/')
ok('opens a page', bool(find('Page /$')))
ok('no pop-up without a tap', '/ad' not in hits)
tap('CALLTHEM')
time.sleep(3)
number = find('780.*555.*0100', 8)
ok('call link opens the phone app with the number', 'dialer' in front() or bool(number))
adb('shell', 'am', 'force-stop', 'com.google.android.dialer')
adb('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(3)
tap('NEXTPAGE')
ok('follows a link', bool(find('Page /two')))
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
ok('Back returns to the page', bool(find('Page /$')))
tap('NEWWINDOW')
ok('new-window link opens', bool(find('Page /three')))
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
ok('Back from the new tab returns', bool(find('Page /$')))
tap('SMALLPOPUP')
ok('tapped pop-up opens', bool(find('Page /popup')))
tap('^CLOSE$', 5)
ok('closing the pop-up shows the page', bool(find('Page /$')))
tap('GETFILE')
time.sleep(5)
ok('file link downloads', '/file.pdf' in hits and front() == PKG)
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
view('http://127.0.0.1:1/')
ok('a dead address shows the error page', bool(find('(?i)try again')))
view(SITE + '/two')
find('Page /two')
adb('shell', 'am', 'force-stop', PKG)
launch()
ok('starts again after being closed', front() == PKG and bool(find('^Menu')))
tap('^Menu')
if tap('(?i)private tab', 8):
    ok('private tab opens', front() == PKG and bool(find('^Menu')))
else:
    ok('private tab opens', False)

log = adb('logcat', '-d')
open(f'{OUT}/logcat.txt', 'w').write(log)
crash = [l for l in log.splitlines() if 'FATAL EXCEPTION' in l or ('ReactNativeJS' in l and ' E ' in l) or 'ANR in ' + PKG in l]
print('\n'.join(crash[:20]))
ok('no crashes in the log', not any('FATAL' in l or 'ANR in' in l for l in crash))
print(f'{len(failed)} failed', failed)
sys.exit(1 if failed else 0)
