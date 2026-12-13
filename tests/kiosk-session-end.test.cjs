const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const source=fs.readFileSync(path.join(__dirname,'../lib/kiosk-session-end.ts'),'utf8')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Number,Math})
const m=mod.exports

test('due is whole paise and never negative',()=>{
  assert.equal(m.duePaise({payment_due:4000}),4000);assert.equal(m.duePaise({payment_due:null}),0)
  assert.equal(m.duePaise({payment_due:-5}),0);assert.equal(m.duePaise(null),0)
})

test('collect straight away only the amount staff saw',()=>{
  assert.equal(m.afterEnd(4000,4000,'cash'),'settle')
  assert.equal(m.afterEnd(4000,4500,'cafe_upi'),'confirm') // overtime grew while ending
  assert.equal(m.afterEnd(4000,0,'cash'),'done') // wallet covered it
  assert.equal(m.afterEnd(4000,4000,null),'done') // end now, collect later
})

test('settle key is stable per session, method and amount',()=>{
  assert.equal(m.settleKey('s1','cash',4000),m.settleKey('s1','cash',4000))
  assert.notEqual(m.settleKey('s1','cash',4000),m.settleKey('s1','cafe_upi',4000))
  assert.equal(m.sessionKindLabel('owner_credit'),'Owner-approved credit');assert.equal(m.sessionKindLabel('wallet'),'Cafe wallet')
})

test('floor and schedule popovers open the kiosk end dialog for PC-started sessions',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
  for (const f of ['app/components/station-map/station-map-view.tsx','app/components/dashboard/schedule-map.tsx']) {
    const src=read(f);assert.match(src,/KioskSessionEndDialog/);assert.match(src,/qrSessionId/)
  }
  const dialog=read('app/components/kiosk-session-end.tsx')
  assert.match(dialog,/sessions\/\$\{target\.sessionId\}\/end/);assert.match(dialog,/sessions\/\$\{target\.sessionId\}\/settle/)
})

test('End dialog shows the amount once and short Cash / UPI buttons (no overflow)',()=>{
  const dialog=fs.readFileSync(path.join(__dirname,'../app/components/kiosk-session-end.tsx'),'utf8')
  assert.doesNotMatch(dialog,/collect \{rupees\(due\)\} \{KIOSK_METHOD_LABEL/)
  assert.match(dialog,/grid-cols-1 gap-2 min-\[360px\]:grid-cols-2/)
  // Waiving PC-metered extra time is the owner's call and needs a reason.
  assert.match(dialog,/role === "owner" && snap\?\.billing === "metered_extension"/)
  assert.match(dialog,/method === "waiver" \? \{ reason: reason\.trim\(\) \}/)
})
