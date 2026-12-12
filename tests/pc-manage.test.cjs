const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript')
function load(){
 const source=fs.readFileSync(require('node:path').join(__dirname,'../lib/pc-manage.ts'),'utf8')
 const mod={exports:{}};vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module:mod,exports:mod.exports,require,Date})
 return mod.exports
}
const raw=load(),clone=v=>JSON.parse(JSON.stringify(v))
const m=new Proxy(raw,{get:(t,n)=>typeof t[n]==='function'?(...a)=>{const r=t[n](...a);return r&&typeof r==='object'?clone(r):r}:t[n]})
const pc=o=>({console_id:1,console_name:'PC 1',linked:true,online:true,last_seen_at:null,busy:false,kiosk_state:'idle',app_version:'1.4.0',problems:[],
 inventory_at:null,summary:{games_count:3,updates_available:0,games_updating:0,disks:[{drive:'C:',free_bytes:200,total_bytes:1000}],hardware:{},network:{},windows:{},volume_percent:null,running:[]},
 supports:['restart_pc','show_message','screen_watch'],kiosk_update_needed:false,screen_at:null,open_commands:[],...o})

test('old and new links open the right tab',()=>{
 assert.deepEqual(m.resolveTab('games'),{tab:'games'})
 assert.deepEqual(m.resolveTab('screensaver'),{tab:'settings',section:'screensaver'})
 assert.deepEqual(m.resolveTab('settings','games'),{tab:'settings',section:'games'})
 assert.deepEqual(m.resolveTab('settings'),{tab:'settings'})
 assert.deepEqual(m.resolveTab('nonsense'),{tab:'pcs'})
 assert.deepEqual(m.resolveTab(null),{tab:'pcs'})
})
test('PC status reads like the floor',()=>{
 assert.equal(m.pcStatus(pc({linked:false})).label,'Kiosk not linked')
 assert.equal(m.pcStatus(pc({online:false})).tone,'off')
 assert.equal(m.pcStatus(pc({busy:true})).label,'In session')
 assert.equal(m.pcStatus(pc({summary:{...pc().summary,disks:[{drive:'D:',free_bytes:50,total_bytes:1000}]}})).label,'Disk D: almost full')
 assert.equal(m.pcStatus(pc({kiosk_update_needed:true})).label,'Kiosk app update needed')
 assert.equal(m.pcStatus(pc({summary:{...pc().summary,updates_available:2}})).label,'2 game updates')
 assert.deepEqual(m.pcStatus(pc()),{tone:'ok',label:'Idle'})
})
test('targets: busy PCs and unsupported PCs are called out before sending',()=>{
 const restart={key:'restart_pc',label:'Restart PC',group:'power',min_role:'manager',during_session:'refuse',allowed:true}
 const r=m.actionTargets(restart,[pc(),pc({console_id:2,busy:true}),pc({console_id:3,supports:[]}),pc({console_id:4,linked:false})])
 assert.deepEqual(r.ok.map(p=>p.console_id),[1]);assert.deepEqual(r.busy.map(p=>p.console_id),[2])
 assert.deepEqual(r.unavailable.map(u=>u.reason),['Needs the latest kiosk app','Kiosk not linked'])
 const wake={...restart,key:'wake_pc',during_session:'allow'}
 assert.deepEqual(m.actionTargets(wake,[pc(),pc({console_id:2,online:false})]).ok.map(p=>p.console_id),[2])
 const msg={...restart,key:'show_message',during_session:'allow'}
 assert.deepEqual(m.actionTargets(msg,[pc({busy:true})]).ok.map(p=>p.console_id),[1])
})
test('roles, bytes, filters and descriptions',()=>{
 assert.equal(m.roleAtLeast('manager','manager'),true);assert.equal(m.roleAtLeast('staff','manager'),false);assert.equal(m.roleAtLeast(undefined,'staff'),false)
 assert.equal(m.formatBytes(1536),'1.5 KB');assert.equal(m.formatBytes(50*2**30),'50.0 GB');assert.equal(m.formatBytes(null),'–')
 const g=o=>({store:'steam',game_id:'730',name:'Counter-Strike 2',image_url:null,pcs:[],installed_count:1,update_count:0,versions:[],mixed_versions:false,missing_on:[],jobs:[],...o})
 const list=[g(),g({game_id:'x',name:'Fortnite',store:'epic',update_count:1}),g({game_id:'y',name:'Valorant',store:'riot',missing_on:[{console_id:2}]})]
 assert.deepEqual(m.gameFilter(list,'','updates','all').map(x=>x.name),['Fortnite'])
 assert.deepEqual(m.gameFilter(list,'','partial','all').map(x=>x.name),['Valorant'])
 assert.deepEqual(m.gameFilter(list,'counter','all','all').map(x=>x.name),['Counter-Strike 2'])
 assert.deepEqual(m.gameFilter(list,'','all','epic').map(x=>x.name),['Fortnite'])
 assert.deepEqual(m.pcsNeedingUpdate(g({pcs:[{console_id:1,update_state:'up_to_date'},{console_id:2,update_state:'update_available'}]})),[2])
 assert.equal(m.describeCommand({action:'copy_game_lan',label:'Copy game',params:{name:'Fortnite',source_console_name:'PC 3'}}),'Copy Fortnite from PC 3')
 assert.equal(m.describeCommand({action:'cleanup_disk',label:'Clean up disk',params:{targets:['temp_files','recycle_bin']}}),'Clean up disk: Temporary files, Recycle bin')
 assert.equal(m.describeCommand({action:'update_game',label:'Update game',params:{store:'steam',game_id:'730'}}),'Update game: Steam 730')
})
test('counts and watchable PCs',()=>{
 const items=[pc(),pc({console_id:2,busy:true}),pc({console_id:3,online:false}),pc({console_id:4,supports:[]})]
 const c=m.fleetCounts(items);assert.equal(c.online,3);assert.equal(c.inSession,1);assert.equal(c.offline,1)
 assert.deepEqual(m.watchablePcs(items).map(p=>p.console_id),[1,2])
 assert.equal(m.ago(new Date(Date.now()-120000).toISOString()),'2 min ago')
})
test('Windows computer name follows the server rule',()=>{
 assert.equal(m.windowsName('PC 08'),'PC-08');assert.equal(m.windowsName('08'),'PC-08')
 assert.equal(m.windowsName('Gaming PC #12 (VIP)'),'GAMING-PC-12-VI');assert.equal(m.windowsName('  '),'PC')
})
