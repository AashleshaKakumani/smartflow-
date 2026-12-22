const backend=window.agentBoot;
let revision=backend?.revision??0;
let statusLabel='Standalone demo · no database';
let queueToSave=Promise.resolve();
const sessionId=Date.now().toString(36)+Math.random().toString(36).slice(2);
if(backend){
 brain=backend.brain;updates=backend.updates;
 statusLabel='SQLite connected · revision '+revision;
 document.getElementById('downloadLog').hidden=false;
}
function persist(event){
 if(!backend)return;
 statusLabel='Saving decision…';
 queueToSave=queueToSave.then(async()=>{
  const res=await fetch('/api/decision',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,body:JSON.stringify({...event,revision,session:sessionId})});
  if(!res.ok)throw Error('Save failed');
  revision=(await res.json()).revision;
  statusLabel='Saved to SQLite · revision '+revision;
 });
 queueToSave.catch(()=>{statusLabel='Unsaved changes · check server, then reload';});
}
