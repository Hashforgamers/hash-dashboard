const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const load=(fetch)=>{
  const mod={exports:{}},source=fs.readFileSync(path.join(__dirname,'../lib/split-payment.ts'),'utf8')
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const stubs={'@/src/config/env':{BOOKING_URL:'https://b',DASHBOARD_URL:'https://d'},'@/lib/credit-auth':{creditAuthHeaders:()=>({})}}
  vm.runInNewContext(js,{module:mod,exports:mod.exports,require:n=>stubs[n],fetch,console,URLSearchParams})
  return mod.exports
}
const plain=v=>JSON.parse(JSON.stringify(v)),lib=load()

test('a split is accepted only when it adds up to the bill to the paisa',()=>{
  assert.deepEqual(plain(lib.splitState({cash:'300',upi:'218'},518)),{parts:[{mode:'cash',amount:300},{mode:'upi',amount:218}],leftPaise:0,invalid:false,ok:true})
  assert.equal(lib.splitState({cash:'300'},518).leftPaise,21800)
  assert.equal(lib.splitState({cash:'600'},518).ok,false)
  assert.equal(lib.splitState({},0).ok,false)
  for(const bad of ['-5','1e3','2.345','abc']) assert.equal(lib.splitState({cash:bad,upi:'518'},518).ok,false,bad)
  assert.equal(lib.splitState({cash:'66.02',card:'100.02'},166.04).ok,true)
  // Credit is only counted where it is offered.
  assert.equal(lib.splitState({cash:'100',monthly_credit:'50'},150).ok,false)
})

test('Rest puts what is missing on one way of paying',()=>{
  assert.deepEqual(plain(lib.fillRest({cash:'300'},'upi',518.5)),{cash:'300',upi:'218.5'})
  assert.deepEqual(plain(lib.fillRest({cash:'300',upi:'100'},'cash',518)),{cash:'418',upi:'100'})
})

test('one split pays several bookings in order',()=>{
  const first=lib.takeParts([{mode:'cash',amount:300},{mode:'upi',amount:218}],400)
  assert.deepEqual(plain(first),{taken:[{mode:'cash',amount:300},{mode:'upi',amount:100}],rest:[{mode:'upi',amount:118}]})
  assert.deepEqual(plain(lib.takeParts(first.rest,118)),{taken:[{mode:'upi',amount:118}],rest:[]})
})

test('only money taken at the desk can be edited',()=>{
  const row={id:7,modeOfPayment:'Cash',paymentUseCase:'cash',bookingType:'direct',settlementStatus:'completed',sourceChannel:'dashboard'}
  assert.deepEqual(plain(lib.editableIds(row)),[7])
  assert.deepEqual(plain(lib.editableIds({...row,transactionIds:[7,8]})),[7,8])
  for(const change of [{source:'cafe_wallet',id:'wallet-3'},{settlementStatus:'pending'},{modeOfPayment:'payment_gateway'},{paymentUseCase:'hash_upi_qr'},
    {bookingType:'refund'},{sourceChannel:'excel_import'},{modeOfPayment:'monthly_credit'}]) assert.equal(lib.editableIds({...row,...change}),null,JSON.stringify(change))
})

test('extra time collected at the desk opens its own payment',async()=>{
  const extra={id:'wallet-3',source:'cafe_wallet',modeOfPayment:'cash',bookingType:'extra_time_collection',settlementStatus:'completed'}
  assert.equal(lib.editTarget([extra]),null)  // a top-up, or an older server
  assert.deepEqual(plain(lib.editTarget([{...extra,collectionId:3}])),{collectionId:3})
  assert.deepEqual(plain(lib.editTarget([{id:7,modeOfPayment:'cash',settlementStatus:'completed'}])),{transactionIds:[7]})
  const calls=[],api=load(async(url,init)=>{calls.push([init.method||'GET',url]);return {ok:true,status:200,json:async()=>({payment:{}})}})
  await api.loadDeskPayment(1,{collectionId:3});await api.saveDeskPayment(1,{collectionId:3},{})
  await api.loadDeskPayment(1,{transactionIds:[7,8]});await api.saveDeskPayment(1,{transactionIds:[7]},{})
  assert.deepEqual(calls,[['GET','https://d/api/cafe/1/collections/3/payment'],['PUT','https://d/api/cafe/1/collections/3/payment'],
    ['GET','https://b/api/vendor/1/desk-payments?ids=7,8'],['PUT','https://b/api/vendor/1/desk-payments']])
})

test('server messages reach staff in plain words',async()=>{
  const answer=(status,body)=>load(async()=>({ok:status<400,status,json:async()=>body})).loadDeskPayment(1,{transactionIds:[7]})
  assert.equal((await answer(200,{payment:{total:5}})).total,5)
  await assert.rejects(answer(404,null),/latest server update/)
  await assert.rejects(answer(404,{error:'Payment not found for this cafe.'}),/Payment not found/)
  await assert.rejects(answer(403,{error:'x'}),/owner or a manager/)
})

test('a discard needs a reason, and "Other" needs words',()=>{
  assert.equal(lib.discardReason('',''),null)
  assert.equal(lib.discardReason('','a note'),null)
  assert.equal(lib.discardReason('Test entry','  '),'Test entry')
  assert.equal(lib.discardReason('Duplicate entry','  same  as #12 '),'Duplicate entry: same as #12')
  assert.equal(lib.discardReason('Other',' x '),null)
  assert.equal(lib.discardReason('Other','Wrong cafe'),'Wrong cafe')
})

test('cafe wallet records are never sent to be discarded',()=>{
  assert.deepEqual(plain(lib.discardableIds([{id:7},{id:8,transactionIds:[8,9]},{id:9},{id:'wallet-3',source:'cafe_wallet'}])),[7,8,9])
  assert.deepEqual(plain(lib.discardableIds([{id:'wallet-3',source:'cafe_wallet'}])),[])
})

test('a discard sends the amount the owner saw',async()=>{
  let sent;const ok=load(async(url,init)=>{sent=[url,init];return{ok:true,status:200,json:async()=>({bill:{amount:5}})}})
  await ok.discardBill(1,{transaction_ids:[7,8],amount:500},'Test entry')
  assert.equal(sent[0],'https://b/api/vendor/1/desk-payments/discard')
  assert.deepEqual(JSON.parse(sent[1].body),{transaction_ids:[7,8],expected_amount:500,reason:'Test entry'})
  const fail=(status,body)=>load(async()=>({ok:false,status,json:async()=>body})).loadDiscard(1,[7])
  await assert.rejects(fail(403,{error:'x'}),/Only the owner/)
  await assert.rejects(fail(404,null),/latest booking service/)
})

const squad=[{key:'1',position:1,name:'Aakash'},{key:'2',position:2,name:'Dev'},{key:'3',position:3,name:'Player 3'}]
const texts=(draft,total)=>plain(lib.squadLines(draft,total,squad).map(l=>l.text))

test('a squad shares the bill equally until someone\'s share is typed',()=>{
  assert.deepEqual(texts({},500),['167','167','166'])
  assert.deepEqual(texts({},100.5),['33.5','34','33'])
  assert.deepEqual(texts({squad:{amounts:{1:'250'}}},500),['250','125','125'])
  assert.deepEqual(texts({squad:{amounts:{1:'0'}}},500),['0','250','250'])
  for(const total of [1,0.5,2,99.99,518,1000.01]) assert.equal(lib.splitState({},total,undefined,squad).ok,true,String(total))
  assert.equal(lib.splitState({squad:{amounts:{1:'600'}}},500,undefined,squad).leftPaise,-10000)
  assert.equal(lib.splitState({squad:{amounts:{1:'x'}}},500,undefined,squad).ok,false)
})

test('each player is sent with their own way of paying',()=>{
  const state=lib.splitState({squad:{amounts:{1:'300','3':'0','2+':'50'},modes:{2:'upi','2+':'card'},second:['2']}},500,undefined,squad)
  assert.deepEqual(plain(state.parts),[{mode:'cash',amount:300,player:1,name:'Aakash'},{mode:'upi',amount:150,player:2,name:'Dev'},{mode:'card',amount:50,player:2,name:'Dev'}])
  // By method, or one player: as before.
  assert.deepEqual(plain(lib.splitState({cash:'500',squad:{byMethod:true}},500,undefined,squad).parts),[{mode:'cash',amount:500}])
  assert.deepEqual(plain(lib.splitState({cash:'500'},500,undefined,squad.slice(0,1)).parts),[{mode:'cash',amount:500}])
  // Several bookings paid together keep the payer's name.
  assert.deepEqual(plain(lib.takeParts(state.parts,350)).rest,[{mode:'upi',amount:100,player:2,name:'Dev'},{mode:'card',amount:50,player:2,name:'Dev'}])
})

test('credit is noticed for a player who pays by credit',()=>{
  assert.equal(lib.draftUsesCredit({squad:{modes:{2:'monthly_credit'}}},squad),true)
  assert.equal(lib.draftUsesCredit({squad:{modes:{2:'monthly_credit'},amounts:{2:'0'}}},squad),false)
  assert.equal(lib.draftUsesCredit({monthly_credit:'5',squad:{byMethod:true}},squad),true)
  assert.equal(lib.draftUsesCredit({},squad),false)
})

test('players are numbered the way the server saves them',()=>{
  const players=lib.squadPlayers(' Aakash ',[{id:'a',name:''},{id:'b',name:'Riya'}])
  assert.deepEqual(plain(players),[{key:'main',position:1,name:'Aakash'},{key:'a',position:3,name:'Player 3'},{key:'b',position:2,name:'Riya'}])
})

test('saved shares open again for editing',()=>{
  const paid=[{player:1,mode:'cash',amount:300},{player:2,mode:'upi',amount:150},{player:2,mode:'card',amount:50}]
  const draft={squad:lib.savedShares(paid,squad,500)}
  assert.deepEqual(plain(lib.splitState(draft,500,undefined,squad).parts.map(p=>[p.player,p.mode,p.amount])),[[1,'cash',300],[2,'upi',150],[2,'card',50]])
  assert.equal(lib.savedShares(paid,squad,480),null)
  assert.equal(lib.savedShares([],squad,500),null)
  assert.equal(lib.savedShares([{player:9,mode:'cash',amount:500}],squad,500),null)
})

test('the discarded list searches on the server and explains an old service',async()=>{
  let url;const ok=load(async u=>{url=u;return{ok:true,status:200,json:async()=>({items:[],total:0})}})
  await ok.loadDiscarded(1,2,'#12 a');assert.equal(url,'https://b/api/vendor/1/desk-payments/discarded?page=2&q=%2312+a')
  await assert.rejects(load(async()=>({ok:false,status:404,json:async()=>null})).loadDiscarded(1,1,''),/latest booking service/)
  await assert.rejects(load(async()=>({ok:false,status:403,json:async()=>({error:'Only the owner'})})).loadDiscarded(1,1,''),/Only the owner/)
  const [row]=lib.discardedCharges({customer:'A',booking_id:3,charges:[{id:1,type:'direct',amount:5,mode:'cash',use_case:'cash',status:'completed',source:'dashboard',part:true}]})
  assert.deepEqual([row.bookingId,row.amount,row.modeOfPayment,row.splitOf],[3,5,'cash',1])
})

test('adding a discarded entry back passes on why it was refused',async()=>{
  let seen;await load(async(u,o)=>{seen=[u,o.method];return{ok:true,status:200,json:async()=>({success:true})}}).restoreDiscarded(1,7)
  assert.deepEqual(seen,['https://b/api/vendor/1/desk-payments/discarded/7/restore','POST'])
  await assert.rejects(load(async()=>({ok:false,status:404,json:async()=>null})).restoreDiscarded(1,7),/latest booking service/)
  await assert.rejects(load(async()=>({ok:false,status:409,json:async()=>({error:'has a newer payment'})})).restoreDiscarded(1,7),/newer payment/)
})

test('a split starts from what each player owes, food included',()=>{
  const own=[231,231,231,231,130].map((value,i)=>({key:String(i+1),position:i+1,name:`P${i+1}`,own:value}))
  const texts=(draft,total,players=own)=>plain(lib.squadLines(draft,total,players).map(l=>l.text))
  assert.deepEqual(texts({},1054),['231','231','231','231','130'])
  // Extra time on top is for everyone; a discount takes the same part off everyone.
  assert.deepEqual(texts({},1104),['241','241','241','241','140'])
  assert.deepEqual(texts({},527),['116','116','115','115','65'])
  // Someone pays for a friend: the rest still adds up.
  assert.deepEqual(texts({squad:{amounts:{1:'361'}}},1054),['361','195','195','194','109'])
  assert.deepEqual(texts({squad:{equally:true}},1054),['211','211','211','211','210'])
  for(const total of [1054,1104.55,527,0]) assert.equal(lib.splitState({},total,undefined,own).leftPaise,0,total)
  // An older server sends no amounts: equal, as before.
  assert.deepEqual(texts({},100,own.slice(0,2).map(({own:_,...p})=>p)),['50','50'])
})

test('an unpaid desk bill can be collected once nobody is playing on it',()=>{
  const row={id:9,bookingId:1517,amount:210,bookingType:'direct',settlementStatus:'pending',modeOfPayment:'pay_at_cafe',paymentUseCase:'pay_at_cafe'}
  assert.equal(lib.collectTarget([row]),1517)
  assert.equal(lib.collectTarget([{...row,playStart:'2027-01-03T01:38',playEnd:null}]),null)
  for(const change of [{settlementStatus:'completed'},{modeOfPayment:'monthly_credit'},{paymentUseCase:'payment_gateway'},{source:'cafe_wallet'},{bookingId:null},{amount:0}])
    assert.equal(lib.collectTarget([{...row,...change}]),null,JSON.stringify(change))
})

test('what is due leaves out paid lines, and stops when credit would be settled with it',()=>{
  const line={booking_type:'direct',settlement_status:'pending',mode_of_payment:'cash',payment_use_case:'pay_at_cafe',line_total:210}
  const paid={...line,settlement_status:'completed',line_total:50},food={...line,booking_type:'additional_meals',line_total:40.5}
  assert.deepEqual(plain(lib.unpaidBill(1517,[line,paid,food])),{bookingId:1517,due:250.5,types:['direct','additional_meals']})
  assert.throws(()=>lib.unpaidBill(1,[line,{...line,mode_of_payment:'monthly_credit'}]),/on credit/)
  assert.equal(lib.unpaidBill(1,[food,{...line,mode_of_payment:'monthly_credit'}]).due,40.5)
})

test('collecting always sends the amounts, so a bill that changed is refused',async()=>{
  const sent=[],api=load(async(url,init)=>{sent.push([url,JSON.parse(init.body)]);return{ok:sent.length===1,json:async()=>sent.length===1?{success:true}:{success:false,message:'The bill changed'}}})
  const bill={bookingId:1517,due:210,types:['direct']}
  await api.collectBill(bill,[{mode:'upi',amount:200}],10)
  assert.deepEqual(plain(sent[0]),['https://b/api/booking/1517/settle-pending',{mode_of_payment:'upi',payments:[{mode:'upi',amount:200}],waive_off_amount:10,booking_types:['direct']}])
  await assert.rejects(api.collectBill(bill,[{mode:'cash',amount:210}],0),/The bill changed/)
})
