const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const load=(name,stubs={})=>{
  const mod={exports:{}},js=ts.transpileModule(fs.readFileSync(path.join(__dirname,`../lib/${name}.ts`),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  vm.runInNewContext(js,{module:mod,exports:mod.exports,require:n=>stubs[n]});return mod.exports
}
const lib=load('transaction-bills',{'@/lib/settlement-rules':load('settlement-rules')}),plain=v=>JSON.parse(JSON.stringify(v))
const row=(id,amount,more={})=>({id,bookingId:1431,slotDate:'2026-12-24',slotTime:'12:13 AM',userId:5,userName:'Aakash',amount,bookingType:'direct',settlementStatus:'completed',modeOfPayment:'cash',paymentUseCase:'cash',staffName:'Asha',...more})
const total=r=>r.amount

test('the four rows of one booking read as one bill',()=>{
  const charges=[row(1,58,{bookingType:'extra'}),row(2,280),row(3,280),row(4,-100,{bookingType:'settlement_waive_off'})]
  const [bill,...rest]=lib.groupBills(charges,total)
  assert.equal(rest.length,0)
  assert.equal(bill.summary.totalWithTax,518);assert.equal(bill.summary.amount,518)
  assert.equal(bill.summary.label,'Play time + Extra time, with discount')
  assert.equal(bill.summary.modeOfPayment,'Cash');assert.equal(bill.summary.settlementStatus,'completed');assert.equal(bill.summary.staffName,'Asha')
  assert.deepEqual(plain(lib.billLines(charges,total)),[{label:'Play time',count:2,amount:560},{label:'Extra time',count:1,amount:58},{label:'Discount',count:1,amount:-100}])
  assert.deepEqual(plain(lib.billPayments(charges,total)),[{label:'Cash',amount:518,due:false}])
})

test('a split payment is one line that names both ways, and counts the charge once',()=>{
  const charges=[row(7,200,{modeOfPayment:'upi',paymentUseCase:'upi'}),row(8,300,{splitOf:7})]
  const [bill]=lib.groupBills(charges,total)
  assert.equal(bill.summary.modeOfPayment,'UPI + Cash')
  assert.equal(lib.billLines(charges,total)[0].count,1)
  assert.deepEqual(plain(lib.billPayments(charges,total)).map(p=>p.amount),[200,300])
})

test('money still owed is never shown as settled',()=>{
  const pending=row(2,100,{modeOfPayment:'monthly_credit',paymentUseCase:'monthly_credit',settlementStatus:'pending'})
  assert.equal(lib.groupBills([row(1,200),pending],total)[0].summary.settlementStatus,'part paid')
  assert.equal(lib.groupBills([pending,{...pending,id:3}],total)[0].summary.settlementStatus,'pending')
  assert.equal(lib.billPayments([row(1,200),pending],total).find(p=>p.due).amount,100)
})

test('separate bookings, days, walk-in sales and wallet entries stay separate',()=>{
  const sale={bookingId:null,bookingType:'meals_only'}
  const bills=lib.groupBills([row(1,10),row(2,10,{bookingId:9}),row(3,10,{slotDate:'2026-12-23'}),row(4,10,sale),row(5,10,sale),row(6,10,{...sale,splitOf:5}),
    row('wallet-1',10,{bookingId:null,source:'cafe_wallet',label:'PC extra time'})],total)
  assert.equal(bills.length,6)
  assert.equal(bills.reduce((s,b)=>s+b.summary.amount,0),70)
})

test('time in and time out show the play, and name another day',()=>{
  const night={playStart:'2026-12-23T23:10',playEnd:'2026-12-24T00:10'}
  assert.deepEqual(plain(lib.playTimes(row(1,100,night))),{timeIn:'11:10 PM, 23 Dec',timeOut:'12:10 AM'})
  assert.deepEqual(plain(lib.playTimes(row(1,100,{playStart:'2026-12-24T13:05',playEnd:null}))),{timeIn:'01:05 PM',timeOut:'Playing now'})
  assert.deepEqual(plain(lib.playTimes(row(1,20))),{timeIn:'-',timeOut:'-'})
  const [bill]=lib.groupBills([row(1,100,night),row(2,50,{playStart:'2026-12-24T00:10',playEnd:'2026-12-24T01:00'}),row(3,-10)],total)
  assert.deepEqual([bill.summary.playStart,bill.summary.playEnd],['2026-12-23T23:10','2026-12-24T01:00'])
})

test('the page shows one span with its length, and a date only for play on another day',()=>{
  const span=(playStart,playEnd)=>plain(lib.playSpan(row(1,100,{playStart,playEnd})))
  assert.deepEqual(span('2026-12-23T23:23','2026-12-24T00:53'),{start:'11:23 PM',end:'12:53 AM',length:'1h 30m',day:''})
  assert.deepEqual(span('2026-12-22T09:05','2026-12-22T10:05'),{start:'9:05 AM',end:'10:05 AM',length:'1h',day:'22 Dec'})
  assert.deepEqual(span('2026-12-24T13:05',null),{start:'1:05 PM',end:null,length:'',day:''})
  assert.equal(lib.playSpan(row(1,20)),null)
})

test('a session and the booking that extended it are one entry, still edited one by one',()=>{
  const first=(id,amount,more={})=>row(id,amount,{bookingId:1491,visitId:1491,shiftStaff:'Arun',...more})
  const charges=[row(1,284.67,{bookingId:1493,visitId:1491,modeOfPayment:'upi',paymentUseCase:'upi',shiftStaff:'Yashh'}),first(2,300),first(3,20,{bookingType:'additional_meals'})]
  const [bill,...rest]=lib.groupBills(charges,total)
  assert.equal(rest.length,0);assert.equal(bill.summary.totalWithTax,604.67)
  assert.equal(lib.bookingLabel(charges),'#1491, #1493');assert.equal(bill.summary.bookingId,1491)
  assert.equal(bill.summary.label,'Play time + Food');assert.equal(bill.summary.modeOfPayment,'UPI + Cash');assert.equal(bill.summary.shiftStaff,'Yashh and Arun')
  assert.deepEqual(plain(lib.visitParts(charges).map(part=>part.map(r=>r.id))),[[2,3],[1]])
})

test('extra time collected at the desk joins the visit it was for',()=>{
  const extra=row('wallet-5',125,{bookingId:null,source:'cafe_wallet',label:'Extra time collected',visitId:1492})
  const charges=[extra,row(1,170,{bookingId:1492,visitId:1492})]
  assert.equal(lib.groupBills(charges,total).length,1)
  assert.deepEqual(plain(lib.visitParts(charges).map(part=>part[0].id)),[1,'wallet-5'])
  assert.equal(lib.groupBills([{...extra,visitId:undefined},charges[1]],total).length,2)
})

test('extra time says what each player paid',()=>{
  const charges=[row(1,280),row(2,140,{bookingType:'extra'})]
  assert.equal(lib.extraTimeEach(charges,total,2),70)
  assert.equal(lib.extraTimeEach(charges,total,1),0);assert.equal(lib.extraTimeEach([row(1,280)],total,2),0)
})

test('a food-only sale shows its price, the discount and GST, and still adds up',()=>{
  const sale=(id,more)=>row(id,0,{bookingId:null,bookingType:'meals_only',label:'Food & drinks only · 4× Bisleri 200ml',...more})
  const paid=r=>r.totalWithTax
  const lines=rows=>plain(lib.totalLines(rows,paid)).map(l=>[l.label,l.amount])
  const food='Food & drinks only · 4× Bisleri 200ml'
  const free=[sale(1,{originalAmount:40,waiveOffAmount:40,totalWithTax:0})]
  assert.deepEqual(lines(free),[[food,40],['Discount',-40]]);assert.equal(lib.foodDiscount(free),40)
  assert.deepEqual(lines([sale(1,{originalAmount:200,waiveOffAmount:100,totalWithTax:105})]),[[food,200],['Discount',-100],['GST',5]])
  // Paid by cash and UPI: each part carries its share of the discount.
  assert.deepEqual(lines([sale(1,{originalAmount:120,waiveOffAmount:20,totalWithTax:100}),sale(2,{splitOf:1,originalAmount:60,waiveOffAmount:10,totalWithTax:50})]),[[food,180],['Discount',-30]])
  assert.deepEqual(lines([sale(1,{originalAmount:20,waiveOffAmount:0,totalWithTax:20})]),[[food,20]])
  // A booking's discount is a charge of its own, so it is not counted twice.
  assert.equal(lib.foodDiscount([row(1,90,{originalAmount:100,waiveOffAmount:10})]),0)
})

test('a visit lists each station once with every game played on it',()=>{
  const pc={id:4,name:'PC 4',games:['Valorant'],picked_game:null},ps={id:9,name:'PS5 Lounge',games:[],picked_game:'FC 26'}
  const rows=[row(1,100,{stations:[pc]}),row(2,-10),row(3,50,{stations:[{...pc,games:['GTA V','Valorant']},ps]})]
  assert.deepEqual(plain(lib.visitStations(rows)),[{...pc,games:['Valorant','GTA V']},ps])
  assert.deepEqual(plain(lib.visitStations([row(1,40)])),[])
})
