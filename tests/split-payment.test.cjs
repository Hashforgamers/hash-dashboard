const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const load=(fetch)=>{
  const mod={exports:{}},source=fs.readFileSync(path.join(__dirname,'../lib/split-payment.ts'),'utf8')
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const stubs={'@/src/config/env':{BOOKING_URL:'https://b'},'@/lib/credit-auth':{creditAuthHeaders:()=>({})}}
  vm.runInNewContext(js,{module:mod,exports:mod.exports,require:n=>stubs[n],fetch,console})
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

test('server messages reach staff in plain words',async()=>{
  const answer=(status,body)=>load(async()=>({ok:status<400,status,json:async()=>body})).loadDeskPayment(1,[7])
  assert.equal((await answer(200,{payment:{total:5}})).total,5)
  await assert.rejects(answer(404,null),/latest booking service/)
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
