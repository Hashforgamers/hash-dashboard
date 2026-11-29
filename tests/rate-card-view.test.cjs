const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const load=f=>{const mod={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,f),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Number,Math,Array,Set});return mod.exports}
const m=load('../lib/rate-card-view.ts'),c=load('../lib/controller-charge.ts')
const rule=(o)=>({min_minutes:1,max_minutes:null,min_players:1,max_players:1,amount:'0',unit_minutes:60,per_player:false,...o})

test('rule lines read as duration range and price',()=>{
  assert.equal(m.durationRange(rule({min_minutes:1,max_minutes:30})),'Up to 30 min')
  assert.equal(m.durationRange(rule({min_minutes:31,max_minutes:60})),'31 min – 1h')
  assert.equal(m.durationRange(rule({min_minutes:121})),'2h 1m and more')
  assert.equal(m.rulePrice(rule({amount:'125'})),'₹125 per hour')
  assert.equal(m.rulePrice(rule({amount:'70',unit_minutes:0})),'₹70 flat')
  assert.equal(m.rulePrice(rule({amount:'40',unit_minutes:30,per_player:true})),'₹40 per 30 min · each player')
  assert.equal(m.playersLabel(rule({min_players:2,max_players:4})),'2–4 players')
})
test('comparison table: rows are session lengths, columns are the live cards',()=>{
  const cards=[{profile:'a',definition:{name:'55',rules:[]},archived:false},{profile:'b',definition:{name:'65',rules:[]},archived:false},{profile:'x',definition:{name:'old',rules:[]},archived:true}]
  const price=(card,min)=>card.profile==='a'?min*2:min===30?null:min*3
  const t=m.comparisonTable(cards,price)
  assert.equal(t.columns.map(c=>c.profile).join(),'a,b')
  assert.equal(t.rows.map(r=>r.label).join(),'30 min,1h,1h 30m,2h,3h')
  assert.equal(JSON.stringify(t.rows[0].cells),JSON.stringify([60,null]))
  assert.equal(JSON.stringify(t.rows[3].cells),JSON.stringify([240,360]))
})
test('controller charge: per session default, per hour in 30-minute blocks, tiers kept',()=>{
  assert.equal(c.controllerCharge({base:80,tiers:[],quantity:2,mode:'per_session',minutes:120}),160)
  assert.equal(c.controllerCharge({base:80,tiers:[],quantity:2,mode:'per_hour',minutes:120}),320)
  assert.equal(c.controllerCharge({base:80,tiers:[],quantity:1,mode:'per_hour',minutes:30}),40)
  assert.equal(c.controllerCharge({base:80,tiers:[],quantity:1,mode:'per_hour',minutes:100}),160)
  assert.equal(c.controllerCharge({base:80,tiers:[{quantity:2,total_price:140}],quantity:3,mode:'per_hour',minutes:60}),220)
  assert.equal(c.controllerLineLabel(2,'per_hour',120,x=>`${x/60}h`),'Extra controllers × 2 · 2h')
  assert.equal(c.controllerLineLabel(2,'per_session',120,x=>`${x/60}h`),'Extra controllers × 2')
})
test('PlayStation pricing is found under the service key or by game id',()=>{
  const pricing={playstation:{available_game_id:8,configured:true,base_price:80},xbox:{available_game_id:9,configured:true}}
  assert.equal(c.controllerPricingEntry(pricing,null,'ps5').base_price,80)        // the bug: looked up "ps5"
  assert.equal(c.controllerPricingEntry(pricing,8,null).available_game_id,8)
  assert.equal(c.controllerPricingEntry(pricing,9,'ps5').available_game_id,9)     // game id wins
  assert.equal(c.controllerPricingEntry(pricing,null,'pc'),undefined)
})
