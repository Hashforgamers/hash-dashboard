const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
// station-map imports only import-free lib helpers (./booking-visits).
const loadLib=(name)=>{
  const source=fs.readFileSync(path.join(__dirname,`../lib/${name}.ts`),'utf8')
  const mod={exports:{}}
  vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
    {module:mod,exports:mod.exports,require:(spec)=>loadLib(spec.replace(/^\.\//,'')),Date,Math,Number,Map,Set,Array,String,JSON,Infinity})
  return mod.exports
}
const m=loadLib('station-map')
const ist=(day,clock)=>Date.parse(`${day}T${clock}:00+05:30`)

test('IST parsing handles 12-hour clocks, Flask dates and windows past midnight',()=>{
  assert.equal(m.clockMinutes('03:10 PM'),15*60+10);assert.equal(m.clockMinutes('12:05 AM'),5);assert.equal(m.clockMinutes('15:10:00'),910)
  assert.equal(m.dateKey('Fri, 27 Nov 2026 00:00:00 GMT'),'2026-11-27');assert.equal(m.dateKey('2026-11-27'),'2026-11-27')
  assert.equal(m.istTime('2026-11-27','03:10 PM'),ist('2026-11-27','15:10'))
  const w=m.istWindow('2026-11-27','11:30 PM','12:30 AM');assert.equal(w.end-w.start,3600000)
  assert.equal(m.istClockOf(ist('2026-11-27','09:05')),'09:05')
})

test('a renamed station shows its own name everywhere, ordered by name',()=>{
  // EPlayy: the PC created first was renamed "PC 10", the last one "PC 1".
  const pcs=Array.from({length:10},(_,i)=>({id:i+1,number:i+1,type:'pc',name:`PC ${10-i}`,occupancyState:'free',gameId:7}))
  const list=m.buildStations(pcs,{},now)
  for(const s of list)assert.equal(s.code,s.fullName)
  const {cells}=m.layoutStations(list,5)
  assert.deepEqual([...list].sort((a,b)=>cells.get(a.id).y-cells.get(b.id).y||cells.get(a.id).x-cells.get(b.id).x).map(s=>s.code),
    ['PC 1','PC 2','PC 3','PC 4','PC 5','PC 6','PC 7','PC 8','PC 9','PC 10'])
})

test('names typed with and without a space sort as one series',()=>{
  assert.deepEqual(['PC 10','PC06','PC1','PC-2','pc 5'].sort(m.compareStationLabels),['PC1','PC-2','pc 5','PC06','PC 10'])
})

test('unnamed, filler and shared names fall back to a number no other station uses',()=>{
  const codes=m.stationCodes([{id:1,number:1,type:'pc',name:'PC 02'},{id:2,number:2,type:'pc',name:''},{id:3,number:3,type:'pc',name:'PC-4821'},
    {id:4,number:4,type:'pc',name:'VIP'},{id:5,number:5,type:'pc',name:'vip'}])
  assert.equal(codes.get(1),'PC 02');assert.equal(codes.get(2),'PC 06');assert.equal(codes.get(3),'PC 03')
  assert.equal(codes.get(4),'PC 04');assert.equal(codes.get(5),'PC 05')
  assert.equal(new Set(codes.values()).size,5)
})

test('unnamed stations: per-type 01.. numbering, stable, never the console id',()=>{
  // Three PCs with the same number 1, one numbered 2, one without a number.
  const pcs=[{id:31,number:1,type:'pc'},{id:12,number:1,type:'pc'},{id:20,number:2,type:'pc'},{id:5,number:1,type:'pc'},{id:40,type:'pc'}]
  const codes=m.stationCodes([...pcs,{id:3,number:2,type:'playstation'},{id:4,number:1,type:'ps5'},{id:9,type:'vr_headset'},{id:7,type:'racing_rig',console_display_name:'Racing Rig'}])
  // PC 2 is the only unique number, so it comes first; the rest follow by id.
  assert.equal(codes.get(20),'PC 01');assert.equal(codes.get(5),'PC 02');assert.equal(codes.get(12),'PC 03');assert.equal(codes.get(31),'PC 04');assert.equal(codes.get(40),'PC 05')
  // playstation and ps5 share the PS prefix and one sequence: no duplicate PS 01.
  assert.equal(codes.get(4),'PS 01');assert.equal(codes.get(3),'PS 02')
  assert.equal(codes.get(9),'VR 01');assert.equal(codes.get(7),'RR 01')
  for(const code of codes.values())assert.match(code,/^[A-Z]{2,3} \d{2}$/)
  // Same input in another order (another staff member, another reload): same labels.
  const again=m.stationCodes([...pcs].reverse())
  for(const p of pcs)assert.equal(again.get(p.id),m.stationCodes(pcs).get(p.id))
})

const now=ist('2026-11-27','15:00')
const consoles=[
  {id:1,number:1,type:'pc',name:'HASHPC01',occupancyState:'occupied',currentBookingId:50,currentUsername:'Asha',currentStartTime:'02:00 PM',currentEndTime:'04:00 PM',currentDate:'2026-11-27',collectibleAmount:120,gameId:7},
  {id:2,number:2,type:'pc',name:'HASHPC02',occupancyState:'occupied',currentBookingId:51,currentStartTime:'02:00 PM',currentEndTime:'03:05 PM',currentDate:'2026-11-27',gameId:7},
  {id:3,number:3,type:'pc',occupancyState:'free',gameId:7},
  {id:4,number:4,type:'pc',occupancyState:'free',gameId:7,mapX:0,mapY:0},
  {id:5,number:1,type:'playstation',occupancyState:'maintenance',gameId:8},
]
const landing={
  currentSlots:[{bookId:50,consoleId:1,customer_phone:'+91 98765 43210',startTime:'02:00 PM',endTime:'04:00 PM',date:'Fri, 27 Nov 2026 00:00:00 GMT',slot_price:80}],
  upcomingBookings:[
    {bookingId:60,consoleId:3,username:'Ravi',time:'03:20 PM - 04:20 PM',date:'2026-11-27'},
    {bookingId:61,consoleId:4,username:'Meera',time:'06:00 PM - 07:00 PM',date:'2026-11-27'},
    {bookingId:62,consoleId:null,username:'Walk-in',time:'03:10 PM - 04:10 PM',date:'2026-11-27'},
  ],
}

test('station states: busy, ending soon, booked soon, free, offline',()=>{
  const list=m.buildStations(consoles,landing,now)
  const by=id=>list.find(s=>s.id===id)
  assert.equal(by(1).state,'busy');assert.equal(by(1).player,'Asha');assert.equal(m.phoneTail(by(1).phone),'3210')
  assert.equal(by(1).amountDue,120);assert.equal(by(1).slotPrice,80);assert.ok(Math.abs(by(1).progress-0.5)<0.01)
  assert.equal(by(1).liveSlot.bookId,50)
  assert.equal(by(2).state,'ending');assert.equal(by(2).remainingMs,5*60000)
  assert.equal(by(3).state,'booked');assert.equal(by(3).upcoming[0].name,'Ravi')
  assert.equal(by(4).state,'free');assert.equal(by(4).upcoming.length,1)
  assert.equal(by(5).state,'offline')
  assert.deepEqual({...m.stateCounts(list)},{free:1,busy:1,ending:1,overtime:0,booked:1,offline:1})
})

test('a new one hour walk-in shows 60:00 until its minute opens, then counts down',()=>{
  const row={bookId:70,consoleId:3,startTime:'03:33 AM',endTime:'04:33 AM',date:'2026-12-22'}
  const left=clock=>{const t=Date.parse(`2026-12-22T${clock}+05:30`);return m.remainingLabel(m.buildStations([{id:3,type:'pc',occupancyState:'occupied'}],{currentSlots:[row],upcomingBookings:[]},t)[0].remainingMs)}
  assert.equal(left('03:32:28'),'1h 00m left');assert.equal(left('03:33:00'),'1h 00m left');assert.equal(left('03:33:01'),'59:59 left')
})

test('remaining time reads as a countdown and overtime',()=>{
  assert.equal(m.remainingLabel(5*60000+7000),'5:07 left');assert.equal(m.remainingLabel(-(61*60000)),'1h 01m over');assert.equal(m.remainingLabel(-(17*60000+8000)),'17m over');assert.equal(m.remainingLabel(null),'')
})

test('saved cells win; the rest auto-flow by console type without collisions',()=>{
  const list=m.buildStations(consoles,landing,now)
  const {cells,autoZones}=m.layoutStations(list,6)
  assert.deepEqual({...cells.get(4)},{x:0,y:0})
  const keys=new Set(Array.from(cells.values()).map(c=>`${c.x}:${c.y}`));assert.equal(keys.size,list.length)
  // PCs join the arranged PC (its row first); only the type with nothing arranged gets a new block.
  assert.deepEqual([...autoZones.map(z=>z.label)],[list.find(s=>s.type==='playstation').typeName])
  for (const s of list.filter(s=>s.type==='pc')) assert.equal(cells.get(s.id).y,0)
  // Auto-placed blocks start below the saved part of the floor.
  assert.ok(cells.get(5).y>=2)
})

test('station map is the Gaming Stations default and hosts the New session form',()=>{
  const page=fs.readFileSync(path.join(__dirname,'../app/components/manage-gaming-console.tsx'),'utf8')
  assert.match(page,/searchParams\.get\("view"\) === "list" \? "list" : "map"/)
  assert.match(page,/<SessionFormHost embedded formOnly \/>/)
  const form=fs.readFileSync(path.join(__dirname,'../app/components/newSlot.tsx'),'utf8')
  assert.match(form,/if \(formOnly\) return bookingForm/)
  assert.match(form,/<StationFloorPicker/)
  assert.match(form,/extendsBookingId: flexQuote\.extends_booking_id \|\| undefined/)
})

test('New session is a two-panel dialog: floor map left, details right, pinned amount and payment',()=>{
  const form=fs.readFileSync(path.join(__dirname,'../app/components/newSlot.tsx'),'utf8')
  assert.match(form,/slot-booking-wide/)
  assert.match(form,/lg:w-\[60%\][\s\S]*<StationFloorPicker[\s\S]*lg:w-\[40%\]/)
  assert.doesNotMatch(form,/switchFor|More…/)
  // One Players stepper: 1 books as an individual, 2 or more as a squad.
  assert.match(form,/const playerCount = isSquadMode \? squadPlayerCount : 1/)
  assert.match(form,/\{PAYMENT_TYPES\.map\(method/)
  assert.match(form,/if \(isOpen\) return\n    setName\(""\); setEmail\(""\); setPhone\(""\)/)
  assert.match(form,/slot-booking-modal-footer sticky bottom-0[\s\S]*\{paymentSelector\}[\s\S]*type="submit" form="slot-booking-form"/)
  const picker=fs.readFileSync(path.join(__dirname,'../app/components/station-map/station-picker.tsx'),'utf8')
  assert.match(picker,/layoutStations\(entries, MAP_COLUMNS, savedZones\)/)
  assert.match(picker,/\/api\/vendor\/\$\{vendorId\}\/station-map/)
})

test('zone labels: saved first, auto suggestions only for unlabelled rows',()=>{
  const z=m.mergeZones([{label:'PC Zone',x:0,y:0,w:6}],[{label:'PC',x:0,y:0,w:6},{label:'PS5',x:0,y:4,w:6}])
  assert.equal(z.map(x=>x.label).join('|'),'PC Zone|PS5')
})

const storeSource=fs.readFileSync(path.join(__dirname,'../lib/station-map-storage.ts'),'utf8')
const storeMod={exports:{}}
vm.runInNewContext(ts.transpileModule(storeSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:storeMod,exports:storeMod.exports,require:id=>{if(id==='./station-map')return m;throw Error(id)},Date,Math,Number,Map,Set,JSON,String,Array})
const st=storeMod.exports
const memory=()=>{const d=new Map();return{getItem:k=>d.has(k)?d.get(k):null,setItem:(k,v)=>d.set(k,String(v)),removeItem:k=>d.delete(k)}}

test('zoom is remembered per vendor and view, and out-of-range values are ignored',()=>{
  const m=memory(),k=st.zoomKey(7,'gaming-stations')
  assert.equal(st.readZoom(k,0.5,1.6,m),null)
  st.writeZoom(k,0.85,m);assert.equal(st.readZoom(k,0.5,1.6,m),0.85)
  assert.equal(st.readZoom(st.zoomKey(8,'gaming-stations'),0.5,1.6,m),null)
  m.setItem(k,'9');assert.equal(st.readZoom(k,0.5,1.6,m),null)
})

test('a layout the server could not take is kept per vendor and overrides cells until synced',()=>{
  const m=memory()
  st.writeLocalLayout(3,{positions:[{console_id:1,x:2,y:1},{console_id:2,x:null,y:null}],zones:[{label:'PC',x:0,y:0,w:4}]},m)
  const kept=st.readLocalLayout(3,m);assert.equal(kept.positions.length,2);assert.equal(st.readLocalLayout(4,m),null)
  const out=st.applyLocalPositions([{id:1,mapX:0,mapY:0},{id:2,mapX:5,mapY:5},{id:3,mapX:1,mapY:1}],kept)
  assert.equal(JSON.stringify(out.map(s=>[s.mapX,s.mapY])),'[[2,1],[null,null],[1,1]]')
  st.clearLocalLayout(3,m);assert.equal(st.readLocalLayout(3,m),null)
})

test('save failures explain themselves: backend not deployed vs permission vs migration',()=>{
  assert.match(st.saveFailureMessage(404).message,/Server not updated/);assert.equal(st.saveFailureMessage(404).keepLocally,true)
  assert.equal(st.saveFailureMessage(null).keepLocally,true)
  assert.equal(st.saveFailureMessage(403).keepLocally,false)
  assert.match(st.saveFailureMessage(503,'Floor map needs a database update').message,/database update/)
  assert.equal(st.saveFailureMessage(400,'Stations 1 and 2 share the same cell').message,'Stations 1 and 2 share the same cell')
})

// Live bug 2026-11-28: a cafe with no saved cells got its first zone label at row -1,
// and the server rejected the save with "zone y must be between 0 and 199".
const firstSavePayload={positions:[{console_id:101,x:0,y:0},{console_id:102,x:1,y:0},{console_id:121,x:0,y:3}],
  zones:[{label:'PC',x:0,y:-1,w:6},{label:'PS5',x:0,y:2,w:6}]}

test('auto layout of a cafe with no saved cells starts its first label at row 0',()=>{
  const list=[...Array.from({length:11},(_,i)=>({id:i+1,type:'pc',typeName:'PC',number:i+1,mapX:null,mapY:null})),{id:20,type:'ps5',typeName:'PS5',number:1,mapX:null,mapY:null}]
  const l=m.layoutStations(list,10)
  assert.equal(l.autoZones[0].y,0);assert.equal(l.cells.get(1).y,1)
  for(const z of l.autoZones)assert.ok(z.y>=0)
  l.cells.forEach(c=>assert.ok(c.x>=0&&c.y>=0))
  // Below saved cells: one empty row, then the label.
  const mixed=m.layoutStations([{id:1,type:'pc',typeName:'PC',number:1,mapX:0,mapY:0},{id:2,type:'ps5',typeName:'PS5',number:1,mapX:null,mapY:null}],10)
  assert.equal(mixed.autoZones[0].y,2);assert.equal(mixed.cells.get(2).y,3)
})

test('the payload that failed live is normalised: whole floor shifts down, nothing negative',()=>{
  const out=m.normaliseLayout(firstSavePayload.positions,firstSavePayload.zones)
  assert.equal(JSON.stringify(out.zones.map(z=>z.y)),'[0,3]')
  assert.equal(JSON.stringify(out.positions.map(p=>[p.x,p.y])),'[[0,1],[1,1],[0,4]]')
  const odd=m.normaliseLayout([{console_id:1,x:2.4,y:1},{console_id:2,x:250,y:0},{console_id:3,x:2,y:1}],[{label:'  ',x:0,y:0,w:2},{label:'Far',x:300,y:0.6,w:99}])
  assert.equal(JSON.stringify(odd.positions.map(p=>[p.x,p.y])),'[[2,1],[null,null],[null,null]]')
  assert.equal(JSON.stringify(odd.zones),'[{"label":"Far","x":199,"y":1,"w":24}]')
})

test('a device-only layout saved before the fix is cleaned when read back',()=>{
  const mem=memory();mem.setItem(st.layoutKey(5),JSON.stringify({...firstSavePayload,savedAt:1}))
  const kept=st.readLocalLayout(5,mem)
  assert.ok(kept.zones.every(z=>z.y>=0));assert.ok(kept.positions.every(p=>p.y===null||p.y>=0))
})

test('New session asks for the player name before the phone; extend sheet too',()=>{
  const form=fs.readFileSync(path.join(__dirname,'../app/components/newSlot.tsx'),'utf8')
  const player=form.slice(form.indexOf('<FormSection label="Player"'))
  assert.ok(player.indexOf('placeholder="Player Name"')<player.indexOf('placeholder="Mobile or Member ID"'))
  assert.match(player,/placeholder="Mobile or Member ID"/)
  const sheet=form.slice(form.indexOf('aria-label="Extend session"'))
  assert.ok(sheet.indexOf('placeholder="Player Name"')<sheet.indexOf('placeholder="Mobile Number"'))
})

test('a failed quote falls back to known stations and never prices the session at ₹0',()=>{
  const form=fs.readFileSync(path.join(__dirname,'../app/components/newSlot.tsx'),'utf8')
  assert.match(form,/const quoteUnverified = stationSource === "flex" && !flexLoading && !flexQuote/)
  assert.match(form,/\(known \? knownState === "free"/)
  assert.match(form,/priceKnown \? formatRupees\(totalAmount\) : "—"/)
  const picker=fs.readFileSync(path.join(__dirname,'../app/components/booking/flex-start-picker.tsx'),'utf8')
  assert.match(picker,/send\(1\)/);assert.match(picker,/15_000/)
})

test('maps show one console type at a time with a readable fit',()=>{
  const view=fs.readFileSync(path.join(__dirname,'../app/components/station-map/station-map-view.tsx'),'utf8')
  assert.doesNotMatch(view,/All stations/)
  const tile=fs.readFileSync(path.join(__dirname,'../app/components/station-map/station-tile.tsx'),'utf8')
  const mod={exports:{}}
  const fitSrc=tile.slice(tile.indexOf('export const READABLE_MIN'),tile.indexOf('// One look for station status'))
  vm.runInNewContext(ts.transpileModule(fitSrc,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Math,Number})
  assert.equal(mod.exports.readableFit(600,400,1170,500),0.8) // too wide: stays readable, panel scrolls
  assert.equal(mod.exports.readableFit(1200,800,700,300),1.6)
  assert.equal(mod.exports.readableFit(900,700,1000,300),0.9)
})

test('one availability count: overtime is in use, per type and overall agree',()=>{
  const st=(type,state)=>({type,typeName:type.toUpperCase(),state})
  const list=[st('pc','busy'),st('pc','overtime'),st('pc','overtime'),st('pc','ending'),st('pc','free'),st('pc','booked'),st('pc','offline'),st('ps5','free'),st('ps5','busy')]
  const s=m.availabilitySummary(list)
  assert.equal(JSON.stringify(s.all),JSON.stringify({total:9,inUse:5,free:3,bookedSoon:1,ending:1,overtime:2,offline:1}))
  const pc=s.types.find(t=>t.type==='pc'),ps=s.types.find(t=>t.type==='ps5')
  assert.equal(pc.inUse,4);assert.equal(pc.free,2);assert.equal(ps.inUse,1);assert.equal(ps.free,1)
  assert.equal(pc.inUse+ps.inUse,s.all.inUse);assert.equal(pc.free+ps.free,s.all.free)
  assert.equal(s.present.join(','),'free,busy,ending,overtime,booked,offline')
  assert.equal(m.availabilitySummary([st('pc','free')]).present.join(','),'free')
  assert.equal(m.isLiveState('overtime'),true);assert.equal(m.isLiveState('booked'),false)
})

test('a session past its end is Overtime, not Ending soon',()=>{
  const now=Date.parse('2026-11-28T16:55:00+05:30')
  const consoles=[{id:3,number:3,type:'pc',occupancyState:'occupied',currentBookingId:1304,currentDate:'2026-11-28',currentStartTime:'02:49 PM',currentEndTime:'04:19 PM'},
    {id:4,number:4,type:'pc',occupancyState:'occupied',currentBookingId:1305,currentDate:'2026-11-28',currentStartTime:'04:00 PM',currentEndTime:'05:00 PM'}]
  const [a,b]=m.buildStations(consoles,{currentSlots:[],upcomingBookings:[]},now)
  assert.equal(a.state,'overtime');assert.equal(b.state,'ending')
})

test('"+ New session" opens on the console type the floor map is showing',()=>{
  const board=fs.readFileSync(path.join(__dirname,'../app/components/dashboard/overview-board.tsx'),'utf8')
  assert.match(board,/onTypeChange=\{type => \{ mapType\.current = type \}\}/)
  assert.match(board,/stations\.find\(s => s\.type === shown\.type && s\.state === "free"\)/)
  const view=fs.readFileSync(path.join(__dirname,'../app/components/station-map/station-map-view.tsx'),'utf8')
  assert.match(view,/onTypeChangeRef\.current\?\.\(\{ type: activeType/)
  // An explicit type wins over the form's own memory: the form resets its console on close.
  const form=fs.readFileSync(path.join(__dirname,'../app/components/newSlot.tsx'),'utf8')
  assert.match(form,/setStationIds\(\[\]\); setStationAuto\(true\); setPreferredStation\(null\); setPickerConsole\(""\)/)
})

test('bottom station bar: hidden where the floor map shows availability, same count elsewhere',()=>{
  for(const p of ['/dashboard','/dashboard/','/gaming','/gaming/x','/select-cafe'])assert.equal(m.stationBarVisible(p),false,p)
  for(const p of ['/bookings','/transactions','/games','/dashboarding'])assert.equal(m.stationBarVisible(p),true,p)
  const layout=fs.readFileSync(path.join(__dirname,'../app/(layout)/dashboard-layout.tsx'),'utf8')
  assert.match(layout,/availabilitySummary\(stations\)\.types/)
  assert.match(layout,/current\.used \+= t\.inUse/)
  assert.match(layout,/stationBarVisible\(pathname\) && <StatusBar/)
})

test('a session started on the PC (kid / wallet) can be ended from the floor',()=>{
  // Kiosk sessions have no booking row and no currentSlots entry: getConsoles
  // sends the cafe session id and its exact UTC window instead.
  const kiosk=[{id:9,number:9,type:'pc',occupancyState:'occupied',currentQrSessionId:'qr-1',currentUserId:44,currentUsername:'Kiosk Test Kid',
    currentSessionStartAt:'2026-11-27T09:00:00Z',currentSessionEndAt:'2026-11-27T10:00:00Z',currentStartTime:'02:30 PM',currentEndTime:'03:30 PM',collectibleAmount:0,gameId:7}]
  const s=m.buildStations(kiosk,{currentSlots:[],upcomingBookings:[]},now)[0]
  assert.equal(s.qrSessionId,'qr-1');assert.equal(s.liveSlot,null);assert.equal(s.bookingId,null)
  assert.equal(s.start,ist('2026-11-27','14:30'));assert.equal(s.end,ist('2026-11-27','15:30'))
  assert.equal(s.state,'busy');assert.equal(s.player,'Kiosk Test Kid')
  // A booking session on the same shape never gets a kiosk id.
  assert.equal(m.buildStations(consoles,landing,now)[0].qrSessionId,null)
})

// Live bug 2026-12-21 (EPlayy): a PC re-added after the floor was arranged opened a
// second "PC" block under the floor instead of joining the 9 arranged PCs.
test('a station added after arranging joins its type block, not a new block',()=>{
  const pcs=Array.from({length:9},(_,i)=>({id:i+1,type:'pc',typeName:'PC',number:i+1,mapX:i%5,mapY:1+Math.floor(i/5)}))
  const ps=[{id:30,type:'ps5',typeName:'PS5',number:1,mapX:0,mapY:4}]
  const added={id:50,type:'pc',typeName:'PC',number:10,mapX:null,mapY:null}
  // Gap at (4,2) inside the 5-wide PC block.
  const l=m.layoutStations([...pcs,...ps,added],10,[{label:'PC',x:0,y:0,w:5},{label:'PS5',x:0,y:3,w:5}])
  assert.deepEqual({...l.cells.get(50)},{x:4,y:2});assert.equal(l.autoZones.length,0)
  // A full 5x2 block: the row under it holds the PS5 label, so the PC goes beside the block.
  const full=[...pcs,{id:10,type:'pc',typeName:'PC',number:10,mapX:4,mapY:2}]
  const l2=m.layoutStations([...full,...ps,added],10,[{label:'PC',x:0,y:0,w:5},{label:'PS5',x:0,y:3,w:5}])
  assert.deepEqual({...l2.cells.get(50)},{x:5,y:1});assert.equal(l2.autoZones.length,0)
  // With nothing under the block, it starts a new row of the block.
  const l3=m.layoutStations([...full,added],10,[{label:'PC',x:0,y:0,w:5}])
  assert.deepEqual({...l3.cells.get(50)},{x:0,y:3})
  // A type with no arranged stations still gets its own block.
  const l4=m.layoutStations([...full,{id:60,type:'vr',typeName:'VR',number:1,mapX:null,mapY:null}],10)
  assert.equal(l4.autoZones.length,1);assert.equal(l4.autoZones[0].label,'VR')
})
