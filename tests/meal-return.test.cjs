const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/meal-return.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const store=new Map();
const sessionStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v))};
const loaded={exports:{}};
vm.runInNewContext(code,{module:loaded,exports:loaded.exports,Number,Math,Object,Array,Map,String,JSON,Date,window:{},sessionStorage});
const m=loaded.exports;

const coke={id:1,menu_item_id:11,menu_item_name:'Coke',quantity:5,unit_price:40,total_price:200,returned_quantity:0};

test('refund is whole rupees, rounded the same way as the booking service',()=>{
  assert.equal(m.refundFor(40,1),40);
  assert.equal(m.refundFor(89.5,1),90);
  assert.equal(m.refundFor(89.5,2),179);
  assert.equal(m.refundFor(10.25,1),10);
  assert.equal(m.refundFor(40,0),0);
});

test('quantity stays between 1 and what is left',()=>{
  assert.equal(m.remainingOf(coke),5);
  assert.equal(m.remainingOf({quantity:0}),0);
  assert.equal(m.clampReturn(9,5),5);
  assert.equal(m.clampReturn(0,5),1);
  assert.equal(m.clampReturn(1,0),0);
});

test('returning 1 of 5 Coke keeps 4 on the bill and shows 1 returned',()=>{
  const [line]=m.applyLineReturn([coke],1,1);
  assert.deepEqual([line.quantity,line.returned_quantity,line.total_price],[4,1,160]);
  const [again]=m.applyLineReturn([line],1,9); // never below zero
  assert.deepEqual([again.quantity,again.returned_quantity,again.total_price],[0,5,0]);
  assert.equal(m.applyLineReturn([coke],2,1)[0],coke);
});

test('food-only sale: what can still be returned and refund capped at what was collected',()=>{
  const items=[{menu_item_id:11,name:'Coke',quantity:3,unit_price:40},{menu_item_id:12,name:'Maggi',quantity:1,unit_price:60}];
  const rows=m.saleReturnables(items,{'11':1});
  assert.deepEqual(rows.map(r=>[r.name,r.returned,r.remaining]),[['Coke',1,2],['Maggi',0,1]]);
  assert.equal(m.saleRefund(40,3,70,0),70);
  assert.equal(m.saleRefund(40,1,180,40),40);
  assert.equal(m.saleRefund(40,1,40,40),0);
});

test('demo keeps returns for this tab and applies them to fresh server lines',()=>{
  m.saveDemoReturn('booking',100,1,1);
  m.saveDemoReturn('booking',100,1,1);
  assert.deepEqual(JSON.parse(JSON.stringify(m.demoReturns('booking',100))),{'1':2});
  const [line]=m.mergeLineReturns([coke],m.demoReturns('booking',100));
  assert.deepEqual([line.quantity,line.returned_quantity],[3,2]);
  m.saveDemoAddedLines(100,[{id:-5,quantity:1}]);
  assert.equal(m.demoAddedLines(100).length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(m.demoReturns('sale',7))),{});
});
