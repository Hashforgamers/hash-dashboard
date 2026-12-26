const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/pricing-setup.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Number,Math,Array,Set,Map,Date,String,JSON})
const m=mod.exports
const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b))

test('backend validation reasons are shown, not just "Validation failed"',()=>{
  assert.equal(m.apiErrorText({message:'Validation failed',errors:['A','B']},'x'),'A; B')
  assert.equal(m.apiErrorText({message:'Overlapping offer: Happy hours'},'x'),'Overlapping offer: Happy hours')
  assert.equal(m.apiErrorText({error:'Boom'},'x'),'Boom')
  assert.equal(m.apiErrorText(null,'fallback'),'fallback')
})
test('offer status: off, later, live, ended',()=>{
  const o={is_active:true,start_date:'2026-12-07',start_time:'10:00',end_date:'2026-12-08',end_time:'10:00'}
  assert.equal(m.offerStatus(o,new Date('2026-12-07T09:00:00')),'scheduled')
  assert.equal(m.offerStatus(o,new Date('2026-12-07T12:00:00')),'live')
  assert.equal(m.offerStatus(o,new Date('2026-12-08T10:00:00')),'ended')
  assert.equal(m.offerStatus({...o,is_active:false},new Date('2026-12-07T12:00:00')),'off')
})
test('offer presets always end after they start',()=>{
  for(const day of ['2026-12-07T15:10:00','2026-12-12T11:40:00','2026-12-13T22:00:00']){
    for(const kind of ['today','week','weekend','month']){
      const w=m.offerPreset(kind,new Date(day))
      assert.ok(new Date(`${w.end_date}T${w.end_time}`)>new Date(`${w.start_date}T${w.start_time}`),`${kind} from ${day}`)
    }
  }
  const wk=m.offerPreset('weekend',new Date('2026-12-09T15:00:00'))
  assert.equal(wk.start_date,'2026-12-12');assert.equal(wk.end_date,'2026-12-13')
})
test('offer problems read in plain words',()=>{
  const f={offer_name:'',available_game_id:'',offered_price:'',start_date:'2026-12-07',start_time:'10:00',end_date:'2026-12-07',end_time:'09:00'}
  const p=m.offerProblems(f,100)
  assert.equal(p.length,4)
  same(m.offerProblems({...f,offer_name:'H',available_game_id:'1',offered_price:'120',end_time:'12:00'},100),['Offer price must be ₹100 or less (the normal price).'])
  assert.equal(m.percentOff(100,80),20)
})
test('group discount rows cover every size and flag a smaller discount for a bigger group',()=>{
  const rows=m.squadRows(100,{2:0,3:10,4:5},5)
  same(rows.map(r=>r.players),[2,3,4,5])
  assert.equal(rows[1].perPlayer,90);assert.equal(rows[1].total,270);assert.equal(rows[3].discount,0)
  assert.equal(m.squadProblem(rows).players,4)
  assert.equal(m.squadProblem(m.squadRows(100,{2:0,3:5,4:5,5:9},5)),null)
  assert.equal(m.discountForGroupTotal(100,4,300),25)
  assert.equal(m.discountForGroupTotal(100,4,50),87.5)
  assert.equal(m.discountForGroupTotal(100,4,10),90)
})
test('controller bundles and problems',()=>{
  assert.equal(m.bundleSaving(40,3,100),20)
  same(m.controllerProblems({base_price:40,tiers:[{quantity:2,total_price:70},{quantity:2,total_price:60}]}),['There are two bundles for 2 controllers.'])
  assert.equal(m.controllerProblems({base_price:-1,tiers:[{quantity:1,total_price:0}]}).length,2)
})
test('rate card rules: unit choice, overlaps and templates',()=>{
  assert.equal(m.ruleUnitChoice(0),'session');assert.equal(m.ruleUnitChoice(60),'60');assert.equal(m.ruleUnitChoice(45),'custom')
  const r=(o)=>({min_minutes:1,max_minutes:null,min_players:1,max_players:4,amount:'1',unit_minutes:60,per_player:false,...o})
  same(m.overlappingRules([r({max_minutes:60}),r({min_minutes:61}),r({min_minutes:30,max_minutes:90})]),[[1,3],[2,3]])
  same(m.overlappingRules(m.ruleTemplate('packages')),[])
  assert.equal(m.ruleTemplate('hourly')[0].max_players,1000)
})
test('consoles grouped by TV size and mismatches found',()=>{
  const rows=[{id:1,name:'a',screen_size_inches:55},{id:2,name:'b',screen_size_inches:null},{id:3,name:'c',screen_size_inches:65},{id:4,name:'d',screen_size_inches:55}]
  same(m.consolesBySize(rows).map(g=>[g.size,g.consoles.length]),[[65,1],[55,2],[null,1]])
  same(m.mismatchedConsoleIds(rows,[1,2,3],55),[2,3])
  same(m.mismatchedConsoleIds(rows,[1,2,3],null),[])
})
test('a standard card with one plain hourly price sets a matching app slot price',()=>{
  const ts2=require('typescript')
  const mod2={exports:{}}
  vm.runInNewContext(ts2.transpileModule(fs.readFileSync(path.join(__dirname,'../app/components/desk-rate-card.tsx'),'utf8'),{compilerOptions:{jsx:ts2.JsxEmit.ReactJSX,module:ts2.ModuleKind.CommonJS,target:ts2.ScriptTarget.ES2020}}).outputText,{module:mod2,exports:mod2.exports,require:n=>n.startsWith('@/')||n.startsWith('./')?{}:require(n)})
  const f=mod2.exports.appSlotPriceFor
  const r=(o)=>({min_minutes:1,max_minutes:null,min_players:1,max_players:1000,amount:'120',unit_minutes:60,per_player:false,...o})
  assert.equal(f({game_variant:'',rules:[r()]},30),60)
  assert.equal(f({game_variant:'',rules:[r()]},60),120)
  assert.equal(f({game_variant:'GTA 6',rules:[r()]},30),null)
  assert.equal(f({game_variant:'',rules:[r({per_player:true})]},30),null)
  assert.equal(f({game_variant:'',rules:[r({unit_minutes:0})]},30),null)
  assert.equal(f({game_variant:'',rules:[r(),r({min_minutes:61})]},30),null)
  assert.equal(f({game_variant:'',rules:[r()]},null),null)
})
test('app offer: price rounds down like the server, and drafts are checked',()=>{
  assert.equal(m.appOfferPrice(100,30),70)
  assert.equal(m.appOfferPrice(45,30),31)
  const now=new Date('2026-12-26T17:00:00')
  const o={name:'New Year',percent_off:'30',start_date:'2026-12-26',start_time:'17:00',end_date:'2026-12-31',end_time:'12:00'}
  same(m.appOfferProblems(o,now),[])
  assert.equal(m.appOfferProblems({...o,percent_off:'95'},now).length,1)
  assert.equal(m.appOfferProblems({...o,end_date:'2026-12-25'},now).length,1)
  assert.equal(m.appOfferProblems({...o,start_date:'2026-12-20',end_date:'2026-12-21'},now).length,1)
  assert.equal(m.appOfferProblems({...o,name:' ',end_time:''},now).length,2)
})
