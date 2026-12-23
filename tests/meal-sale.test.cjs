const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/meal-sale.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const loaded={exports:{}};
vm.runInNewContext(code,{module:loaded,exports:loaded.exports,Number,Math});
const {inr,setQuantity,quantityOf,cartSubtotal,parseDiscount,salePhone,saleSummary}=loaded.exports;

const coffee={id:11,name:'Cold coffee',price:89.5,stock_quantity:null};
const maggi={id:12,name:'Maggi',price:60,stock_quantity:3};

test('bill is whole rupees, same as the booking service',()=>{
  let cart=setQuantity([],coffee,2);
  assert.equal(cartSubtotal(cart),179);
  cart=setQuantity(cart,maggi,1);
  assert.equal(cartSubtotal(cart),239);
  assert.equal(cartSubtotal(setQuantity([],coffee,1)),90); // 89.5 rounds up
});

test('quantities stay within stock and drop out at zero',()=>{
  let cart=setQuantity([],maggi,10);
  assert.equal(quantityOf(cart,12),3);
  cart=setQuantity(cart,maggi,0);
  assert.equal(cart.length,0);
  cart=setQuantity(setQuantity([],coffee,1),maggi,1);
  cart=setQuantity(cart,coffee,2);
  assert.equal(cart.map(l=>l.item.id).join(),"11,12");
});

test('discount must be whole rupees and not more than the bill',()=>{
  assert.equal(parseDiscount('',100),0);
  assert.equal(parseDiscount('20',100),20);
  assert.equal(parseDiscount('10.5',100),null);
  assert.equal(parseDiscount('101',100),null);
  assert.equal(parseDiscount('-5',100),null);
});

test('phone is optional: an unfinished number is left out of the sale',()=>{
  assert.equal(salePhone(''),undefined);
  assert.equal(salePhone(' 98765 43210 '),'98765 43210');
  assert.equal(salePhone('12345'),undefined);
  assert.equal(salePhone('Vihan'),undefined);
  assert.equal(inr(89.5*2),'₹179');
  assert.equal(inr(125000),'₹1,25,000');
  assert.equal(saleSummary([{name:'Maggi',quantity:2}]),'2× Maggi');
});
