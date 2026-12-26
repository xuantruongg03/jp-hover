"""ZYNO Japanese captions helper. Loopback only, with Chrome extension origin checks."""
import argparse
import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import BoundedSemaphore

import numpy as np

from models import WEIGHTS, prepare

HOST, PORT = '127.0.0.1', 17863
MAX_AUDIO = 16000 * 2 * 12  # 12 seconds, 16 kHz mono, little-endian signed PCM16


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Audio, text and request metadata are not logged.

    def respond(self, status, value=None):
        binary = isinstance(value, bytes)
        body = value if binary else json.dumps(value or {}, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Type', 'application/octet-stream' if binary else 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        # Reject website requests, DNS rebinding and form submissions.
        if (self.headers.get('Host') != '%s:%s' % self.server.server_address
                or self.headers.get('X-Zyno-Local') != '1'
                or not re.fullmatch(r'chrome-extension://[a-p]{32}', self.headers.get('Origin', ''))):
            return self.respond(403)
        if self.path not in ('/health', '/clean', '/speech', '/translate', '/music'):
            return self.respond(404)
        if self.headers.get('Transfer-Encoding') or not self.headers.get('Content-Length', '').isdigit():
            return self.respond(400)
        audio = self.path in ('/clean', '/speech', '/music')
        length = int(self.headers['Content-Length'])
        if length > (MAX_AUDIO if audio else 4096):
            return self.respond(413)
        if self.headers.get_content_type() != ('application/octet-stream' if audio else 'application/json'):
            return self.respond(415)
        if not self.server.slots.acquire(blocking=False):
            return self.respond(503)
        try:
            data = self.rfile.read(length)
            if len(data) != length:
                return self.respond(400)
            engine = self.server.engine
            if self.path == '/health':
                return self.respond(200, {'api': 1, 'model': engine.label, 'music': True})
            if self.path == '/translate':
                payload = json.loads(data)
                text = payload.get('text') if isinstance(payload, dict) else None
                if not isinstance(text, str) or not 1 <= len(text.strip()) <= 500:
                    return self.respond(400)
                return self.respond(200, engine.translate(text.strip()))
            if length == 0 or length % 2:
                return self.respond(400)
            pcm = np.frombuffer(data, '<i2').astype(np.float32) / 32768
            if self.path == '/music':
                return self.respond(200, {'score': engine.music(pcm)})
            if self.path == '/clean':
                cleaned = engine.clean(pcm)
                if cleaned.size != pcm.size or not np.isfinite(cleaned).all():
                    return self.respond(500)
                return self.respond(200, np.rint(cleaned * 32768).clip(-32768, 32767).astype('<i2').tobytes())
            if len(pcm) < 400:
                return self.respond(400)
            return self.respond(200, engine.transcribe(pcm))
        except (ValueError, UnicodeError):
            return self.respond(400)
        except (ConnectionError, TimeoutError):
            pass
        except Exception:
            self.respond(500)
        finally:
            self.server.slots.release()


class Server(ThreadingHTTPServer):
    def __init__(self, engine, port=PORT):
        self.engine = engine
        self.slots = BoundedSemaphore(6)
        super().__init__((HOST, port), Handler)

    def get_request(self):
        sock, address = super().get_request()
        sock.settimeout(8)
        return sock, address


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--install', action='store_true', help='Download missing model files from GitHub')
    parser.add_argument('--size', choices=WEIGHTS, default='1.2B')
    parser.add_argument('--models', type=Path, default=Path.home() / '.zyno' / 'models')
    parser.add_argument('--threads', type=int, choices=range(1, 9), default=2)
    args = parser.parse_args()
    prepare(args.models, args.size, args.install)
    from engine import Engine
    try:
        server = Server(None)
    except OSError as error:
        raise SystemExit(f'Không thể mở {HOST}:{PORT}. Kiểm tra ZYNO Local đã chạy chưa. {error}') from error
    with server:
        server.engine = Engine(args.models, args.size, args.threads)
        print(f'Sẵn sàng tại http://{HOST}:{PORT} · {server.engine.label}', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
