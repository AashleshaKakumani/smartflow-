// Predict entries for 5, 6, ... 12 seconds, then choose the best predicted
// service rate including the 3 s amber and 1.5 s all-red overhead.
function forecast(features){
 const result=Array(8).fill(0);
 for(let node of forest.trees){
  while(node.length===4)node=node[features[node[0]]<=node[1]?2:3];
  node.forEach((v,i)=>result[i]+=v/forest.trees.length);
 }
 return result;
}
function plan(q,volume){
 const features=[q.length,-q[0].pos,-q.at(-1).pos,q.filter(v=>v.pos>=-180).length,volume];
 const predictions=forecast(features);
 const rates=predictions.map((v,i)=>v/(9.5+i));
 const duration=5+rates.indexOf(Math.max(...rates));
 return {features,predictions,duration};
}
