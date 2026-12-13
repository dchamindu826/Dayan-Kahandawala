"""Stand-in for Dialog eSMS during tests: answers like Dialog and records every request."""
import http.server, json, os, urllib.parse
LOG = os.environ.get("E2E_SMS_LOG", "/tmp/fake-sms.jsonl")
PORT = int(os.environ.get("E2E_SMS_PORT", "3999"))
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        u=urllib.parse.urlparse(self.path); q=dict(urllib.parse.parse_qsl(u.query))
        with open(LOG,"a") as f: f.write(json.dumps({"path":u.path,**q})+"\n")
        body = "1|1234.50" if u.path.endswith("/check/balance") else ("2007" if q.get("esmsqk")!="test-key" else "1")
        self.send_response(200); self.end_headers(); self.wfile.write(body.encode())
    def log_message(self,*a): pass
http.server.ThreadingHTTPServer(("127.0.0.1",PORT),H).serve_forever()
