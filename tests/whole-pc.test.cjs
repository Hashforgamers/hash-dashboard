const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(read('lib/whole-pc.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module:mod,exports:mod.exports})
const m=mod.exports
const o={items:[{console_id:1,state:'locking'},{console_id:1,state:'waiting'},{console_id:3,state:'locking'}],
 pcs:[{console_id:1,console_name:'PC 1',problem:null},{console_id:2,console_name:'PC 2',problem:'This PC is offline.'}]}

test('the question is only asked for gaming PCs, and never without an answer from the server',()=>{
 assert.equal(m.asksPcAccess(o,[1]),true)
 assert.equal(m.asksPcAccess(o,[9]),false)
 assert.equal(m.asksPcAccess(null,[1]),false)
})
test('a new hand-over wins over one still locking',()=>{
 assert.equal(m.wholePcOn(o,1).state,'waiting')
 assert.equal(m.wholePcOn(o,3).state,'locking')
 assert.equal(m.wholePcOn(o,2),null)
})
test('labels say what the PC is doing',()=>{
 assert.equal(m.wholePcLabel(null),null)
 assert.equal(m.wholePcLabel({state:'open',note:null}),'Whole PC')
 assert.equal(m.wholePcLabel({state:'open',note:'x'}),'Whole PC: not unlocked')
 assert.equal(m.wholePcLabel({state:'locking'}),'Locking back to the kiosk')
})
test('problems name the selected PC only',()=>{
 assert.deepEqual([...m.wholePcProblems(o,[1])],[])
 assert.deepEqual([...m.wholePcProblems(o,[1,2])],['PC 2: This PC is offline.'])
})
test('both start dialogs begin on the kiosk and hand over only after the start call worked',()=>{
 for(const [f,start] of [['app/components/upcoming-booking.tsx','setStartCard(false);\n        if (pcAccess === "whole"'],['app/components/dashboard/booking-actions.tsx','toast.success("Session started")\n      if (access === "whole"']]){
  const s=read(f);assert.ok(s.includes('useState<PcAccess>("kiosk")'),f);assert.ok(s.includes(start),f)
 }
})
