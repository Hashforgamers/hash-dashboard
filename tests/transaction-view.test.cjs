const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const load=(name,stubs={})=>{
  const mod={exports:{}},js=ts.transpileModule(fs.readFileSync(path.join(__dirname,`../lib/${name}.ts`),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  vm.runInNewContext(js,{module:mod,exports:mod.exports,require:n=>stubs[n]});return mod.exports
}
const rules=load('settlement-rules'),bills=load('transaction-bills',{'@/lib/settlement-rules':rules})
const lib=load('transaction-view',{'@/lib/settlement-rules':rules,'@/lib/transaction-bills':bills}),plain=v=>JSON.parse(JSON.stringify(v))
const row=(id,amount,more={})=>({id,bookingId:id,slotDate:'2027-01-02',slotTime:'12:13 AM',userId:id,userName:'Aakash',amount,appFeeAmount:0,bookingType:'direct',settlementStatus:'completed',modeOfPayment:'cash',paymentUseCase:'cash',...more})
const only=(over)=>({...lib.NO_FILTERS,...over})
const due={modeOfPayment:'pay_at_cafe',paymentUseCase:'pay_at_cafe',settlementStatus:'pending'}
const upi={modeOfPayment:'upi',paymentUseCase:'upi'},online={modeOfPayment:'online',paymentUseCase:'payment_gateway',settlementStatus:'done'}

test('completed and done both read Paid; money owed never does',()=>{
  for(const one of ['completed','done','Done'])assert.equal(lib.statusOf(one).label,'Paid')
  for(const one of ['pending','due','unpaid'])assert.equal(lib.statusOf(one).label,'Not paid')
  assert.equal(lib.statusOf('part paid').tone,'owed')
  assert.equal(lib.statusOf('refunded').label,'Refunded')
  assert.equal(lib.statusOf(null).label,'—')
})

test('filters offer what the rows hold, and each choice finds exactly its rows',()=>{
  const rows=[row(1,100),row(2,200,upi),row(3,300,online),row(4,50,{bookingType:'meals_only'}),row(5,80,due)]
  for(const kind of ['modeOfPayment','bookingType','settlementStatus'])for(const option of lib.filterChoices(rows,kind)){
    assert.equal(rows.filter(one=>lib.matchesFilters(one,only({[kind]:option.value}))).length,option.count,`${kind} ${option.label}`)
    assert.equal(lib.filterLabel(rows,kind,option.value),option.label)
  }
  assert.deepEqual(plain(lib.filterChoices(rows,'settlementStatus')),[{value:'paid',label:'Paid',count:4},{value:'owed',label:'Not paid',count:1}])
})

test('links saved with the old filter values still work',()=>{
  const match=(one,over)=>lib.matchesFilters(one,only(over))
  assert.ok(match(row(1,1),{modeOfPayment:'Cash',bookingType:'Direct',settlementStatus:'Done'}))
  assert.ok(match(row(1,1,due),{settlementStatus:'Pending'}))
  assert.ok(!match(row(1,1),{settlementStatus:'Pending'}))
  assert.ok(!match(row(1,1),{modeOfPayment:'PayPal'}))
})

test('headline figures: top-ups are not sales, owed is money per bill, same names stay two gamers',()=>{
  const rows=[row(1,100,{userId:7}),row(2,300,{...online,appFeeAmount:30,userId:8}),row(3,100,{...due,bookingId:9,userId:9}),row(4,50,{...due,bookingId:9,userId:9}),
    row('wallet-5',500,{bookingId:null,source:'cafe_wallet',bookingType:'wallet_topup',paymentUseCase:'cafe_wallet',userId:7})]
  assert.deepEqual(plain(lib.transactionTotals(rows,r=>r.amount)),{gross:550,appFee:30,net:520,cash:100,cashShare:18,owed:150,owedBills:1,gamers:3})
  assert.deepEqual(plain(lib.transactionTotals([],r=>r.amount)),{gross:0,appFee:0,net:0,cash:0,cashShare:null,owed:0,owedBills:0,gamers:0})
})

test('days and ranges read as words, and a backwards range says why',()=>{
  const today='2027-01-02'
  assert.equal(lib.dayTitle('2027-01-02',today),'Today, Sat 2 Jan')
  assert.equal(lib.dayTitle('2027-01-01',today),'Yesterday, Fri 1 Jan')
  assert.equal(lib.dayTitle('2026-12-30',today),'Wed 30 Dec 2026')
  assert.equal(lib.rangeLabel('2027-01-01',today,today),'This month')
  assert.equal(lib.rangeLabel('2026-12-01','2026-12-31',today),'Last month')
  assert.equal(lib.rangeLabel('2026-12-30','2027-01-01',today),'30 Dec 2026 – 1 Jan')
  assert.match(lib.rangeProblem('2027-01-02','2027-01-01'),/after/)
  assert.match(lib.rangeProblem('','2027-01-01'),/both/)
  assert.equal(lib.rangeProblem('2027-01-01','2027-01-01'),'')
})
