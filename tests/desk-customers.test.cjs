const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path')
const load=(reply,sent=[])=>{
 const mod={exports:{}},stubs={'@/src/config/env':{BOOKING_URL:'https://booking'},'@/lib/credit-auth':{creditAuthHeaders:()=>({Authorization:'Bearer t'})}}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/desk-customers.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
  {module:mod,exports:mod.exports,URLSearchParams,require:n=>stubs[n],fetch:async url=>{sent.push(new URL(url));return {ok:reply.status<400,status:reply.status,json:async()=>reply.body}}})
 return mod.exports.searchDeskCustomers
}
test('searches name and phone together among this cafe’s gamers',async()=>{
 const sent=[],search=load({status:200,body:[{id:5,name:'Vihan Rao',phone:'9820011223'},{id:6,name:'Kid',phone:'nophone-ab12'}]},sent)
 const rows=await search(7,' vihan ')
 assert.equal(sent[0].pathname,'/api/vendor/7/users')
 assert.deepEqual(Object.fromEntries(sent[0].searchParams),{q:'vihan',field:'all',limit:'8',booked_only:'true'})
 assert.equal(JSON.stringify(rows),JSON.stringify([{id:5,name:'Vihan Rao',phone:'9820011223'},{id:6,name:'Kid',phone:null}]))
})
test('spaces in a phone number are ignored and one letter does not search',async()=>{
 const sent=[],search=load({status:200,body:[]},sent)
 await search(7,'98200 11223'); await search(7,'v')
 assert.equal(sent.length,1); assert.equal(sent[0].searchParams.get('q'),'9820011223')
})
test('a server failure is reported, not shown as no match',async()=>{
 await assert.rejects(load({status:500,body:{error:'x'}})(7,'vihan'),/not working/)
})
