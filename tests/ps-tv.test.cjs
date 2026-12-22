const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript')
function load(){
 const source=fs.readFileSync(require('node:path').join(__dirname,'../lib/ps-tv.ts'),'utf8')
 const mod={exports:{}};vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText,{module:mod,exports:mod.exports,require,Date,JSON,Set,Array,Math,Number,String,Object})
 return mod.exports
}
const m=load(),clone=v=>JSON.parse(JSON.stringify(v))
const now=Date.parse('2026-12-15T10:00:00Z')
const session=(o={})=>({sessionId:'r1',status:'ACTIVE',startedAt:'2026-12-15T09:00:00Z',expiresAt:'2026-12-15T10:30:00Z',endedAt:null,serverTime:'2026-12-15T10:00:00Z',version:3,playAllowed:true,secondsRemaining:1800,runtimeState:'active',...o})
const tv=(o={})=>({stationId:1,stationNumber:1,stationName:'PS5 Bay',consoleType:'PS5',hdmiInput:'HDMI_1',linked:true,deviceKind:'CONSOLE_TV',
 device:{deviceId:9,tvPlatform:'ANDROID_TV',tvManufacturer:'Sony',tvModel:'X',appVersion:'1.0.0',online:true,lastHeartbeatAt:null,heartbeat:null,controlCapabilities:{showMessage:true},capabilityVerification:{},pairedAt:null},
 session:null,display:{controlStatus:'SUCCEEDED',lockState:'LOCKED',security:'SECURE',securelyLocked:true,warning:null,lastCommand:null},...o})
const fleet=(o={})=>({role:'staff',features:{psTvV2:true},commandCapability:{SHOW_MESSAGE:'showMessage',SET_VOLUME:'volumeControl',REBOOT_TV:'tvReboot'},commandRoles:{REBOOT_TV:'manager',MAINTENANCE_UNLOCK:'manager'},...o})

test('tabs',()=>{
 assert.equal(m.resolveTab('activity'),'activity');assert.equal(m.resolveTab('requests'),'requests');assert.equal(m.resolveTab('settings'),'settings');assert.equal(m.resolveTab('x'),'tvs');assert.equal(m.resolveTab(null),'tvs')
})
test('status reads like the floor, most urgent first',()=>{
 assert.deepEqual(clone(m.tvStatus(tv({linked:false,deviceKind:null,device:null,display:null}))),{tone:'off',label:'No TV paired'})
 assert.equal(m.tvStatus(tv({device:{...tv().device,online:false},session:session()})).label,'TV offline during a session')
 assert.equal(m.tvStatus(tv({display:{...tv().display,security:'MAINTENANCE'}})).label,'Unlocked for maintenance')
 assert.equal(m.tvStatus(tv({session:session({status:'EXPIRING'})})).label,'Ending soon')
 assert.equal(m.tvStatus(tv({session:session()})).tone,'busy')
 assert.equal(m.tvStatus(tv({display:{...tv().display,security:'NOT_SECURE'}})).label,'Not securely locked')
 assert.deepEqual(clone(m.tvStatus(tv())),{tone:'ok',label:'Locked, ready'})
})
test('commands are gated by server version, role, session and what the TV claims',()=>{
 assert.equal(m.commandBlock(tv(),'UNLOCK',fleet()),'Needs a running paid session')
 assert.equal(m.commandBlock(tv({session:session()}),'UNLOCK',fleet()),null)
 assert.equal(m.commandBlock(tv(),'SHOW_MESSAGE',fleet()),null)
 assert.equal(m.commandBlock(tv(),'SET_VOLUME',fleet()),"This TV can't do this")
 assert.equal(m.commandBlock(tv(),'REBOOT_TV',fleet()),'Managers only')
 assert.equal(m.commandBlock(tv(),'SHOW_MESSAGE',fleet({features:{psTvV2:false}})),'Server update needed')
 assert.equal(m.commandBlock(tv(),'LOCK',fleet({features:{psTvV2:false}})),null)
 assert.equal(m.canMaintain(tv(),fleet()),'Managers only')
 assert.equal(m.canMaintain(tv(),fleet({role:'manager'})),null)
 assert.equal(m.canMaintain(tv({session:session()}),fleet({role:'owner'})),'A paid session is running')
})
test('counts and minutes left',()=>{
 const list=[tv(),tv({stationId:2,session:session()}),tv({stationId:3,device:{...tv().device,online:false}}),tv({stationId:4,display:{...tv().display,security:'NOT_SECURE'}}),
  tv({stationId:5,linked:false,deviceKind:null,device:null}),{...tv({stationId:6,consoleType:'PC',deviceKind:'PC_KIOSK',device:null})}]
 assert.deepEqual(clone(m.counts(list)),{paired:4,online:3,inSession:1,notSecure:1,offline:1,unpaired:1})
 assert.equal(m.minutesLeft(tv({session:session()}),now),30)
 assert.equal(m.minutesLeft(tv(),now),null)
 assert.equal(m.consolePowerLabel({consolePower:'STANDBY',consoleName:'PS5'}),'PS5 in standby')
 assert.equal(m.consolePowerLabel({consolePower:'UNKNOWN'}),null)
})
test('activity lines are plain language',()=>{
 const e=(type,payload={},direction='admin')=>({id:1,deviceId:9,stationId:1,stationName:'PS5 Bay',consoleType:'PS5',direction,type,actor:'7',createdAt:'2026-12-15T10:00:00Z',payload})
 assert.equal(m.describeEvent(e('device.command.requested',{commandType:'UNLOCK',params:{maintenance:true}})),'Maintenance unlock sent')
 assert.equal(m.describeEvent(e('device.command.requested',{commandType:'SHOW_MESSAGE',params:{text:'Hi'}})),'Message sent: "Hi"')
 assert.equal(m.describeEvent(e('device.control.result',{commandType:'LOCK',status:'SUCCEEDED'},'in')),'Lock: TV says done')
 assert.equal(m.describeEvent(e('device.lock.requested',{reason:'session_expired'},'out')),'Lock sent to TV (session expired)')
 assert.equal(m.describeEvent(e('device.online',{},'in')),'TV came online')
})
test('settings: only changed keys are sent and warning minutes are parsed safely',()=>{
 const before={lock_screen:{style:'cafe_brand',message:'',show_booking_qr:true,show_rates:true,image_urls:[]},warnings:{minutes_before_end:[5,1],overlay:true,sound:true}}
 const after=JSON.parse(JSON.stringify(before));after.lock_screen.message='Hi';after.warnings.minutes_before_end=[10,5,1]
 assert.deepEqual(clone(m.settingsPatch(before,after)),{lock_screen:{message:'Hi'},warnings:{minutes_before_end:[10,5,1]}})
 assert.deepEqual(clone(m.settingsPatch(before,JSON.parse(JSON.stringify(before)))),{})
 assert.deepEqual(clone(m.parseWarnMinutes('1, 10 5 5')),[10,5,1])
 assert.equal(m.parseWarnMinutes('0'),null);assert.equal(m.parseWarnMinutes('1,2,3,4,5'),null);assert.deepEqual(clone(m.parseWarnMinutes('')),[])
})
test('TV app update state follows the published release',()=>{
 const app={latestVersion:'1.3.0',minVersion:'1.1.0',downloadUrl:'x',sha256:'y',packageName:'p'}
 const at=v=>tv({device:{...tv().device,appVersion:v,heartbeat:{appVersion:v}}})
 assert.deepEqual(clone(m.appUpdateState(at('1.0.9'),app)),{tone:'bad',label:'Update required (1.0.9 → 1.3.0)'})
 assert.deepEqual(clone(m.appUpdateState(at('1.2.0'),app)),{tone:'warn',label:'Update available: 1.3.0'})
 assert.equal(m.appUpdateState(at('1.3.0'),app),null)
 assert.equal(m.appUpdateState(at('1.10.0'),app),null)
 assert.equal(m.appUpdateState(at('1.0.0'),null),null)
 assert.equal(m.olderVersion('1.9.0','1.10.0'),true)
})
test('unfinished actions say what they wait for',()=>{
 const a=(o={})=>({commandId:'c',commandType:'UPDATE_APP',issuedAt:'',expiresAt:'',waiting:false,waitsForIdle:false,received:false,progress:null,detail:null,...o})
 assert.equal(m.actionText(a({waiting:true,waitsForIdle:true})),'Update TV app: waits until the TV is back and nobody is playing')
 assert.equal(m.actionText(a({commandType:'SET_VOLUME',waiting:true})),'Set volume: waits until the TV is back')
 assert.equal(m.actionText(a({received:true,progress:45,detail:'Downloading'})),'Update TV app: 45%, Downloading')
 assert.equal(m.actionText(a()),'Update TV app: sent to the TV')
 assert.equal(m.commandBlock(tv(),'SEND_REPORT',fleet()),'Server update needed')
 assert.equal(m.needsAttention(tv()),false);assert.equal(m.needsAttention(tv({issues:[{code:'OFFLINE',message:'TV is offline'}]})),true)
})
test('one-TV settings send only the difference and clear what is unticked',()=>{
 const before=m.flattenOverrides({volume:{lock_screen_level:40},lock_screen:{message:'VIP'}})
 assert.deepEqual(clone(before),{'volume.lock_screen_level':40,'lock_screen.message':'VIP'})
 assert.deepEqual(clone(m.ownSettingsChange(before,{'volume.lock_screen_level':50})),{set:{volume:{lock_screen_level:50}},clear:['lock_screen.message'],dirty:true})
 assert.equal(m.ownSettingsChange(before,{...before}).dirty,false)
})
