const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/booking-extras.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText,{module:mod,exports:mod.exports})
const group=meals=>JSON.parse(JSON.stringify(mod.exports.groupExtras(meals)))

test('the same item ordered twice is one line, in the order first bought',()=>{
  assert.deepEqual(group([{name:'Chips',quantity:1,total:60},{name:'Water',quantity:1,total:10.1},{name:'chips ',quantity:2,total:120}]),{
    items:[{name:'Chips',quantity:3,total:180,each:60},{name:'Water',quantity:1,total:10.1,each:10.1}],count:4,total:190.1})
})
test('a changed price keeps its own line',()=>{
  assert.deepEqual(group([{name:'Chips',quantity:1,total:60},{name:'Chips',quantity:1,total:50}]).items.map(i=>[i.quantity,i.total]),[[1,60],[1,50]])
})
test('no extras is an empty list',()=>{
  assert.deepEqual(group(undefined),{items:[],count:0,total:0})
})
