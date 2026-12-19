'use strict'
const $=id=>document.getElementById(id), el=(tag,txt='',cls='')=>{const e=document.createElement(tag);e.textContent=txt;e.className=cls;return e}
const two=n=>String(n).padStart(2,'0'),num=(v,i=2)=>Number(v).toFixed(i)
const button=(name,fn,cls='')=>{const b=el('button',name,cls);b.onclick=fn;return b}
let cfg,lens,route,mode='',epoch=0,auto=false,lastData=null,received=0,lastGood=0,seq=0,lastSim=0,simN=0,simInit=0
let playingClip=0,lastSpokenStop=null,paused=false,editIndex=-1,source,ctxAudio,playing=false,audioJob=0,toaster=0,trails={robot:[],human:[]},historyRows=[],checks=[]
const v=$('topVideo'),frame=el('canvas'),map=$('map'),ctx=map.getContext('2d'),ov=$('overlay')
const norm=(x,z)=>[550+x*39,497+z*39]
const names=['','迎宾','侧廊','展示区','选手','观众','游戏邀请','开始','定格','收尾']
const buffers={}
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toaster);toaster=setTimeout(()=>$('toast').hidden=true,3500)}
async function post(uri,body,signal){
 const r=await fetch('/'+uri,{method:'POST',body,signal,headers:{'X-Guide':'six'}})
 const a=await r.json();if(!r.ok||a.error)throw Error(a.error||'连接失败');return a
}
function icon(name,cls){return el('span',name,cls)}
function draw(){
 const c=ctx;c.clearRect(0,0,map.width,map.height)
 const rect=(x,z,w,h,col,r=6)=>{c.beginPath();c.roundRect(...norm(x,z),39*w,39*h,r);c.fillStyle=col;c.fill()}
 const text=(txt,x,y,size,col,weight=500)=>{c.fillStyle=col;c.font=weight+' '+size+'px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillText(txt,x,y)}
 const dot=(x,y,r,col,stroke)=>{c.beginPath();c.arc(x,y,r,0,7);c.fillStyle=col;c.fill();if(stroke){c.lineWidth=4;c.strokeStyle=stroke;c.stroke()}}
 rect(-12.5,-11,25,22,'#192c3a',16)
 for(let x=-12;x<=12;x++)rect(x,-11,.019,22,'#243847',0)
 for(let z=-10;z<=10;z++)rect(-12.5,z,25,.019,'#243847',0)
 rect(-7.3,-10.8,14.6,2.8,'#354858')
 text('舞  台    ↑',...norm(0,-9.4),28,'#deebf2')
 for(const x of [-7.35,7.35])rect(x-1.5,10.8,3,.55,'#486579')
 for(const x of [-6.3,1.1]){
  for(let i=0;i<7;i++)for(let j=0;j<5;j++)rect(x+i*.76,-3.8+j*1.12,.54,.58,'#3c4f5e')
  for(let i=0;i<2;i++)rect(x+.7,3.3+i*3.2,3.7,1.45,'#2c4253')
 }
 for(const x of [-9.75,7.95])for(const y of [-3.7,.7,5])rect(x,y,1.8,2.85,'#324a5c')
 text('观众席',...norm(-3.6,-1.15),23,'#bed1df')
 text('后方通道',...norm(-4.7,9.8),22,'#9fbacc')
 text('示意平面  ·  每格 1 m',870,35,22,'#9bb0c1')
 if(cfg.returnTag===1){const [x,y]=norm(.45,10);dot(x,y,18,'#415264');text('01',x,y,18,'#fff');text('回程参考',x+93,y,22,'#a7b7c5')}
 const points=cfg.stops.map(q=>norm(q.x,q.z))
 c.beginPath();points.forEach(([x,y],j)=>{
  if(cfg.mapSource!=='printed'&&j>0&&cfg.stops[j-1].photo===3&&cfg.stops[j].photo===2)c.lineTo(points[j-1][0],y)
  c.lineTo(x,y)
 });c.setLineDash([12,11]);c.strokeStyle='#5a948f';c.lineWidth=4;c.stroke();c.setLineDash([])
 for(const q of cfg.extra){const [x,y]=norm(q.x,q.z);dot(x,y,17,'#516576');text(q.id,x,y,17,'white')}
 points.forEach(([x,y],j)=>{
  const a=cfg.stops[j],isNext=j===route.index
  if(isNext)dot(x,y,Math.max(35,a.radius*39),'#74f3bb19','#5fb69b')
  dot(x,y,23,isNext?'#83ebc6':j<route.index?'#378671':'#445c70','#12232e')
  text(two(a.id),x,y,21,isNext?'#102735':'white',700)
  let dx=x<240?88:x>810?-85:0,dy=dx?0:y>760?-50:47
  if(a.photo===1){dx=0;dy=-51}
  if(cfg.mapSource==='printed'){
   dx=88;dy=0
   if(a.id===6){dx=0;dy=50}
   if(a.id===7){dx=0;dy=-51}
  }
  if(lastData?.refs?.includes(a.id)&&Route.closeTag(lastData,a.id)){
   c.beginPath();c.arc(x,y,32,0,Math.PI*2);c.lineWidth=4;c.strokeStyle='#eaf7ff';c.stroke()
  }
  text(a.name.slice(0,8),x+dx,y+dy,23,isNext?'#90f8d1':'#dce7ed')
 })
 for(const [key,color,label] of [['robot','#ffbe5e','豆脚'],['human','#7ccaff','我']]){
  const p=lastData?.targets[key]
  if(!p)continue
  const [x,y]=norm(p.x,p.z)
  c.beginPath();for(const a of trails[key])c.lineTo(...norm(a.x,a.z));c.lineWidth=4;c.strokeStyle=color+'a0';c.stroke()
  c.save();c.translate(x,y);c.rotate(p.yaw*Math.PI/180)
  c.beginPath();c.moveTo(0,-29);c.lineTo(-11,-9);c.lineTo(11,-9);c.closePath();c.fillStyle=color;c.fill();c.restore()
  dot(x,y,13,color,'#101b24')
  let xx=x+(key==='robot'?60:-52),yy=y+(key==='robot'?32:-34)
  if(xx<48)xx=x+57
  if(xx>1040)xx=x-57
  c.fillStyle='#0c1723';c.fillRect(xx-40,yy-17,80,34)
  text(label+(lastData.mode==='flow'?'≈':''),xx,yy,21,color,700)
 }
}
function triggerLabel(){
 $('trigger').value=route.trigger
 $('triggerInfo').textContent=route.trigger==='landmark'?'顶摄靠近下一张地标，稳定读到 '+num(cfg.dwell,1)+' 秒就播。无需 00 同框。':'地标和豆脚 00 同框，进入半径并停留 '+num(cfg.dwell,1)+' 秒才播。'
}
$('trigger').onchange=async()=>{
 const choice=$('trigger').value
 $('trigger').disabled=true;paused=true;route.clear()
 try{
  const res=await post('config',JSON.stringify({...cfg,trigger:choice}))
  cfg=res.cfg;route.trigger=choice;route.stops=cfg.stops;updateList()
  toast('播报方式已保存在这台 Mac 上')
 }catch(e){toast(e.message);triggerLabel()}
 finally{$('trigger').disabled=false;paused=false}
}
$('tagPreview').onclick=()=>{
 const s=cfg.stops[route.index]
 if(!s)return
 openDialog('核对地标 '+two(s.id)+' · '+s.name)
 const img=el('img');img.src=$('tagPicture').src;img.width=230;img.alt='纸标 '+two(s.id)
 img.className='large'
 body.append(img,el('p',s.hint+' 纸标可旋转识别。测距时需核对 MAP UP 方位和实测坐标。'))
 if(s.id===2){const p=el('a','02 破损时单张补印 ↗');p.href='print/02补印.pdf';p.target='_blank';body.append(p)}
}
function updateList(){
 triggerLabel()

 $('stops').replaceChildren()
 cfg.stops.forEach((q,i)=>{
  const div=el('div','','stop'+(i===route.index?' active':i<route.index?' done':''))
  const pic=el('img');pic.src='photos/'+q.photo+'.jpg';pic.alt='照片 '+q.photo
  pic.onclick=()=>{openDialog(q.name+' · 地标 '+two(q.id));const copy=pic.cloneNode();copy.className='large';$('body').append(copy,el('p',q.hint))}
  const label=el('div','','fill');label.append(el('b',q.name),el('small','标 '+two(q.id)+'  ·  图 '+q.photo+(route.trigger==='metric'?'  ·  '+num(q.radius)+' m':'')))
  const b=button('▶',()=>play(q.voice)),jump=button('设为下一站',()=>{dual.event('切换下一站',q.id);lastSpokenStop=null;route.reset(i);simN=i;simInit=performance.now();stopAudio();updateList()})
  b.title='试听 '+q.name
  div.append(icon(i<route.index?'✓':String(i+1),'num'),pic,label,b,jump)
  $('stops').append(div)
 })
 const q=cfg.stops[route.index]
 $('tagPreview').hidden=!q||q.id<2||q.id>7
 if(!$('tagPreview').hidden)$('tagPicture').src='photos/mark'+q.id+'.jpg'
 $('next').textContent=q?'下一站　'+q.name+'  ·  '+two(q.id):'六站已完成'
 $('skip').disabled=!q;document.querySelector('progress').value=0;draw()
}
async function unlock(){
 ctxAudio??=new AudioContext()
 if(ctxAudio.state!=='running')await ctxAudio.resume()
}
function stopAudio(){
 audioJob++;if(source){dual.event('停止声音',0);source.onended=null;source.stop();source=null}
 playing=false;playingClip=0;$('audioState').textContent='声音已停止'
}
async function play(n){
 stopAudio();const id=audioJob;playing=true;playingClip=n
 try{
  await unlock()
  if(!buffers[n])buffers[n]=await ctxAudio.decodeAudioData(await (await fetch('voice/'+n+'.mp3')).arrayBuffer())
  if(id!==audioJob)return
  if(ctxAudio.state!=='running')throw Error('需手动解锁音频')
  source=ctxAudio.createBufferSource();source.buffer=buffers[n];source.connect(ctxAudio.destination)
  $('audioState').textContent='正在播放 · '+names[n]
  source.onended=()=>{if(id===audioJob){playing=false;source=null;$('audioState').textContent='已播完 · '+names[n]}}
  source.start();dual.event('播放',n)
 }catch(e){if(id===audioJob){playing=false;$('audioState').textContent='音频未播放，请点对应站的 ▶ 重试';toast(e.message)}}
}
function enable(b){
 auto=b;route.clear();$('auto').textContent=auto?'暂停到站播报':'开启到站播报'
 $('auto').classList.toggle('primary',!b)
}
$('auto').onclick=async()=>{if(!auto)await unlock();enable(!auto);if(!mode&&auto)toast('已允许自动播放，请连接顶摄')}
$('mute').onclick=()=>{stopAudio();enable(false)}
document.querySelectorAll('[data-clip]').forEach(b=>b.onclick=()=>{enable(false);play(+b.dataset.clip)})
$('skip').onclick=()=>{if(route.index<6){dual.event('跳过',cfg.stops[route.index].id);route.reset(route.index+1);simN=route.index;simInit=performance.now();updateList()}}
$('reset').onclick=()=>{dual.event('重走',0);lastSpokenStop=null;route.reset();simN=0;simInit=performance.now();stopAudio();updateList()}
window.addEventListener('keydown',e=>{
 if(e.altKey||e.metaKey||e.ctrlKey||$('dialog').open||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||e.repeat)return
 if(e.code==='Space'){e.preventDefault();$('mute').click()}
 if(/^[1-6]$/.test(e.key))play(cfg.stops[+e.key-1].voice)
})
function overlay(r){
 const [w,h]=r.size;if(ov.width!==w||ov.height!==h){ov.width=w;ov.height=h}
 const c=ov.getContext('2d');c.clearRect(0,0,w,h)
 for(const [i,pts] of Object.entries(r.tags)){
  c.strokeStyle=+i===0?'#ffbe5e':+i===99?'#7ccaff':'#40ffb0'
  c.lineWidth=4;c.beginPath();for(const p of pts)c.lineTo(...p);c.closePath();c.stroke()
  const x=Math.min(...pts.map(p=>p[0])),y=Math.max(58,Math.min(...pts.map(p=>p[1])))
  c.font='bold 34px system-ui';c.fillStyle='#0c1825';c.fillRect(x,y-53,68,49);c.fillStyle=c.strokeStyle;c.fillText(two(i),x+6,y-14)
 }
}
function blank(msg){
 lastData=null;route.clear();if(verification?.running)verification.values=[];trails={robot:[],human:[]};draw()
 for(const k of ['robot','human'])$(k).textContent='未定位'
 $('gap').textContent='—';$('detect').textContent=msg;$('tracking').textContent=''
 $('stationState').textContent='等待地标 · 01 回程不播报';$('feedback').textContent='确认顶摄画面，按路线顺序靠近地标。';$('quality').textContent='目标误差 ≤ 20 cm，需用独立已知点实测。'
 ov.getContext('2d').clearRect(0,0,ov.width,ov.height);document.querySelector('progress').value=0
}
function report(r,now){
 received=performance.now();lastData=r;seq++
 const direct=r.mode==='direct',sim=mode==='sim'
 const nearby=cfg.stops.filter(q=>r.refs.includes(q.id)&&Route.closeTag(r,q.id))
 const station=nearby.find(q=>q===cfg.stops[route.index])||nearby[0]
 const previous=lastSpokenStop
 $('stationState').textContent=(station?'顶摄近处 · '+two(station.id)+' '+station.name:r.tags[1]?'01 回程参考 · 不播报':route.index===6?'07 导览结束 · 01 回程不播报':previous?'上次播报 · '+two(previous.id)+' '+previous.name+' · 等待地标':'等待下一站地标')+(r.recovered?.length?' · 破损修复识别':'')
 const title=sim?'模拟走站':station&&!r.targets.robot?'地标可见':direct?(r.targets.robot?'已定位':'地标可见'):r.mode==='flow'?'短时估计':'定位中断'
 $('mode').textContent=title;$('mode').className='badge '+(direct&&!sim?'ok':'warn')
 $('quality').textContent=sim?'模拟数据不用于验收。':r.mode==='flow'?'短时估计 · 暂停触发，不参与精度验收':direct?(r.measured?'使用实测地标':'地标坐标未实测，全场位置仅供示意')+(lens?' · 已做内参标定':' · 视场角估算'):station?'已读站号，无法确认豆脚坐标。':'等待地标。拍到 00 和地标后才计算豆脚位置。'
 if(!sim&&direct&&!cfg.heightMeasured)$('quality').textContent+=' · 顶标高度待量'
 const a=r.targets.robot,b=r.targets.human
 for(const key of ['robot','human']){
  const p=r.targets[key],trail=trails[key]
  if(!p){$(key).textContent='未定位';trails[key]=[];continue}
  $(key).textContent=(direct?'':'≈ ')+num(p.x)+', '+num(p.z)+' m'
  const last=trail.at(-1)
  if(last&&Math.hypot(last.x-p.x,last.z-p.z)>.6)trail.length=0
  trail.push(p);if(trail.length>45)trail.shift()
 }
 $('gap').textContent=a&&b?num(Math.hypot(a.x-b.x,a.z-b.z))+' m':'—'
 $('detect').textContent='识别到 '+(Object.keys(r.tags).map(two).join(' · ')||'0 张有效标记')
 $('feedback').textContent=r.issues.join(' · ')||(!b?'未看到人员标 99，仍可给豆脚播报。':'两张目标标均可见')
 const ref=cfg.stops.find(q=>r.refs.includes(q.id))
 $('tracking').textContent=(r.height?'估算机高 '+num(r.height)+' m  ':'')+(ref&&a?' 距 '+two(ref.id)+' 号标 '+num(Math.hypot(a.x-ref.x,a.z-ref.z))+' m':'')
 overlay(r)
 if(!sim){
  historyRows.push([new Date().toISOString(),r.mode,r.refs.join('|'),r.measured?1:0,a?.x,a?.z,b?.x,b?.z,r.height,r.rms])
  if(historyRows.length>72000)historyRows.splice(0,6000)
  dual.position(r,now,frameTime);sampleCheck(r)
 }
 if(auto&&!paused&&!playing){
  const stop=route.update(r,now)
  if(stop){lastSpokenStop=stop;dual.event(route.trigger==='landmark'?'识标播报':'测距到站',stop.id);play(stop.voice);updateList()}
 }else route.clear()
 document.querySelector('progress').value=route.progress;draw()
}
function cameraID(){return encodeURIComponent(v.srcObject?.getVideoTracks()[0]?.label||'')}
function snap(){
 if(v.readyState<2||!v.videoWidth)throw Error('等待新画面')
 if(frame.width!==v.videoWidth||frame.height!==v.videoHeight){frame.width=v.videoWidth;frame.height=v.videoHeight}
 frame.getContext('2d',{alpha:false}).drawImage(v,0,0)
 return new Promise(resolve=>frame.toBlob(resolve,'image/jpeg',.93))
}
let frameTime=-1
async function loop(id){
 if(id!==epoch)return
 const now=performance.now()
 try{
  let r
  if(mode==='sim'){
   if(auto&&!playing&&simN<route.index&&route.index<6){simN=route.index;simInit=now}
   r=await post('sim?n='+Math.min(simN,5)+'&t='+((now-simInit)/1000).toFixed(2))
  }else{
   if(!dual.hasFreshTop()||v.paused||frameTime===dual.currentTopTime()){setTimeout(()=>loop(id),45);return}
   frameTime=dual.currentTopTime()
   const data=await snap()
   if(id!==epoch)return
   r=await post('frame?camera='+cameraID()+'&next='+route.index,data)
  }
  if(id!==epoch)return
  if(performance.now()-now>500){blank('画面延迟过大');return setTimeout(()=>loop(id),50)}
  if(r.jpg)$('fake').src='data:image/jpeg;base64,'+r.jpg
  $('stats').textContent=r.size.join(' × ')+'   ·   '+Math.round(performance.now()-now)+' ms'
  report(r,now)
 }catch(e){if(id===epoch){blank(e.message);$('mode').textContent='请检查相机或标定'}}
 if(id===epoch)setTimeout(()=>loop(id),mode==='sim'?95:45)
}
function disconnectTop(){
 epoch++;lastSpokenStop=null;mode='';received=0;frameTime=-1;stopAudio();enable(false)
 v.srcObject?.getTracks().forEach(t=>t.stop());v.srcObject=null
 $('fake').hidden=$('simLabel').hidden=$('manualSim').hidden=true;$('placeholder').hidden=false
 $('cam').textContent='连接';$('sim').textContent='模拟走一遍';$('mode').textContent='待连接';$('mode').className='badge'
 $('stats').textContent='Mac 本机处理';blank('等待画面')
}
$('sim').onclick=async()=>{
 if(mode==='sim'){disconnectTop();route.reset();updateList();dual.update();return}
 dual.disconnectAll();await unlock();route.reset();updateList();mode='sim';simN=0;simInit=performance.now()
 $('sim').textContent='结束模拟';$('fake').hidden=$('simLabel').hidden=$('manualSim').hidden=false;$('placeholder').hidden=true
 enable(true);dual.update();loop(epoch)
}
$('manualSim').onclick=()=>{stopAudio();simN=Math.min(5,route.index);simInit=performance.now()}

setInterval(()=>{if(mode&&received&&performance.now()-received>650){received=0;blank('画面超时，等待恢复');$('mode').textContent='已失去定位'}},200)
const body=$('body')
function openDialog(title){
 paused=true;route.clear();$('dialogTitle').textContent=title;body.replaceChildren()
 $('dialog').showModal()
}
function msg(s){if($('msg'))$('msg').textContent=s;else toast(s)}
$('dialog').onclose=()=>{paused=false;verification=null;editIndex=-1;route.clear()}
function field(name,obj,key,scale=1,type='number',options){
 const wrap=el('label',name)
 const a=el(type==='select'?'select':'input')
 if(options)for(const item of options)a.add(new Option(item[1],item[0]))
 if(type!=='select')a.type=type
 if(type==='number'){a.step='any';a.value=+num(obj[key]*scale,4)}
 else if(type==='checkbox')a.checked=obj[key]
 else a.value=obj[key]
 a.oninput=()=>{
  obj[key]=type==='checkbox'?a.checked:type==='text'?a.value:a.value===''?null:Number(a.value)/scale
  if(key==='robotHeight'&&obj.heightMeasured){
   obj.heightMeasured=false
   const checkbox=body.querySelector('[type=checkbox]');if(checkbox)checkbox.checked=false
  }
  if(['x','z','angle','id'].includes(key)&&obj.measured){
   obj.measured=false
   const box=a.closest('.line')?.querySelector('[type=checkbox]');if(box)box.checked=false
  }
 }
 if(key==='name')a.className='name'
 wrap.append(a);return wrap
}
function download(name,content,type='text/plain'){
 const a=el('a');a.download=name;a.href=URL.createObjectURL(new Blob([content],{type}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6000)
}
function csv(name,rows){download(name,'\uFEFF'+rows.map(r=>r.join(',')).join('\r\n'),'text/csv;charset=utf-8')}
$('record').onclick=()=>historyRows.length?csv('豆脚轨迹.csv',[['Mac时间UTC','方式','地标','地标已量尺','豆脚X米','豆脚Z米','人员标X米','人员标Z米','机高米','重投影误差像素'],...historyRows]):toast('暂无实拍记录，模拟不会写入轨迹')
async function saveConfig(draft){
 try{
  const ret=await post('config',JSON.stringify(draft))
  cfg=ret.cfg;lastSpokenStop=null;route=new Route(cfg.stops,cfg.dwell,cfg.trigger);simN=0;simInit=performance.now()
  stopAudio();enable(false);blank('配置已保存');updateList();checks=[];historyRows=[]
  $('dialog').close();toast('保存完成，路线已重置。确认后请开启到站播报。')
 }catch(e){msg('未保存 · '+e.message)}
}
function footer(draft){
 const foot=el('div','','sticky');const m=el('div');m.id='msg'
 const tools=el('div','','group')
 tools.append(button('保存并重置路线',()=>saveConfig(draft),'primary'),button('导出配置',()=>download('路线.json',JSON.stringify(draft,null,2))))
 foot.append(m,tools);body.append(foot)
}
$('edit').onclick=()=>{
 openDialog('调整路线与地标')
 const draft=JSON.parse(JSON.stringify(cfg))
 const explain=el('p','本版沿用 02–07 标纸上的设计坐标。01 只作回程参考。地标中心坐标以米为单位，舞台朝上。主厅中心为 (0, 0)，向右 X 增大，向后 Z 增大。箭头朝舞台填 0°，向右填 90°。量尺复核后勾选实测。距离为触发半径，独立于定位误差。')
 const list=el('div'),aux=el('div')
 const repaint=()=>{
  list.replaceChildren();aux.replaceChildren()
  const columns=(d,q)=>d.append(field('标号',q,'id'),field('X 米',q,'x'),field('Z 米',q,'z'),field('角度 °',q,'angle'),field('实测',q,'measured',1,'checkbox'))
  draft.stops.forEach((q,i)=>{
   const d=el('div','','line')
   const pic=el('img');pic.src='photos/'+q.photo+'.jpg';pic.alt='照片 '+q.photo
   const move=n=>{const j=i+n;if(j<0||j>=6)return;[draft.stops[i],draft.stops[j]]=[draft.stops[j],draft.stops[i]];repaint()}
   d.append(pic,field('站名',q,'name',1,'text'));columns(d,q)
   d.append(field('半径 m',q,'radius'),field('语音',q,'voice',1,'select',names.slice(1,7).map((n,j)=>[j+1,n])),
    button('↑',()=>move(-1)),button('↓',()=>move(1)))
   list.append(d)
  })
  draft.extra.forEach((q,i)=>{
   const d=el('div','','line');columns(d,q)
   d.append(button('移除',()=>{draft.extra.splice(i,1);repaint()}));aux.append(d)
  })
 }
 repaint()
 const file=el('input');file.type='file';file.accept='.json';file.hidden=true
 file.onchange=async()=>{try{
  const data=JSON.parse(await file.files[0].text())
  if(data.stops?.length!==6||!Array.isArray(data.extra))throw Error('请选择六站配置')
  Object.assign(draft,data);repaint()
 }catch(e){msg(e.message)}}
 body.append(explain,list,el('p','可选的过渡标只用于定位，不播音。所有地标黑框边长须一致。'),aux,
 button('添加过渡标',()=>{const used=new Set([...draft.stops,...draft.extra].map(s=>s.id));let id=40;while(used.has(id)||id===99)id++;draft.extra.push({id,x:0,z:0,angle:0,measured:false});repaint()}),
 button('导入配置',()=>file.click()),file,
 button('载入初始路线',async()=>{Object.assign(draft,await (await fetch('defaults.json')).json());repaint()}),
 el('p','保存会清空本页本轮轨迹与验收样本。需要留存请先导出。'))
 footer(draft)
}
$('settings').onclick=async()=>{
 openDialog('现场参数与镜头标定')
 const draft=JSON.parse(JSON.stringify(cfg))
 const fields=el('div','','fields')
 for(const [label,key,scale] of [['镜头离地 cm','camHeight',100],['豆脚顶标离地 cm','robotHeight',100],['人员标离地 cm','humanHeight',100],['地标黑框 cm','groundSize',100],['豆脚黑框 cm','robotSize',100],['人员标黑框 cm','humanSize',100],['水平视场角 °','hfov',1],['到站停留秒数','dwell',1]])fields.append(field(label,draft,key,scale))
 body.append(el('p','用卷尺量黑框外沿和标记中心离地高度。头套上移贴标时同步修改高度。人员标固定水平，测的是标记中心在地面的投影。'),fields,field('已用卷尺核对豆脚顶标中心离地高度',draft,'heightMeasured',1,'checkbox'))
 const link=el('a','打印镜头标定板 ↗');link.href='print/镜头标定板.pdf';link.target='_blank'
 const desc=el('p'),stream=el('video','','videoMini')
 if(mode==='live'){stream.srcObject=v.srcObject;stream.muted=true;stream.playsInline=true;stream.autoplay=true}
 else stream.hidden=true
 const setDesc=()=>desc.textContent=lens?'已标定 · '+lens.camera+' · '+lens.size.join('×')+' · 重投影 RMS '+lens.rms+' px':'视场角估算。垂直朝下时输入画面可见地宽计算，或使用下方棋盘。'
 setDesc()
 const width=el('input');width.type='number';width.placeholder='画面地宽 cm';width.style.width='154px'
 const actions=el('div','','group')
 const action=(label,fun)=>button(label,async()=>{try{await fun()}catch(e){msg(e.message)}})
 const collect=action('采集棋盘',async()=>{
  if(mode!=='live')throw Error('请先连接实拍顶摄')
  collect.disabled=true
  try{const r=await post('board?camera='+cameraID(),await snap());msg('已采集 '+r.count+' 张，请移动标定板')}finally{collect.disabled=false}
 })
 actions.append(collect,action('计算并应用',async()=>{lens=(await post('fit')).lens;setDesc();msg('镜头参数已保存，重投影误差不等于定位误差。');checks=[]}),
 action('重置样本',async()=>{await post('clear-board');msg('已清空棋盘样本')}),
 action('停用镜头参数',async()=>{if(confirm('清除已保存的镜头参数，恢复视场角估算？')){await post('clear-lens');lens=null;setDesc();checks=[]}}))
 body.append(el('h3','可选 · 校准同一台相机与分辨率'),desc,width,button('计算视场角',()=>{
  if(!(width.value>0&&draft.camHeight>0))return msg('请填写画面地宽和镜头高度')
  draft.hfov=+num(360/Math.PI*Math.atan(+width.value/200/draft.camHeight))
  fields.querySelectorAll('input')[6].value=draft.hfov
 }),el('p','固定焦距，关闭镜像和自动取景。将棋盘贴硬板，在中心、四角、四边和多个倾角采集至少 12 帧。已标定时优先使用镜头参数。'),link,el('p'),stream,actions,
 el('p','镜头参数立即生效。上方尺寸和触发设置需要点保存，保存前请导出需要留存的本轮数据。'))
 footer(draft)
}
let verification=null
function sampleCheck(r){
 const s=verification
 if(!s||!s.running)return
 const t=r.targets[s.key]
 if(r.mode!=='direct'||!r.refs.includes(s.id)||!t||(!s.relative&&!r.measured)){s.values=[];msg('等待同框，重新采集连续 15 帧');return}
 const [x,z]=t.raw,err=Math.hypot(x-s.x,z-s.z)
 s.values.push([x,z,err]);msg('保持静止 · '+s.values.length+' / 15')
 if(s.values.length<15)return
 s.running=false
 const mean=k=>s.values.reduce((a,b)=>a+b[k],0)/s.values.length
 const max=Math.max(...s.values.map(a=>a[2]))
 checks.push([new Date().toISOString(),s.id,s.key,s.relative?'相对':'全场',s.x,s.z,num(mean(0),3),num(mean(1),3),num(mean(2)*100,1),num(max*100,1),max<=.2?'通过':'超差'])
 msg('本点 15 帧 · 平均 '+num(mean(2)*100,1)+' cm，最大 '+num(max*100,1)+' cm · '+(max<=.2?'本次通过':'超过 20 cm'))
 s.summary()
}
$('verify').onclick=()=>{
 openDialog('20 cm 定位验收')
 const params={id:cfg.stops.find(q=>lastData?.refs.includes(q.id))?.id??cfg.stops[0].id,key:0,relative:1,x:.5,z:0}
 const fields=el('div','','fields')
 fields.append(field('附近地标',params,'id',1,'select',cfg.stops.map(q=>[q.id,two(q.id)+' '+q.name])),
 field('被测标记',params,'key',1,'select',[[0,'豆脚 00'],[99,'人员标 99']]),field('基准',params,'relative',1,'select',[[1,'相对该标中心'],[0,'独立全场坐标']]),field('X 米',params,'x'),field('Z 米',params,'z'))
 const stats=el('p'),summary=()=>{stats.textContent='已完成 '+checks.length+' 次 · 超差 '+checks.filter(q=>q.at(-1)==='超差').length+' 次'}
 summary()
 const m=el('p');m.id='msg'
 const preview=el('video','','videoMini')
 if(mode==='live'){preview.srcObject=v.srcObject;preview.muted=true;preview.autoplay=true;preview.playsInline=true}else preview.hidden=true
 body.append(el('p','卷尺量出目标标中心正下方的位置。面向舞台，右为 +X，向后为 +Z。默认测试点位于地标右侧 50 cm，同一前后位置。每次测 15 个连续、未平滑的直接观测，逐帧最大误差不超过 20 cm 才算本点通过。'),fields,
 el('p','相对检查不计地标本身的放置误差。要验收全场坐标，请先量地标，再从独立基准量出测试点坐标。每站建议测试三个不同方向，两种标各测一次。静止测试不能证明动态精度。'),
 preview,stats,m,button('开始测量',()=>{
  if(mode!=='live')return msg('仅实拍可验收，请先连接顶摄。')
  const q=cfg.stops.find(q=>q.id===params.id)
  if(params.key===0&&!cfg.heightMeasured)return msg('请先实测豆脚顶标中心离地高度，在标定与布点中填写并确认。')
  if(!params.relative&&!q.measured)return msg('请先核实地标坐标并在调整路线中标注实测。')
  if(![params.x,params.z].every(Number.isFinite))return msg('请填写 X 和 Z')
  verification={...params,key:params.key===0?'robot':'human',x:params.x+(params.relative?q.x:0),z:params.z+(params.relative?q.z:0),running:true,values:[],summary}
  msg('等待有效定位')
 },'primary'),button('导出验收表',()=>csv('实测结果.csv',[['时间UTC','地标','目标','基准','参考X米','参考Z米','平均X米','平均Z米','平均误差cm','最大误差cm','结果'],...checks])))
}
async function init(){
 const loaded=await post('config');cfg=loaded.cfg;lens=loaded.lens;route=new Route(cfg.stops,cfg.dwell,cfg.trigger)
 updateList();dual.init()
}

