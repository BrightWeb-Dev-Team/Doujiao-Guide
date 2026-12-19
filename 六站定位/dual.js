'use strict'
// Two independent video-only inputs. Only top frames go to vision.py.
const dual=(()=>{
 const channels=['top','body']
 const feeds={
  top:{video:v,select:$('camList'),btn:$('cam'),label:'顶摄',preferred:'2MP USB',match:/2\s*MP.*USB|USB.*2\s*MP/i},
  body:{video:$('frontVideo'),select:$('bodyList'),btn:$('frontConnect'),label:'机身',preferred:'iPhone',match:/iphone/i}
 }
 let active=null,busy=false,generation=0,enumerating=0,tick=0,deviceTimer=0
 const time=()=>performance.now()
 const sec=(r,now=time())=>Math.round((now-r.start)*1000)/1e6
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 const status=(message,cls='')=>{const s=$('captureStatus');s.textContent=message;s.className=cls}
 const duration=milliseconds=>[Math.floor(milliseconds/3600000),Math.floor(milliseconds/60000)%60,Math.floor(milliseconds/1000)%60].map(two).join(':')
 const connected=k=>feeds[k].track?.readyState==='live'
 const fresh=k=>connected(k)&&!feeds[k].track.muted&&feeds[k].last>0&&time()-feeds[k].last<1200
 const ready=()=>channels.every(fresh)&&mode==='live'&&feeds.top.id!==feeds.body.id

 function update(){
  const count=channels.filter(connected).length
  const locked=busy||!!active
  for(const k of channels){
   const f=feeds[k],on=connected(k)
   f.select.disabled=locked||on
   f.btn.disabled=locked
   f.btn.textContent=on?'断开':'连接'
   const info=$(k+'Info')
   info.textContent=on?(!fresh(k)?'等待画面':f.video.videoWidth+' × '+f.video.videoHeight):k==='top'&&mode==='sim'?'模拟':'未连接'
   info.className=on?(fresh(k)?'ok':'warn'):''
  }
  $('liveCount').textContent=channels.filter(fresh).length+' / 2'
  $('liveCount').className='badge '+(ready()?'ok':'')
  $('connectBoth').disabled=locked
  $('connectBoth').textContent=busy?'正在连接…':count===2?'断开两路':count===1?'补连另一路':'连接两路'
  for(const id of ['sim','refresh','edit','settings','trigger'])$(id).disabled=locked
  $('capture').disabled=busy||(!active&&(!ready()||!window.MediaRecorder))||!!(active&&active.stage!=='recording')
  $('capture').textContent=active?({starting:'准备录制…',recording:'■ 停止并保存',saving:'保存中…'})[active.stage]:'● 开始双录'
  $('capture').classList.toggle('running',active?.stage==='recording')
  $('cue').disabled=active?.stage!=='recording'
 }
 async function list(){
  const ticket=++enumerating
  if(!navigator.mediaDevices)throw Error('请双击启动定位.command，在 Mac 浏览器里打开')
  const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId&&d.label)
  if(ticket!==enumerating)return devices
  for(const k of channels){
   const f=feeds[k],prev=f.id||f.manual||''
   const best=devices.find(d=>f.match.test(d.label)&&!/desk view|桌上俯视|桌面视角/i.test(d.label))
   const sel=f.select
   sel.replaceChildren(new Option(devices.length?'选择'+f.preferred:'自动选择 '+f.preferred,''),
    ...devices.map(d=>new Option(d.label,d.deviceId)))
   sel.value=devices.some(d=>d.deviceId===prev)?prev:best?.deviceId||''
   if(f.manual&&f.manual!==sel.value)f.manual=''
  }
  return devices
 }
 async function permission(){
  let devices=await list()
  if(!devices.length){
   status('Mac 需要摄像头权限。授权后按设备名称匹配两台相机。')
   const probe=await navigator.mediaDevices.getUserMedia({video:true,audio:false})
   try{devices=await list()}finally{probe.getTracks().forEach(t=>t.stop())}
  }
  if(!devices.length)throw Error('没有可用的摄像头。请检查 Mac 摄像头权限。')
  return devices
 }
 function onFrame(k,now,meta){
  const f=feeds[k]
  if(!connected(k)||f.track.muted||meta.mediaTime===f.media)return
  f.media=meta.mediaTime;f.last=now;f.frames++
  const r=active
  if(r?.stage==='recording'&&now>=r.start){
   r.frames.push([sec(r,now),k,meta.mediaTime,meta.presentedFrames??f.frames,
    Number.isFinite(meta.captureTime)?sec(r,meta.captureTime):null,Number.isFinite(meta.receiveTime)?sec(r,meta.receiveTime):null])
   r[k].count++
  }
 }
 function watch(k){
  const f=feeds[k],track=f.track
  f.frames=0;f.last=0;f.media=-1
  if(f.video.requestVideoFrameCallback){
   const onVideo=(now,meta)=>{
    if(f.track!==track)return
    onFrame(k,now,meta)
    f.watch=f.video.requestVideoFrameCallback(onVideo)
   }
   f.watch=f.video.requestVideoFrameCallback(onVideo)
  }else{
   f.timer=setInterval(()=>{if(f.video.readyState>=2&&!f.video.paused)onFrame(k,time(),{mediaTime:f.video.currentTime})},30)
  }
 }
 function close(k){
  const f=feeds[k]
  if(f.watch!=null)f.video.cancelVideoFrameCallback(f.watch)
  clearInterval(f.timer)
  if(f.track){f.track.onended=null;f.track.stop()}
  f.watch=null;f.track=null;f.last=0;f.id=null
  if(k==='top')disconnectTop()
  else{f.video.srcObject=null;$('frontPlaceholder').hidden=false}
  update()
 }
 function disconnectAll(){
  if(active)return
  generation++
  for(const k of channels)close(k)
 }
 async function openOne(k,gen){
  const f=feeds[k],selected=f.select.value,other=feeds[k==='top'?'body':'top']
  if(!selected)throw Error(k==='body'?'未选到 iPhone。锁屏并横放，必要时用 USB 接到 Mac，刷新设备后再连机身。':'未选到 2MP USB。请检查连接或手选顶摄。')
  if(selected===other.id)throw Error('两路需要选择不同的摄像头')
  const stream=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:selected},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30,max:30}},audio:false})
  if(generation!==gen){stream.getTracks().forEach(t=>t.stop());return}
  const track=stream.getVideoTracks()[0]
  f.track=track;f.id=track.getSettings().deviceId||selected
  try{
   if(f.id===other.id||track===other.track)throw Error('两路返回了同一设备，已取消重复连接')
   track.onended=()=>{if(f.track===track){abort(f.label+'断开');close(k);status(f.label+'断开，检查接线后重新连接。','warn')}}
   f.video.srcObject=stream;watch(k)
   await Promise.race([f.video.play(),sleep(9000).then(()=>{throw Error('相机启动超时')})])
   if(f.track!==track||gen!==generation)return
   if(k==='top'){
    await post('reset')
    if(f.track!==track||gen!==generation)return
    mode='live';$('placeholder').hidden=true;enable(true);loop(epoch)
   }else $('frontPlaceholder').hidden=true
   update()
  }catch(e){if(f.track===track)close(k);throw e}
 }
 async function connect(keys){
  if(busy||active)return
  if(mode==='sim'){disconnectTop();route.reset();updateList()}
  const gen=++generation
  busy=true;update()
  try{
   const audio=unlock().catch(()=>{})
   await permission();await audio
   if(generation!==gen)return
   if(keys.length===2&&feeds.top.select.value&&feeds.top.select.value===feeds.body.select.value)throw Error('请给顶摄和机身选择不同的设备')
   const errors=[]
   for(const k of keys){
    if(connected(k)||generation!==gen)continue
    status('正在连接'+feeds[k].label+'，请保持两路设备可用…')
    try{await openOne(k,gen)}catch(e){errors.push(feeds[k].label+' · '+explain(e))}
   }
   if(errors.length)status(errors.join('　'),'warn')
   else if(channels.every(connected))status(window.MediaRecorder?'两路已连接。要录完整路线，先点「开始双录」，再让顶摄对准门厅 02。':'浏览器缺少录像支持，请换 Chrome 打开。','ok')
   else status('已连接一路。另一台设备可单独连接。')
  }catch(e){status(explain(e),'warn')}
  finally{busy=false;update()}
 }
 function explain(e){
  if(e.name==='NotAllowedError')return '未取得权限。请在浏览器和 Mac 的隐私与安全性设置中允许摄像头。'
  if(e.name==='NotReadableError'||e.name==='AbortError')return '无法读取。退出占用相机的其他软件，再试一次。'
  if(e.name==='NotFoundError'||e.name==='OverconstrainedError')return '未找到选中的设备。请刷新列表或重新插接。'
  return e.message
 }
 function event(action,n=0){
  const r=active
  if(r?.stage==='recording')r.events.push([sec(r),action,n])
 }
 function position(result,when,frameTime){
  const r=active
  if(r?.stage!=='recording'||when<r.start)return
  const {robot:a,human:b}=result.targets
  r.positions.push([sec(r,when),result.mode,result.refs.join('|'),result.measured?1:0,
    a?.x,a?.z,b?.x,b?.z,result.height,result.rms,frameTime])
 }
 function createChannel(k){
  const f=feeds[k],stream=f.video.srcObject,settings=f.track.getSettings()
  const codecs=['video/mp4;codecs=avc1.42E028','video/webm;codecs=vp8','video/mp4','video/webm']
  let mr
  for(const mimeType of codecs){
   if(MediaRecorder.isTypeSupported&&!MediaRecorder.isTypeSupported(mimeType))continue
   try{mr=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:6000000});break}catch{}
  }
  if(!mr)throw Error(f.label+'不支持录像，请使用 Chrome')
  const desc={label:f.track.label,width:f.video.videoWidth,height:f.video.videoHeight,fps:settings.frameRate||0,mime:mr.mimeType}
  return {mr,desc,queued:0,count:0,begun:false}
 }
 const url=(action,r)=>'capture/'+action+'?id='+encodeURIComponent(r.id)
 function upload(r,uri,data,retry=false){
  const size=data.size??data.length
  r.pending+=size
  r.chain=r.chain.then(async()=>{
   try{await post(uri,data,AbortSignal.timeout(10000))}
   catch(e){
    if(!retry)throw e
    await sleep(180);await post(uri,data,AbortSignal.timeout(10000))
   }
  }).catch(e=>{r.reason||='保存出错 · '+e.message;abort(r.reason)})
    .finally(()=>{r.pending-=size})
  if(r.pending>48000000)abort('写入速度不足，自动结束')
 }
 function flush(r){
  if(!r.frames.length&&!r.positions.length&&!r.events.length)return
  const rows=JSON.stringify({frames:r.frames,positions:r.positions,events:r.events})
  r.frames=[];r.positions=[];r.events=[]
  upload(r,url('log',r),rows)
 }
 function install(r,k){
  const ch=r[k],mr=ch.mr
  ch.done=new Promise(resolve=>{
   mr.addEventListener('stop',()=>{
    resolve()
    if(active===r&&r.stage!=='saving')abort(feeds[k].label+'意外停止')
   },{once:true})
  })
  mr.onerror=e=>{if(active===r)abort(feeds[k].label+'录制失败 · '+(e.error?.message||'设备异常'))}
  mr.ondataavailable=e=>{
   if(!e.data?.size||active!==r)return
   const stamp=sec(r),tc=Number.isFinite(e.timecode)?e.timecode:-1
   for(let i=0;i<e.data.size;i+=4000000){
    const blob=e.data.slice(i,i+4000000)
    const query='&ch='+k+'&i='+ch.queued+++'&t='+stamp+'&tc='+tc
    upload(r,url('chunk',r)+query,blob,true)
   }
  }
 }
 async function start(){
  if(busy||active||!ready())return
  const r={stage:'starting',events:[],positions:[],frames:[],pending:0,chain:Promise.resolve(),cues:0,reason:''}
  active=r;update();status('正在准备双路录像…')
  try{
   for(const k of channels)r[k]=createChannel(k)
   const link=await post('capture/start',JSON.stringify({top:r.top.desc,body:r.body.desc}),AbortSignal.timeout(9000))
   Object.assign(r,link)
   for(const k of channels)install(r,k)
   r.start=time()
   const timing={utc:new Date(performance.timeOrigin+r.start).toISOString()}
   if(!ready()||r.reason)throw Error(r.reason||'画面中断')
   for(const k of channels){
    timing[k]=sec(r);r[k].mr.start(1000);r[k].begun=true
   }
   r.stage='recording'
   upload(r,url('timing',r),JSON.stringify(timing))
   event('开始双录')
   if(playing)event('开始前已有播音',playingClip)
   r.flushTimer=setInterval(()=>flush(r),1000)
   $('clock').textContent='00:00:00'
   status('双路录制中 · 画面和时间轴存到本机。按 S 记同步点，结束请点「停止并保存」。','ok')
   update()
  }catch(e){
   if(r.id){r.start??=time();await stop('无法完整启动 · '+e.message)}
   else{active=null;update();status('录像未开始 · '+explain(e),'warn')}
  }
 }
 function abort(reason){
  const r=active
  if(!r)return
  r.reason||=reason
  if(r.stage==='recording')stop(r.reason)
 }
 async function stop(reason=''){
  const r=active
  if(!r||r.stage==='saving'||!r.id)return
  r.reason||=reason
  event('结束双录')
  const duration=sec(r)
  r.stage='saving';update();clearInterval(r.flushTimer)
  status('正在写入最后一段视频，请保持窗口开启…')
  try{
   const waiting=[]
   for(const k of channels){
    const ch=r[k]
    if(!ch?.begun)continue
    if(ch.mr.state!=='inactive')ch.mr.stop()
    waiting.push(ch.done)
   }
   await Promise.race([Promise.all(waiting),sleep(8000).then(()=>{if(active===r&&r.stage==='saving'&&!r.finished)r.reason||='等待末帧超时'})])
   r.finished=true
   flush(r);await r.chain
   const info={reason:r.reason,duration,top:r.top.queued,body:r.body.queued,topFrames:r.top.count,bodyFrames:r.body.count}
   const ret=await post(url('stop',r),JSON.stringify(info),AbortSignal.timeout(10000))
   const size=channels.reduce((s,k)=>s+ret.streams[k].bytes,0)
   const ok=ret.state==='完成'
   status((ok?'已保存双路视频':'录制中断 · '+ret.reason+'，已收到的片段保存在')+'　'+num(size/1e6,1)+' MB　'+ret.folder,ok?'ok':'warn')
  }catch(e){status('未能确认完整保存 · '+e.message+'。请检查 '+r.folder,'warn')}
  finally{active=null;update()}
 }
 function cue(){
  if(active?.stage!=='recording')return
  event('同步点',++active.cues);flush(active)
  toast('已记同步点 '+active.cues+' · '+num(sec(active))+' 秒')
 }
 function refreshState(){
  update()
  const r=active
  if(r?.stage!=='recording')return
  const now=time()
  $('clock').textContent=duration(now-r.start)
  for(const k of channels){
   const f=feeds[k]
   if(!connected(k)||now-f.last>3500){abort(f.label+'连续无新画面，双录已停止');return}
  }
 }
 function init(){
  $('refresh').onclick=async()=>{try{await permission();status('设备列表已刷新。确认两个下拉框后连接。')}catch(e){status(explain(e),'warn')}}
  $('connectBoth').onclick=()=>{if(channels.every(connected)){disconnectAll();status('两路已断开。')}else connect(channels)}
  for(const k of channels){
   const f=feeds[k]
   f.btn.onclick=()=>{if(connected(k)){close(k);status(f.label+'已断开。')}else connect([k])}
   f.select.onchange=()=>{f.manual=f.select.value}
  }
  $('capture').onclick=()=>active?stop():start()
  $('cue').onclick=cue
  window.addEventListener('keydown',e=>{
   if(e.code==='KeyS'&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!$('dialog').open&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))cue()
  })
  window.addEventListener('beforeunload',e=>{if(active){e.preventDefault();e.returnValue=''}})
  window.addEventListener('pagehide',()=>{if(active)abort('页面关闭');else disconnectAll()})
  navigator.mediaDevices?.addEventListener('devicechange',()=>{clearTimeout(deviceTimer);deviceTimer=setTimeout(()=>{if(!busy&&!active)list().catch(()=>{})},400)})
  list().catch(e=>status(explain(e),'warn'))
  update()
  tick=setInterval(refreshState,300)
 }
 return {init,update,disconnectAll,event,position,hasFreshTop:()=>fresh('top'),currentTopTime:()=>feeds.top.media}
})()
init().catch(e=>toast('请双击启动定位.command 打开 · '+e.message))
