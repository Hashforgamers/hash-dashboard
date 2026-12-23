const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path')
const load=(file,stubs={})=>{
 const mod={exports:{}}
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
  {module:mod,exports:mod.exports,Math,Number,String,JSON,require:n=>n in stubs?stubs[n]:n.startsWith('@/')||n.startsWith('./')?{}:require(n)})
 return mod.exports
}
const members=load('lib/memberships.ts',{react:{useEffect(){},useState(v){return [v,()=>{}]}}})
const validation=load('lib/validation.ts')
const selling=load('lib/memberships.ts',{react:{},'@/lib/validation':validation})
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

test('Member IDs are read however staff type them, and phones or names are not mistaken for one',()=>{
 for(const typed of ['HM-3F9A2C','hm3f9a2c',' hm-3f9a2c '])assert.equal(members.memberCode(typed),'HM-3F9A2C')
 for(const typed of ['9822011223','Hema','HM-12','3F9A2C',''])assert.equal(members.memberCode(typed),null)
})

test('A membership needs a sensible birth date; a pass does not need one',()=>{
 const now=new Date(2026,11,22)
 assert.match(members.dobError('',true,now),/needed for a membership/)
 assert.equal(members.dobError('',false,now),null)
 assert.equal(members.dobError('2001-05-09',true,now),null)
 for(const bad of ['2030-01-01','1890-01-01','2025-01-01','09/05/2001'])assert.equal(members.dobError(bad,false,now),'Check the date of birth')
})

test('Birthday offer is part of the plan summary only when the cafe set one',()=>{
 const plan={pc_discount_percent:10,console_discount_percent:10,food_discount_percent:10,free_offpeak_minutes:0}
 assert.equal(members.planSummary({...plan,birthday_discount_percent:20}),'10% off gaming · 10% off food · 20% off gaming in birthday month')
 assert.equal(members.planSummary({...plan,birthday_discount_percent:0}),'10% off gaming · 10% off food')
 assert.equal(members.birthdayText({day:9,month:5}),'9 May')
})

test('A membership bought with the session is billed in full, on its own line',()=>{
 const sale={label:'Pro membership · 30 days',amount:499}
 const bill=deskBill({device:'PC',minutes:60,gaming:100,memberDiscount:55,memberLabel:'Pro member',membershipSale:sale})
 assert.deepEqual(JSON.parse(JSON.stringify(bill.lines.map(l=>[l.key,l.amount]))),[['gaming',100],['member',-55],['membership',499]])
 assert.equal(bill.total,544)
 assert.equal(deskBill({device:'PC',minutes:60,gaming:100,staffDiscount:150,membershipSale:sale}).total,499) // a session discount never eats into it
})

test('Only cash, UPI and card can pay for a membership with the session',()=>{
 assert.deepEqual(['Cash','UPI','Card'].map(selling.salePaymentMode),['cash','upi','card'])
 for(const other of ['UPI QR','Pass','pay_at_cafe','Monthly Credit','cafe_wallet'])assert.equal(selling.salePaymentMode(other),null)
})

test('Selling inside a booking asks only for what is not on file',()=>{
 const now=new Date(2026,11,23),ok={phone:'9811122233',dob:'2001-05-09',email:'',known:null}
 assert.equal(selling.saleProblem(ok,now),null)
 assert.match(selling.saleProblem({...ok,phone:''},now),/mobile/)
 assert.match(selling.saleProblem({...ok,dob:''},now),/Date of birth is needed/)
 assert.match(selling.saleProblem({...ok,email:'x@'},now),/email/)
 assert.equal(selling.saleProblem({phone:'',dob:'',email:'',known:{has_phone:true,has_dob:true}},now),null)
})

test('An upgrade says what comes off and why',()=>{
 const u={from_plan:'Basic',days_left:20,credit:133,plan_price:499}
 assert.equal(selling.upgradeText(u),'₹499 − ₹133 for 20 unused Basic days')
 assert.equal(selling.upgradeText({...u,days_left:1,credit:7}),'₹499 − ₹7 for 1 unused Basic day')
})
