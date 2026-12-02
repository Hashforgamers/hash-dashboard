const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const ts=require('typescript');const React=require('react');

const plan={code:'pro',name:'Pro',pc_limit:10,price:200,features:{plan_features:['PC kiosk'],entitlements:['kiosk'],extra_pc_monthly:20}};
const quote={id:'quote-1',state:'preview',action:'new',amount_paise:24000,terms:{package_name:'Pro',package_code:'pro',pc_limit:12,billing_cycle:'monthly',recurring_paise:24000,entitlements:['kiosk']},period_start:'2026-10-01',period_end:'2026-11-01',description:'Full billing period',tax_note:'Total payable'};
const activePlan={status:'active',pc_limit:10,active_links:4,period_end:'2026-12-31',paid_through:'2026-12-31',commercial_terms:{package_name:'Pro',package_code:'pro',pc_limit:10,extra_pcs:0,billing_cycle:'monthly',recurring_paise:20000,entitlements:['kiosk']}};
// useState call order in SubscriptionManager.
const ORDER=['plans','current','purchases','preview','addPcs','tab','cycle','extra','busy','error','loading'];

function setup(seed={}){
 const values={plans:[plan],current:null,purchases:[],preview:null,addPcs:1,tab:'plans',cycle:'monthly',extra:{pro:2},busy:false,error:'',loading:false,...seed};
 let index=0;const calls=[];const updates=[];
 const apiCall=async(p,options)=>{calls.push({path:p,options});
  if(p.endsWith('/preview'))return quote;
  if(p.endsWith('/autopay'))return {...quote,state:'mandate_pending',key_id:'rzp_test_key',razorpay_subscription_id:'sub_1',prefill:{email:'a@b.c'}};
  if(p.endsWith('/pay'))return {...quote,state:'ordered',key_id:'rzp_test_key',order_id:'order-1'};
  if(p.endsWith('/autopay/cancel'))return {autopay:{status:'cancelled'}};
  return {purchases:[]};};
 const fakeReact={...React,useState:()=>{const name=ORDER[index++];return[values[name],value=>updates.push({name,value})]},useEffect:()=>{},useCallback:fn=>fn};
 const icon=()=>null;
 const modules={'react':fakeReact,'next/link':{__esModule:true,default:'a'},'lucide-react':new Proxy({},{get:()=>icon}),
  '@/lib/api':{apiCall,subscriptionApi:{getPackages:async()=>({packages:[plan]}),getSubscription:async()=>({status:'none'})}},
  '@/hooks/useSubscription':{useSubscription:()=>({vendorId:1,refreshStatus:async()=>{}})},
  '@/lib/razorpay':{createRazorpayOptions:(...args)=>({kind:'order',args}),createSubscriptionOptions:(...args)=>({kind:'subscription',args}),openRazorpay:async options=>calls.push({gateway:options})},
  '@/src/config/env':{DASHBOARD_URL:'http://test'},'@/components/ui/button':{Button:'button'},'@/components/ui/badge':{Badge:'span'},
  '@/app/components/confirm-dialog':{confirmDialog:async()=>true},sonner:{toast:{success:()=>{},info:()=>{}}}};
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../app/components/subscription-manager.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText;
 vm.runInNewContext(code,{require:name=>name in modules?modules[name]:require(name),module,exports:module.exports,Intl,Date,console,setTimeout,Promise});
 const tree=module.exports.SubscriptionManager({});
 function nodes(el,all=[]){if(!el)return all;if(Array.isArray(el)){el.forEach(e=>nodes(e,all));return all;}
  if(typeof el==='object'){if(typeof el.type==='function'&&el.type!==icon){return nodes(el.type(el.props),all);}all.push(el);nodes(el.props?.children,all);}return all;}
 const all=nodes(tree);
 const text=n=>Array.isArray(n)?n.map(text).join(''):typeof n==='object'&&n?text(n.props?.children):n==null||typeof n==='boolean'?'':String(n);
 const button=label=>all.find(n=>n.type==='button'&&text(n).includes(label));
 return {calls,updates,nodes:all,text,button,summary:module.exports.autopaySummary};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('choosing a plan requests a server preview with extra PCs and opens no payment',async()=>{
 const t=setup();t.button('Choose plan').props.onClick();await tick();
 assert.equal(t.calls[0].path,'/api/vendors/1/subscription/preview');
 assert.deepEqual(JSON.parse(t.calls[0].options.body),{package_code:'pro',billing_cycle:'monthly',extra_pcs:2});
 assert.equal(t.calls.some(c=>c.gateway),false);
 assert.ok(t.updates.some(u=>u.name==='preview'&&u.value.id==='quote-1'));
});

test('review offers autopay first and shows today and the recurring debit',()=>{
 const t=setup({preview:quote});
 const panel=t.text(t.nodes.find(n=>n.props?.['aria-label']==='Review and confirm'));
 assert.match(panel,/Due today with autopay₹240/);assert.match(panel,/₹240 \/ month/);assert.match(panel,/First automatic debit on 1 Nov 2026/);
 assert.ok(t.button('Set up autopay & pay ₹240'));assert.ok(t.button('Pay ₹240 once'));
});

test('autopay creates a Razorpay subscription checkout, not an order',async()=>{
 const t=setup({preview:quote});t.button('Set up autopay').props.onClick();await tick();await tick();
 assert.equal(t.calls[0].path,'/api/vendors/1/subscription/purchases/quote-1/autopay');
 const gateway=t.calls.find(c=>c.gateway).gateway;
 assert.equal(gateway.kind,'subscription');assert.equal(gateway.args[0],'sub_1');assert.equal(gateway.args[2],'rzp_test_key');assert.deepEqual(gateway.args[3],{email:'a@b.c'});
});

test('pay once still uses the server order amount',async()=>{
 const t=setup({preview:quote});t.button('Pay ₹240 once').props.onClick();await tick();await tick();
 assert.equal(t.calls[0].path,'/api/vendors/1/subscription/purchases/quote-1/pay');assert.equal(t.calls[0].options.body,undefined);
 const gateway=t.calls.find(c=>c.gateway).gateway;assert.equal(gateway.kind,'order');assert.equal(gateway.args[0],'order-1');assert.equal(gateway.args[1],240);
});

test('renewal via autopay is free today and debits from the renewal date',()=>{
 const t=setup({current:activePlan,preview:{...quote,action:'renew',amount_paise:20000,period_start:'2026-12-31',period_end:'2027-01-31',terms:{...quote.terms,recurring_paise:20000}}});
 const s=t.summary({...quote,action:'renew',period_start:'2026-12-31'});assert.equal(s.dueToday,0);assert.equal(s.firstDebit,'2026-12-31');
 assert.ok(t.button('Turn on autopay'));
});

test('active plan without autopay offers to turn it on with the same terms',async()=>{
 const t=setup({current:activePlan});
 assert.match(t.text(t.nodes.find(n=>n.props?.['aria-label']==='Current plan')),/Paid until 31 Dec 2026/);
 t.button('Turn on autopay').props.onClick();await tick();
 assert.deepEqual(JSON.parse(t.calls[0].options.body),{package_code:'pro',billing_cycle:'monthly',extra_pcs:0});
});

test('autopay on shows next debit, hides pay-once and can be turned off',async()=>{
 const current={...activePlan,autopay:{status:'active',live:true,billing_cycle:'monthly',amount_paise:20000,payment_method:'upi',next_charge_at:'2026-12-31T00:00:00Z'}};
 const t=setup({current,preview:{...quote,action:'upgrade'}});
 const card=t.text(t.nodes.find(n=>n.props?.['aria-label']==='Current plan'));
 assert.match(card,/Renews automatically on 31 Dec 2026 for ₹200/);assert.match(card,/UPI AutoPay/);
 assert.equal(t.button('once'),undefined);
 t.button('Turn off autopay').props.onClick();await tick();await tick();
 assert.equal(t.calls[0].path,'/api/vendors/1/subscription/autopay/cancel');
});

test('failed debit shows a retry warning',()=>{
 const t=setup({current:{...activePlan,autopay:{status:'pending',live:true,billing_cycle:'monthly',amount_paise:20000}}});
 assert.ok(t.nodes.some(n=>t.text(n)==='Your last automatic payment failed'));
});

test('pending checkout can be resumed, checked or cancelled',async()=>{
 const t=setup({purchases:[{...quote,state:'mandate_pending'}]});
 assert.ok(t.button('Check status'));
 t.button('Cancel').props.onClick();await tick();await tick();
 assert.equal(t.calls[0].path,'/api/vendors/1/subscription/purchases/quote-1/cancel');
});

test('billing history lists invoices and never a second payment for paid rows',()=>{
 const t=setup({tab:'billing',purchases:[{...quote,state:'paid',invoice_number:'HFG-SUB-1'},{...quote,id:'r2',state:'paid',action:'autopay_renewal'}]});
 assert.equal(t.nodes.filter(n=>n.type==='button'&&t.text(n)==='Invoice').length,2);
 assert.ok(t.nodes.some(n=>t.text(n).startsWith('Automatic renewal')));
 assert.equal(t.button('Resume'),undefined);
});

for(const [cycle,price,extra] of [['monthly','₹200','₹20'],['quarterly','₹600','₹60'],['yearly','₹2,400','₹240']]){
 test(`${cycle} selection updates prices and the preview request`,async()=>{
  const t=setup({cycle});
  const card=t.text(t.nodes.find(n=>n.type==='article'));
  assert.ok(card.includes(price),card);assert.ok(card.includes(`Extra PCs · ${extra} each`),card);
  t.button('Choose plan').props.onClick();await tick();
  assert.equal(JSON.parse(t.calls[0].options.body).billing_cycle,cycle);
  t.nodes.find(n=>n.props?.role==='radio'&&t.text(n)==='Quarterly').props.onClick();
  assert.ok(t.updates.some(u=>u.name==='cycle'&&u.value==='quarterly'));
  assert.ok(t.updates.some(u=>u.name==='preview'&&u.value===null));
 });
}
