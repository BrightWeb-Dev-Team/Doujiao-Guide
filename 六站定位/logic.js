// Route order always applies, even when another stop is in the same image.
class Route {
  constructor(stops,dwell,trigger='metric'){
    this.stops=stops;this.dwell=dwell*1000;this.trigger=trigger;this.reset()
  }
  reset(n=0){this.index=n;this.clear()}
  clear(){this.start=null;this.frames=0;this.last=null;this.progress=0;this.location=null}
  static closeTag(d,id){
    const pts=d.tags?.[id],w=d.size?.[0]
    if(!w||!pts||pts.length!==4)return false
    const sides=pts.map(([x,y],i)=>Math.hypot(x-pts[(i+1)%4][0],y-pts[(i+1)%4][1]))
    return Math.min(...sides)>=Math.max(27,w*.022) && Math.min(...sides)/Math.max(...sides)>=.48 && sides.reduce((a,b)=>a+b,0)/4>=w*.032
  }
  update(data,now){
    const s=this.stops[this.index],t=data.targets?.robot
    if(!s||!Number.isFinite(now)){this.clear();return null}
    const tagMode=this.trigger==='landmark'
    const visible=data.refs?.includes(s.id)&&!data.ignored?.includes(s.id)
    const ok=visible&&(tagMode?Route.closeTag(data,s.id):data.mode==='direct'&&t&&Math.hypot(t.x-s.x,t.z-s.z)<=s.radius)
    if(this.last!==null&&(now<=this.last||now-this.last>(tagMode?280:450)))this.clear()
    if(!ok){
      // Permit a brief unreadable frame only between two positive tag observations.
      if(!tagMode||data.ignored?.includes(s.id)||data.refs?.some(id=>id!==s.id))this.clear()
      return null
    }
    if(!tagMode&&this.location&&Math.hypot(t.x-this.location.x,t.z-this.location.z)>.22)this.clear()
    if(this.start===null)this.start=now
    this.frames++;this.location=t;this.last=now
    this.progress=Math.min((now-this.start)/this.dwell,1)
    if(this.frames>=3&&this.progress>=1){this.index++;this.clear();return s}
    return null
  }
}
if(typeof module!=='undefined')module.exports=Route
