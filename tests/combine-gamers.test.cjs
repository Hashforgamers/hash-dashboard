const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path')
const load=(reply={status:200,body:{success:true,combine_id:4,combined:2}},sent=[],dropped=[])=>{
 const mod={exports:{}},stubs={'@/src/config/env':{BOOKING_URL:'https://booking'},'@/lib/credit-auth':{creditAuthHeaders:()=>({Authorization:'Bearer t'})}}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/combine-gamers.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
  {module:mod,exports:mod.exports,AbortSignal,localStorage:{removeItem:k=>dropped.push(k)},require:n=>stubs[n],
   fetch:async(url,o)=>{sent.push([url,JSON.parse(o.body)]);return {ok:reply.status<400,status:reply.status,json:async()=>reply.body}}})
 return mod.exports
}
const g=(id,name,contact,totalSlots=1)=>({id,name,contact,totalSlots,totalAmount:60*totalSlots})
const list=[g(7500,'Bhanu',null,2),g(7501,'Pankaj','9845654785'),g(7639,' bhanu ','nophone-12ab34cd56ef'),g(7641,'Bhanu','N/A'),g(9,'Bhanu','9811122233'),g(10,'Asha',null)]

test('suggests only same-name records with no phone, and keeps the busiest',()=>{
 const m=load(),groups=m.repeatedGamers(list)
 assert.deepEqual(Array.from(groups,x=>Array.from(x,r=>r.id)),[[7500,7639,7641]])
 assert.equal(m.suggestedKeep(groups[0]).id,7500)
 assert.equal(m.suggestedKeep([list[0],list[4]]).id,9)
})
test('a record with a phone must be the one kept',()=>{
 const m=load()
 assert.equal(m.combineProblem([list[0],list[2]],7500),null)
 assert.equal(m.combineProblem([list[0],list[4]],9),null)
 assert.match(m.combineProblem([list[0],list[4]],7500),/has a phone/)
 assert.match(m.combineProblem([list[1],list[4]],9),/own phone number/)
 assert.match(m.combineProblem([list[0]],7500),/at least two/)
 assert.match(m.combineProblem([list[0],list[2]],1),/which record/)
})
test('sends the choice, refreshes the saved list, and can undo',async()=>{
 const sent=[],dropped=[],m=load(undefined,sent,dropped)
 assert.equal((await m.combineGamers(1,7500,[7639,7641])).combine_id,4)
 await m.undoCombine(1,4)
 assert.deepEqual(sent,[['https://booking/api/vendor/1/gamers/combine',{keep_id:7500,combine_ids:[7639,7641]}],['https://booking/api/vendor/1/gamers/combine/4/undo',{}]])
 assert.ok(dropped.includes('gamerDataCache'))
})
test('server reasons reach staff, and an old server says so',async()=>{
 await assert.rejects(load({status:409,body:{success:false,error:'Bhanu (#7641) has a pass'}}).combineGamers(1,1,[2]),/has a pass/)
 await assert.rejects(load({status:404,body:null}).combineGamers(1,1,[2]),/not live yet/)
})
