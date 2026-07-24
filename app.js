
const DATA = window.APP_DATA;
const KEY="stageReady2027";
let state=JSON.parse(localStorage.getItem(KEY)||"null")||{
  workouts:{},daily:{},weights:[],settings:{...DATA.dailyTargets},selectedDate:todayISO(),timer:0,timerRunning:false
};
function save(){localStorage.setItem(KEY,JSON.stringify(state))}
function todayISO(){return new Date().toISOString().slice(0,10)}
function dateObj(s){return new Date(s+"T12:00:00")}
function dayName(s){return dateObj(s).toLocaleDateString(undefined,{weekday:"long"})}
function fmtDate(s){return dateObj(s).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}
function workoutKey(date,ex,set){return `${date}|${ex}|${set}`}
function ensureDaily(date){state.daily[date] ||= {calories:"",protein:"",steps:"",water:"",tasks:{}};return state.daily[date]}
function phaseFor(date){
  if(date<DATA.startDate)return "Pre-Start";
  if(date<=DATA.bulkEnd)return "Offseason Growth";
  if(date<DATA.miniCutStart)return "Transition / Deload";
  return "Mini-Cut / Prep Planning";
}
function daysBetween(a,b){return Math.ceil((dateObj(b)-dateObj(a))/86400000)}
function render(){
  renderHeader();renderWeek();renderWorkout();renderDaily();renderProgress();renderSettings();
}
function renderHeader(){
  const d=state.selectedDate, phase=phaseFor(d);
  document.getElementById("dateLabel").textContent=fmtDate(d);
  document.getElementById("phasePill").textContent=phase;
  const until=daysBetween(d,DATA.bulkEnd);
  document.getElementById("countdown").textContent=until>=0?`${until} days until bulk review`:"Bulk review date passed";
}
function renderWeek(){
  const root=document.getElementById("weekStrip");root.innerHTML="";
  const d=dateObj(state.selectedDate);const dow=(d.getDay()+6)%7;
  const mon=new Date(d);mon.setDate(d.getDate()-dow);
  for(let i=0;i<7;i++){
    const x=new Date(mon);x.setDate(mon.getDate()+i);const iso=x.toISOString().slice(0,10);
    const b=document.createElement("button");b.className="daybtn"+(iso===state.selectedDate?" active":"");
    const w=DATA.schedule[dayName(iso)]; if(isWorkoutComplete(iso,w)) b.classList.add("done");
    b.innerHTML=`${x.toLocaleDateString(undefined,{weekday:"short"})}<br>${x.getDate()}`;
    b.onclick=()=>{state.selectedDate=iso;save();render()};root.appendChild(b);
  }
}
function isWorkoutComplete(date,w){
  if(!w)return false;
  if(!w.exercises.length)return !!ensureDaily(date).tasks.recoveryComplete;
  return w.exercises.every((e,ei)=>Array.from({length:e.sets},(_,si)=>state.workouts[workoutKey(date,ei,si)]?.done).every(Boolean));
}
function renderWorkout(){
  const date=state.selectedDate;const w=DATA.schedule[dayName(date)];const root=document.getElementById("workoutRoot");
  document.getElementById("workoutTitle").textContent=w.title;
  document.getElementById("workoutFocus").textContent=w.focus;
  root.innerHTML="";
  if(!w.exercises.length){
    w.recovery.forEach((t,i)=>root.appendChild(checkRow(t,`rec${i}`,ensureDaily(date).tasks)));
    const b=document.createElement("button");b.className="btn green";b.textContent="Mark recovery day complete";
    b.onclick=()=>{ensureDaily(date).tasks.recoveryComplete=true;save();render()};root.appendChild(b);updateWorkoutProgress();return;
  }
  w.exercises.forEach((e,ei)=>{
    const box=document.createElement("div");box.className="exercise";
    box.innerHTML=`<div class="exercise-head"><div><div class="exercise-title">${e.name}</div>
      <div class="meta">${e.sets} sets · ${e.reps} reps · RIR ${e.rir} · ${Math.round(e.rest/60*10)/10} min rest</div>
      <div class="cue">${e.cue}</div></div><button class="btn" onclick="startTimer(${e.rest})">Timer</button></div>`;
    for(let si=0;si<e.sets;si++){
      const k=workoutKey(date,ei,si),v=state.workouts[k]||{};
      const r=document.createElement("div");r.className="setrow";
      r.innerHTML=`<div class="setnum">${si+1}</div>
      <div><label>Weight</label><input type="number" inputmode="decimal" value="${v.weight??""}" data-k="${k}" data-f="weight"></div>
      <div><label>Reps</label><input type="number" inputmode="numeric" value="${v.reps??""}" data-k="${k}" data-f="reps"></div>
      <div><label>RIR</label><input type="number" inputmode="numeric" min="0" max="5" value="${v.rir??""}" data-k="${k}" data-f="rir"></div>
      <input type="checkbox" ${v.done?"checked":""} data-k="${k}" data-f="done">`;
      box.appendChild(r);
    }
    root.appendChild(box);
  });
  root.querySelectorAll("input").forEach(inp=>{
    inp.onchange=()=>{const k=inp.dataset.k,f=inp.dataset.f;state.workouts[k]||={};state.workouts[k][f]=f==="done"?inp.checked:inp.value;save();updateWorkoutProgress();renderWeek()}
  });
  updateWorkoutProgress();
}
function updateWorkoutProgress(){
  const date=state.selectedDate,w=DATA.schedule[dayName(date)];
  let pct=0;
  if(!w.exercises.length){pct=ensureDaily(date).tasks.recoveryComplete?100:0}
  else{
    const total=w.exercises.reduce((a,e)=>a+e.sets,0);
    let done=0;w.exercises.forEach((e,ei)=>{for(let si=0;si<e.sets;si++)if(state.workouts[workoutKey(date,ei,si)]?.done)done++});
    pct=Math.round(done/total*100);
  }
  document.getElementById("workoutPct").textContent=pct+"%";
  document.getElementById("workoutBar").style.width=pct+"%";
}
function checkRow(text,key,obj){
  const r=document.createElement("label");r.className="checkitem";
  r.innerHTML=`<input type="checkbox" ${obj[key]?"checked":""}><span>${text}</span>`;
  r.querySelector("input").onchange=e=>{obj[key]=e.target.checked;save();renderWeek()};return r;
}
function renderDaily(){
  const d=ensureDaily(state.selectedDate),t=state.settings;
  ["calories","protein","steps","water"].forEach(f=>{
    const el=document.getElementById("daily_"+f);el.value=d[f]??"";
    el.onchange=()=>{d[f]=el.value;save();renderDailyStats()}
  });
  document.getElementById("targetCalories").textContent=t.calories;
  document.getElementById("targetProtein").textContent=t.protein+"g";
  document.getElementById("targetSteps").textContent=t.steps.toLocaleString();
  document.getElementById("targetWater").textContent=t.waterOz+" oz";
  renderDailyStats();
}
function renderDailyStats(){
  const d=ensureDaily(state.selectedDate),t=state.settings;
  const vals=[["calories",t.calories],["protein",t.protein],["steps",t.steps],["water",t.waterOz]];
  vals.forEach(([f,target])=>{const pct=Math.min(100,Math.round((Number(d[f])||0)/target*100));document.getElementById("bar_"+f).style.width=pct+"%"});
}
function renderProgress(){
  const rows=document.getElementById("weightRows");rows.innerHTML="";
  state.weights.slice().reverse().slice(0,12).forEach((x,idx)=>{
    const tr=document.createElement("div");tr.className="checkitem";
    tr.innerHTML=`<span>${fmtDate(x.date)}</span><b>${x.weight} lb</b><button class="btn danger small">Delete</button>`;
    tr.querySelector("button").onclick=()=>{state.weights=state.weights.filter(y=>y!==x);save();renderProgress()};rows.appendChild(tr)
  });
  drawChart();
}
function addWeight(){
  const date=document.getElementById("weightDate").value,weight=Number(document.getElementById("weightValue").value);
  if(!date||!weight)return alert("Enter a date and bodyweight.");
  state.weights.push({date,weight});state.weights.sort((a,b)=>a.date.localeCompare(b.date));save();renderProgress()
}
function drawChart(){
  const c=document.getElementById("weightChart"),ctx=c.getContext("2d"),dpr=devicePixelRatio||1;
  c.width=c.clientWidth*dpr;c.height=220*dpr;ctx.scale(dpr,dpr);const W=c.clientWidth,H=220;
  ctx.clearRect(0,0,W,H);ctx.strokeStyle="#263449";ctx.lineWidth=1;
  for(let i=1;i<5;i++){const y=i*H/5;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}
  const arr=state.weights.slice(-30);if(arr.length<2){ctx.fillStyle="#94a3b8";ctx.font="14px sans-serif";ctx.fillText("Add at least two weigh-ins to see a trend.",18,34);return}
  const min=Math.min(...arr.map(x=>x.weight))-1,max=Math.max(...arr.map(x=>x.weight))+1;
  ctx.strokeStyle="#d4af37";ctx.lineWidth=3;ctx.beginPath();
  arr.forEach((x,i)=>{const px=12+i*(W-24)/(arr.length-1),py=H-18-(x.weight-min)/(max-min)*(H-36);i?ctx.lineTo(px,py):ctx.moveTo(px,py)});
  ctx.stroke();
}
function renderSettings(){
  ["calories","protein","steps","waterOz"].forEach(f=>{const el=document.getElementById("set_"+f);el.value=state.settings[f];el.onchange=()=>{state.settings[f]=Number(el.value);save();renderDaily()}})
}
let timerInt=null;
function startTimer(sec){state.timer=sec;state.timerRunning=true;save();showTimer();clearInterval(timerInt);timerInt=setInterval(()=>{state.timer--;if(state.timer<=0){clearInterval(timerInt);state.timer=0;state.timerRunning=false;navigator.vibrate?.([200,100,200]);alert("Rest complete.");}save();showTimer()},1000)}
function showTimer(){document.getElementById("timerBox").classList.toggle("hidden",state.timer<=0);document.getElementById("timerText").textContent=`${Math.floor(state.timer/60)}:${String(state.timer%60).padStart(2,"0")}`}
function stopTimer(){clearInterval(timerInt);state.timer=0;state.timerRunning=false;save();showTimer()}
function switchTab(id,btn){document.querySelectorAll(".tab").forEach(x=>x.classList.remove("active"));document.getElementById(id).classList.add("active");document.querySelectorAll("nav button").forEach(x=>x.classList.remove("active"));btn.classList.add("active");if(id==="progressTab")drawChart()}
function exportData(){const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="stage-ready-backup.json";a.click();URL.revokeObjectURL(a.href)}
function importData(input){const f=input.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{try{state=JSON.parse(r.result);save();render();alert("Backup imported.")}catch{alert("Invalid backup file.")}};r.readAsText(f)}
function resetAll(){if(confirm("Delete all app data? This cannot be undone.")){localStorage.removeItem(KEY);location.reload()}}
document.getElementById("weightDate").value=todayISO();
render();showTimer();
