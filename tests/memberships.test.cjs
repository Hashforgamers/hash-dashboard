const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path')
const load=(file,stubs={})=>{
 const mod={exports:{}}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
  {module:mod,exports:mod.exports,Math,Number,String,JSON,require:n=>n in stubs?stubs[n]:n.startsWith('@/')||n.startsWith('./')?{}:require(n)})
 return mod.exports
}
const members=load('lib/memberships.ts',{react:{useEffect(){},useState(v){return [v,()=>{}]}}})
const rates=load('app/components/desk-rate-card.tsx')
const {deskBill}=load('lib/desk-bill.ts')

test('Plan summary reads the way a cashier says it',()=>{
 assert.equal(members.planSummary({pc_discount_percent:5,console_discount_percent:5,food_discount_percent:5,free_offpeak_minutes:0}),'5% off gaming · 5% off food')
 assert.equal(members.planSummary({pc_discount_percent:10,console_discount_percent:0,food_discount_percent:10,free_offpeak_minutes:30}),'10% off PC · 10% off food · 30 min free off-peak PC')
 assert.equal(members.planSummary({pc_discount_percent:10,console_discount_percent:10,food_discount_percent:10,free_offpeak_minutes:60}),'10% off gaming · 10% off food · 1 hr free off-peak PC')
 assert.equal(members.freeTime(90),'1 hr 30 min')
})

test('Member food discount is whole rupees, half up, like the booking service',()=>{
 assert.equal(members.percentOf(90,5),5)   // 4.5 -> 5
 assert.equal(members.percentOf(89,5),4)   // 4.45 -> 4
 assert.equal(members.percentOf(190,10),19)
})

test('Member discount is its own line on the desk bill',()=>{
 const bill=deskBill({device:'PC',minutes:120,gaming:200,addOns:120,memberDiscount:77,memberLabel:'Pro member · 30 min free · 10% off gaming · 10% off food'})
 assert.deepEqual(JSON.parse(JSON.stringify(bill.lines.map(l=>[l.key,l.amount]))),[['gaming',200],['addons',120],['member',-77]])
 assert.equal(bill.total,243)
})

// A per-player room card, linked to the room's console, prices every row of a "per player per hour" chart.
const room=(perPlayer,maxPlayers)=>({definition:{rules:[{min_minutes:1,max_minutes:null,min_players:1,max_players:maxPlayers,unit_minutes:60,per_player:true,amount:String(perPlayer)}]}})
test('Private room levels charged per player per hour, with a player cap',()=>{
 const level1=room(100,4),level3=room(140,6)
 assert.deepEqual([1,2,3,4].map(p=>rates.deskSubtotal(level1,60,p)),[100,200,300,400])
 assert.equal(rates.deskSubtotal(level1,60,5),null) // over the room's cap
 assert.deepEqual([5,6].map(p=>rates.deskSubtotal(level3,60,p)),[700,840])
 assert.equal(rates.deskSubtotal(level3,90,4),840) // 1.5 h for 4 players
})
