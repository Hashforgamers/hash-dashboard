const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/session-move.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports})
const m=mod.exports

test('only a PC someone is playing on can be moved from',()=>{
  const pc={type:'pc',bookingId:5,qrSessionId:null}
  assert.equal(m.canMoveSession(pc,true),true)
  assert.equal(m.canMoveSession({type:'pc',bookingId:null,qrSessionId:'q'},true),true)
  assert.equal(m.canMoveSession(pc,false),false)
  assert.equal(m.canMoveSession({...pc,type:'ps5'},true),false)
  assert.equal(m.canMoveSession({type:'pc',bookingId:null,qrSessionId:null},true),false)
  assert.equal(m.canMoveSession(undefined,true),false)
  assert.equal(m.sessionMoveUrl(1,7),'/1/session-moves/7')
})
test('PCs that can take the session come first, under their station names',()=>{
  const list=m.movePcs({console_id:7,items:[
    {console_id:1,console_name:'X',problem:'In use.'},{console_id:10,console_name:'PC10',problem:null},{console_id:2,console_name:'Y',problem:null}]},
    new Map([[1,'PC01'],[2,'PC02']]))
  assert.equal(list.map(p=>p.code).join(),'PC02,PC10,PC01')
  assert.equal(list[2].problem,'In use.')
})
