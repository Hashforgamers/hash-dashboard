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
test('unlocking the whole PC follows what the server allows, not the role',()=>{
 const catalog=allowed=>({role:'staff',actions:[{key:'unlock_pc',allowed},{key:'restart_pc',allowed:true}]})
 assert.equal(m.canUnlockPcs(catalog(true)),true);assert.equal(m.canUnlockPcs(catalog(false)),false);assert.equal(m.canUnlockPcs(null),false)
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

test('now playing shows on the card and in the status',()=>{
 const since=new Date(Date.now()-42*60000).toISOString()
 const np={state:'playing',game:{name:'VALORANT',store:'riot'},since,foreground:null,source:'kiosk',updated_at:since}
 assert.equal(m.nowPlayingLabel(np),'Playing VALORANT · 42 min')
 assert.equal(m.nowPlayingLabel({...np,since:null,state:'launching'}),'Opening VALORANT')
 assert.equal(m.nowPlayingLabel({...np,state:'idle',game:null}),null)
 assert.equal(m.nowPlayingLabel(null),null)
 assert.deepEqual(m.pcStatus(pc({now_playing:np})),{tone:'busy',label:'Playing VALORANT'})
 assert.equal(m.pcStatus(pc({online:false,now_playing:np})).label,'Offline')
})
test('remote features follow what the kiosk build supports',()=>{
 const old=m.remoteSupport(pc())
 assert.equal(old.control,false);assert.equal(old.files,false);assert.equal(old.view,true)
 const now=m.remoteSupport(pc({supports:['remote_control','receive_file','unlock_pc','close_game']}))
 assert.deepEqual(now,{control:true,view:true,files:true,unlock:true,closeGame:true})
 assert.equal(m.remoteSupport(pc({online:false,supports:['remote_control']})).control,false)
})
test('clicks map onto the PC screen through the letterbox',()=>{
 const rect={left:0,top:0,width:1000,height:1000}
 // 1920x1080 in a square box: 1000 x 562.5, bars of 218.75 above and below.
 assert.deepEqual(m.videoPoint(500,500,rect,1920,1080),{x:0.5,y:0.5})
 assert.deepEqual(m.videoPoint(0,218.75,rect,1920,1080),{x:0,y:0})
 assert.equal(m.videoPoint(500,100,rect,1920,1080),null)
 assert.equal(m.videoPoint(10,10,rect,0,0),null)
})
test('keys, buttons and file names for the PC',()=>{
 assert.deepEqual(m.keyMessage('keydown',{code:'KeyA',key:'a'}),{t:'kd',code:'KeyA',key:'a'})
 assert.deepEqual(m.keyMessage('keyup',{code:'MetaLeft',key:'Meta'}),{t:'ku',code:'MetaLeft',key:'Meta'})
 assert.equal(m.keyMessage('keydown',{code:'',key:'x'}),null)
 assert.equal(m.mouseButton(2),2);assert.equal(m.mouseButton(9),0)
 assert.equal(m.safeFileName('setup:v2?.exe'),'setup_v2_.exe')
 assert.equal(m.safeFileName('CON'),null);assert.equal(m.safeFileName('notes. '),'notes')
 assert.equal(m.chunkCount(0),1);assert.equal(m.chunkCount(65536*2+1),3)
})

test('launcher sign-in state per PC decides which PCs an install is offered to',()=>{
 const reports={1:[{key:'riot',installed:true,signed_in:true}],2:[{key:'riot',installed:true,signed_in:false}],3:[{key:'steam',installed:true,signed_in:true}],4:[{key:'riot',installed:false}]}
 assert.equal(m.launcherState(reports[1],'riot'),'signed_in')
 assert.equal(m.launcherState(reports[2],'riot'),'signed_out')
 assert.equal(m.launcherState(reports[3],'riot'),'unknown')
 assert.equal(m.launcherState(reports[4],'riot'),'not_installed')
 assert.equal(m.launcherState(undefined,'riot'),'unknown')
 const pcs=[1,2,3,4,5].map(id=>({console_id:id,linked:id!==5}))
 assert.deepEqual(m.defaultInstallTargets(pcs,'riot',reports),[1,3])
 assert.deepEqual(m.defaultInstallTargets(pcs,'riot',reports,[1]),[3])
})
test('game downloads on the PC card and in the counts',()=>{
 const d=o=>({command_id:'c1',action:'install_game',label:'Install game',store:'steam',game_id:'730',name:'Counter-Strike 2',state:'downloading',status:'running',progress:42,message:null,when:null,created_at:null,started_at:null,finished_at:null,...o})
 assert.equal(m.downloadSummary(pc()),null)
 assert.deepEqual(m.downloadSummary(pc({downloads:[d({state:'waiting',status:'sent'}),d({command_id:'c2'})]})).text,'Downloading 42%')
 assert.equal(m.downloadSummary(pc({downloads:[d({state:'waiting',status:'sent'}),d({command_id:'c2'})]})).more,1)
 assert.equal(m.downloadText(d({progress:null})),'Downloading')
 assert.equal(m.downloadText(d({state:'waiting',status:'accepted'})),'Waiting for the PC to be free')
 const failed=m.downloadSummary(pc({downloads:[],last_download:d({state:'failed',status:'failed',message:'Steam is not signed in'})}))
 assert.equal(failed.tone,'bad');assert.equal(failed.text,'failed: Steam is not signed in')
 assert.equal(m.downloadSummary(pc({last_download:d({state:'done',status:'succeeded'})})).text,'installed')
 assert.equal(m.downloadText(d({state:'failed',status:'expired'})),"failed: the PC didn't finish it (off or asleep?)")
 const c=m.fleetCounts([pc({downloads:[d()]}),pc({downloads:[d({state:'waiting',status:'queued'})]}),pc()])
 assert.equal(c.downloading,1);assert.equal(c.downloadsWaiting,1)
})
test('an offline PC heard on the LAN says so',()=>{
 assert.equal(m.pcStatus(pc({online:false,lan_online:true})).label,'On LAN, no server link')
 assert.equal(m.pcStatus(pc({online:false})).label,'Offline')
 assert.deepEqual(m.resolveTab('settings','power'),{tab:'settings',section:'power'})
})

test('update all PCs: kiosk version rule and who gets the installer',()=>{
 assert.equal(m.kioskVersionNewer('1.2.31','1.2.30+39'),true)
 assert.equal(m.kioskVersionNewer('1.2.30+39','1.2.30+39'),false)
 assert.equal(m.kioskVersionNewer('1.2.30','1.2.30+39'),false)
 const sup=['update_kiosk_app']
 const plan=m.kioskUpdatePlan([
  pc({console_id:1,app_version:'1.2.30+39',supports:sup}),
  pc({console_id:2,app_version:'1.2.31+40',supports:sup}),
  pc({console_id:3,app_version:'1.2.30+39',supports:sup,online:false}),
  pc({console_id:4,app_version:'1.2.20+30',supports:[]}),
  pc({console_id:5,app_version:'1.2.30+39',supports:sup,open_commands:[{action:'update_kiosk_app',status:'sent'}]}),
  pc({console_id:6,linked:false}),
  pc({console_id:7,app_version:'1.2.30+39',supports:sup,helper_state:'down'}),
  pc({console_id:8,app_version:'1.2.31+40',supports:sup,helper_state:'down'}),
  pc({console_id:9,app_version:'1.2.30+39',supports:sup,helper_state:'unknown'}),
 ],'1.2.31')
 const ids=k=>plan[k].map(p=>p.console_id)
 assert.deepEqual([ids('send'),ids('current'),ids('offline'),ids('unsupported'),ids('updating'),ids('helper')],[[1,9],[2,8],[3],[4],[5],[7]])
})
test('helper down shows on the PC, but a running session still comes first',()=>{
 assert.deepEqual(m.pcStatus(pc({helper_state:'down'})),{tone:'warn',label:'Helper not running'})
 assert.equal(m.pcStatus(pc({helper_state:'down',busy:true})).label,'In session')
 assert.equal(m.pcStatus(pc({helper_state:'unknown'})).label,'Idle')
 assert.equal(m.helperDown(pc({})),false)
 assert.match(m.HELPER_FIX,/C:\\HashTransfers/)
})
test('PC list reads PC1, PC2, PC 10 however the names are spaced',()=>{
 assert.deepEqual(m.sortPcs([pc({console_name:'PC 10'}),pc({console_name:'PC2'}),pc({console_name:'PC1'})]).map(p=>p.console_name),['PC1','PC2','PC 10'])
})

test('wallpaper: file rule and how it reads in the activity log',()=>{
 assert.equal(m.wallpaperProblem({type:'image/png',size:5e6}),null)
 assert.match(m.wallpaperProblem({type:'image/gif',size:10}),/JPG, PNG or WEBP/)
 assert.match(m.wallpaperProblem({type:'image/jpeg',size:11*1024*1024}),/10 MB/)
 assert.equal(m.describeCommand({action:'set_wallpaper',label:'Change wallpaper',params:{image_url:'https://x'}}),'Change wallpaper')
 assert.equal(m.describeCommand({action:'set_wallpaper',label:'Change wallpaper',params:{reset:true}}),'Back to the default wallpaper')
})

test('Front Desk Screens: needs PC Kiosk access, shares the watch hook, keeps sessions fresh, stops when hidden',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
 const board=read('app/components/dashboard/overview-board.tsx'),wall=read('app/components/dashboard/front-desk-screens.tsx'),panel=read('app/components/pc-manage/screens-panel.tsx')
 assert.match(board,/hasScreens = can\("pc\.kiosk"\)/)
 assert.match(board,/savedView === "screens" && !hasScreens \? "map"/)
 assert.match(wall,/useScreenWatch\(/)
 assert.match(wall,/REFRESH_EVENTS\.forEach\(event => socket\?\.on/)
 assert.match(panel,/paused = pausedByCaller \|\| !visible/)
})

test('a sent file\'s folder can be opened on the PC, and only a plain Windows path is typed there',()=>{
 assert.equal(m.folderOnPc('C:\\HashTransfers\\Setups\\Hash Setup.exe'),'C:\\HashTransfers\\Setups')
 assert.equal(m.folderOnPc('D:\\a.txt'),'D:\\')
 for(const bad of ['',null,'a.txt','\\\\server\\x\\a.txt','C:\\x" & calc\\a.txt','C:\\x\n\\a.txt'])assert.equal(m.folderOnPc(bad),null)
 const o=m.openFolderInput('C:\\HashTransfers')
 assert.deepEqual(o.run.map(k=>k.t+k.code),['kdMetaLeft','kdKeyR','kuKeyR','kuMetaLeft'])
 assert.deepEqual(o.type,{t:'text',s:'"C:\\HashTransfers"\n'})
})

test('the screen wall leaves PCs with a game alone until staff open one',()=>{
 const np=(state,source='kiosk')=>({state,game:{name:'CS2'},since:null,foreground:null,source,updated_at:null})
 const items=[pc(),pc({console_id:2,now_playing:np('playing')}),pc({console_id:3,now_playing:np('launching')}),pc({console_id:4,now_playing:np('session')}),
  pc({console_id:5,now_playing:np('playing','inventory')}),pc({console_id:6,online:false})]
 assert.deepEqual(m.screenWatches(items,null),[{ids:[1,4,5],interval:5,max_width:480}])
 assert.deepEqual(m.screenWatches(items,2),[{ids:[1,4,5],interval:5,max_width:480},{ids:[2],interval:5,max_width:1280}])
 assert.deepEqual(m.screenWatches(items,1),[{ids:[4,5],interval:5,max_width:480},{ids:[1],interval:2,max_width:1280}])
 assert.deepEqual(m.screenWatches([items[1]],null),[])
 assert.deepEqual(m.screenWatches([pc({whole_pc:true}),pc({console_id:2,whole_pc:false})],null),[{ids:[2],interval:5,max_width:480}])
 assert.deepEqual(m.screenWatches(items,6),[{ids:[1,4,5],interval:5,max_width:480}])
})
test('a change on one PC does not ask every other PC for its screen again',()=>{
 const sent=new Map(), wall=ids=>[{ids,interval:5,max_width:480}], big={ids:[1],interval:2,max_width:1280}
 const due=(w,now)=>m.dueWatches(w,sent,now,105000).map(x=>[x.max_width,x.ids])
 assert.deepEqual(due(wall([1,2,3]),0),[[480,[1,2,3]]])
 assert.deepEqual(due(wall([1,3]),1000),[]) // PC 2 opened a game
 assert.deepEqual(due(wall([1,2,3]),2000),[[480,[2]]]) // and closed it
 assert.deepEqual(due([...wall([2,3]),big],3000),[[1280,[1]]]) // staff opened PC 1
 assert.deepEqual(due(wall([1,2,3]),4000),[[480,[1]]])
 assert.deepEqual(due(wall([1,2,3]),105000),[[480,[3]]]) // renewed on time
})
