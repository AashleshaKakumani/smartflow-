"""SmartFlow local web server. Python standard library. No public-road interface."""
from __future__ import annotations
import argparse, copy, json, mimetypes, secrets, threading, time, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from traffic import Network, POS
import assistant

ROOT=Path(__file__).resolve().parent
lock=threading.RLock(); network=Network(); pending={}; config={'auto':False,'model':'','last_review':'Not started'}
model_lock=threading.Lock(); stop=threading.Event()
def context(message=''):
    with lock:
        st=network.snapshot(); ids=assistant.extract_nodes(message); route=network.route(*ids[:2]) if len(ids)>=2 else None
    return st,route
def proposed(a):
    if a is None:return None,None
    with lock:
        try:
            copy.deepcopy(network).action(a)
        except (ValueError,TypeError,KeyError) as e:return None,str(e)
        now=time.monotonic()
        for k,v in list(pending.items()):
            if v[1]<now:pending.pop(k)
        token=secrets.token_urlsafe(18); pending[token]=(a,now+180)
    return {'id':token,'action':a},None

def simulation_loop():
    while not stop.wait(1):
        with lock:
            if not network.paused:
                for _ in range(network.speed):network.tick()
def auto_loop():
    while not stop.wait(8):
        with lock:
            active=config['auto'] and not network.paused; model=config['model']; reviewed_network=network
        if not active or not model or not model_lock.acquire(blocking=False):continue
        try:
            st,_=context(); answer,a=assistant.model_answer(model,[{'role':'user','content':'Review the network and recommend safe signal timings for congested approaches.'}],{'state':st},True)
            with lock:
                if network is reviewed_network and config['auto'] and config['model']==model and network.time>=st['time'] and network.time-st['time']<=120:
                    if a and a.get('type')=='timings':config['last_review']=network.action(a)
                    else:config['last_review']='No accepted timing changes.'
                    network.log('LLM review: '+config['last_review'])
                else:config['last_review']='Review discarded: stale or disabled.'
        except Exception: 
            with lock:config['last_review']='Model review unavailable; adaptive controller still running.'
        finally:model_lock.release()
        stop.wait(30)

class Handler(BaseHTTPRequestHandler):
    def respond(self,obj,status=200,mime='application/json'):
        data=obj if isinstance(obj,bytes) else json.dumps(obj).encode()
        self.send_response(status);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.end_headers()
        try:self.wfile.write(data)
        except (BrokenPipeError,ConnectionResetError):pass
    def allowed(self):return self.headers.get('Host')==self.server.host
    def do_GET(self):
        if not self.allowed():return self.respond({'error':'Local access only.'},403)
        u=urlsplit(self.path)
        if u.path=='/api/state':
            with lock:out=network.snapshot();out['copilot']=config.copy()
            return self.respond(out)
        if u.path=='/api/models':
            ms=assistant.models();return self.respond({'models':ms,'recommended':assistant.choose(ms),'connected':bool(ms)})
        if u.path=='/api/route':
            try:
                q=parse_qs(u.query)
                with lock:r=network.route(q['start'][0],q['end'][0])
                return self.respond(r)
            except (ValueError,KeyError,IndexError) as e:return self.respond({'error':'Invalid route endpoints.'},400)
        if u.path.startswith('/intersection/'):
            base=ROOT/'intersection'; name=u.path.removeprefix('/intersection/') or 'index.html'
        else:base=ROOT/'web';name=u.path.removeprefix('/') or 'index.html'
        if '/' in name or '\\' in name or name.startswith('.') or not (base/name).is_file():return self.respond({'error':'Not found.'},404)
        return self.respond((base/name).read_bytes(),mime=mimetypes.guess_type(name)[0] or 'application/octet-stream')
    def do_POST(self):
        global network
        if not self.allowed() or self.headers.get('Origin')!='http://'+self.server.host:return self.respond({'error':'Invalid origin.'},403)
        try:
            if self.headers.get_content_type()!='application/json':raise ValueError('JSON required.')
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=50000:raise ValueError('Invalid request size.')
            b=json.loads(self.rfile.read(n))
            if not isinstance(b,dict):raise ValueError('Invalid request.')
            if self.path=='/api/action':
                with lock:msg=network.action(b)
                return self.respond({'message':msg})
            if self.path=='/api/confirm':
                with lock:
                    a=pending.pop(b.get('id'),None)
                    if not a or a[1]<time.monotonic():raise ValueError('Proposal expired. Ask again.')
                    msg=network.action(a[0])
                return self.respond({'message':msg})
            if self.path=='/api/control':
                with lock:
                    if b.get('reset') is True:network=Network();pending.clear();config['auto']=False
                    if isinstance(b.get('paused'),bool):network.paused=b['paused']
                    if type(b.get('speed'))==int and b['speed'] in (1,2,4):network.speed=b['speed']
                return self.respond({'ok':True})
            if self.path=='/api/copilot':
                enabled=b.get('enabled') is True; model=b.get('model','')
                if enabled and model not in assistant.models():raise ValueError('Select an installed local model.')
                with lock:config.update(auto=enabled,model=model if enabled else '',last_review='Waiting for review' if enabled else 'Disabled')
                return self.respond({'ok':True})
            if self.path=='/api/chat':
                message=b.get('message','');model=b.get('model','');history=b.get('history',[])
                if not isinstance(message,str) or not message.strip() or len(message)>2500 or not isinstance(model,str):raise ValueError('Enter a message up to 2500 characters.')
                messages=[]
                if isinstance(history,list):
                    for h in history[-8:]:
                        if isinstance(h,dict) and h.get('role') in ('user','assistant') and isinstance(h.get('content'),str):messages.append({'role':h['role'],'content':h['content'][:3000]})
                messages.append({'role':'user','content':message})
                st,r=context(message); mode='demo'; note=''
                if model and model in assistant.models():
                    if not model_lock.acquire(timeout=2):raise ValueError('Model is reviewing traffic. Try again shortly.')
                    try:
                        answer,a=assistant.model_answer(model,messages,{'state':st,'computed_route':r});mode='llm'
                    except Exception:
                        answer,a=assistant.fallback(message,st,r);note='Local model unavailable or returned invalid JSON; deterministic demo response.'
                    finally:model_lock.release()
                else:answer,a=assistant.fallback(message,st,r);note='Demo mode — no language model used.'
                p,error=proposed(a)
                if error:note+=' Proposal rejected: '+error
                return self.respond({'answer':answer,'proposal':p,'mode':mode,'model':model if mode=='llm' else None,'note':note.strip(),'route':r,'snapshot_time':st['time']})
            return self.respond({'error':'Not found.'},404)
        except (ValueError,TypeError,KeyError,IndexError) as e:return self.respond({'error':str(e)},400)
    def log_message(self,fmt,*args):
        if '/api/state' not in fmt%args:super().log_message(fmt,*args)
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--port',type=int,default=8766);ap.add_argument('--no-browser',action='store_true');args=ap.parse_args()
    with ThreadingHTTPServer(('127.0.0.1',args.port),Handler) as srv:
        srv.host=f'127.0.0.1:{srv.server_port}';url='http://'+srv.host
        threading.Thread(target=simulation_loop,daemon=True).start();threading.Thread(target=auto_loop,daemon=True).start()
        print('SmartFlow AI: '+url+' (simulation only)',flush=True)
        if not args.no_browser:webbrowser.open(url)
        try:srv.serve_forever()
        except KeyboardInterrupt:stop.set()
if __name__=='__main__':main()
