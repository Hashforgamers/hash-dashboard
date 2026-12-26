const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path')
const load=(file,stubs={},globals={})=>{
 const mod={exports:{}}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
  {module:mod,exports:mod.exports,URLSearchParams,...globals,require:n=>stubs[n]??require(n)})
 return mod.exports
}
const map=load('lib/schedule-map.ts'),bill={durationLabel:m=>`${m} min`}
const lib=(reply={status:200,body:{bookings:[]}},sent=[])=>load('lib/find-booking.ts',{'@/lib/schedule-map':map,'@/lib/desk-bill':bill,'@/src/config/env':{BOOKING_URL:'https://booking'},'@/lib/credit-auth':{creditAuthHeaders:()=>({})}},
 {fetch:async url=>{sent.push(url);return {ok:reply.status<400,status:reply.status,json:async()=>reply.body}}})
const found={booking_id:10234,view:'upcoming',status:'confirmed',status_label:'Confirmed',device:'PS5',stations:['PS01'],station_ids:[11],date:'2026-12-06',start_time:'19:30',end_time:'20:30',
 slot_id:119,players:1,source:'Hash app',payment:{status:'paid',label:'Paid',method:'upi'},customer:{name:'Rahul',phone:'9876543210'},friends:[],user_id:5,game_id:10,squad_details:{}}
const at=(day,h,m=0)=>map.istAt(day,h*60+m),clock=()=>'later'

test('Any booking ID or two letters start a search',()=>{
 const {canSearch}=lib()
 assert.deepEqual(['7','#12','Ra','R',' ',''].map(q=>canSearch(q)),[true,true,true,false,false,false])
})
test('The text is sent safely and failures are explained',async()=>{
 const sent=[]
 await lib(undefined,sent).findBookings(7,' #10234 ')
 assert.deepEqual(sent,['https://booking/api/vendor/7/bookings/find?q=%2310234'])
 await assert.rejects(lib({status:404,body:null}).findBookings(7,'1'),/not live yet/)
 await assert.rejects(lib({status:500,body:null}).findBookings(7,'1'),/Try again/)
})
test('A found booking follows the same action rules as Coming up',()=>{
 const {asWindowBooking}=lib(),b=asWindowBooking(found)
 assert.equal(b.start,at('2026-12-06',19,30)); assert.equal(b.end,at('2026-12-06',20,30)); assert.equal(b.stationId,11)
 const rules=map.upcomingActions(b,at('2026-12-06',19,28),clock)
 assert.deepEqual([rules.checkIn.enabled,rules.cancel.enabled,rules.paid],[true,true,true])
 assert.equal(map.upcomingActions(b,at('2026-12-05',12),clock).checkIn.enabled,false)
 assert.equal(map.upcomingActions(asWindowBooking({...found,payment:{status:'due',label:'Due'}}),0,clock).paid,false)
 for(const [view,status] of [['live','checked_in'],['past','completed'],['discarded','cancelled']]){
  const r=map.upcomingActions(asWindowBooking({...found,view,status}),at('2026-12-06',19,40),clock)
  assert.deepEqual([r.checkIn.enabled,r.cancel.enabled,r.noShow.enabled],[false,false,false],view)
 }
})
test('A late-night booking ends the next day',()=>{
 const b=lib().asWindowBooking({...found,start_time:'23:30',end_time:'00:30'})
 assert.equal(b.end-b.start,3600_000)
})
test('Days read the way staff say them',()=>{
 const {dayLabel}=lib(),now=at('2026-12-06',1)
 assert.deepEqual(['2026-12-06','2026-12-07','2026-12-05',null].map(d=>dayLabel(d,now)),['Today','Tomorrow','Yesterday','No date'])
 assert.match(dayLabel('2025-12-06',now),/2025/)
})
test('Arrivals say how early or late the gamer is',()=>{
 const {arrivalNote}=lib(),start=at('2026-12-06',19,30),note=m=>arrivalNote({start},start-m*60000)
 assert.equal(note(25).text,'Starts in 25 min'); assert.equal(note(0).text,'Starts now')
 assert.deepEqual({...note(-12)},{text:'12 min late',late:true}); assert.equal(note(3000),null)
})
test('Booking again picks the usual station, or a free one like it',()=>{
 const {rebookStation}=lib(),st=(id,state,gameId=10)=>({id,state,gameId})
 assert.equal(rebookStation(found,[st(12,'free'),st(11,'free')]).id,11)
 assert.equal(rebookStation(found,[st(9,'free',20),st(11,'busy'),st(12,'free')]).id,12)
 assert.equal(rebookStation(found,[st(11,'busy')]).id,11)
 assert.equal(rebookStation(found,[st(9,'free',20)]),null)
})
test('WhatsApp opens only for a real number',()=>{
 const {whatsappLink}=lib()
 for(const p of ['9876543210','+91 98765 43210','09876543210']) assert.equal(whatsappLink(p,'Hi & bye'),'https://wa.me/919876543210?text=Hi%20%26%20bye')
 assert.equal(whatsappLink(null,'x'),null); assert.equal(whatsappLink('12345','x'),null)
})
