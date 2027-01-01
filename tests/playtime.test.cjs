const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const vm=require('node:vm');
const out={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/playtime.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:out,require:()=>({})});
const {playTime,cafeToday,playtimePresets,rangeProblem,playtimeCsv}=out;
const plain=v=>JSON.parse(JSON.stringify(v));

test('minutes read as hours and minutes',()=>{
 assert.deepEqual([0,45,60,135].map(playTime),['0m','45m','1h','2h 15m']);
});

test('today follows the cafe clock, and presets cross months',()=>{
 assert.equal(cafeToday(Date.parse('2026-12-31T19:00:00Z')),'2027-01-01');
 assert.deepEqual(plain(playtimePresets('2027-01-01')).map(p=>[p.from,p.to]),
  [['2027-01-01','2027-01-01'],['2026-12-31','2026-12-31'],['2026-12-26','2027-01-01'],['2027-01-01','2027-01-01']]);
});

test('bad dates are explained before asking the server',()=>{
 assert.match(rangeProblem('','2026-12-01'),/both/);
 assert.match(rangeProblem('2026-12-02','2026-12-01'),/before/);
 assert.match(rangeProblem('2026-01-01','2026-12-01'),/92 days/);
 assert.equal(rangeProblem('2026-10-01','2026-12-31'),null);
});

test('the Excel file has a column per day and adds up',()=>{
 const rows=plain(playtimeCsv({from:'2026-12-12',to:'2026-12-13',total_minutes:150,total_sessions:2,sessions:[],
  days:[{date:'2026-12-12',minutes:90},{date:'2026-12-13',minutes:60}],consoles:[{name:'PC 1',minutes:150,sessions:2,days:[90,60]}]}));
 assert.deepEqual(rows[1],['Station','Total hours','Sessions','2026-12-12','2026-12-13']);
 assert.deepEqual(rows[2],['PC 1','2.50',2,'1.50','1.00']);
 assert.deepEqual(rows[3],['All stations','2.50',2,'1.50','1.00']);
});
