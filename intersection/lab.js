const lab=$('lab');
$('inspect').onclick=()=>{renderLab();lab.showModal()};
$('closeLab').onclick=()=>lab.close();
$('trial').onchange=renderLab;
function renderLab(){
 $('learn').textContent=training?'Stop live training':'Start live training';
 $('learn').classList.toggle('running',training);
 $('dbState').textContent=statusLabel;
 $('learnState').textContent=(paused?'Paused. ':training?'Learning with 10% exploration. ':'Using saved scores. ')+updates+' live updates · '+learned.updates+' offline updates. '+(backend?'Wait for the saved status before closing.':'Changes last until reload or restore.');
 const f=feedback[0];
 $('rewardValue').textContent=f?(f.reward>=0?'+':'')+f.reward.toFixed(2)+' points · '+roadNames[f.road]+' / '+f.action+' s':'Waiting for the next green decision';
 $('feedback').textContent=f?'Savings vs fixed timing: '+f.delay.toFixed(1)+' stopped vehicle-seconds and '+f.congestion.toFixed(1)+' longest-queue vehicle-seconds. '+(f.learning?'Q score '+f.before.toFixed(2)+' → '+f.after.toFixed(2):'Observation only.'):'Each signal decision earns feedback when the next regular green starts.';
 const max=Math.max(1,...feedback.map(f=>Math.abs(f.reward)));
 $('trace').innerHTML=feedback.slice().reverse().map(f=>'<i title="'+f.reward.toFixed(2)+'" style="height:'+Math.max(1,24*Math.abs(f.reward)/max)+'px;'+(f.reward>=0?'background:#55ebbe;bottom:50%':'background:#ff926e;top:50%')+'"></i>').join('');
 const c=lastDecision;if(!c)return;
 const [count,front,tail,near,vol]=c.features;
 $('decision').textContent=roadNames[c.road]+' · '+c.duration+' seconds green';
 $('evidence').textContent='Last adaptive decision at '+c.at.toFixed(1)+' s. '+count+' queued, '+near+' within 180 units. First and last cars were '+Math.round(front)+' and '+Math.round(tail)+' units from the line. Volume '+vol.toFixed(1)+'×.';
 $('predictions').innerHTML=c.predictions.map((v,i)=>'<div class="'+(i+5===c.base?'best':'')+'"><b>'+v.toFixed(1)+'</b><div style="height:'+Math.max(2,68*v/Math.max(...c.predictions))+'px"></div>'+(i+5)+' s</div>').join('');
 $('predictionText').textContent='The forest suggests '+c.base+' s based on predicted entries per second, including 4.5 s to change signals.';
 $('choices').innerHTML=actions.map((a,i)=>'<div class="'+(a===c.duration?'chosen':'')+'"><b>'+a+' s</b><br>Score '+c.values[i].toFixed(2)+'<br><small>'+c.visits[i]+' trials</small></div>').join('');
 $('explain').textContent='Largest other queue: '+c.other+' cars. '+(c.random?'Exploring a random choice':'Using the highest learned score')+' → '+c.duration+' s. Scores estimate future reward.';
 if(Math.min(...c.visits)<5)$('explain').textContent+=' Limited data here. Untested choices start at zero.';
 $('trials').innerHTML=experiment.filter(r=>r.rate===+$('trial').value).map(r=>'<tr><td>'+({Rule:'Original rule',Fixed:'Fixed 8 s',Adaptive:'ML only',Hybrid:'ML + RL'})[r.mode]+'</td><td>'+r.passed.toFixed(1)+'</td><td>'+r.wait.toFixed(2)+' s</td><td>'+r.peak.toFixed(1)+'</td></tr>').join('');
}
setInterval(()=>{if(lab.open)renderLab()},500)

$('learn').onclick=()=>{
 training=!training;epsilon=training?.1:0;
 if(previous)previous.learning=training;
 if(training)paused=false;
 update();renderLab()
};
$('restore').onclick=()=>{
 persist({kind:'restore'});training=false;epsilon=0;brain=structuredClone(learned);updates=0;exploreSeed=27519;reset();renderLab()
};
$('fast').onclick=()=>{speed=4;paused=false;update();renderLab()};
