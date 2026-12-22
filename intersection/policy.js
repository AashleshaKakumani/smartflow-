// Both the interactive demo and the headless trainer use this agent.
const actions=[5,8,12];
function stateKey(base,other){
 return (base<=6?'short':base<=9?'medium':'long')+'-'+(other<4?'low':other<12?'medium':'high');
}
function fresh(){
 const q={},visits={};
 for(const x of [5,8,12])for(const y of [0,5,15]){
   let k=stateKey(x,y);q[k]=[0,0,0];visits[k]=[0,0,0];
 }
 return {q,visits};
}
let brain=typeof learned==='undefined'?fresh():structuredClone(learned);
let exploreSeed=27519;
function noise(){exploreSeed=(Math.imul(exploreSeed,1664525)+1013904223)>>>0;return exploreSeed/4294967296}
let training=false,epsilon=0,previous=null,feedback=[],updates=0;
function delta(){
 const [ml,fixed]=models.map(m=>m.cost());
 return [fixed[0]-ml[0],fixed[1]-ml[1]];
}
function finish(nextKey=null){
 if(!previous)return;
 const {key,i,start,at,road,learning}=previous, now=delta();
 const delay=now[0]-start[0],congestion=now[1]-start[1];
 const reward=(delay+0.5*congestion)/10;
 const before=brain.q[key][i];
 if(learning){
  const n=++brain.visits[key][i];
  const alpha=Math.max(.045,Math.pow(n,-.58));
  const future=nextKey?Math.max(...brain.q[nextKey]):0;
  brain.q[key][i]+=alpha*(reward+.85*future-before);
  updates++;
 }
 if(typeof persist==="function")persist({kind:learning?"train":"observe",at,road,key,i,nextKey,delay,congestion,after:brain.q[key][i]});
 feedback.unshift({at,road,action:actions[i],delay,congestion,reward,before,after:brain.q[key][i],learning});
 feedback.length=Math.min(feedback.length,32);
 previous=null;
}
function decide(base,other,road){
 const key=stateKey(base,other);
 finish(key);
 const values=brain.q[key].slice(),visits=brain.visits[key].slice();
 const random=training&&noise()<epsilon;
 const i=random?Math.floor(3*noise()):values.indexOf(Math.max(...values));
 previous={key,i,start:delta(),at:time,road,learning:training};
 return {key,values,visits,duration:actions[i],other,base,random};
}
