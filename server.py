#!/usr/bin/env python3
"""EN90 本地服务
- 静态文件服务（手机也能连）
- /api/state  GET 取最新进度 / POST 存进度到 data/progress.json
- 启动时打印局域网地址，手机用那个地址打开
"""
import http.server
import json
import os
import socket
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data")
os.makedirs(DATA, exist_ok=True)
STATE = os.path.join(DATA, "progress.json")
HISTORY = os.path.join(DATA, "history.jsonl")


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?")[0] in ("/api/state", "/api/state/"):
            if os.path.exists(STATE):
                try:
                    with open(STATE, "rb") as f:
                        body = f.read()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                except Exception:
                    self._json({"error": "read failed"}, 500)
            else:
                self._json(None)
            return
        if self.path.split("?")[0] in ("/api/ping", "/api/ping/"):
            self._json({"ok": True, "state": os.path.exists(STATE)})
            return
        super().do_GET()

    def do_POST(self):
        if self.path.split("?")[0] in ("/api/state", "/api/state/"):
            n = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(n)
            if len(raw) > 4 * 1024 * 1024:
                self._json({"error": "too large"}, 413)
                return
            try:
                json.loads(raw)
            except Exception:
                self._json({"error": "bad json"}, 400)
                return
            tmp = STATE + ".tmp"
            with open(tmp, "wb") as f:
                f.write(raw)
            os.replace(tmp, STATE)
            try:
                with open(HISTORY, "ab") as f:
                    f.write(raw.replace(b"\n", b" ") + b"\n")
            except Exception:
                pass
            self._json({"ok": True})
            return
        self._json({"error": "not found"}, 404)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def log_message(self, fmt, *args):
        # 只打错误，别刷屏
        pass


if __name__ == "__main__":
    ip = lan_ip()
    print("")
    print("  EN90 训练台已启动")
    print("  --------------------------------------------------")
    print("  电脑打开：  http://localhost:%d/" % PORT)
    print("  手机打开：  http://%s:%d/" % (ip, PORT))
    print("")
    print("  手机和电脑要在同一个 WiFi 下。")
    print("  数据自动存到：%s" % STATE)
    print("  关掉这个窗口就停止服务。")
    print("  --------------------------------------------------")
    print("")
    with http.server.ThreadingHTTPServer(("0.0.0.0", PORT), Handler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
