const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const loadLib=(name)=>{
  const source=fs.readFileSync(path.join(__dirname,`../lib/${name}.ts`),'utf8')
  const mod={exports:{}}
  vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
    {module:mod,exports:mod.exports,require:(spec)=>loadLib(spec.replace(/^\.\//,'')),Date,Math,Number,Map,Set,Array,String,JSON,Infinity})
  return mod.exports
}
const v=loadLib('booking-visits'), sm=loadLib('schedule-map'), st=loadLib('station-map')
const ist=(day,clock)=>Date.parse(`${day}T${clock}:00+05:30`)
const D='2026-11-29'
const row=(o)=>({bookingId:o.id,username:o.name||'Bhanu Joshi',userId:o.user??42,customer_phone:'9921068405',date:o.date||D,time:o.time,
  consoleId:o.station??-1,game_id:o.game??7,status:'Confirmed',bookingRecordStatus:o.record||'confirmed',settlement_status:o.pay||'pending',slot_price:100})
const visits=(rows)=>v.groupVisits(rows.map(sm.bookingWindowOf),sm.paymentLabel)

test('2:00-3:00 + 3:00-4:00 by one gamer is one visit: one row, both ids, combined payment',()=>{
  const out=visits([row({id:1322,time:'02:00 AM - 03:00 AM'}),row({id:1323,time:'03:00 AM - 04:00 AM',pay:'paid'})])
  assert.equal(out.length,1)
  const b=out[0]
  assert.equal(b.start,ist(D,'02:00'));assert.equal(b.end,ist(D,'04:00'))
  assert.deepEqual([...b.raw.merged_booking_ids],[1322,1323])
  assert.equal(sm.paymentLabel(b.raw),'Part paid')
  assert.equal(b.raw.visit_time,'02:00 AM - 04:00 AM')
  assert.equal(b.raw.time,'02:00 AM - 03:00 AM') // edits still act on the first booking's own slot
  assert.deepEqual([...v.visitMembers(b).map(m=>m.bookingId)],[1322,1323])
  assert.deepEqual([...v.visitBookingIds(b.raw)],[1322,1323])
})

test('gaps, other gamers, other games, unaccepted slots and duplicates stay separate',()=>{
  const out=visits([
    row({id:1,time:'02:00 AM - 03:00 AM'}),
    row({id:2,time:'03:15 AM - 04:00 AM'}),                       // gap
    row({id:3,time:'03:00 AM - 04:00 AM',user:43}),               // other gamer
    row({id:4,time:'03:00 AM - 04:00 AM',game:8}),                // other game
    row({id:5,time:'03:00 AM - 04:00 AM',record:'pending_acceptance'}), // still needs Accept/Reject
  ])
  assert.equal(out.length,5)
  const dup=visits([row({id:6,time:'02:00 AM - 03:00 AM'}),row({id:7,time:'02:00 AM - 03:00 AM'})])
  assert.equal(dup.length,2);assert.ok(dup.every(b=>b.raw.duplicate_booking))
})

test('a visit past midnight and a chain of three',()=>{
  const out=visits([row({id:1,time:'11:00 PM - 12:00 AM'}),row({id:2,time:'12:00 AM - 01:00 AM',date:'2026-11-30'}),row({id:3,time:'01:00 AM - 01:30 AM',date:'2026-11-30'})])
  assert.equal(out.length,1);assert.equal(out[0].end-out[0].start,150*60000)
})

test('combined payment label',()=>{
  assert.equal(v.combinedPaymentLabel(['Paid','Paid']),'Paid')
  assert.equal(v.combinedPaymentLabel(['Payment due','Payment due']),'Payment due')
  assert.equal(v.combinedPaymentLabel(['Paid','Payment due']),'Part paid')
  assert.equal(v.combinedPaymentLabel(['Payment unverified','Payment due']),'Payment due')
})

const consoles=[{id:10,number:1,type:'pc',console_display_name:'PC',gameId:7,occupancyState:'occupied',currentBookingId:1323}]
const live=(id,time)=>({bookId:id,bookingId:id,userId:42,username:'Bhanu Joshi',consoleId:10,game_id:7,date:D,time,startTime:time.split(' - ')[0],endTime:time.split(' - ')[1],bookingRecordStatus:'checked_in',lifecycleStatus:'current'})

test('running visit on a station ends at 4:00, not 3:00, and End session gets both bookings',()=>{
  const now=ist(D,'02:55')
  const [s]=st.buildStations(consoles,{currentSlots:[live(1322,'02:00 AM - 03:00 AM'),live(1323,'03:00 AM - 04:00 AM')],upcomingBookings:[]},now)
  assert.equal(s.start,ist(D,'02:00'));assert.equal(s.end,ist(D,'04:00'))
  assert.equal(s.state,'busy') // not "ending soon" at 2:55
  assert.deepEqual([...s.bookingIds],[1322,1323])
  assert.equal(s.liveSlot.endTime,'04:00 AM');assert.equal(s.liveSlot.bookings.length,2)
  assert.equal(sm.needsAttention([s]).length,0)
})

test('a next slot bought while playing joins the running session instead of a Coming up check-in',()=>{
  const now=ist(D,'02:30')
  const landing={currentSlots:[live(1322,'02:00 AM - 03:00 AM')],upcomingBookings:[row({id:1323,time:'03:00 AM - 04:00 AM'}),row({id:1400,time:'03:00 AM - 04:00 AM',user:43})]}
  const [s]=st.buildStations([{...consoles[0],currentBookingId:1322}],landing,now)
  assert.equal(s.end,ist(D,'04:00'))
  assert.deepEqual([...s.followOnIds],[1323])
  // Another gamer's booking is not taken.
  assert.ok(!s.followOnIds.includes(1400))
  // A slot still waiting for acceptance is not joined.
  const pending={...landing,upcomingBookings:[row({id:1323,time:'03:00 AM - 04:00 AM',record:'pending_acceptance'})]}
  const [p]=st.buildStations([{...consoles[0],currentBookingId:1322}],pending,now)
  assert.equal(p.end,ist(D,'03:00'));assert.deepEqual([...p.followOnIds],[])
})

test('a station booked for a visit shows one booking 2:00-4:00',()=>{
  const now=ist(D,'01:45')
  const free={...consoles[0],occupancyState:'free',currentBookingId:null}
  const [s]=st.buildStations([free],{currentSlots:[],upcomingBookings:[row({id:1322,time:'02:00 AM - 03:00 AM',station:10}),row({id:1323,time:'03:00 AM - 04:00 AM',station:10})]},now)
  assert.equal(s.upcoming.length,1);assert.equal(s.upcoming[0].end,ist(D,'04:00'));assert.equal(s.state,'booked')
})
