"""Local language model adapter and explicitly labelled deterministic demo mode."""
import json, re, urllib.request, urllib.error
from traffic import DIRS, POS

OLLAMA='http://127.0.0.1:11434'
def request(path,body=None,timeout=3):
    req=urllib.request.Request(OLLAMA+path, data=json.dumps(body).encode() if body is not None else None,
      headers={'Content-Type':'application/json'} if body is not None else {})
    with urllib.request.urlopen(req,timeout=timeout) as res:return json.load(res)
def models():
    try:return [m['name'] for m in request('/api/tags').get('models',[]) if 'cloud' not in m['name'].lower()]
    except (OSError,ValueError,KeyError):return []
def choose(available):
    for name in available:
        if name.startswith('qwen2.5:3b'):return name
    return available[0] if available else ''
def model_answer(model,messages,context,automatic=False):
    system="""You are SmartFlow AI, a traffic-management research assistant in a fictional six-junction simulator. Speak naturally and concisely. Use only supplied state and computed routes for traffic facts; never invent real-time information, ETAs, or model results. The simulator has one green approach at a time, amber and all-red transition, an adaptive queue controller, temporary timing recommendations and emergency priority. Forecasts are simple projections, not trained ML. Roads and vehicle detections are synthetic. You can discuss arbitrary traffic questions, and propose one simulation action if explicitly requested. Do not act on hypothetical questions. Only propose actions from these schemas:
{"type":"surge","junction":"J2","direction":"East","count":20}
{"type":"incident","start":"J2","end":"J3"}
{"type":"clear_incident","start":"J2","end":"J3"}
{"type":"emergency","kind":"ambulance","start":"J1","end":"J6"} (kind ambulance or fire engine)
{"type":"timings","plans":[{"junction":"J2","direction":"East","seconds":20}]} (5–25 seconds, open approaches, next safe green only). Never propose other actions. Never say action applied; proposals are validated separately. Return a JSON object with 'answer' (string), 'action' (object or null). No Markdown fences.
"""
    if automatic:system+=" AUTOMATIC REVIEW: only propose a bounded timing plan for congested open approaches or null. Never dispatch vehicles or alter incidents."
    payload={'model':model,'stream':False,'format':'json','options':{'temperature':.2,'num_ctx':8192,'num_predict':650},
      'messages':[{'role':'system','content':system+'\nCURRENT SIMULATION SNAPSHOT AND TRUSTED ROUTING:\n'+json.dumps(context,separators=(',',':'))}]+messages[-9:]}
    answer=json.loads(request('/api/chat',payload,timeout=120)['message']['content'])
    if not isinstance(answer,dict) or not isinstance(answer.get('answer'),str):raise ValueError('Invalid model response')
    action=answer.get('action')
    if action is not None and not isinstance(action,dict):raise ValueError('Invalid model action')
    return answer['answer'][:6000],action

def extract_nodes(text):return re.findall(r'\bJ[1-6]\b',text.upper())
def fallback(message,state,route):
    t=message.lower(); js=extract_nodes(message); direction=next((d for d in DIRS if re.search(r'\b'+d.lower()+r'\b',t)),None)
    command=not any(t.startswith(x) for x in ('what if','how would','why','explain','can you explain','what happens'))
    action=None
    if command and len(js)>=2 and re.search(r'\b(clear|reopen|remove)\b',t) and any(x in t for x in ('accident','incident','road','closure')):
        action={'type':'clear_incident','start':js[0],'end':js[1]}
    elif command and len(js)>=2 and any(x in t for x in ('accident','incident','close road','road closed')) and not any(x in t for x in ('route','avoid','alternative','how','where')):
        action={'type':'incident','start':js[0],'end':js[1]}
    elif command and len(js)>=2 and any(x in t for x in ('dispatch','send','simulate','priority','green corridor')) and any(x in t for x in ('ambulance','fire')):
        action={'type':'emergency','kind':'fire engine' if 'fire' in t else 'ambulance','start':js[0],'end':js[1]}
    elif command and js and direction and re.search(r'\b(add|surge|increase)\b',t) and ('car' in t or 'vehicle' in t):
        no=re.search(r'\b(\d+)\s*(?:cars|vehicles)\b',t); action={'type':'surge','junction':js[0],'direction':direction,'count':int(no.group(1)) if no else 20}
    elif command and js and direction and ('set' in t or 'adjust' in t) and ('green' in t or 'timer' in t):
        no=re.search(r'\b(\d+)\s*(?:s\b|sec|seconds)',t)
        if no:action={'type':'timings','plans':[{'junction':js[0],'direction':direction,'seconds':int(no.group(1))}]}
    if action:return 'I prepared a simulation action. Review and confirm it below; the controller will validate the request before changing anything.',action
    if route and any(k in t for k in ('route','way','navigate','travel','destination','avoid','from')):
        if not route['available']:return 'No open path connects these junctions in the current simulation.',None
        return f"Recommended simulated route: {' → '.join(route['path'])}. Estimated travel time: {route['eta_seconds']} seconds. This estimate includes queue and signal costs and excludes closed roads.",None
    if any(k in t for k in ('optimi','review','recommend timing','adjust signals')):
        plans=[]
        for n in state['nodes']:
            open_dirs=[d for d in DIRS if d not in n['blocked']]
            if not open_dirs:continue
            d=max(open_dirs,key=n['queues'].get)
            plans.append({'junction':n['id'],'direction':d,'seconds':min(25,max(5,round(7+.65*n['queues'][d])))})
        return 'I recommend prioritizing the busiest open approach at each junction. These temporary timing suggestions will be used only on eligible green phases.',{'type':'timings','plans':plans} if plans else None
    if js:
        n=next(n for n in state['nodes'] if n['id']==js[0]); q=n['forecast'] if any(k in t for k in ('ahead','predict','forecast','future','congestion')) else n['queues']
        return f"{n['id']} — {n['name']}. "+('Estimated queues in 60 seconds: ' if q is n['forecast'] else 'Current queues: ')+', '.join(f'{d}: {q[d]}' for d in DIRS)+f" vehicles. Signal: {n['phase']} {n['green'] or ''}, {n['remaining']}s remaining. Planned green durations: "+', '.join(f'{d} {n["timings"][d]}s' for d in DIRS)+'.',None
    if any(k in t for k in ('traffic','status','congestion','busy','junction','signal','alert','forecast','analyse','analyz','network')):
        worst=max(state['nodes'],key=lambda n:sum(n['queues'].values()));d=max(worst['queues'],key=worst['queues'].get)
        return f"The simulated network has {state['total_queue']} queued vehicles, and {state['passed']} have cleared signals. The busiest junction is {worst['id']} ({worst['name']}); its {d} approach has {worst['queues'][d]} vehicles. Current planned green there: {worst['timings'][d]}s. There are {len(state['incidents'])} closed roads. "+('Active emergency: '+state['emergency']['kind']+' ('+state['emergency']['status']+').' if state['emergency'] else 'No active emergency trip.'),None
    return 'I am running in demo mode without a language model. Ask about a junction (J1–J6), request a route from J1 to J6, add 20 cars to J2 East, simulate an accident between J2 and J3, dispatch an ambulance from J1 to J6, or review signal timings. Connect an installed Ollama model for open-ended conversation.',None
