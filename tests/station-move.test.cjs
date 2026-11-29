const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/station-move.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Number,Array,String,Math})
const m=mod.exports
const err=(status,details)=>({status,details,message:''})

test('held station: rate-card reservation, else assigned, else the row console',()=>{
  assert.equal(m.heldConsoleIds({squadDetails:{desk_console_ids:[11],assigned_console_ids:[12]},consoleId:13}).join(),'11')
  assert.equal(m.heldConsoleIds({squadDetails:{assigned_console_ids:['12']}}).join(),'12')
  assert.equal(m.heldConsoleIds({consoleId:13}).join(),'13')
  assert.equal(m.heldConsoleIds({consoleId:-1}).length,0)
})
test('starting elsewhere needs a move; same station or no station does not',()=>{
  const b={squadDetails:{desk_console_ids:[11]}}
  assert.equal(m.needsMove(b,12),true);assert.equal(m.needsMove(b,11),false)
  assert.equal(m.needsMove({consoleId:null},12),false)
  assert.equal(m.needsMove({squadDetails:{assigned_console_ids:[11,12]}},13),false) // squads pick in the dialog
  assert.equal(m.moveUrl('https://b',1,1319),'https://b/api/vendor/1/bookings/1319/move')
})
test('move errors read with the station label',()=>{
  assert.equal(m.moveErrorText(err(409,{code:'variant_mismatch',message:'HASHPS4PRO is a different variant from PS5 Hourly — the price differs. Change the booking\'s rate to use it.'}),'PS 03'),
    "PS 03 is a different variant from PS5 Hourly — the price differs. Change the booking's rate to use it.")
  assert.equal(m.moveErrorText(err(409,{code:'station_busy',message:'HASHPS502 is busy from 1:30 AM during this booking. Pick another free station.'}),'PS 02'),
    'PS 02 is busy from 1:30 AM during this booking. Pick another free station.')
  assert.equal(m.moveErrorText(err(404,'<html>'),'PS 02'),m.MOVE_SERVER_OUTDATED)
  assert.equal(m.moveErrorText(err(409,{code:'not_movable'}),'PS 02'),'This booking has already started. End or extend it instead.')
})
test('walk-in only when it fits before the next booking',()=>{
  const now=Date.parse('2026-11-29T00:00:00+05:30'),clock=()=>'1:21 AM'
  assert.equal(m.walkInWindow(now+81*60000,now,clock).label,'Free until 1:21 AM')
  assert.equal(m.walkInWindow(now+10*60000,now,clock),null)
  assert.equal(m.walkInWindow(null,now,clock),null)
})
