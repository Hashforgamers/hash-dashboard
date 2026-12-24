const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/shop/checkout-state.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,require:()=>({}),Object})
const m=mod.exports
const fmt=n=>`₹${n.toLocaleString('en-IN')}`
const addr={first_name:'Ravi',last_name:'K',company:'Hash Cafe',address_1:'12 MG Road',address_2:'',city:'Pune',province:'Maharashtra',postal_code:'411001',phone:'9876543210'}
const cart=(o={})=>({items:[{id:'i1',quantity:1}],total:3999,shipping:0,shippingAddress:null,hasShippingMethod:false,...o})
const pay=(c,o={})=>m.payButton({cart:c,editing:false,busy:'',formatTotal:fmt,...o})

test('no address: Pay says why and points to the address card',()=>{
  const b=pay(cart())
  assert.equal(b.enabled,false);assert.equal(b.label,'Add delivery address to pay');assert.equal(b.reason,'address');assert.equal(b.step,'address')
  // address typed but not saved yet
  assert.equal(pay(cart(),{editing:true}).label,'Save address to pay')
  // address on the cart but delivery not priced (e.g. older cart): still needs saving
  assert.equal(pay(cart({shippingAddress:addr})).reason,'address')
})
test('address saved and delivery priced: Pay enabled with the total, even after a reload',()=>{
  const b=pay(cart({shippingAddress:addr,hasShippingMethod:true,total:4098}))
  assert.equal(b.enabled,true);assert.equal(b.label,'Pay ₹4,098');assert.equal(b.step,'pay')
  // changing the saved address blocks Pay until it is saved again
  assert.equal(pay(cart({shippingAddress:addr,hasShippingMethod:true}),{editing:true}).reason,'editing')
})
test('payment in progress, repricing and empty cart',()=>{
  const ready=cart({shippingAddress:addr,hasShippingMethod:true})
  assert.equal(pay(ready,{busy:'pay'}).label,'Opening payment…')
  assert.equal(pay(ready,{busy:'complete'}).label,'Confirming payment…')
  assert.equal(pay(ready,{busy:'pay'}).enabled,false)
  assert.equal(pay(ready,{busy:'item'}).label,'Updating delivery…')
  assert.equal(pay(cart({items:[]})).reason,'empty')
  assert.equal(pay(null).enabled,false)
})
test('delivery line and address validation',()=>{
  assert.equal(m.deliveryLabel(cart(),fmt),'Add address to calculate')
  assert.equal(m.deliveryLabel(cart({shippingAddress:addr,hasShippingMethod:true,shipping:99}),fmt),'₹99')
  assert.equal(m.deliveryLabel(cart({shippingAddress:addr,hasShippingMethod:true,shipping:0}),fmt),'Free')
  assert.equal(Object.keys(m.validateAddress(addr,'cafe@example.com')).length,0)
  const e=m.validateAddress({...addr,postal_code:'01234',phone:'12',first_name:' '},'nope')
  assert.equal(Object.keys(e).sort().join(','),'email,first_name,phone,postal_code')
  assert.equal(m.addressLines(addr)[2],'Pune, Maharashtra, 411001')
})

test('below the minimum order: Pay is blocked until all variants together reach it',()=>{
  const ready=o=>cart({shippingAddress:addr,hasShippingMethod:true,...o})
  const item=(id,productId,quantity,minQty)=>({id,productId,quantity,minQty})
  const low=ready({items:[item('a','p1',2,5),item('b','p1',1,5),item('c','p2',1,1)]})
  assert.equal(m.belowMinimum(low.items,low.items[0]),2)
  assert.equal(m.belowMinimum(low.items,low.items[2]),0)
  assert.equal(pay(low).enabled,false);assert.equal(pay(low).reason,'minimum')
  assert.equal(pay(ready({items:[item('a','p1',2,5),item('b','p1',3,5)]})).enabled,true)
})
