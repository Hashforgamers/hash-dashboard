const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const ts=require('typescript');
const load=(file,require)=>{const module={exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{require,module,exports:module.exports,Intl,Date});return module.exports;};
const plans=load('lib/plans.ts',require);
const lib=load('lib/plan-notice.ts',name=>name==='@/lib/plans'?plans:require(name));
const notice={package_code:'base',package_name:'Base',can_keep:true,kept:false,recurring_paise:99900,billing_cycle:'monthly',autopay:true,renews_at:'2027-01-10T18:29:59Z'};

test('asks until answered, and waits a day after "tomorrow"',()=>{
 const now=Date.now();
 assert.equal(lib.shouldAsk(notice,null,now),true);
 assert.equal(lib.shouldAsk(notice,String(now-3600e3),now),false);
 assert.equal(lib.shouldAsk(notice,String(now-25*3600e3),now),true);
 assert.equal(lib.shouldAsk({...notice,kept:true},null,now),false);
 assert.equal(lib.shouldAsk(null,null,now),false);
});
test('putting off the keep question does not silence a later withdrawal',()=>{
 assert.notEqual(lib.snoozeKey(1,notice),lib.snoozeKey(1,{...notice,can_keep:false}));
});
test('says what happens if the cafe does nothing',()=>{
 assert.match(lib.noticeText(notice).body,/₹999 every month/);
 assert.match(lib.noticeText(notice).after,/autopay renews Base on 10 Jan 2027/);
 assert.match(lib.noticeText({...notice,autopay:false}).after,/Autopay is off/);
 assert.match(lib.noticeText({...notice,can_keep:false}).after,/still deducts ₹999 every month on 10 Jan 2027/);
 assert.match(lib.noticeText({...notice,can_keep:false,autopay:false}).after,/locks until you choose/);
});
