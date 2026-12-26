const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');const ts=require('typescript');
function load(blocked=false){
 const store=new Map();const module={exports:{}};
 const localStorage={getItem:k=>{if(blocked)throw new Error('blocked');return store.get(k)??null},setItem:(k,v)=>{if(blocked)throw new Error('blocked');store.set(k,v)}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'../lib/notification-dismissals.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module,exports:module.exports,localStorage});
 return module.exports;
}
const stock=(id,severity='low')=>({kind:'low_stock',notification_id:`low_stock_7_${id}`,severity});
const pay={kind:'pay_at_cafe',notification_id:'pay_booking:5'};
const hidden=(d,n,v=7)=>d.readDismissed(v).includes(d.dismissKey(n));
test('a dismissed alert stays dismissed while the server still reports it, for that cafe only',()=>{
 const d=load();d.addDismissed(7,[stock(1),pay]);d.pruneDismissed(7,'low_stock',[stock(1),stock(2)]);
 assert.ok(hidden(d,stock(1)));assert.ok(hidden(d,pay));assert.ok(!hidden(d,stock(2)));assert.ok(!hidden(d,stock(1),8));
});
test('stock that turns critical, or runs low again after a restock, alerts again',()=>{
 const d=load();d.addDismissed(7,[stock(1),pay]);
 assert.ok(!hidden(d,stock(1,'critical')));
 d.pruneDismissed(7,'low_stock',[]);
 assert.ok(!hidden(d,stock(1)));assert.ok(hidden(d,pay));
});
test('a document alert stays dismissed when its position in the list changes',()=>{
 const d=load();const doc=i=>({kind:'document_status',notification_id:`doc_rejected_7_${i}`,statusType:'rejected',message:'GST rejected'});
 d.addDismissed(7,[doc(1)]);assert.ok(hidden(d,doc(0)));
});
test('dismissing works when browser storage is blocked',()=>{
 const d=load(true);d.addDismissed(7,[pay]);assert.ok(hidden(d,pay));
 d.pruneDismissed(7,'pay_at_cafe',[]);assert.ok(!hidden(d,pay));
});
test('WhatsApp messages running out, or low again after a top-up, alerts again',()=>{
 const d=load();const low=since=>({kind:'whatsapp_low',notification_id:`whatsapp_low_${since}`});const out={kind:'whatsapp_low',notification_id:'whatsapp_out_a'};
 d.addDismissed(7,[low('a')]);d.pruneDismissed(7,'whatsapp_low',[low('a')]);
 assert.ok(hidden(d,low('a')));assert.ok(!hidden(d,out));assert.ok(!hidden(d,low('b')));
});
