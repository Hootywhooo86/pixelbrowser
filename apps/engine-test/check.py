"""Uses the test app on an emulator: a page loads, and a sign-in style pop-up
opens, tells the page behind it, and closes. usage: check.py APP.apk"""
import http.server, os, re, subprocess, sys, threading, time
PKG = 'com.pixelbrowser.enginetest'
hits, agents, failed = [], set(), []
os.makedirs('shots', exist_ok=True)
MAIN = """<!doctype html><meta name=viewport content="width=device-width"><body style="margin:0;background:#080"><button style="width:100%;height:95vh;font-size:40px" onclick="window.open('/popup','p','width=400,height=500')">SIGN IN</button>
<script>addEventListener('message',e=>e.data=='signed-in'&&fetch('/signed-in'))</script>"""
POPUP = "<!doctype html><body>pop-up<script>opener.postMessage('signed-in',location.origin);setTimeout(close,1500)</script>"


class Web(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        hits.append(self.path); agents.add(self.headers.get('User-Agent'))
        body = (POPUP if self.path == '/popup' else MAIN).encode()
        self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)

    def log_message(self, *a): pass


def adb(*a): return subprocess.run(['adb', *a], capture_output=True, timeout=300).stdout
def ok(name, good):
    open(f'shots/{len(os.listdir("shots")):02}-{re.sub("[^a-z]+", "-", name.lower())}.png', 'wb').write(adb('exec-out', 'screencap', '-p'))
    print('ok   ' if good else 'FAIL ', name, flush=True)
    if not good: failed.append(name)
def wait(path, s=40):
    end = time.time() + s
    while path not in hits and time.time() < end: time.sleep(1)
    return path in hits
def view(url): adb('shell', 'am', 'start', '-n', f'{PKG}/.MainActivity', '-d', url)


threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', 8099), Web).serve_forever, daemon=True).start()
adb('reverse', 'tcp:8099', 'tcp:8099')
print(adb('install', '-r', sys.argv[1]).decode())
adb('logcat', '-c')
view('http://127.0.0.1:8099/')
ok('a page loads', wait('/'))
time.sleep(5)
adb('shell', 'input', 'tap', '540', '1500')
ok('a tapped pop-up opens', wait('/popup', 20))
ok('it tells the page behind it', wait('/signed-in', 20))
time.sleep(4)
hits.clear()
adb('shell', 'input', 'tap', '540', '1500')
ok('it closed, and the page behind still works', wait('/popup', 20))
time.sleep(4)
view('https://accounts.google.com/')
time.sleep(20)
ok('google sign-in page (look at the picture)', True)
log = adb('logcat', '-d').decode(errors='replace')
open('shots/logcat.txt', 'w').write(log)
ok('no crashes', not re.search(rf'Process: {re.escape(PKG)}\b|>>> {re.escape(PKG)}', log))
print('user agent:', agents)
sys.exit(1 if failed else 0)
