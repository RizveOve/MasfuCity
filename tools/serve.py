#!/usr/bin/env python3
"""Local server:  python3 tools/serve.py  then open the printed address on the phone or iPad."""
import http.server, functools, pathlib, socket, sys

root = pathlib.Path(__file__).resolve().parent.parent
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.webmanifest': 'application/manifest+json'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
    def log_message(self, *a):
        pass

ip = '127.0.0.1'
try:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.connect(('10.255.255.255', 1))
    ip = s.getsockname()[0]
    s.close()
except OSError:
    pass
print(f'This computer:  http://localhost:{port}\nSame Wi-Fi:     http://{ip}:{port}', flush=True)
http.server.ThreadingHTTPServer(('', port), functools.partial(Handler, directory=str(root))).serve_forever()
