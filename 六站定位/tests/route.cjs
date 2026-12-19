const assert = require('node:assert/strict')
const Route = require('../logic.js')
const cfg = require('../defaults.json')
const ids = cfg.stops.map(s => s.id)
assert.deepEqual(ids, [2,3,4,5,6,7])
assert.equal(cfg.returnTag, 1)
assert.equal(cfg.trigger, 'landmark')
const route = new Route(cfg.stops, cfg.dwell, cfg.trigger)
let time = 0
const events = []
function observe(id, frames, side=86, extra={}) {
  for (let i=0; i<frames; i++) {
    const frame = {size:[1920,1080], tags:{[id]:[[0,0],[side,0],[side,side],[0,side]]},
                   refs:[id], targets:{}, mode:'lost', ...extra}
    const stop = route.update(frame, time)
    if (stop) events.push(stop.id)
    time += 100
  }
}
observe(1,15)
observe(4,15)
observe(2,15,34)
observe(2,12,85,{ignored:[2]})
observe(2,3)
time+=500
observe(2,4)
assert.deepEqual(events, [])
for (const id of ids) {
  observe(id,20)
  observe(1,12)
  observe(2,12)
}
assert.deepEqual(events, ids)
observe(7,15)
assert.deepEqual(events, ids)
route.reset()
route.trigger='metric'
const s=cfg.stops[0]
const robot=(dx)=>({robot:{x:s.x+dx,z:s.z}})
observe(2,12,90,{mode:'flow',targets:robot(0)})
observe(2,12,90,{mode:'direct',targets:robot(1.2)})
observe(2,12,90,{mode:'direct',targets:{}})
assert.equal(route.index,0)
observe(2,12,90,{mode:'direct',targets:robot(.4)})
assert.equal(route.index,1)
console.log('通过 · 02–07 顺序、回程静默、去重、短时丢标与测距条件')
