const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path')
const load=(file,stubs={},globals={})=>{
 const mod={exports:{}}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
  {module:mod,exports:mod.exports,AbortSignal,...globals,require:n=>stubs[n]??require(n)})
 return mod.exports
}
const validation=load('lib/validation.ts')
const desk=(reply,removed=[],sent=[])=>load('lib/desk-gamer.ts',{'@/lib/validation':validation,'@/src/config/env':{BOOKING_URL:'https://booking'},'@/lib/credit-auth':{creditAuthHeaders:()=>({})}},
 {localStorage:{removeItem:k=>removed.push(k)},fetch:async(url,init)=>{sent.push([url,JSON.parse(init.body)]);return {ok:reply.status<400,status:reply.status,json:async()=>reply.body}}})
const form={name:' Rohan ',phone:'98200 11223',email:''}

test('Name and mobile are needed, email is not',()=>{
 const {gamerProblems}=desk({})
 assert.deepEqual({...gamerProblems(form)},{name:null,phone:null,email:null})
 const bad=gamerProblems({name:'',phone:'123',email:'x'})
 assert.ok(bad.name&&bad.phone&&bad.email)
})
test('Saving calls the no-booking endpoint and refreshes the Gamers page',async()=>{
 const removed=[],sent=[]
 const text=await desk({status:201,body:{created:true,already_added:false,gamer:{id:1,name:'Rohan',phone:'9820011223'}}},removed,sent).addGamer(7,form)
 assert.equal(text,'Rohan is added to your gamers.')
 assert.deepEqual(sent,[['https://booking/api/vendor/7/gamers',{name:'Rohan',phone:'98200 11223'}]])
 assert.deepEqual(removed,['gamerDataCache','gamerStatsCache'])
})
test('Staff are told when the number is already known',()=>{
 const {savedMessage}=desk({}),gamer={id:1,name:'Asha Rao',phone:'9812345670'}
 assert.equal(savedMessage('Asha',{already_added:true,gamer}),'Asha Rao is already in your gamers.')
 assert.match(savedMessage('Asha',{created:false,gamer}),/already has a Hash account/)
 assert.equal(savedMessage('asha  rao',{created:false,gamer}),'Asha Rao is added to your gamers.')
})
test('Failures say what happened',async()=>{
 await assert.rejects(desk({status:404,body:null}).addGamer(7,form),/not live yet/)
 await assert.rejects(desk({status:400,body:{error:'Enter a valid 10-digit Indian mobile number.'}}).addGamer(7,form),/10-digit/)
 assert.equal(await desk({status:403,body:{demo:true,message:'Demo mode'}}).addGamer(7,form),'Demo: nothing is saved.')
})
