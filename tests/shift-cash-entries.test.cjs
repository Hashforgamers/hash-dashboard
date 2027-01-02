const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ts=require('typescript')
const plain=value=>JSON.parse(JSON.stringify(value))

function load(){
 const module={exports:{}}
 const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/shift-cash-entries.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
 vm.runInNewContext(code,{module,exports:module.exports,Date,Map,Math})
 return module.exports
}
const entry=(id,at,amount)=>({id,at,amount})
// 18:29Z and 18:31Z are either side of midnight in India.
const rows=[entry('c','2027-01-01T18:31:00Z',5000),entry('b','2027-01-01T18:29:00Z',-20000),entry('a','2027-01-01T10:00:00Z',10000)]

test('A shift over several days is split by IST day with a total each',()=>{
 const groups=plain(load().groupCashEntries(rows))
 assert.deepEqual(groups.map(g=>[g.entries.map(e=>e.id),g.total]),[[['c'],5000],[['b','a'],-10000]])
 assert.ok(groups.every(g=>g.day))
})

test('A one-day shift has no day heading, and an empty one has no groups',()=>{
 const {groupCashEntries}=load()
 assert.deepEqual(plain(groupCashEntries(rows.slice(1))).map(g=>g.day),[null])
 assert.equal(groupCashEntries([]).length,0)
})

test('Largest puts the biggest amount first, money out included',()=>{
 const groups=plain(load().groupCashEntries(rows,true))
 assert.deepEqual(groups.map(g=>g.entries.map(e=>e.id)),[['b','a','c']])
})
