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
test('a refresh is answered only by a report made after asking',()=>{
 const asked=Date.parse('2026-12-12T10:00:00Z')
 assert.equal(k.reportArrived('2026-12-12T10:00:05Z',asked),true)
 assert.equal(k.reportArrived('2026-12-12T10:00:05',asked),true)
 assert.equal(k.reportArrived('2026-12-12T09:50:00Z',asked),false)
 assert.equal(k.reportArrived(null,asked),false)
 assert.equal(k.seconds(2100),'2.1 s');assert.equal(k.seconds(null),'–')
})
test('power defaults to never sleep and a missing section is not an unsaved change',()=>{
 const old=clone(k.DEFAULT_KIOSK_SETTINGS);delete old.power
 const filled=k.withDefaults(old)
 assert.deepEqual(filled.power,{sleep_when_idle:false,idle_sleep_minutes:30})
 assert.deepEqual(k.settingsPatch(filled,clone(filled)),{})
 const draft=clone(filled);draft.power.sleep_when_idle=true
 assert.deepEqual(k.settingsPatch(filled,draft),{power:{sleep_when_idle:true}})
 assert.deepEqual(k.withDefaults({...old,power:{sleep_when_idle:true,idle_sleep_minutes:45}}).power,{sleep_when_idle:true,idle_sleep_minutes:45})
})
test('staff test defaults to 15 minutes and a missing section is not an unsaved change',()=>{
 const old=clone(k.DEFAULT_KIOSK_SETTINGS);delete old.staff_test
 const filled=k.withDefaults(old)
 assert.deepEqual(filled.staff_test,{minutes:15})
 const draft=clone(filled);draft.staff_test.minutes=30
 assert.deepEqual(k.settingsPatch(filled,draft),{staff_test:{minutes:30}})
 assert.deepEqual(k.withDefaults({...old,staff_test:{minutes:45}}).staff_test,{minutes:45})
})
test('launcher paths: who found it, which kiosks are too old, and what the server would refuse',()=>{
 const pc=(name,summary,linked=true)=>({console_id:1,console_name:name,linked,app_version:'1',reported_at:'x',summary})
 const pcs=[pc('PC1',{launchers:[{key:'epic',installed:false}],problems:[]}),pc('PC2',{launchers:[{key:'epic',installed:true}],problems:[],launcher_paths:true}),pc('PC3',null),pc('PC4',{launchers:[{key:'epic',installed:false}],problems:[]},false)]
 assert.deepEqual(k.launcherFinds(pcs,'epic'),{found:['PC2'],missing:['PC1']})
 assert.deepEqual(k.pcsWithoutLauncherPaths(pcs),['PC1','PC3'])
 const exe='EpicGamesLauncher.exe'
 for(const good of ['','  ','%LOCALAPPDATA%\\Epic Games\\Launcher\\EpicGamesLauncher.exe','"d:/Epic/epicgameslauncher.EXE"'])assert.equal(k.launcherPathError(good,exe),null,good)
 for(const bad of [exe,'\\\\nas\\x\\'+exe,'C:\\a\\..\\'+exe,'%TEMP%\\'+exe,'C:\\Windows\\cmd.exe','C:\\'+'a'.repeat(260)+'\\'+exe])assert.ok(k.launcherPathError(bad,exe),bad)
 assert.ok(k.launcherPathError('C:\\a\\run.bat'));assert.equal(k.launcherPathError('C:\\a\\any.exe'),null)
 const catalog=[{key:'epic',label:'Epic Games',exe}],base=k.DEFAULT_KIOSK_SETTINGS.launchers
 assert.equal(k.launcherDraftError(base,catalog),null)
 assert.match(k.launcherDraftError({...base,paths:{epic:'C:\\x.exe'}},catalog),/^Epic Games: /)
 assert.match(k.launcherDraftError({...base,custom:[{name:'Itch',path:''}]},catalog),/Itch/)
 assert.equal(k.launcherDraftError({...base,custom:[{name:'Itch',path:'C:\\itch\\itch.exe'}]},catalog),null)
})
test('an older server without launcher paths leaves no unsaved change',()=>{
 const filled=k.withDefaults(clone(k.DEFAULT_KIOSK_SETTINGS))
 assert.equal(filled.launchers.paths,undefined);assert.deepEqual(k.settingsPatch(filled,clone(filled)),{})
})
