const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/end-session-bill.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Math,Number})
const m=mod.exports

test('a bill with paise shows every amount with 2 decimals, exactly what is charged',()=>{
  const fmt=m.billFormatter([100,166.04,0])
  assert.equal(fmt(100),'₹100.00');assert.equal(fmt(166.04),'₹166.04');assert.equal(fmt(166.04+0),'₹166.04')
  // the collect total equals the sum of the lines, paise for paise
  assert.equal(m.toPaise(166.04)+m.toPaise(0),16604)
  assert.equal(fmt(-10),'−₹10.00')
})
test('a whole-rupee bill stays whole; float noise never adds paise',()=>{
  const fmt=m.billFormatter([100,166,0.1+0.2-0.3])
  assert.equal(fmt(166),'₹166');assert.equal(fmt(1250),'₹1,250')
  assert.equal(m.toPaise(0.1+0.2),30)
})
test('session strip: booked vs extra',()=>{
  const s=m.sessionStrip(90,313)
  assert.equal(s.booked,90);assert.equal(s.extra,223);assert.equal(s.played,313)
  assert.equal(s.bookedPct+s.extraPct,100)
  const early=m.sessionStrip(60,40)
  assert.equal(early.extra,0);assert.equal(early.unused,20)
})
test('primary action: collect with exact amount, or End session when nothing is due',()=>{
  const fmt=m.billFormatter([166.04])
  assert.equal(m.collectLabel(166.04,'cash',fmt),'Collect ₹166.04 & end')
  assert.equal(m.collectLabel(166.04,'credit',fmt),'Add ₹166.04 to credit & end')
  assert.equal(m.collectLabel(166.04,'upi_qr',fmt),'Show QR for ₹166.04')
  assert.equal(m.collectLabel(0.001,'cash',fmt),'End session')
})

test('unreported PC play is charged by default and can be switched off',()=>{
  const offline={extra_paise:16604}
  assert.equal(m.chargeUnmetered(offline,false),true)            // default when the note appears
  assert.equal(m.kioskDueWithUnmetered(1000,offline,m.chargeUnmetered(offline,false)),17604)
  assert.equal(m.chargeUnmetered(offline,true),false)            // staff switched it off
  assert.equal(m.kioskDueWithUnmetered(1000,offline,false),1000)
  // no note (kiosk kept reporting): nothing extra, and the end call sends no flag
  assert.equal(m.chargeUnmetered(null,false),false)
  assert.equal(m.kioskDueWithUnmetered(1000,null,true),1000)
})

test('3h+ overtime: Now is a valid choice and Collect sends the confirmation',()=>{
  const fmt=m.billFormatter([1275]),duration=x=>`${Math.floor(x/60)}h ${x%60}m`
  const base={needsEndTime:true,extraMinutes:510,amount:1275,fmt,duration}
  const now=m.longOvertimeState({...base,endKey:'now',playedUntil:''})
  assert.equal(now.blocker,'');assert.equal(now.confirmFull,true)
  assert.equal(now.note,'Long overtime: 8h 30m extra · ₹1,275. Confirm the player played until now, or pick when they stopped.')
  const picked=m.longOvertimeState({...base,endKey:'-1h',playedUntil:'2026-11-28T01:00'})
  assert.equal(picked.confirmFull,false);assert.equal(picked.blocker,'')
  const other=m.longOvertimeState({...base,endKey:'other',playedUntil:''})
  assert.equal(other.blocker,'Pick when play ended, or choose Now.');assert.equal(other.confirmFull,false)
  assert.equal(m.longOvertimeState({...base,needsEndTime:false,endKey:'now',playedUntil:''}).confirmFull,false)
})

test('round off is offered only for a few charged extra minutes, within the cafe limit',()=>{
  assert.equal(m.canRoundOff(10,5*60,9),true)
  assert.equal(m.canRoundOff(5,5*60+29,9),true)  // the bill shows 5 min
  assert.equal(m.canRoundOff(5,5*60+30,9),false) // the bill shows 6 min
  assert.equal(m.canRoundOff(10,11*60,20),false)
  for(const off of [0,null,undefined]) assert.equal(m.canRoundOff(off,60,9),false)
  assert.equal(m.canRoundOff(10,300,0),false);assert.equal(m.canRoundOff(10,0,9),false)
})
