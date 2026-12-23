const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const source=fs.readFileSync(path.join(__dirname,'../lib/session-players.ts'),'utf8')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Date,Math,Number,String,Array})
const m=mod.exports
const same=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b)
const quote={add:2,players_before:2,players_after:4,joined_at:'2026-12-23T22:59:12',rate:{name:'Level 3',price_before:280,price_after:560},price_missing:null,member_discount_percent:0,
  options:{whole:{amount:280,minutes:60},remaining:{amount:187,minutes:40}}}
const friends=[{id:'a',name:' Rahul ',phone:''},{id:'b',name:'Sameer',phone:'98765 43210'}]

test('a player booked without a name still shows, at their own place',()=>{
  const row={username:'aakash sasanwar',squadPlayerCount:4,squadMembers:[{member_position:1,name:'aakash sasanwar',phone:'9000009162'},{member_position:3,name:'Rahul',phone:''},{member_position:4,name:'Sameer'}]}
  const players=m.playersOfRow(row)
  same(players.map(p=>p.name),['aakash sasanwar',null,'Rahul','Sameer'])
  same(m.playersSummary(players),{names:['aakash sasanwar','Rahul','Sameer'],unnamed:1,count:4})
  same(m.playersOfRow({username:'Solo'}).map(p=>p.name),['Solo'])
  assert.equal(m.playersOfRow(null).length,1)
})

test('an edited main gamer shows the name and number staff saved',()=>{
  const row={username:'Aakash S',squadPlayerCount:1,squadMembers:[{member_position:1,name:'Aakash S',phone:'9876501234'}]}
  const [main]=m.playersOfRow(row,{name:'Aakash S',phone:'9000009162'})
  assert.equal(main.name,'Aakash S')
  assert.equal(main.phone,'9876501234')
})

test('a merged back-to-back visit uses the part that knows the group',()=>{
  const row={username:'A',bookings:[{squadPlayerCount:3,squadMembers:[{member_position:1,name:'A'},{member_position:2,name:'B'}]},{squadPlayerCount:1,squadMembers:[]}]}
  same(m.playersOfRow(row,{name:'A'}).map(p=>p.name),['A','B',null])
})

test('staff must name everyone and choose how to charge; nothing is assumed',()=>{
  const ok={friends,mode:'whole',quote,customAmount:''}
  assert.equal(m.joinProblem(ok),null)
  assert.match(m.joinProblem({...ok,friends:[{id:'a',name:' ',phone:''}]}),/name for every player/)
  assert.match(m.joinProblem({...ok,friends:[{id:'a',name:'Rahul',phone:'123'}]}),/^Rahul: .*10-digit/)
  assert.match(m.joinProblem({...ok,mode:null}),/whole slot or only the time left/)
  assert.match(m.joinProblem({...ok,mode:'remaining',quote:{...quote,options:{whole:quote.options.whole}}}),/No booked time is left/)
})

test('the amount shown is the amount sent',()=>{
  assert.equal(m.joinAmount(quote,'remaining',''),187)
  const body=m.joinBody({friends,mode:'remaining',quote,customAmount:'',payment:'upi',requestId:'r1'})
  same(body,{players:[{name:'Rahul',phone:''},{name:'Sameer',phone:'98765 43210'}],charge_mode:'remaining',payment:'upi',joined_at:quote.joined_at,request_id:'r1',expected_amount:187})
})

test('no rate for the bigger group: staff type the amount',()=>{
  const missing={...quote,price_missing:'No rate covers 4 players'}
  assert.equal(m.joinProblem({friends,mode:'whole',quote:missing,customAmount:''}),'Enter the amount to charge.')
  assert.equal(m.joinAmount(missing,'whole','150'),150)
  const body=m.joinBody({friends,mode:'whole',quote:missing,customAmount:'150',payment:'cash',requestId:'r'})
  assert.equal(body.amount,150); assert.equal('expected_amount' in body,false)
})

test('joining time lands on the right day across midnight',()=>{
  assert.equal(m.joinedAtIso('22:59','2026-12-31T22:39:00'),'2026-12-31T22:59:00')
  assert.equal(m.joinedAtIso('00:10','2026-12-31T23:39:00'),'2027-01-01T00:10:00')
  assert.equal(m.joinedAtIso('','2026-12-31T23:39:00'),null)
})

test('older booking service says so in plain words',()=>{
  assert.equal(m.playersErrorText(404,null),m.PLAYERS_SERVER_OUTDATED)
  assert.equal(m.playersErrorText(404,{code:'not_found',message:'Booking not found for this cafe.'}),'Booking not found for this cafe.')
})

test('a friend typed with only a name is saved with the booking',()=>{
  const form=fs.readFileSync(path.join(__dirname,'../app/components/newSlot.tsx'),'utf8')
  assert.equal(form.includes('m.name.trim() && m.phone.trim()'),false)
})
