const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript')
function load(){
 const source=fs.readFileSync(require('node:path').join(__dirname,'../lib/kiosk-settings.ts'),'utf8')
 const mod={exports:{}};vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module:mod,exports:mod.exports,require})
 return mod.exports
}
// vm objects come from another realm: compare plain JSON copies.
const raw=load(),clone=v=>JSON.parse(JSON.stringify(v))
const k=new Proxy(raw,{get:(t,n)=>typeof t[n]==='function'?(...a)=>{const r=t[n](...a);return r&&typeof r==='object'?clone(r):r}:t[n]})
test('patch carries only changed fields, never the read-only alert minutes',()=>{
 const saved=clone({...k.DEFAULT_KIOSK_SETTINGS,session_end:{mode:'auto_end',hold_minutes:10,alert_minutes_before:5}})
 const draft=clone(saved);draft.screensaver.enabled=true;draft.launchers.allowed=['steam','battlenet']
 assert.deepEqual(k.settingsPatch(saved,draft),{screensaver:{enabled:true},launchers:{allowed:['steam','battlenet']}})
 assert.deepEqual(k.settingsPatch(saved,clone(saved)),{})
 draft.session_end.mode='staff_decision'
 assert.deepEqual(k.settingsPatch(saved,draft).session_end,{mode:'staff_decision'})
})
test('image links are split on whitespace',()=>{
 assert.deepEqual(k.parseImageUrls(' https://a/1.png\nhttps://a/2.png  \n\n'),['https://a/1.png','https://a/2.png'])
})
test('PC health line',()=>{
 const pc=o=>({console_id:1,console_name:'PC 1',linked:true,app_version:'1.3.0',reported_at:'2026-12-10T10:00:00Z',summary:{launchers:[],problems:[],settings_version:2},...o})
 assert.equal(k.pcHealthLine(pc({linked:false}),2).tone,'bad')
 assert.equal(k.pcHealthLine(pc({reported_at:null,summary:null}),2).tone,'warn')
 assert.equal(k.pcHealthLine(pc({summary:{launchers:[],problems:[{message:'Steam is not installed'}],settings_version:2}}),2).text,'Steam is not installed')
 assert.equal(k.pcHealthLine(pc({summary:{launchers:[],problems:[],settings_version:1}}),2).text,'Settings not applied yet')
 assert.deepEqual(k.pcHealthLine(pc(),2),{tone:'ok',text:'Healthy'})
})
test('only open end decisions alert, with stable keys',()=>{
 const item=o=>({runtime_id:'r1',revision:4,state:'active',ended_at:null,console_id:1,reserved_until:'2026-12-10T10:00:00Z',gamer_name:'Rahul',console_name:'PC 1',end_decision:{status:'awaiting_staff',ends_at:'2026-12-10T10:00:00Z'},...o})
 assert.equal(k.needsDecision(item()),true)
 assert.equal(k.needsDecision(item({end_decision:{status:'hold'}})),true)
 assert.equal(k.needsDecision(item({end_decision:{status:'extended'}})),false)
 assert.equal(k.needsDecision(item({end_decision:null})),false)
 assert.equal(k.needsDecision(item({ended_at:'2026-12-10T10:01:00Z'})),false)
 assert.equal(k.actionKey('staff-extend',item(),15),'end-decision-staff-extend-r1-4-15')
 assert.notEqual(k.decisionKey(item()),k.decisionKey(item({end_decision:{status:'hold',ends_at:'2026-12-10T10:00:00Z'}})))
})
test('change count and health counts',()=>{
 assert.equal(k.changeCount({screensaver:{enabled:true,idle_minutes:3},games:{cache_enabled:false}}),3)
 assert.equal(k.changeCount({}),0)
 const pc=o=>({console_id:1,console_name:'PC 1',linked:true,app_version:'1',reported_at:'x',summary:{launchers:[],problems:[],settings_version:1},...o})
 assert.deepEqual(k.healthCounts([pc(),pc({linked:false}),pc({reported_at:null,summary:null})],1),{ok:1,warn:1,bad:1,attention:2})
 assert.equal(k.launcherMonogram('steam').text,'S')
})
test('report view in plain words',()=>{
 const v=k.reportView({app_version:'1.2.22',kiosk_state:'idle',settings_version:3,games:{cached_count:14,last_launch_ms:2100},
  launchers:[{key:'steam',installed:true,running:true},{key:'epic',installed:false}],network:{socket_connected:true},
  problems:[{severity:'warn',message:'Epic Games is allowed but not installed'},{code:'x',severity:'error'}]},4)
 assert.equal(v.overview[0].value,'Waiting for a gamer')
 assert.equal(v.overview[2].value,'Old (v3 of v4)')
 assert.equal(v.games[0].value,'14');assert.equal(v.games[2].value,'2.1 s')
 assert.deepEqual(v.launchers.map(l=>l.label),['Steam','Epic Games'])
 assert.deepEqual(v.problems,[{severity:'warn',text:'Epic Games is allowed but not installed'},{severity:'bad',text:'x'}])
 assert.equal(k.reportView(null,1).launchers.length,0)
 assert.equal(k.reportAnswered({request_id:'a'},'a'),true);assert.equal(k.reportAnswered(undefined,'a'),false)
})
