const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const read=(f)=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(read('lib/kiosk-unlink.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Number})
const m=mod.exports

test('unlink sends the staff login: the backend refuses it without one',()=>{
  const source=read('app/components/console-actions.tsx')
  const call=source.slice(source.indexOf('/pcs/unlink'),source.indexOf('/pcs/unlink')+200)
  assert.match(call,/headers: creditAuthHeaders\(\)/)
})
test('closed: 0 is not a success, and shows the reason',()=>{
  assert.equal(m.unlinkResult({closed:1}).ok,true)
  const busy=m.unlinkResult({closed:0,message:'A session is running on this device. End it first, then unlink.'})
  assert.equal(busy.ok,false);assert.match(busy.message,/session is running/)
  assert.equal(m.unlinkResult({closed:0}).ok,false);assert.equal(m.unlinkResult(null).ok,false)
})
test('errors say what to do',()=>{
  assert.match(m.unlinkErrorText(401),/Sign in again/);assert.match(m.unlinkErrorText(403),/role/)
  assert.match(m.unlinkErrorText(500),/try again/)
})
