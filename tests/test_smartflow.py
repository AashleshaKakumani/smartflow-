import sys, unittest, json
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from traffic import Network,DIRS,POS,approach
import assistant

class TrafficTests(unittest.TestCase):
    def test_route_avoids_closed_edge(self):
        n=Network(); self.assertEqual(n.route('J2','J3')['path'],['J2','J3'])
        n.action({'type':'incident','start':'J2','end':'J3'})
        route=n.route('J2','J3')['path']; self.assertEqual(route,['J2','J5','J6','J3'])
        self.assertTrue(n.blocked('J3','West'));self.assertTrue(n.blocked('J2','East'))
    def test_disconnected_route(self):
        n=Network()
        for a,b in [('J1','J2'),('J1','J4')]:n.action({'type':'incident','start':a,'end':b})
        self.assertFalse(n.route('J1','J6')['available'])
    def test_planned_timing_follows_demand(self):
        n=Network();before=n.snapshot()['nodes'][0]['timings']['East']
        n.action({'type':'surge','junction':'J1','direction':'East','count':40})
        self.assertGreater(n.snapshot()['nodes'][0]['timings']['East'],before)
    def test_clearance_sequence(self):
        n=Network();old={j:(q['phase'],q['green']) for j,q in n.junctions.items()}
        for _ in range(200):
            n.tick()
            for j,q in n.junctions.items():
                p,g=old[j]
                if q['phase']=='green':
                    self.assertIn(q['green'],DIRS);self.assertTrue(1<=q['remaining']<=25)
                    if p=='green':self.assertEqual(q['green'],g)
                    elif p!='green':self.assertEqual(p,'all-red')
                if q['phase']=='all-red':self.assertIsNone(q['green'])
                old[j]=(q['phase'],q['green'])
    def test_emergency_trip(self):
        for kind in ('ambulance','fire engine'):
            n=Network();n.action({'type':'emergency','kind':kind,'start':'J1','end':'J6'})
            self.assertTrue(any(n.priority(j) for j in POS))
            for _ in range(120):n.tick()
            self.assertIsNone(n.emergency);self.assertEqual(n.last_emergency['destination'],'J6')
    def test_emergency_reroutes(self):
        n=Network();n.action({'type':'emergency','kind':'ambulance','start':'J1','end':'J6'})
        p=n.emergency['route'];n.action({'type':'incident','start':p[0],'end':p[1]});n.tick()
        self.assertNotEqual(n.emergency['route'][1],p[1])
        for _ in range(180):n.tick()
        self.assertIsNone(n.emergency)
    def test_timing_bounds_and_atomic_validation(self):
        n=Network()
        with self.assertRaises(ValueError):n.action({'type':'timings','plans':[{'junction':'J1','direction':'North','seconds':15},{'junction':'J2','direction':'East','seconds':999}]})
        self.assertFalse(n.junctions['J1']['override'])
        n.action({'type':'timings','plans':[{'junction':'J1','direction':'North','seconds':19}]})
        self.assertEqual(n.duration('J1','North'),19)
        for _ in range(91):n.tick()
        self.assertNotIn('North',n.junctions['J1']['override'])
    def test_demo_fallback(self):
        n=Network()
        examples=[('Dispatch an ambulance from J1 to J6.','emergency'),('Simulate an accident between J2 and J3','incident'),('Add 25 cars to J2 East','surge'),('Review signal timings','timings')]
        for text,typ in examples:
            _,a=assistant.fallback(text,n.snapshot(),None);self.assertEqual(a['type'],typ)
        _,a=assistant.fallback('What if an accident occurs between J2 and J3?',n.snapshot(),None);self.assertIsNone(a)
    def test_model_adapter_contract(self):
        fake={'message':{'content':json.dumps({'answer':'Review complete.','action':{'type':'timings','plans':[{'junction':'J2','direction':'East','seconds':18}]}})}}
        with patch('assistant.request',return_value=fake) as req:
            answer,action=assistant.model_answer('mock-local',[{'role':'user','content':'review'}],{'state':Network().snapshot()})
            self.assertEqual(answer,'Review complete.');self.assertEqual(action['type'],'timings');self.assertEqual(req.call_args.args[0],'/api/chat')
            self.assertEqual(req.call_args.args[1]['format'],'json')
    def test_forecast_nonnegative(self):
        n=Network()
        for j in POS:
            self.assertEqual(set(n.forecast(j)),set(DIRS));self.assertTrue(all(x>=0 for x in n.forecast(j).values()))
if __name__=='__main__':unittest.main()
