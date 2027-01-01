const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const loadLib=(name,stubs={})=>{
  const source=fs.readFileSync(path.join(__dirname,`../lib/${name}.ts`),'utf8')
  const mod={exports:{}}
  vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
    {module:mod,exports:mod.exports,require:spec=>stubs[spec]||loadLib(spec.replace(/^(\.|@\/lib)\//,'')),Date,Math,Number,Map,Set,Array,String,JSON,Object,Intl,Error,fetch:(...a)=>stubs.fetch(...a)})
  return mod.exports
}
const stubs={'@/src/config/env':{BOOKING_URL:'https://booking'},'@/lib/credit-auth':{creditAuthHeaders:()=>({})}}
const lib=loadLib('staff-family',stubs)
const asha={staffId:2,staffName:'Asha',staffRole:'staff',memberName:'Ravi',relation:'Brother'}
const owner={staffId:1,staffName:'Bharat',staffRole:'owner',memberName:'Meera',relation:'Daughter'}
const row=(amount,settlementStatus,paymentUseCase,staffFamily)=>({amount,settlementStatus,paymentUseCase,modeOfPayment:paymentUseCase,staffFamily})

test('charges are grouped by the employee who pays: paid, on their credit, not collected, refunded',()=>{
  const groups=lib.familyTotals([
    row(100,'completed','upi',asha),row(200,'pending','monthly_credit',asha),row(50,'pending','pay_at_cafe',asha),
    row(500,'completed','cash',owner),row(80,'refunded','cash',owner),row(999,'completed','cash',undefined)])
  assert.deepEqual([...groups].map(g=>[g.staffName,g.total,g.paid,g.credit,g.due,g.refunded,g.rows.length]),
    [['Bharat',500,500,0,0,80,2],['Asha',350,100,200,50,0,3]])
})

test('a booking tag names the player, the payer and the payer\'s credit account; unreadable is null',async()=>{
  const reply=(ok,body)=>loadLib('staff-family',{...stubs,fetch:async()=>({ok,json:async()=>body})})
  const tag=await reply(true,{success:true,family:{staff_id:2,staff_name:'Asha',member_id:9,member_name:'Ravi',relation:'Brother',credit_user_id:7,user_id:8}}).bookingFamily(1,5)
  assert.deepEqual({...tag},{memberId:9,userId:8,name:'Ravi',relation:'Brother',staffId:2,staffName:'Asha',creditUserId:7})
  assert.equal(await reply(true,{success:true,family:null}).bookingFamily(1,5),null)
  assert.equal(await reply(false,{}).bookingFamily(1,5),null)
})

test('the Excel report says who pays for whom, and money formulas still point at the right columns',async()=>{
  const ExcelJS=require('exceljs')
  const {buildSettlementWorkbook}=loadLib('settlement-report')
  const base={id:1,bookingId:5,userName:'Ravi',amount:100,modeOfPayment:'Cash',paymentUseCase:'cash',bookingType:'booking',settlementStatus:'completed',slotDate:'2026-12-23',slotTime:'10:00'}
  const book=await buildSettlementWorkbook(ExcelJS,[{...base,staffFamily:asha,playStart:'2026-12-23T09:00',playEnd:'2026-12-23T10:30'},{...base,id:2,bookingId:6}],null,{cafeName:'C',from:'2026-12-23',to:'2026-12-23'})
  let sheet,header
  book.eachSheet(ws=>ws.eachRow((r,n)=>{if((r.values||[]).includes('Staff family')){sheet=ws;header=n}}))
  const labels=sheet.getRow(header).values,col=labels.indexOf('Staff family')
  assert.equal(sheet.getRow(header+1).getCell(col).value,'Asha pays for Ravi (Brother)')
  assert.equal(sheet.getRow(header+2).getCell(col).value||'','')
  assert.deepEqual([1,2].map(n=>['Time in','Time out'].map(l=>sheet.getRow(header+n).getCell(labels.indexOf(l)).value)),[['09:00 AM','10:30 AM'],['-','-']])
  const paid=labels.indexOf('Amount paid by gamer')
  assert.equal(sheet.getRow(header+1).getCell(paid).value,100)
  const letter=sheet.getColumn(paid).letter
  let used=false
  book.eachSheet(ws=>ws.eachRow(r=>r.eachCell(c=>{if(String(c.formula||'').includes(`$${letter}`)||String(c.formula||'').includes(`!${letter}`))used=true})))
  assert.ok(used)
})

test('End session sends every booking on the bill, and null puts it back on the gamer',async()=>{
  const sent=[]
  const api=loadLib('staff-family',{...stubs,fetch:async(url,init)=>{sent.push([url,init.method,JSON.parse(init.body)]);return {ok:true,json:async()=>({success:true})}}})
  await api.setBookingFamily(1,7,[7,8],3);await api.setBookingFamily(1,7,[7],null)
  assert.deepEqual(sent,[['https://booking/api/vendor/1/bookings/7/staff-family','PUT',{member_id:3,booking_ids:[7,8]}],
    ['https://booking/api/vendor/1/bookings/7/staff-family','PUT',{member_id:null,booking_ids:[7]}]])
})
