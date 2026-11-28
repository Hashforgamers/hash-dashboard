const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const source=fs.readFileSync(path.join(__dirname,'../lib/extend-booking.ts'),'utf8')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Date,Math,Number,String,JSON})
const m=mod.exports
const err=(status,details,message='')=>({status,details,message})

test('url and body: only what the player pays, server derives the rest',()=>{
  assert.equal(m.extendUrl('https://b','12',7),'https://b/api/vendor/12/bookings/7/extend')
  assert.equal(JSON.stringify(m.extendBody({minutes:30.2,paymentType:'cash',deskProfile:'pc_hour',deskRevision:3,pricingGame:'',waiveOffAmount:0,selectedMeals:[]})),
    JSON.stringify({minutes:30,paymentType:'cash',deskProfile:'pc_hour',deskRevision:3}))
  assert.equal(JSON.stringify(m.extendBody({minutes:15,paymentType:'upi',deskRevision:2})),JSON.stringify({minutes:15,paymentType:'upi'}))
})

test('later booking on the same station: names the station, time and max',()=>{
  const e=err(409,{code:'station_booked',next_booking_at:'2026-11-28T21:15:00+05:30',max_minutes:15,message:'PC 2 is booked'})
  assert.equal(m.extendErrorText(e,'PC 02'),'PC 02 is booked by another player from 9:15 PM — max +15m')
  const none=err(409,{code:'station_booked',next_booking_at:'2026-11-28T21:00:00+05:30',max_minutes:0})
  assert.equal(m.extendErrorText(none,'PC 02'),"PC 02 is booked by another player from 9:00 PM — it can't be extended")
})

test('old backend: 404 without a code falls back with the update note',()=>{
  assert.equal(m.extendEndpointMissing(err(404,'<html>Not Found</html>')),true)
  assert.equal(m.extendEndpointMissing(err(404,{code:'not_found'})),false)
  assert.equal(m.extendErrorText(err(404,{}),'PC 02'),m.EXTEND_SERVER_OUTDATED)
  assert.equal(m.extendErrorText(err(404,{code:'not_found'}),'PC 02'),'This booking was not found. Refresh the floor and try again.')
})

test('generic server texts become clear desk text',()=>{
  assert.equal(m.extendErrorText(err(400,{message:'The selected consoles are unavailable or incompatible. Refresh and choose available consoles.'}),'PC 02'),
    'PC 02 is not free for that time. Refresh and try a shorter extension.')
  assert.equal(m.extendErrorText(err(400,{message:'This station is booked by another player from 9:15 PM.'}),'PC 02'),'PC 02 is booked by another player from 9:15 PM.')
  assert.equal(m.extendErrorText(err(409,{code:'not_extendable'}),'PC 02'),'This session has already ended. Start a new session instead.')
  assert.equal(m.extendErrorText(err(503,{}),'PC 02'),'') // uncertain: the sheet keeps its "may already be saved" note
})
