"""Integration tests for the browser-facing API and local LLM adapter with a fake model."""
import json, subprocess, sys, threading, time, unittest, urllib.request, urllib.error
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import server,assistant
from traffic import Network
class MockOllama(BaseHTTPRequestHandler):
    def reply(self,obj):
        b=json.dumps(obj).encode();self.send_response(200);self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
    def do_GET(self):self.reply({'models':[{'name':'test-local'}]})
    def do_POST(self):
        body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        assert body['model']=='test-local' and 'CURRENT SIMULATION SNAPSHOT' in body['messages'][0]['content']
        self.reply({'message':{'content':json.dumps({'answer':'Suggested green adjustment.','action':{'type':'timings','plans':[{'junction':'J2','direction':'East','seconds':19}]}})}})
    def log_message(self,*args):pass
class HttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.mock=ThreadingHTTPServer(('127.0.0.1',0),MockOllama);assistant.OLLAMA='http://127.0.0.1:'+str(cls.mock.server_port)
        threading.Thread(target=cls.mock.serve_forever,daemon=True).start()
        cls.http=ThreadingHTTPServer(('127.0.0.1',0),server.Handler);cls.http.host='127.0.0.1:'+str(cls.http.server_port);cls.base='http://'+cls.http.host
        threading.Thread(target=cls.http.serve_forever,daemon=True).start()
    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown();cls.mock.shutdown();cls.http.server_close();cls.mock.server_close()
    def setUp(self):
        with server.lock:server.network=Network();server.pending.clear()
    def req(self,path,body=None):
        req=urllib.request.Request(self.base+path,data=json.dumps(body).encode() if body is not None else None,headers={'Origin':self.base,'Content-Type':'application/json'})
        with urllib.request.urlopen(req) as r:return json.load(r) if path.startswith('/api/') else r.read()
    def test_website_and_model_endpoint(self):
        self.assertIn(b'Traffic assistant',self.req('/'))
        self.assertIn(b'function render',self.req('/app.js'))
        self.assertIn('test-local',self.req('/api/models')['models'])
        self.assertIn(b'Intersection monitor',self.req('/intersection/'))
    def test_mock_llm_proposal_confirmation(self):
        r=self.req('/api/chat',{'message':'review signal durations','model':'test-local'})
        self.assertEqual(r['mode'],'llm');self.assertIsNotNone(r['proposal'])
        self.assertFalse(server.network.junctions['J2']['override'])
        self.req('/api/confirm',{'id':r['proposal']['id']})
        self.assertEqual(server.network.duration('J2','East'),19)
        with self.assertRaises(urllib.error.HTTPError):self.req('/api/confirm',{'id':r['proposal']['id']})
    def test_demo_and_reroute(self):
        r=self.req('/api/chat',{'message':'Dispatch an ambulance from J1 to J6','model':''})
        self.assertEqual(r['mode'],'demo');self.assertIsNotNone(r['proposal']);self.req('/api/confirm',{'id':r['proposal']['id']})
        self.assertEqual(self.req('/api/state')['emergency']['kind'],'ambulance')
        self.req('/api/action',{'type':'incident','start':'J2','end':'J3'})
        self.assertEqual(self.req('/api/route?start=J2&end=J3')['path'],['J2','J5','J6','J3'])
    def test_reject_invalid_origin(self):
        r=urllib.request.Request(self.base+'/api/control',data=b'{"reset":true}',headers={'Origin':'https://example.com','Content-Type':'application/json'})
        with self.assertRaises(urllib.error.HTTPError) as e:urllib.request.urlopen(r)
        self.assertEqual(e.exception.code,403)
if __name__=='__main__':unittest.main()
