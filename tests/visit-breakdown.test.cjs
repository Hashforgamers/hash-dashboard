const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const load=name=>{
  const mod={exports:{}},source=fs.readFileSync(path.join(__dirname,'../lib',`${name}.ts`),'utf8')
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText
  vm.runInNewContext(js,{module:mod,exports:mod.exports,Date,Math,Number,String,Array,Object,Map,Set,Intl,require:id=>load(id.replace('@/lib/',''))})
  return mod.exports
}
const m=load('visit-breakdown')
const same=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b)
const show=clock=>clock
// Level 3, 2 Jan: four booked an hour, extended 39 minutes, Abhay came for the last half hour.
const player=(position,name,amount,later)=>({position,name,phone:null,check_in:later||'2027-01-02T03:35',check_out:null,joined_later:!!later,state:'playing',amount})
const visit={booking_ids:[1505,1507],state:'playing',start:'2027-01-02T03:35',booked_end:'2027-01-02T05:14',ended_at:null,total:994,due:994,
  players:[player(1,'Jeel',231),player(2,'Sanskaar Sr',231),player(3,'Panav',231),player(4,null,231),player(5,'Abhay',70,'2027-01-02T04:44')],
  lines:[{kind:'play',amount:560,positions:[1,2,3,4],start:'2027-01-02T03:35',end:'2027-01-02T04:35'},{kind:'extended',amount:364,positions:[1,2,3,4],start:'2027-01-02T04:35',end:'2027-01-02T05:14'},
    {kind:'joined',amount:70,positions:[5],start:'2027-01-02T04:44'},{kind:'additional_meals',amount:50}]}

test('someone on the station reads Playing, someone who left reads their time out',()=>{
  same(m.playerTimes(visit.players[4],show),{in:'04:44',out:'Playing',playing:true})
  same(m.playerTimes({check_in:'2027-01-02T03:35',check_out:'2027-01-02T04:41',state:'ended'},show),{in:'03:35',out:'04:41',playing:false})
  assert.equal(m.playerTimes({check_in:'2027-01-02T03:35',check_out:null,state:'ended'},show).out,'Ended')
})

test('running extra time is added to the total and to those still playing',()=>{
  same(m.withRunningExtra(visit),JSON.parse(JSON.stringify(visit)))
  const now={...visit,extra_now:{minutes:15,amount:140},players:visit.players.map(p=>({...p,due:p.amount,extra:p.position===5?0:35}))}
  const got=m.withRunningExtra(now)
  assert.equal(got.total,1134); assert.equal(got.due,1134)
  same(got.players.map(p=>[p.amount,p.due]),[[266,266],[266,266],[266,266],[266,266],[70,70]])
  same(m.lineText(got.lines[got.lines.length-1],got,show),{title:'Extra time so far, 15 min',detail:'4 players, ₹35 each'})
})

test('each part of the total says what it was and who shares it',()=>{
  same(visit.lines.map(l=>m.lineText(l,visit,show)),[
    {title:'Booked 03:35 – 04:35',detail:'4 players, ₹140 each'},{title:'Extended 04:35 – 05:14',detail:'4 players, ₹91 each'},
    {title:'Abhay joined at 04:44',detail:''},{title:'Food',detail:''}])
  assert.match(m.lineText({kind:'extra_time',amount:100,positions:[1,2,3]},visit,show).detail,/about ₹33 each/)
})

test('an ended visit uses the times Transactions shows; a friend who came later keeps their own start',()=>{
  const ended={...visit,state:'ended'}
  const shown=m.withPlayTimes(ended,'2027-01-02T03:36','2027-01-02T05:20')
  same([shown.players[0],shown.players[4]].map(p=>[p.check_in,p.check_out]),[['2027-01-02T03:36','2027-01-02T05:20'],['2027-01-02T04:44','2027-01-02T05:20']])
  assert.equal(m.withPlayTimes(visit,'2027-01-02T03:36',null),visit)
  assert.equal(m.minutesBetween(visit.start,visit.booked_end),99)
  assert.equal(m.breakdownUrl('x',1,[1505,1507]),'x/api/vendor/1/bookings/1505/breakdown?with=1507')
})
