const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const load=name=>{
  const mod={exports:{}},source=fs.readFileSync(path.join(__dirname,'../lib',`${name}.ts`),'utf8')
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText
  vm.runInNewContext(js,{module:mod,exports:mod.exports,Date,Math,Number,String,Array,Object,Map,Set,Intl,require:id=>id.startsWith('@/src')||id==='@/lib/credit-auth'?{}:load(id.replace('@/lib/',''))})
  return mod.exports
}
const m=load('player-checkout')
const same=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b)
const player=(position,name,due,more)=>({position,name,phone:null,check_in:null,check_out:null,joined_later:false,state:'playing',amount:130,due,...more})
const visit={state:'playing',players:[player(1,'Jeel',361,{paying_for:[{position:5,amount:130}]}),player(2,'Panav',0,{state:'ended',left_early:true}),player(3,null,231),player(5,'Abhay',0,{state:'ended',left_early:true,paid_by:1})]}
const quote={left_at:'2027-01-02T05:10:00',total:130,players:[{position:5,name:'Abhay'}],staying:[{position:1,name:'Jeel'}],extra_time:null}

test('who pays is said beside each player, and the count leaves out those who left',()=>{
  same(visit.players.map(p=>m.payNote(p,visit)),['+ ₹130 for Abhay','Paid','','Jeel pays'])
  assert.equal(m.headCount(4,visit),'2 playing, 2 left')
  assert.equal(m.headCount(1,null),'1 player')
  assert.equal(m.canCheckOutPlayers(visit),true)
  assert.equal(m.canCheckOutPlayers({...visit,players:visit.players.slice(1)}),false)
})

test('the bill at the end asks only those who still owe',()=>{
  const roster=[1,2,3,5].map(position=>({key:String(position),position,name:`P${position}`}))
  same(m.payingPlayers(roster,visit).map(p=>[p.position,p.own]),[[1,361],[3,231]])
  same(m.payingPlayers(roster,null),roster)
})

test('a check out needs a payment or a friend, and sends exactly the shown amount',()=>{
  const base={chosen:[5],quote,pay:null,friend:null,split:{},roundOff:false,requestId:'r'}
  assert.match(m.checkoutProblem({...base,chosen:[]}),/who is leaving/)
  assert.match(m.checkoutProblem(base),/how they pay/)
  assert.match(m.checkoutProblem({...base,pay:'friend'}),/who pays/)
  assert.match(m.checkoutProblem({...base,pay:'split',split:{cash:'100'}}),/each way/)
  assert.equal(m.checkoutProblem({...base,quote:{...quote,total:0}}),null)
  const common={players:[5],left_at:quote.left_at,expected_total:130,request_id:'r'}
  same(m.checkoutBody({...base,pay:'upi'}),{...common,payments:[{mode:'upi',amount:130,player:5,name:'Abhay'}]})
  same(m.checkoutBody({...base,pay:'friend',friend:1}),{...common,paid_by:1})
  same(m.checkoutBody({...base,pay:'split',split:{cash:'100',upi:'30'}}).payments.map(p=>[p.mode,p.amount]),[['cash',100],['upi',30]])
  assert.equal(m.nameList(['Abhay','Panav','Jeel']),'Abhay, Panav and Jeel')
})

test('each player is asked for their own extra time, and only for the minutes they stayed',()=>{
  const roster=[1,3].map(position=>({key:String(position),position,name:`P${position}`}))
  same(m.payingPlayers(roster,visit,{1:84,3:28}).map(p=>p.own),[445,259])
  const left={3:'2027-01-02T05:26',5:'2027-01-02T05:14'}
  assert.equal(m.leftQuery(left),'3@2027-01-02T05:26,5@2027-01-02T05:14')
  assert.equal(m.leftQuery({}),'')
  same(m.leftBody(left)[1],{player:5,left_at:'2027-01-02T05:14'})
})

test('a player can leave now and pay at the end',()=>{
  const input={chosen:[5],quote,pay:'later',friend:null,split:{},roundOff:false,requestId:'r'}
  assert.equal(m.checkoutProblem(input),null)
  same(m.checkoutBody(input),{players:[5],left_at:quote.left_at,expected_total:130,request_id:'r',pay_later:true})
})
