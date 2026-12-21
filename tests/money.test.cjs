const {test}=require('node:test');
const assert=require('node:assert/strict');
const {inr,inrFromPaise,wholeRupees}=require('./money-module.cjs');

test('cash amounts show whole rupees with no paise',()=>{
  assert.equal(inr(117.6),'₹118');
  assert.equal(inr(117.4),'₹117');
  assert.equal(inr(125000),'₹1,25,000');
  assert.equal(inr(undefined),'₹0');
  assert.equal(inr('75.5'),'₹76');
  assert.equal(inrFromPaise(24050),'₹241');
  assert.equal(wholeRupees(NaN),0);
});
