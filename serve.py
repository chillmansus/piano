"""Mở app trên máy này. Chỉ máy này truy cập được (127.0.0.1)."""
import os, sys, webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = 8765
URL = f"http://localhost:{PORT}/"

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
                      ".css": "text/css; charset=utf-8", ".png": "image/png",
                      ".webmanifest": "application/manifest+json", "": "application/octet-stream"}
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def log_message(self, *args):
        pass

class Server(ThreadingHTTPServer):
    allow_reuse_address = False
    request_queue_size = 128  # mặc định 5, trình duyệt xin nhiều file cùng lúc là bị từ chối

os.chdir(os.path.dirname(os.path.abspath(__file__)))
try:
    server = Server(("127.0.0.1", PORT), Handler)
except OSError:
    webbrowser.open(URL)
    sys.exit(0)
print(f"App piano dang chay o {URL}\nDong cua so nay de tat.")
if "--no-open" not in sys.argv:
    webbrowser.open(URL)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
