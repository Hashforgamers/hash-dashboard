const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path')
const load=f=>{const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,f),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:m,exports:m.exports,Number,Math,Array,Set,Map,String});return m.exports}
const b=load('../lib/rate-card-builder.ts'),setup=load('../lib/pricing-setup.ts')
const desk={exports:{}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../app/components/desk-rate-card.tsx'),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:desk,exports:desk.exports,require:n=>n.startsWith('@/')||n.startsWith('./')||n==='lucide-react'?{}:require(n)})
const price=(rules,minutes,players=1)=>desk.exports.deskSubtotal({definition:{rules}},minutes,players)
const plain=x=>JSON.parse(JSON.stringify(x))
test('every style builds valid, non-overlapping rules that price every session',()=>{
  for(const {key} of b.BUILDER_STYLES){
    const [off1,off2]=b.SUGGESTED_OFF[key]
    const rules=b.buildRules({style:key,hourly:100,off1,off2})
    assert.ok(rules.length>0,key)
    assert.deepEqual(plain(setup.overlappingRules(rules)),[],key)
    for(const m of [15,30,60,61,90,120,121,180,181,300]) for(const p of [1,2,3,5,8]) assert.notEqual(price(rules,m,p),null,`${key} ${m}m ${p}p`)
  }
})
test('longer sessions and bigger groups get the chosen discounts',()=>{
  const longer=b.buildRules({style:'longer_cheaper',hourly:100,off1:10,off2:20})
  assert.equal(price(longer,60),100);assert.equal(price(longer,120),180);assert.equal(price(longer,180),240)
  const pk=b.buildRules({style:'packages',hourly:100,off1:10,off2:15})
  assert.equal(price(pk,30),100);assert.equal(price(pk,120),180);assert.equal(price(pk,180),255)
  const grp=b.buildRules({style:'group_cheaper',hourly:80,off1:10,off2:20})
  assert.equal(price(grp,60,2),160);assert.equal(price(grp,60,4),280);assert.equal(price(grp,60,5),325)
})
test('prices are friendly and no hourly price means no rules yet',()=>{
  assert.equal(b.friendlyPrice(112.4),110);assert.equal(b.friendlyPrice(43.4),43);assert.equal(b.friendlyPrice(-1),0)
  assert.deepEqual(plain(b.buildRules({style:'hourly',hourly:0,off1:0,off2:0})),[])
})
test('editing a built card reopens it in the simple builder; hand-made rules stay custom',()=>{
  for(const s of [{style:'hourly',hourly:120,off1:0,off2:0},{style:'longer_cheaper',hourly:100,off1:10,off2:20},{style:'packages',hourly:100,off1:10,off2:15},{style:'group_cheaper',hourly:80,off1:10,off2:20},{style:'per_player',hourly:60,off1:0,off2:0}])
    assert.deepEqual(plain(b.detectBuilder(b.buildRules(s))),s)
  assert.equal(b.detectBuilder(setup.ruleTemplate('packages').map(r=>({...r,amount:'70'}))),null)
})
test('suggested names',()=>{
  assert.equal(b.suggestedCardName({screen:55,game:'',style:'hourly',device:'PC'}),'55″ TV')
  assert.equal(b.suggestedCardName({screen:null,game:'GTA 6',style:'hourly',device:'PC'}),'GTA 6')
  assert.equal(b.suggestedCardName({screen:null,game:'',style:'hourly',device:'PC'}),'PC standard')
})
test('bestCardsForStation: same TV size first, then any-TV cards that cover most stations; skips wrong TV, game rates, off cards',()=>{
  const card=(profile,{size=null,ids=[],variant='',active=true,archived=false,game=7}={})=>({game_id:game,profile,is_active:active,archived,definition:{console_ids:ids,screen_size_inches:size,game_variant:variant}})
  const cards=[card('any_small',{ids:[1]}),card('tv65',{size:65,ids:[1,2]}),card('tv55',{size:55,ids:[3]}),card('any_big',{ids:[1,3,4]}),card('gta',{variant:'GTA 6'}),card('off',{active:false}),card('old',{archived:true}),card('other',{game:8}),card('has',{ids:[9]})]
  const pick=o=>b.bestCardsForStation(cards,{gameId:7,stationId:9,...o}).map(c=>c.profile)
  assert.deepEqual(pick({stationTv:55}),['tv55','any_big'])
  assert.deepEqual(pick({stationTv:55,limit:5}),['tv55','any_big','any_small'])
  assert.deepEqual(pick({stationTv:null}),['any_big','any_small'])
  assert.deepEqual(pick({stationTv:65,includeGameRates:true,limit:9}),['tv65','any_big','any_small','gta'])
  assert.deepEqual(pick({stationTv:42,limit:0}),[])
})
