
const DATA=window.APP_DATA;
const KEY="stageReady2027";
const MEALS=["Breakfast","Pre-workout","Post-workout","Lunch","Dinner","Snacks"];
const DEFAULT_SPLIT={
  "Breakfast":{protein:35,carbs:65,fat:20},"Pre-workout":{protein:35,carbs:80,fat:10},
  "Post-workout":{protein:45,carbs:95,fat:8},"Lunch":{protein:35,carbs:60,fat:20},
  "Dinner":{protein:35,carbs:60,fat:28},"Snacks":{protein:15,carbs:30,fat:14}
};
let state=JSON.parse(localStorage.getItem(KEY)||"null")||{
  workouts:{},daily:{},weights:[],settings:{...DATA.dailyTargets},selectedDate:todayISO(),
  timer:0,timerRunning:false,recentFoods:[],mealTargets:DEFAULT_SPLIT
};
migrateState();
let activeMeal="Breakfast",selectedFood=null,timerInt=null,scanStream=null,scanFrame=null;

function migrateState(){
  state.workouts ||= {}; state.daily ||= {}; state.weights ||= []; state.recentFoods ||= [];
  state.settings={...DATA.dailyTargets,...(state.settings||{})};
  state.settings.carbs ||= 390; state.settings.fat ||= 100;
  state.mealTargets ||= structuredClone(DEFAULT_SPLIT);
  state.selectedDate ||= todayISO();
  Object.values(state.daily).forEach(d=>{
    d.foods ||= {};
    MEALS.forEach(m=>d.foods[m] ||= []);
    d.steps ??=""; d.water ??=""; d.tasks ||= {};
  });
  save();
}
function save(){localStorage.setItem(KEY,JSON.stringify(state))}
function todayISO(){return new Date().toISOString().slice(0,10)}
function dateObj(s){return new Date(s+"T12:00:00")}
function dayName(s){return dateObj(s).toLocaleDateString(undefined,{weekday:"long"})}
function fmtDate(s){return dateObj(s).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}
function workoutKey(date,ex,set){return `${date}|${ex}|${set}`}
function ensureDaily(date){
  state.daily[date] ||= {steps:"",water:"",tasks:{},foods:{}};
  const d=state.daily[date]; d.tasks ||= {}; d.foods ||= {};
  MEALS.forEach(m=>d.foods[m] ||= []);
  return d;
}
function phaseFor(date){if(date<DATA.startDate)return"Pre-Start";if(date<=DATA.bulkEnd)return"Offseason Growth";if(date<DATA.miniCutStart)return"Transition / Deload";return"Mini-Cut / Prep Planning"}
function daysBetween(a,b){return Math.ceil((dateObj(b)-dateObj(a))/86400000)}
function render(){renderHeader();renderWeek();renderWorkout();renderNutrition();renderProgress();renderSettings()}
function renderHeader(){
  const d=state.selectedDate,phase=phaseFor(d);
  document.getElementById("dateLabel").textContent=fmtDate(d);
  document.getElementById("phasePill").textContent=phase;
  const until=daysBetween(d,DATA.bulkEnd);
  document.getElementById("countdown").textContent=until>=0?`${until} days until bulk review`:"Bulk review date passed";
}
function renderWeek(){
  const root=document.getElementById("weekStrip");root.innerHTML="";
  const d=dateObj(state.selectedDate),dow=(d.getDay()+6)%7,mon=new Date(d);mon.setDate(d.getDate()-dow);
  for(let i=0;i<7;i++){
    const x=new Date(mon);x.setDate(mon.getDate()+i);const iso=x.toISOString().slice(0,10);
    const b=document.createElement("button");b.className="daybtn"+(iso===state.selectedDate?" active":"");
    const w=DATA.schedule[dayName(iso)];if(isWorkoutComplete(iso,w))b.classList.add("done");
    b.innerHTML=`${x.toLocaleDateString(undefined,{weekday:"short"})}<br>${x.getDate()}`;
    b.onclick=()=>{state.selectedDate=iso;save();render()};root.appendChild(b);
  }
}
function isWorkoutComplete(date,w){
  if(!w)return false;if(!w.exercises.length)return!!ensureDaily(date).tasks.recoveryComplete;
  return w.exercises.every((e,ei)=>Array.from({length:e.sets},(_,si)=>state.workouts[workoutKey(date,ei,si)]?.done).every(Boolean));
}
function renderWorkout(){
  const date=state.selectedDate,w=DATA.schedule[dayName(date)],root=document.getElementById("workoutRoot");
  document.getElementById("workoutTitle").textContent=w.title;document.getElementById("workoutFocus").textContent=w.focus;root.innerHTML="";
  if(!w.exercises.length){
    w.recovery.forEach((t,i)=>root.appendChild(checkRow(t,`rec${i}`,ensureDaily(date).tasks)));
    const b=document.createElement("button");b.className="btn green";b.textContent="Mark recovery day complete";
    b.onclick=()=>{ensureDaily(date).tasks.recoveryComplete=true;save();render()};root.appendChild(b);updateWorkoutProgress();return;
  }
  w.exercises.forEach((e,ei)=>{
    const box=document.createElement("div");box.className="exercise";
    box.innerHTML=`<div class="exercise-head"><div><div class="exercise-title">${esc(e.name)}</div><div class="meta">${e.sets} sets · ${e.reps} reps · RIR ${e.rir} · ${Math.round(e.rest/60*10)/10} min rest</div><div class="cue">${esc(e.cue)}</div></div><button class="btn" onclick="startTimer(${e.rest})">Timer</button></div>`;
    for(let si=0;si<e.sets;si++){
      const k=workoutKey(date,ei,si),v=state.workouts[k]||{},r=document.createElement("div");r.className="setrow";
      r.innerHTML=`<div class="setnum">${si+1}</div><div><label>Weight</label><input type="number" inputmode="decimal" value="${v.weight??""}" data-k="${k}" data-f="weight"></div><div><label>Reps</label><input type="number" inputmode="numeric" value="${v.reps??""}" data-k="${k}" data-f="reps"></div><div><label>RIR</label><input type="number" inputmode="numeric" min="0" max="5" value="${v.rir??""}" data-k="${k}" data-f="rir"></div><input type="checkbox" ${v.done?"checked":""} data-k="${k}" data-f="done">`;
      box.appendChild(r);
    }
    root.appendChild(box);
  });
  root.querySelectorAll("input").forEach(inp=>inp.onchange=()=>{const k=inp.dataset.k,f=inp.dataset.f;state.workouts[k]||={};state.workouts[k][f]=f==="done"?inp.checked:inp.value;save();updateWorkoutProgress();renderWeek()});
  updateWorkoutProgress();
}
function updateWorkoutProgress(){
  const date=state.selectedDate,w=DATA.schedule[dayName(date)];let pct=0;
  if(!w.exercises.length)pct=ensureDaily(date).tasks.recoveryComplete?100:0;
  else{const total=w.exercises.reduce((a,e)=>a+e.sets,0);let done=0;w.exercises.forEach((e,ei)=>{for(let si=0;si<e.sets;si++)if(state.workouts[workoutKey(date,ei,si)]?.done)done++});pct=Math.round(done/total*100)}
  document.getElementById("workoutPct").textContent=pct+"%";document.getElementById("workoutBar").style.width=pct+"%";
}
function checkRow(text,key,obj){const r=document.createElement("label");r.className="checkitem";r.innerHTML=`<input type="checkbox" ${obj[key]?"checked":""}><span>${esc(text)}</span>`;r.querySelector("input").onchange=e=>{obj[key]=e.target.checked;save();renderWeek()};return r}

function foodTotals(items){return items.reduce((a,f)=>{const q=Number(f.servings)||1;a.calories+=num(f.calories)*q;a.protein+=num(f.protein)*q;a.carbs+=num(f.carbs)*q;a.fat+=num(f.fat)*q;return a},{calories:0,protein:0,carbs:0,fat:0})}
function dayTotals(d){return foodTotals(MEALS.flatMap(m=>d.foods[m]||[]))}
function renderNutrition(){
  const d=ensureDaily(state.selectedDate),t=state.settings,total=dayTotals(d);
  document.getElementById("nutritionDate").textContent=fmtDate(state.selectedDate);
  setMacro("Calories",total.calories,t.calories,"");
  setMacro("Protein",total.protein,t.protein,"g");
  setMacro("Carbs",total.carbs,t.carbs,"g");
  setMacro("Fat",total.fat,t.fat,"g");
  const root=document.getElementById("mealRoot");root.innerHTML="";
  MEALS.forEach(meal=>{
    const items=d.foods[meal],mt=state.mealTargets[meal]||{protein:0,carbs:0,fat:0},sum=foodTotals(items);
    const status=mealStatus(sum,mt),box=document.createElement("div");box.className="card meal-card";
    box.innerHTML=`<div class="meal-head row-between"><div><div class="meal-title">${meal} <span class="meal-status ${status.cls}">${status.text}</span></div><div class="meal-target">Target: ${mt.protein}P · ${mt.carbs}C · ${mt.fat}F</div></div><div class="meal-total">${round(sum.calories)} cal<div class="muted small">${round1(sum.protein)}P · ${round1(sum.carbs)}C · ${round1(sum.fat)}F</div></div></div>`;
    items.forEach((f,i)=>{
      const q=Number(f.servings)||1,row=document.createElement("div");row.className="food-row";
      row.innerHTML=`<div><div class="food-name">${esc(f.name)}</div><div class="food-meta">${esc(f.brand||"")} ${esc(f.servingLabel||"1 serving")} × ${q}</div></div><div class="food-macros"><span class="food-cal">${round(num(f.calories)*q)} cal</span><br>${round1(num(f.protein)*q)}P · ${round1(num(f.carbs)*q)}C · ${round1(num(f.fat)*q)}F</div><button class="icon-btn" aria-label="Delete food">×</button>`;
      row.querySelector("button").onclick=()=>{items.splice(i,1);save();renderNutrition()};box.appendChild(row);
    });
    const actions=document.createElement("div");actions.className="meal-actions";
    actions.innerHTML=`<button class="btn primary">+ Add food</button><button class="btn">Copy meal</button><button class="btn">Clear</button>`;
    actions.children[0].onclick=()=>openFoodModal(meal);
    actions.children[1].onclick=()=>copyMeal(meal);
    actions.children[2].onclick=()=>{if(items.length&&confirm(`Clear ${meal}?`)){d.foods[meal]=[];save();renderNutrition()}};
    box.appendChild(actions);root.appendChild(box);
  });
  ["steps","water"].forEach(f=>{const el=document.getElementById("daily_"+f);el.value=d[f]??"";el.onchange=()=>{d[f]=el.value;save()}});
}
function setMacro(label,value,target,suffix){
  const key=label.toLowerCase(),v=round1(value),remaining=round1(target-value);
  document.getElementById("macro"+label).textContent=`${v} / ${target}${suffix}`;
  document.getElementById("remaining"+label).textContent=remaining>=0?`${remaining}${suffix} remaining`:`${Math.abs(remaining)}${suffix} over`;
  const bar=document.getElementById("bar_"+key),pct=target?Math.min(100,value/target*100):0;bar.style.width=pct+"%";bar.classList.toggle("over",value>target);
}
function mealStatus(sum,t){
  const diffs=["protein","carbs","fat"].map(k=>Math.abs(sum[k]-t[k])/(t[k]||1));
  if(sum.calories===0)return{text:"Planned",cls:""};
  if(diffs.every(x=>x<=.12))return{text:"On target",cls:"good"};
  if(["protein","carbs","fat"].some(k=>sum[k]>t[k]*1.15))return{text:"Needs adjustment",cls:"over"};
  return{text:"In progress",cls:""};
}
function copyMeal(meal){
  const d=ensureDaily(state.selectedDate),source=d.foods[meal];if(!source.length)return alert("There is nothing to copy.");
  const dest=prompt(`Copy ${meal} to which meal?\n${MEALS.join(", ")}`,meal);if(!MEALS.includes(dest))return;
  d.foods[dest].push(...structuredClone(source));save();renderNutrition();
}
function copyPreviousDay(){
  const prev=dateObj(state.selectedDate);prev.setDate(prev.getDate()-1);const iso=prev.toISOString().slice(0,10),src=state.daily[iso];
  if(!src?.foods)return alert("No foods logged yesterday.");
  if(!confirm("Replace today's meals with yesterday's foods?"))return;
  ensureDaily(state.selectedDate).foods=structuredClone(src.foods);save();renderNutrition();
}

function openFoodModal(meal){
  activeMeal=meal;selectedFood=null;document.getElementById("foodMealLabel").textContent=`Adding to ${meal}`;
  document.getElementById("foodModal").classList.remove("hidden");document.getElementById("foodServingEditor").classList.add("hidden");
  showFoodMode("search",document.querySelector(".segmented button"));document.getElementById("foodSearchInput").focus();
}
function closeFoodModal(){stopBarcodeScanner();document.getElementById("foodModal").classList.add("hidden")}
function showFoodMode(mode,btn){
  document.querySelectorAll(".food-mode").forEach(x=>x.classList.add("hidden"));document.getElementById("food"+cap(mode)+"Mode").classList.remove("hidden");
  document.querySelectorAll(".segmented button").forEach(x=>x.classList.remove("active"));btn?.classList.add("active");
  document.getElementById("foodServingEditor").classList.add("hidden");if(mode==="recent")renderRecentFoods();
}
async function searchFoods(){
  const q=document.getElementById("foodSearchInput").value.trim(),root=document.getElementById("foodSearchResults");
  if(q.length<2)return alert("Enter at least two characters.");root.innerHTML='<p class="muted">Searching…</p>';
  try{
    const url=`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25&fields=code,product_name,brands,serving_size,nutriments`;
    const res=await fetch(url),data=await res.json(),foods=(data.products||[]).map(offToFood).filter(f=>f.name&&f.calories>0);
    renderFoodResults(foods,root);
  }catch(e){root.innerHTML='<p class="notice">Food search failed. Check your connection or add the food manually.</p>'}
}
function renderFoodResults(foods,root){
  root.innerHTML="";if(!foods.length){root.innerHTML='<p class="muted">No matching foods found. Try a different search or add it manually.</p>';return}
  foods.forEach(f=>{const x=document.createElement("div");x.className="result-item";x.innerHTML=`<b>${esc(f.name)}</b><div class="result-meta">${esc(f.brand||"")} · ${esc(f.servingLabel)} · ${round(f.calories)} cal · ${round1(f.protein)}P ${round1(f.carbs)}C ${round1(f.fat)}F</div>`;x.onclick=()=>selectFood(f);root.appendChild(x)})
}
function offToFood(p){
  const n=p.nutriments||{},serving=p.serving_size||"100 g";
  const useServing=Number.isFinite(Number(n["energy-kcal_serving"]));
  return{id:crypto.randomUUID?.()||String(Date.now()+Math.random()),barcode:p.code||"",name:p.product_name||"",brand:p.brands||"",servingLabel:serving,
    calories:num(useServing?n["energy-kcal_serving"]:n["energy-kcal_100g"]),
    protein:num(useServing?n.proteins_serving:n.proteins_100g),carbs:num(useServing?n.carbohydrates_serving:n.carbohydrates_100g),fat:num(useServing?n.fat_serving:n.fat_100g),servings:1,source:"Open Food Facts"};
}
function selectFood(f){
  selectedFood=structuredClone(f);document.getElementById("selectedFoodName").textContent=f.name;
  document.getElementById("selectedFoodMeta").textContent=[f.brand,f.source].filter(Boolean).join(" · ");
  document.getElementById("selectedServings").value=1;document.getElementById("selectedServingLabel").value=f.servingLabel||"1 serving";
  document.getElementById("foodServingEditor").classList.remove("hidden");
  document.getElementById("selectedServings").oninput=updateSelectedPreview;updateSelectedPreview();
  document.getElementById("foodServingEditor").scrollIntoView({behavior:"smooth",block:"nearest"});
}
function updateSelectedPreview(){
  if(!selectedFood)return;const q=num(document.getElementById("selectedServings").value)||1,root=document.getElementById("selectedFoodMacros");
  root.innerHTML=macroPreview(selectedFood,q);
}
function macroPreview(f,q){return`<div><span>Calories</span><b>${round(f.calories*q)}</b></div><div><span>Protein</span><b>${round1(f.protein*q)}g</b></div><div><span>Carbs</span><b>${round1(f.carbs*q)}g</b></div><div><span>Fat</span><b>${round1(f.fat*q)}g</b></div>`}
function confirmFood(){
  if(!selectedFood)return;selectedFood.servings=num(document.getElementById("selectedServings").value)||1;selectedFood.servingLabel=document.getElementById("selectedServingLabel").value.trim()||"1 serving";
  ensureDaily(state.selectedDate).foods[activeMeal].push(selectedFood);rememberFood(selectedFood);save();closeFoodModal();renderNutrition();
}
function addManualFood(){
  const f={id:crypto.randomUUID?.()||String(Date.now()),name:val("manualName"),brand:val("manualBrand"),servingLabel:val("manualServing")||"1 serving",calories:num(val("manualCalories")),protein:num(val("manualProtein")),carbs:num(val("manualCarbs")),fat:num(val("manualFat")),servings:1,source:"Custom"};
  if(!f.name||!f.calories)return alert("Enter a food name and calories.");selectedFood=f;selectFood(f);
}
function rememberFood(f){
  const clean={...f,servings:1};state.recentFoods=state.recentFoods.filter(x=>!(x.barcode&&x.barcode===clean.barcode)&&!(x.name===clean.name&&x.brand===clean.brand));state.recentFoods.unshift(clean);state.recentFoods=state.recentFoods.slice(0,30);
}
function renderRecentFoods(){const root=document.getElementById("recentFoods");renderFoodResults(state.recentFoods,root)}

async function lookupBarcode(codeOverride){
  const code=String(codeOverride||document.getElementById("barcodeInput").value).trim(),status=document.getElementById("barcodeStatus");
  if(!code)return alert("Enter or scan a barcode.");status.textContent="Looking up product…";
  try{
    const res=await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code,product_name,brands,serving_size,nutriments`);
    const data=await res.json();if(data.status!==1||!data.product)throw new Error("Not found");
    const f=offToFood(data.product);if(!f.name)throw new Error("Missing nutrition");
    stopBarcodeScanner();status.textContent=`Found ${f.name}`;selectFood(f);
  }catch(e){status.textContent="Product not found. Check the barcode or add the nutrition manually."}
}
async function startBarcodeScanner(){
  const status=document.getElementById("barcodeStatus"),video=document.getElementById("barcodeVideo");
  if(!navigator.mediaDevices?.getUserMedia)return status.textContent="Camera access is not supported. Enter the barcode manually.";
  if(!("BarcodeDetector" in window))return status.textContent="Automatic scanning is not supported in this browser. Enter the barcode manually.";
  try{
    scanStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});video.srcObject=scanStream;await video.play();
    const formats=await BarcodeDetector.getSupportedFormats(),wanted=["ean_13","ean_8","upc_a","upc_e"].filter(x=>formats.includes(x)),detector=new BarcodeDetector(wanted.length?{formats:wanted}:undefined);
    status.textContent="Point the camera at the barcode.";
    const scan=async()=>{if(!scanStream)return;try{const codes=await detector.detect(video);if(codes[0]?.rawValue){navigator.vibrate?.(100);document.getElementById("barcodeInput").value=codes[0].rawValue;lookupBarcode(codes[0].rawValue);return}}catch{}scanFrame=requestAnimationFrame(scan)};scan();
  }catch(e){status.textContent="Could not open the camera. Check camera permission or enter the barcode manually."}
}
function stopBarcodeScanner(){if(scanFrame)cancelAnimationFrame(scanFrame);scanFrame=null;if(scanStream){scanStream.getTracks().forEach(t=>t.stop());scanStream=null}const v=document.getElementById("barcodeVideo");if(v)v.srcObject=null}

function renderProgress(){
  const rows=document.getElementById("weightRows");rows.innerHTML="";
  state.weights.slice().reverse().slice(0,12).forEach(x=>{const tr=document.createElement("div");tr.className="checkitem";tr.innerHTML=`<span>${fmtDate(x.date)}</span><b>${x.weight} lb</b><button class="btn danger small">Delete</button>`;tr.querySelector("button").onclick=()=>{state.weights=state.weights.filter(y=>y!==x);save();renderProgress()};rows.appendChild(tr)});
  drawChart();
}
function addWeight(){const date=document.getElementById("weightDate").value,weight=Number(document.getElementById("weightValue").value);if(!date||!weight)return alert("Enter a date and bodyweight.");state.weights.push({date,weight});state.weights.sort((a,b)=>a.date.localeCompare(b.date));save();renderProgress()}
function drawChart(){
  const c=document.getElementById("weightChart"),ctx=c.getContext("2d"),dpr=devicePixelRatio||1;c.width=c.clientWidth*dpr;c.height=220*dpr;ctx.scale(dpr,dpr);const W=c.clientWidth,H=220;
  ctx.clearRect(0,0,W,H);ctx.strokeStyle="#263449";ctx.lineWidth=1;for(let i=1;i<5;i++){const y=i*H/5;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}
  const arr=state.weights.slice(-30);if(arr.length<2){ctx.fillStyle="#94a3b8";ctx.font="14px sans-serif";ctx.fillText("Add at least two weigh-ins to see a trend.",18,34);return}
  const min=Math.min(...arr.map(x=>x.weight))-1,max=Math.max(...arr.map(x=>x.weight))+1;ctx.strokeStyle="#d4af37";ctx.lineWidth=3;ctx.beginPath();arr.forEach((x,i)=>{const px=12+i*(W-24)/(arr.length-1),py=H-18-(x.weight-min)/(max-min)*(H-36);i?ctx.lineTo(px,py):ctx.moveTo(px,py)});ctx.stroke();
}
function renderSettings(){
  ["calories","protein","carbs","fat","steps","waterOz"].forEach(f=>{const el=document.getElementById("set_"+f);el.value=state.settings[f];el.onchange=()=>{state.settings[f]=Number(el.value);save();renderNutrition()}});
  const root=document.getElementById("mealTargetSettings");root.innerHTML="";
  MEALS.forEach(meal=>{const t=state.mealTargets[meal],row=document.createElement("div");row.className="meal-target-row";row.innerHTML=`<b>${meal}</b><label>Protein<input type="number" value="${t.protein}" data-f="protein"></label><label>Carbs<input type="number" value="${t.carbs}" data-f="carbs"></label><label>Fat<input type="number" value="${t.fat}" data-f="fat"></label>`;row.querySelectorAll("input").forEach(i=>i.onchange=()=>{t[i.dataset.f]=Number(i.value)||0;save();renderNutrition()});root.appendChild(row)});
}
function startTimer(sec){state.timer=sec;state.timerRunning=true;save();showTimer();clearInterval(timerInt);timerInt=setInterval(()=>{state.timer--;if(state.timer<=0){clearInterval(timerInt);state.timer=0;state.timerRunning=false;navigator.vibrate?.([200,100,200]);alert("Rest complete.")}save();showTimer()},1000)}
function showTimer(){document.getElementById("timerBox").classList.toggle("hidden",state.timer<=0);document.getElementById("timerText").textContent=`${Math.floor(state.timer/60)}:${String(state.timer%60).padStart(2,"0")}`}
function stopTimer(){clearInterval(timerInt);state.timer=0;state.timerRunning=false;save();showTimer()}
function switchTab(id,btn){document.querySelectorAll(".tab").forEach(x=>x.classList.remove("active"));document.getElementById(id).classList.add("active");document.querySelectorAll("nav button").forEach(x=>x.classList.remove("active"));btn.classList.add("active");if(id==="progressTab")drawChart();if(id==="nutritionTab")renderNutrition()}
function exportData(){const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="stage-ready-backup.json";a.click();URL.revokeObjectURL(a.href)}
function importData(input){const f=input.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{try{state=JSON.parse(r.result);migrateState();save();render();alert("Backup imported.")}catch{alert("Invalid backup file.")}};r.readAsText(f)}
function resetAll(){if(confirm("Delete all app data? This cannot be undone.")){localStorage.removeItem(KEY);location.reload()}}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]))}
function num(x){const n=Number(x);return Number.isFinite(n)?n:0}
function round(x){return Math.round(num(x))}
function round1(x){return Math.round(num(x)*10)/10}
function val(id){return document.getElementById(id).value.trim()}
function cap(s){return s.charAt(0).toUpperCase()+s.slice(1)}
document.getElementById("weightDate").value=todayISO();
document.getElementById("foodModal").addEventListener("click",e=>{if(e.target.id==="foodModal")closeFoodModal()});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeFoodModal();if(e.key==="Enter"&&document.activeElement?.id==="foodSearchInput")searchFoods()});
render();showTimer();
