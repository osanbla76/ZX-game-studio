from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import os

ROOT = Path(__file__).resolve().parents[2] / 'fuse-test' / 'fuse-48k-test'
if not ROOT.is_dir():
    raise SystemExit(f'Missing Fuse 48K test directory: {ROOT}')
os.chdir(ROOT)

class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        super().end_headers()

ThreadingHTTPServer(('127.0.0.1', 8765), Handler).serve_forever()
