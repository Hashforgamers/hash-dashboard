const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ts=require('typescript')
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')
const module_={exports:{}}
vm.runInNewContext(ts.transpile(read('lib/online-stations.ts'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}),{module:module_,exports:module_.exports})
const {onlineChoices,onlineSummary,stationNote}=module_.exports
const pcs=(total,online_limit=null,broken=0)=>({game_id:1,name:'PC',online_limit,stations:Array.from({length:total},(_,i)=>({console_id:i+1,name:`PC ${i+1}`,out_of_service:i<broken}))})
const labels=game=>Array.from(onlineChoices(game),c=>c.label)

test('The choices run from all to none',()=>{
 assert.deepEqual(labels(pcs(3)),['All 3','2 of 3','1 of 3','None'])
 assert.deepEqual(labels(pcs(1)),['All 1','None'])
 for(const game of [pcs(3,2),pcs(3,0),pcs(2,4),pcs(1,1)]) assert.ok(Array.from(onlineChoices(game)).some(c=>c.value===String(game.online_limit)))
})
test('The line says what gamers can book',()=>{
 assert.equal(onlineSummary(pcs(10)),'10 of 10 open on the app and website')
 assert.equal(onlineSummary(pcs(10,8,1)),'8 of 10 open on the app and website, 1 out of service')
 assert.equal(onlineSummary(pcs(10,8,4)),'6 of 10 open on the app and website, 4 out of service')
 assert.equal(onlineSummary(pcs(10,0)),'Hidden from the app and website')
})
test('Bookings left on a broken station are pointed out',()=>{
 assert.equal(stationNote('PC 4',false,0),'')
 assert.equal(stationNote('PC 4',true,1),'PC 4 is out of service. The session running on it continues. 1 upcoming booking is on it. Move it to another station.')
 assert.match(stationNote('PC 4',false,2),/2 upcoming bookings are on it\. Move them/)
})
