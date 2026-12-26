const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const vm=require('node:vm');
const moduleValue={exports:{}};
const code=ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'../lib/operating-hours.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
vm.runInNewContext(code,{module:moduleValue,exports:moduleValue.exports});
const {normalizeOperatingHours,validateOperatingDay,hasSameHours,changedDays,saveOperatingDays}=moduleValue.exports;
test('all seven weekdays are editable even when the API omits closed days',()=>{
 const days=normalizeOperatingHours([{day:'Monday',open:'09:00 AM',close:'11:00 PM',slotDurationMinutes:60,isEnabled:true}]);
 assert.equal(days.length,7);assert.equal(days[0].day,'mon');assert.equal(days[0].close,'23:00');assert.equal(days[1].isEnabled,false);
});
test('closed days, midnight and server time seconds round trip',()=>{
 const days=normalizeOperatingHours([{day:'mon',open:'00:00:00',close:'00:00:00',isEnabled:false}]);
 assert.equal(days[0].open,'00:00');assert.equal(days[0].is24Hours,true);assert.equal(days[0].isEnabled,false);
});
test('overnight and 24 hour windows are valid; short and malformed windows are rejected',()=>{
 const day=normalizeOperatingHours([{day:'mon',open:'22:00',close:'02:00',isEnabled:true}])[0];
 assert.equal(validateOperatingDay(day),null);
 assert.equal(validateOperatingDay({...day,close:'22:00'}),null);
 assert.match(validateOperatingDay({...day,close:'22:10'}),/complete slot/);
 assert.match(validateOperatingDay({...day,open:'25:00'}),/valid opening/);
 assert.match(validateOperatingDay({...day,slotDurationMinutes:15.5}),/whole number/);
});
const week=()=>normalizeOperatingHours(['mon','tue','wed','thu','fri','sat','sun'].map(day=>({day,open:'10:00',close:'23:00',slotDurationMinutes:60,isEnabled:day!=='sun'})));
test('one row stands for the week when every open day matches; closed days do not count',()=>{
 const days=week();days[6].open='12:00';
 assert.equal(hasSameHours(days),true);
 days[5].close='02:00';assert.equal(hasSameHours(days),false);
});
test('only days that really changed are saved',()=>{
 const saved=week(),draft=week();
 draft[0].close='01:00';draft[1].isEnabled=false;draft[6].close='20:00';
 assert.deepEqual([...changedDays(saved,draft)].map(d=>d.day),['mon','tue']);
 assert.equal(changedDays(saved,week()).length,0);
});
test('days are saved one at a time and stop at the first error, keeping what went through',async()=>{
 const calls=[];let running=0;
 const result=await saveOperatingDays(week().slice(0,3),async day=>{
  assert.equal(++running,1);await null;calls.push(day.day);running--;
  if(day.day==='tue')throw new Error('Existing booking conflict');
  return {day,preserved:2};});
 assert.deepEqual(calls,['mon','tue']);assert.equal(result.error,'Existing booking conflict');
 assert.equal(result.saved.length,1);assert.equal(result.preserved,2);
});
test('nothing is saved when any day is invalid',async()=>{
 const days=week();days[2].close='10:10';let calls=0;
 const result=await saveOperatingDays(days,async day=>{calls++;return {day,preserved:0};});
 assert.equal(calls,0);assert.match(result.error,/complete slot/);
});
