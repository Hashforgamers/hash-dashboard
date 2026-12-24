const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(read('lib/pc-start.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module:mod,exports:mod.exports})
const {pcStartNotice,sessionConsoleIds}=mod.exports
const on=state=>pcStartNotice({items:[{console_id:8,console_name:'PC08',booking_id:5,state}]},8)

test('a locked or offline PC in a session can be started from the dashboard',()=>{
 assert.deepEqual({...on('locked')},{name:'PC08',text:'PC is still locked',urgent:true,canStart:true})
 assert.equal(on('offline').canStart,true)
})
test('nothing is shown while the PC plays or is still starting',()=>{
 assert.equal(on('playing'),null)
 assert.equal(on('starting'),null)
})
test('nothing is shown without a session on the PC or an answer from the server',()=>{
 assert.equal(pcStartNotice(null,8),null)
 assert.equal(pcStartNotice({items:[]},8),null)
})
test('an unlinked PC cannot be started, and an older kiosk app is not called locked',()=>{
 assert.equal(on('unlinked').canStart,false)
 assert.equal(on('unknown').urgent,false)
 assert.equal(on('unknown').canStart,true)
})
test('a squad covers all its PCs, a single session only its own',()=>{
 assert.deepEqual([...sessionConsoleIds({consoleId:3,squadDetails:{assigned_console_ids:[3,'4',4]}})],[3,4])
 assert.deepEqual([...sessionConsoleIds({consoleId:'7',squadDetails:null})],[7])
 assert.deepEqual([...sessionConsoleIds({consoleId:undefined})],[])
})
