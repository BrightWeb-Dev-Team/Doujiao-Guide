// Read detections on stdin. Return the next route index, followed at EOF by the cue sheet.
const {execFileSync}=require('node:child_process')
const path=require('node:path')
const readline=require('node:readline')
const Route=require('../logic.js')
const conf=require('../defaults.json')
const route=new Route(conf.stops,conf.dwell,'landmark')
const durations=conf.stops.map(stop=>{
 const file=path.join(__dirname,'..','voice',stop.voice+'.mp3')
 const duration=Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',file],{encoding:'utf8'}))
 if(!(duration>0))throw new Error('语音时长无效 '+stop.voice)
 return duration
})
const times=[]
let until=0
const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity})
input.on('line',line=>{
 const frame=JSON.parse(line)
 if(frame.t>=until){
  const stop=route.update(frame,frame.t*1000)
  if(stop){
   times.push([stop.id,Number(frame.t.toFixed(5))])
   until=frame.t+durations[route.index-1]
  }
 }
 console.log(route.index)
})
input.on('close',()=>console.log(JSON.stringify(times)))
