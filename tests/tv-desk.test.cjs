const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
function load(file,extra={}){
 const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8'),mod={exports:{}}
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText,
  {module:mod,exports:mod.exports,require:n=>n.startsWith('@/')?{DASHBOARD_URL:'https://api.invalid'}:require(n),Math,Error,AbortSignal,JSON,...extra})
 return mod.exports
}
const desk=load('lib/tv-desk.ts'),clone=v=>JSON.parse(JSON.stringify(v))
const station={stationId:1,stationNumber:1,stationName:'PS5 Bay'}

test('an order moves one step at a time and billed food cannot be cancelled',()=>{
 assert.deepEqual(['NEW','ACCEPTED','PREPARING','READY','DELIVERED','CANCELLED'].map(status=>desk.nextStep({status})?.status??null),['ACCEPTED','PREPARING','READY','DELIVERED',null,null])
 assert.equal(desk.canCancel({status:'NEW',billing:'NOT_BILLED'}),true)
 assert.equal(desk.canCancel({status:'ACCEPTED',billing:'COLLECT_AT_DESK'}),true)
 for(const billing of ['BILLED','CHECK_BILL','BILLING'])assert.equal(desk.canCancel({status:'ACCEPTED',billing}),false)
 assert.equal(desk.canCancel({status:'DELIVERED',billing:'COLLECT_AT_DESK'}),false)
 assert.equal(desk.billingText({billing:'CHECK_BILL',bookingId:7}).tone,'warn')
})
test('corner messages say who needs what',()=>{
 assert.deepEqual(clone(desk.deskNotice('help_request.created',{request:{type:'CONTROLLER',note:null,station}})),{title:'PS5 Bay: Controller problem',detail:'Asked from the TV',urgent:true})
 assert.equal(desk.deskNotice('order.created',{order:{total:100,items:[{qty:2,name:'Cola'}],station}}).detail,'2 × Cola')
 assert.equal(desk.deskNotice('tv.alert.created',{alert:{title:'TV could not switch input',detail:null,station}}).urgent,false)
 assert.equal(desk.deskNotice('order.updated',{order:{station}}),null);assert.equal(desk.deskNotice('order.created',null),null)
})
test('the phone basket never sends a price and stays within stock',()=>{
 const phone=load('lib/tv-phone.ts')
 const menu={categories:[{name:'Snacks',items:[{itemId:1,price:40.1,maxQty:3},{itemId:2,price:50,maxQty:0},{itemId:3,price:10,maxQty:20}]}]}
 assert.deepEqual(clone(phone.basket(menu,{1:3,2:1,3:0})),{items:[{itemId:1,qty:3}],count:3,total:120.3})
 assert.deepEqual(clone(phone.basket(null,{1:1})),{items:[],count:0,total:0})
})
test('phone errors are plain words, with or without a server answer',async()=>{
 const answer=(status,body)=>load('lib/tv-phone.ts',{fetch:async()=>({ok:status<400,status,json:async()=>body})})
 await assert.rejects(answer(410,{code:'qr_expired'}).phoneCall('menu'),e=>e.code==='qr_expired'&&/Scan the new one/.test(e.message))
 await assert.rejects(answer(500,null).phoneCall('menu'),/ask at the desk/)
 await assert.rejects(load('lib/tv-phone.ts',{fetch:async()=>{throw new TypeError('x')}}).phoneCall('menu'),/No connection/)
 let sent;const ok=load('lib/tv-phone.ts',{fetch:async(u,o)=>{sent=[u,o];return{ok:true,json:async()=>({id:1})}}})
 await ok.phoneCall('orders',{token:'t'})
 assert.equal(sent[0],'https://api.invalid/api/public/orders');assert.equal(sent[1].method,'POST');assert.equal(sent[1].headers.Authorization,undefined)
})
test('plugging a controller in is announced; unplugging comes as an alert',()=>{
 const p={station:{stationName:'PS5 Bay'},name:'DualSense',connected:true}
 assert.equal(desk.deskNotice('tv.controller.changed',p).title,'PS5 Bay: DualSense connected')
 assert.equal(desk.deskNotice('tv.controller.changed',{...p,connected:false}),null)
})
