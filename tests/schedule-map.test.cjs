const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const source=fs.readFileSync(path.join(__dirname,'../lib/schedule-map.ts'),'utf8')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Date,Math,Number,Map,Set,Array,String,JSON,Infinity})
const m=mod.exports
const ist=(day,clock)=>Date.parse(`${day}T${clock}:00+05:30`)
const D='2026-11-28', T='2026-11-29'
const now=ist(D,'15:10')
const st=(id,extra={})=>({id,state:'free',end:null,bookingId:null,player:null,phone:'',start:null,gameId:7,code:`PC ${id}`,remainingMs:null,amountDue:0,...extra})
const row=(o)=>({bookingId:o.id,username:o.name||'Guest',customer_phone:'9876543210',date:o.date||T,time:o.time,consoleId:o.station??null,game_id:o.game??7,status:o.status||'Confirmed'})

test('landing rows become windows: 12-hour clocks, flex startAt/endAt, past midnight',()=>{
  const a=m.bookingWindowOf(row({id:1,time:'05:00 PM - 06:30 PM',station:3}))
  assert.equal(a.start,ist(T,'17:00'));assert.equal(a.end,ist(T,'18:30'));assert.equal(a.stationId,3)
  const b=m.bookingWindowOf({bookingId:2,startAt:'2026-11-29T17:07:00+05:30',endAt:'2026-11-29T18:07:00+05:30',consoleId:4})
  assert.equal(b.end-b.start,3600000)
  const c=m.bookingWindowOf(row({id:3,time:'11:30 PM - 12:30 AM'}));assert.equal(c.end-c.start,3600000)
  assert.equal(m.bookingWindowOf({time:'nonsense'}),null)
})

test('availability for a future window: booked only when an assigned booking overlaps',()=>{
  const bookings=[row({id:10,time:'05:00 PM - 06:00 PM',station:1}),row({id:11,time:'06:00 PM - 07:00 PM',station:2}),row({id:12,time:'05:30 PM - 06:30 PM',station:3,status:'cancelled'})].map(m.bookingWindowOf)
  const w={start:ist(T,'17:00'),end:ist(T,'18:00')}
  const r=m.windowAvailability([st(1),st(2),st(3),st(4,{state:'offline'})],bookings,w,now,7)
  assert.equal(r.stations.get(1).state,'booked');assert.equal(r.stations.get(1).booking.bookingId,10)
  assert.equal(r.stations.get(2).state,'free') // touches at 18:00, no overlap
  assert.equal(r.stations.get(3).state,'free') // cancelled
  assert.equal(r.stations.get(4).state,'offline')
  assert.equal(r.freeCount,2)
})

test('bookings without a station lower the free count instead of painting a tile',()=>{
  const bookings=[row({id:20,time:'05:00 PM - 06:00 PM'}),row({id:21,time:'05:00 PM - 06:00 PM',game:9})].map(m.bookingWindowOf)
  const r=m.windowAvailability([st(1),st(2),st(3)],bookings,{start:ist(T,'17:15'),end:ist(T,'18:15')},now,7)
  assert.equal(r.unassigned.length,1) // the other console type's booking does not count
  assert.equal(r.freeCount,2)
  r.stations.forEach(w=>assert.equal(w.state,'free'))
})

test('live sessions block the window until they end; ended windows are past',()=>{
  const live=st(1,{state:'busy',end:ist(D,'16:00'),start:ist(D,'15:00'),bookingId:99,player:'Kabir'})
  const r=m.windowAvailability([live],[],{start:ist(D,'15:30'),end:ist(D,'16:30')},now,7)
  assert.equal(r.stations.get(1).state,'busy');assert.equal(r.stations.get(1).freeFrom,ist(D,'16:00'))
  const later=m.windowAvailability([live],[],{start:ist(D,'16:00'),end:ist(D,'17:00')},now,7)
  assert.equal(later.stations.get(1).state,'free')
  const past=m.windowAvailability([live],[],{start:ist(D,'13:00'),end:ist(D,'14:00')},now,7)
  assert.equal(past.stations.get(1).state,'past')
})

test('station day timeline and click-in-gap start',()=>{
  const bookings=[row({id:30,time:'05:00 PM - 06:00 PM',station:1}),row({id:31,time:'08:00 PM - 09:30 PM',station:1}),row({id:32,time:'06:00 PM - 07:00 PM',station:2})].map(m.bookingWindowOf)
  const blocks=m.stationDayBlocks(bookings,1,T)
  assert.equal(blocks.length,2)
  assert.equal(m.gapStartAt(blocks,T,17*60+20,now),null) // inside a booking
  assert.equal(m.gapStartAt(blocks,T,18*60+40,now),18*60+30)
  assert.equal(m.gapStartAt(blocks,T,18*60+5,now),18*60) // snaps back to the previous booking's end
  assert.equal(m.gapStartAt([],D,14*60,now),15*60+15) // today: never before now
})

test('hourly density and window capacity from the slot inventory',()=>{
  const slots=[{console_id:7,start_time:'17:00:00',end_time:'17:30:00',available_slot:4,is_available:true},{console_id:7,start_time:'17:30:00',end_time:'18:00:00',available_slot:1,is_available:true},
    {console_id:7,start_time:'18:00:00',end_time:'18:30:00',available_slot:0,is_available:false},{console_id:9,start_time:'17:00:00',end_time:'17:30:00',available_slot:0}]
  const d=m.hourlyDensity(slots,7,4)
  assert.equal(d[17],0.25);assert.equal(d[18],0);assert.equal(d[16],null)
  assert.equal(m.slotCapacityFor(slots,7,T,{start:ist(T,'17:00'),end:ist(T,'18:00')}),1)
  assert.equal(m.slotCapacityFor(slots,7,T,{start:ist(T,'20:00'),end:ist(T,'21:00')}),null)
})

test('overview KPIs and needs-attention order',()=>{
  const stations=[st(1,{state:'busy',remainingMs:40*60000,amountDue:0}),st(2,{state:'ending',remainingMs:5*60000,amountDue:120}),st(3,{state:'busy',remainingMs:-3*60000}),
    st(4,{state:'busy',remainingMs:20*60000,amountDue:60}),st(5),st(6,{state:'offline'})]
  const upcoming=[row({id:1,date:D,time:'03:40 PM - 04:40 PM'}),row({id:2,date:D,time:'05:30 PM - 06:30 PM'}),row({id:3,date:D,time:'03:30 PM - 04:00 PM',status:'cancelled'})].map(m.bookingWindowOf)
  const k=m.overviewKpis(stations,upcoming,now)
  assert.equal(JSON.stringify(k),JSON.stringify({total:6,occupied:4,live:4,endingSoon:2,overtime:1,upcomingHour:1,unpaidLive:2}))
  assert.equal(m.needsAttention(stations).map(i=>`${i.kind}:${i.stationId}`).join(','),'overtime:3,ending:2,unpaid:4')
})

const clock=ms=>new Date(ms+330*60000).toISOString().slice(11,16)
const up=(o)=>m.bookingWindowOf({bookingId:o.id??40,username:'Tara',game_id:7,date:D,time:o.time||'03:30 PM - 04:30 PM',consoleId:3,lifecycleStatus:o.lifecycle||'upcoming',status:o.status||'Confirmed',settlement_status:o.settle,...(o.extra||{})})

test('upcoming actions: check-in opens 5 minutes early and closes at the end',()=>{
  const b=up({}) // 15:30–16:30, now 15:10
  let r=m.upcomingActions(b,now,clock)
  assert.equal(r.checkIn.enabled,false);assert.equal(r.checkIn.reason,'Check-in opens at 15:25')
  assert.equal(r.cancel.enabled,true);assert.equal(r.noShow.enabled,false);assert.equal(r.noShow.reason,'Available from 15:30')
  r=m.upcomingActions(b,ist(D,'15:26'),clock);assert.equal(r.checkIn.enabled,true);assert.equal(r.noShow.enabled,false)
  r=m.upcomingActions(b,ist(D,'15:45'),clock);assert.equal(r.checkIn.enabled,true);assert.equal(r.noShow.enabled,true)
  r=m.upcomingActions(b,ist(D,'16:31'),clock);assert.equal(r.checkIn.enabled,false);assert.equal(r.checkIn.reason,'The booking time has passed')
})

test('upcoming actions: started or closed bookings cannot be cancelled; paid ones get the refund choice',()=>{
  let r=m.upcomingActions(up({lifecycle:'current'}),now,clock)
  assert.equal(r.cancel.enabled,false);assert.match(r.cancel.reason,/end it instead/);assert.equal(r.noShow.enabled,false);assert.equal(r.checkIn.enabled,false)
  r=m.upcomingActions(up({status:'cancelled'}),now,clock);assert.equal(r.cancel.enabled,false)
  assert.equal(m.upcomingActions(up({settle:'completed'}),now,clock).paid,true)
  assert.equal(m.upcomingActions(up({settle:'pending'}),now,clock).paid,false)
  assert.equal(m.upcomingActions(up({extra:{game_id:null}}),ist(D,'15:40'),clock).checkIn.reason,'Booking details are incomplete')
})

test('in-session actions follow what the live row allows',()=>{
  const full=m.liveActions({end:ist(D,'16:00'),bookingId:9,liveSlot:{},amountDue:120},true)
  assert.equal(full.extend.enabled&&full.end.enabled&&full.meals.enabled,true);assert.equal(full.due,true)
  const bare=m.liveActions({end:null,bookingId:null,liveSlot:null,amountDue:0},false)
  assert.equal(bare.extend.reason,"Your role can't book sessions");assert.equal(bare.end.enabled,false);assert.equal(bare.meals.enabled,false)
  // Started on the PC (kid account / cafe wallet): End works without a booking row; extend stays on the PC.
  const kiosk=m.liveActions({end:ist(D,'16:00'),bookingId:null,liveSlot:null,qrSessionId:'qr-1',amountDue:40},true)
  assert.equal(kiosk.end.enabled,true);assert.equal(kiosk.extend.enabled,false);assert.equal(kiosk.meals.enabled,false);assert.equal(kiosk.due,true)
})

test('extension starts at the booking end so its own booking never blocks it',()=>{
  const live={end:ist(D,'16:19')+30000,bookingId:77,liveSlot:{bookId:77,date:D,startTime:'02:49 PM',endTime:'04:19 PM'}}
  const r=m.extensionStart(live,ist(D,'16:00')) // runtime end 16:19:30, booking end 16:19
  assert.equal(r.start,ist(D,'16:19'));assert.equal(r.extendsBookingId,77);assert.equal(r.overtimeMinutes,0)
  const w=m.windowAvailability([st(3,{state:'busy',end:ist(D,'16:19'),start:ist(D,'14:49'),bookingId:77})],[],{start:r.start,end:r.start+15*60000},now,7)
  assert.equal(w.stations.get(3).state,'free')
})

test('extension in overtime still chains to the own booking and includes the overtime',()=>{
  const live={end:ist(D,'16:19'),bookingId:1304,liveSlot:{bookId:1304,date:D,startTime:'02:49 PM',endTime:'04:19 PM'}}
  const r=m.extensionStart(live,ist(D,'16:55'))
  assert.equal(r.start,ist(D,'16:19'));assert.equal(r.extendsBookingId,1304);assert.equal(r.overtimeMinutes,36)
})

test('the own running session reported busy by the quote does not block; a later booking does',()=>{
  const start=ist(D,'16:19')
  assert.equal(m.ownSessionBusy({available:false,next_busy_at:'2026-11-28T14:49:00+05:30'},start),true) // her own 2:49 session
  assert.equal(m.ownSessionBusy({available:false,next_busy_at:null},start),true)
  assert.equal(m.ownSessionBusy({available:false,next_busy_at:'2026-11-28T18:30:00+05:30'},start),false) // someone else at 6:30
  assert.equal(m.ownSessionBusy({available:true},start),false)
  assert.equal(m.ownSessionBusy(undefined,start),false)
})

test('dropping a Coming up booking: free station of its type, within its check-in window',()=>{
  const b=up({}) // PC (game 7) 15:30–16:30
  const free={state:'free',gameId:7,code:'PC 05'}
  assert.equal(m.dropValidity(b,free,ist(D,'15:27'),clock).enabled,true)
  assert.equal(m.dropValidity(b,free,ist(D,'15:00'),clock).reason,'Check-in opens at 15:25')
  assert.equal(m.dropValidity(b,{...free,gameId:8,code:'PS 01'},ist(D,'15:27'),clock).reason,'PS 01 is a different console type')
  assert.equal(m.dropValidity(b,{...free,state:'busy'},ist(D,'15:27'),clock).reason,'PC 05 is in use')
  assert.equal(m.dropValidity(b,{...free,state:'booked',upcoming:[{bookingId:99,start:ist(D,'15:40')}]},ist(D,'15:27'),clock).reason,'PC 05 is booked from 15:40')
  assert.equal(m.dropValidity(b,{...free,state:'booked',upcoming:[{bookingId:40,start:ist(D,'15:30')}]},ist(D,'15:27'),clock).enabled,true)
})

test('coming up: the same booking listed twice shows once; squad stations stay',()=>{
  const a=m.bookingWindowOf({bookingId:5,username:'Nikhil',date:D,time:'04:25 PM - 05:25 PM',consoleId:null,game_id:7})
  const b=m.bookingWindowOf({bookingId:5,username:'Nikhil',date:D,startAt:'2026-11-28T16:26:00+05:30',endAt:'2026-11-28T17:26:00+05:30',consoleId:4,game_id:7})
  const out=m.dedupeBookings([a,b])
  assert.equal(out.length,1);assert.equal(out[0].stationId,4)
  const s1=m.bookingWindowOf({bookingId:6,date:D,time:'05:00 PM - 06:00 PM',consoleId:1}),s2=m.bookingWindowOf({bookingId:6,date:D,time:'05:00 PM - 06:00 PM',consoleId:2})
  assert.equal(m.dedupeBookings([s1,s2]).length,2)
})

test('time added on the PC run extends the details window and adds what it owes',()=>{
  const end=Date.parse('2026-12-31T02:43:00+05:30')
  const same=v=>JSON.parse(JSON.stringify(v))
  assert.deepEqual(same(m.pcExtraTime({runtime:{reserved_until:'2026-12-30T22:13:00Z',billing:{amount_due_paise:9200}}},end)),{end:end+3600000,due:92})
  assert.deepEqual(same(m.pcExtraTime({runtime:{reserved_until:'2026-12-30T21:13:00Z',billing:{amount_due_paise:0}}},end)),{end,due:0})
  assert.deepEqual(same(m.pcExtraTime({},end)),{end,due:0})
  assert.deepEqual(same(m.pcExtraTime(null,end)),{end,due:0})
})
