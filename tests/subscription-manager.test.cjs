const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const ts=require('typescript');const React=require('react');

const plan={code:'pro',name:'Pro',pc_limit:10,price:200,features:{plan_features:['PC kiosk'],entitlements:['kiosk'],extra_pc_monthly:20}};
const quote={id:'quote-1',state:'preview',action:'new',amount_paise:24000,terms:{package_name:'Pro',package_code:'pro',pc_limit:12,billing_cycle:'monthly',recurring_paise:24000,entitlements:['kiosk']},period_start:'2026-10-01',period_end:'2026-11-01',description:'Full billing period',tax_note:'Total payable'};
const activePlan={status:'active',pc_limit:10,active_links:4,period_end:'2026-12-31',paid_through:'2026-12-31',commercial_terms:{package_name:'Pro',package_code:'pro',pc_limit:10,extra_pcs:0,billing_cycle:'monthly',recurring_paise:20000,entitlements:['kiosk']}};
// useState call order in SubscriptionManager.
const ORDER=['plans','current','purchases','preview','addPcs','tab','cycle','busy','error','loading','stations'];

function setup(seed={}){
 const values={plans:[plan],current:null,purchases:[],preview:null,addPcs:1,tab:'plans',cycle:'monthly',busy:false,error:'',loading:false,stations:5,...seed};
 let index=0;const calls=[];const updates=[];
 const apiCall=async(p,options)=>{calls.push({path:p,options});
  if(p.endsWith('/preview'))return quote;
  if(p.endsWith('/autopay'))return {...quote,state:'mandate_pending',key_id:'rzp_test_key',razorpay_subscription_id:'sub_1',prefill:{email:'a@b.c'}};
  if(p.endsWith('/pay'))return {...quote,state:'ordered',key_id:'rzp_test_key',order_id:'order-1'};
  if(p.endsWith('/autopay/cancel'))return {autopay:{status:'cancelled'}};
  return {purchases:[]};};
 const fakeReact={...React,useState:()=>{const name=ORDER[index++];return[values[name],value=>updates.push({name,value})]},useEffect:()=>{},useCallback:fn=>fn};
 const icon=()=>null;
 const load=(file,require)=>{const module={exports:{}};
  const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText;
  vm.runInNewContext(code,{require,module,exports:module.exports,Intl,Date,console,setTimeout,Promise});return module.exports;};
 const resolve=name=>name in modules?modules[name]:require(name);
 const modules={'react':fakeReact,'@/components/ui/app-link':{__esModule:true,default:'a'},'lucide-react':new Proxy({},{get:()=>icon}),
  '@/lib/api':{apiCall,subscriptionApi:{getPackages:async()=>({packages:[plan]}),getSubscription:async()=>({status:'none'})}},
  '@/hooks/useSubscription':{useSubscription:()=>({vendorId:1,refreshStatus:async()=>{},status:seed.status})},
  '@/lib/razorpay':{createRazorpayOptions:(...args)=>({kind:'order',args}),createSubscriptionOptions:(...args)=>({kind:'subscription',args}),openRazorpay:async options=>calls.push({gateway:options})},
  '@/src/config/env':{DASHBOARD_URL:'http://test'},'@/components/ui/button':{Button:'button'},'@/components/ui/badge':{Badge:'span'},
  '@/app/components/confirm-dialog':{confirmDialog:async()=>true},'@/components/ui/section-skeleton':{SectionSkeleton:'div'},sonner:{toast:{success:()=>{},info:()=>{}}}};
 modules['@/lib/plans']=load('lib/plans.ts',resolve);
 modules['@/lib/plan-notice']=load('lib/plan-notice.ts',resolve);
 modules['@/app/components/plan-picker']=load('app/components/plan-picker.tsx',resolve);
 const manager=load('app/components/subscription-manager.tsx',resolve);
 const tree=manager.SubscriptionManager({});
 function nodes(el,all=[]){if(!el)return all;if(Array.isArray(el)){el.forEach(e=>nodes(e,all));return all;}
  if(typeof el==='object'){if(typeof el.type==='function'&&el.type!==icon){return nodes(el.type(el.props),all);}all.push(el);nodes(el.props?.children,all);}return all;}
 const all=nodes(tree);
 const text=n=>Array.isArray(n)?n.map(text).join(''):typeof n==='object'&&n?text(n.props?.children):n==null||typeof n==='boolean'?'':String(n);
 const button=label=>all.find(n=>n.type==='button'&&text(n).includes(label));
 return {calls,updates,nodes:all,text,button,summary:manager.autopaySummary};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('choosing a plan requests a server preview with extra PCs and opens no payment',async()=>{
 const t=setup({stations:12});t.button('Get Pro').props.onClick();await tick();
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
 const step=setup({current,preview:{...quote,action:'upgrade'}});
 assert.ok(step.button('Set up autopay'));assert.equal(step.button('once'),undefined);
 const t=setup({current});
 const card=t.text(t.nodes.find(n=>n.props?.['aria-label']==='Current plan'));
 assert.match(card,/Renews automatically on 31 Dec 2026 for ₹200 by UPI AutoPay\./);assert.match(card,/4 of 10 PCs in use/);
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

const text=(t,label)=>t.text(t.nodes.find(n=>n.props?.['aria-label']===label));
const sold=[
 {code:'hash_starter',name:'Starter',pc_limit:5,price:1499,cyclePrices:{monthly:1499,quarterly:3999,yearly:11999},features:{plan_features:['Kiosk'],entitlements:['kiosk'],extra_pc_monthly:149,shared_stations:true}},
 {code:'hash_growth',name:'Growth',pc_limit:15,price:2999,cyclePrices:{monthly:2999,quarterly:7499,yearly:23999},features:{plan_features:['Everything in Starter'],entitlements:['kiosk','passes'],extra_pc_monthly:119,shared_stations:true,popular:true}},
 {code:'hash_pro',name:'Pro',pc_limit:40,price:5999,cyclePrices:{monthly:5999,quarterly:13999,yearly:41999},features:{plan_features:['Everything in Growth'],entitlements:['kiosk','passes','insights'],extra_pc_monthly:99,shared_stations:true}},
];
const onStarter={...activePlan,pc_limit:5,commercial_terms:{...activePlan.commercial_terms,package_name:'Starter',package_code:'hash_starter',pc_limit:5,recurring_paise:149900,shared_stations:true}};

for(const [cycle,perMonth,total,saving] of [['monthly','₹1,499','Cancel any time',null],['quarterly','₹1,333','₹3,999 every 3 months','−11% | Save ₹498'],['yearly','₹1,000','₹11,999 every year','−33% | Save ₹5,989']]){
 test(`${cycle} selection updates prices, savings and the preview request`,async()=>{
  const t=setup({cycle,plans:sold});
  const card=text(t,'Starter');
  assert.ok(card.includes(perMonth),card);assert.ok(card.includes(total),card);
  if(saving)assert.ok(card.includes(saving),card);else assert.ok(!card.includes('Save'),card);
  t.button('Get Starter').props.onClick();await tick();
  assert.deepEqual(JSON.parse(t.calls[0].options.body),{package_code:'hash_starter',billing_cycle:cycle,extra_pcs:0});
  t.nodes.find(n=>n.props?.role==='radio'&&t.text(n)==='3 months').props.onClick();
  assert.ok(t.updates.some(u=>u.name==='cycle'&&u.value==='quarterly'));
  assert.ok(t.updates.some(u=>u.name==='preview'&&u.value===null));
 });
}

test('extra PCs and consoles are priced for the whole billing period',()=>{
 const card=text(setup({cycle:'yearly',plans:sold,stations:8}),'Starter');
 assert.match(card,/8 PCs or consoles/);assert.match(card,/5 included \+ 3 extra at ₹149\/mo each/);assert.match(card,/₹17,363 every year/);
});

test('the cheapest plan for the count is marked and sends the right extras',async()=>{
 for(const [stations,name,extra] of [[5,'Starter',0],[8,'Starter',3],[15,'Growth',0],[38,'Pro',0],[45,'Pro',5]]){
  const t=setup({cycle:'yearly',plans:sold,stations});
  const marked=t.nodes.filter(n=>n.type==='article'&&t.text(n).includes(`Best price for ${stations}`));
  assert.deepEqual(marked.map(n=>n.props['aria-label']),[name]);
  t.button(`Get ${name}`).props.onClick();await tick();
  const body=JSON.parse(t.calls[0].options.body);assert.equal(body.extra_pcs,extra);assert.equal(body.package_code,`hash_${name.toLowerCase()}`);
 }
});

test('the count stays a whole number from 1 to 10000',()=>{
 const t=setup({plans:sold});const input=t.nodes.find(n=>n.props?.id==='plan-stations');
 for(const value of ['','0','-4','7.9','99999'])input.props.onChange({target:{value}});
 assert.deepEqual(t.updates.filter(u=>u.name==='stations').map(u=>u.value),[1,1,1,7,10000]);
});

test('a plan without extras cannot be picked above its limit',()=>{
 const small={...sold[0],features:{...sold[0].features,extra_pc_monthly:0}};
 const t=setup({plans:[small,sold[1]],stations:8});
 assert.equal(t.button('Get Starter').props.disabled,true);assert.match(text(t,'Starter'),/Covers up to 5 PCs or consoles/);
});

test('a cafe with no plan sees only the plans, and a preview shows only the confirm step',()=>{
 const has=(t,label)=>t.nodes.some(n=>n.props?.['aria-label']===label);
 const fresh=setup({plans:sold});
 assert.equal(has(fresh,'Current plan'),false);assert.equal(has(fresh,'Subscription sections'),false);
 assert.equal(fresh.nodes.filter(n=>n.type==='article').length,3);
 const t=setup({plans:sold,current:onStarter,preview:quote});
 assert.equal(t.nodes.filter(n=>n.type==='article').length,0);
 assert.equal(has(t,'Current plan'),false);assert.equal(has(t,'Subscription sections'),false);
 t.button('Back to plans').props.onClick();
 assert.ok(t.updates.some(u=>u.name==='preview'&&u.value===null));
});

test('autopay left on after a plan ends can still be turned off',()=>{
 const t=setup({plans:sold,current:{autopay:{status:'active',live:true,billing_cycle:'monthly',amount_paise:149900}}});
 assert.ok(t.button('Turn off autopay'));
});

test('a smaller plan is never offered as an upgrade, even when extras make it cost more',()=>{
 const growth={...onStarter,pc_limit:15,commercial_terms:{...onStarter.commercial_terms,package_name:'Growth',package_code:'hash_growth',pc_limit:15,billing_cycle:'yearly',recurring_paise:2399900}};
 const t=setup({cycle:'yearly',plans:sold,stations:15,current:growth});
 assert.equal(t.button('Upgrade to Starter'),undefined);assert.equal(t.button('Get Starter').props.disabled,true);
});

test('an active cafe can upgrade now, but not move down or change period mid-upgrade',()=>{
 const t=setup({cycle:'monthly',plans:sold,current:onStarter});
 assert.ok(!t.button('Upgrade to Growth').props.disabled);
 assert.ok(setup({cycle:'monthly',plans:sold,stations:6,current:onStarter}).nodes.some(n=>n.type==='button'&&setup().text(n)==='Add 1 PC or console'));
 const growth={...onStarter,commercial_terms:{...onStarter.commercial_terms,package_name:'Growth',package_code:'hash_growth',pc_limit:15,recurring_paise:299900}};
 const down=setup({cycle:'monthly',plans:sold,current:growth});
 assert.equal(down.button('Get Starter').props.disabled,true);assert.match(text(down,'Starter'),/after 31 Dec 2026/);
 const mixed=setup({cycle:'yearly',plans:sold,current:onStarter});
 assert.equal(mixed.button('Upgrade to Growth').props.disabled,true);assert.match(text(mixed,'Growth'),/Choose Monthly above/);
 assert.ok(!mixed.button('Switch to yearly').props.disabled);
});

test('a plan that is no longer sold stays off the cards but can be renewed as it was',async()=>{
 const old={...plan,code:'grow',name:'Grow Plan',price:2499,cyclePrices:{monthly:2499},features:{...plan.features,legacy:true,extra_pc_monthly:99}};
 const current={...activePlan,commercial_terms:{...activePlan.commercial_terms,package_name:'Grow Plan',package_code:'grow',extra_pcs:2,pc_limit:12}};
 const t=setup({plans:[...sold,old],current});
 assert.equal(t.nodes.filter(n=>n.type==='article').length,3);
 assert.match(text(t,'Your earlier plan'),/₹2,697 every month/);
 t.button('Renew Grow Plan').props.onClick();await tick();
 assert.deepEqual(JSON.parse(t.calls[0].options.body),{package_code:'grow',billing_cycle:'monthly',extra_pcs:2});
});

test('review warns about features the new plan does not include',()=>{
 const t=setup({preview:{...quote,action:'upgrade',dropped_features:['insights','tournaments']}});
 assert.match(text(t,'Review and confirm'),/does not include features you have now: Owner analytics and growth coach, Tournaments/);
});

const notice={package_code:'pro',package_name:'Pro',can_keep:false,kept:false,recurring_paise:20000,billing_cycle:'monthly',autopay:false,renews_at:'2026-12-31T00:00:00Z'};
test('a withdrawn plan says when it stops and cannot be renewed',()=>{
 const t=setup({current:activePlan,status:{plan_notice:notice}});
 assert.ok(t.nodes.some(n=>t.text(n)==='Pro has been discontinued'));
 assert.equal(t.button('Turn on autopay'),undefined);
 assert.ok(setup({current:activePlan,status:{plan_notice:{...notice,can_keep:true}}}).button('Turn on autopay'));
});

test('a payment date moved by Hash asks for approval',()=>{
 const t=setup({current:activePlan,purchases:[{...quote,state:'mandate_pending',period_start:'2027-01-20',reschedule:{approve_by:'2027-01-10'}}]});
 assert.ok(t.nodes.some(n=>t.text(n)==='Approve your new payment date: 20 Jan 2027'));assert.ok(t.button('Approve'));
});

const deal={...quote,amount_paise:19200,list_amount_paise:24000,terms:{...quote.terms,discounted_paise:19200,discount:{label:'20% off',payments_left:3,autopay:true}}};
test('a sales discount is shown before paying and autopay debits the discounted price',()=>{
 const t=setup({preview:deal});const page=text(t,'Review and confirm');
 assert.match(page,/20% off\. ₹192 instead of ₹240\..*next 3 payments\. Autopay then ends.*regular ₹240 \/ month/);
 assert.equal(t.summary(deal).recurring,19200);assert.ok(t.button('Set up autopay & pay ₹192'));
});
test('a discount for one payment is paid once',()=>{
 const t=setup({preview:{...deal,terms:{...deal.terms,discount:{label:'20% off',payments_left:1,autopay:false}}}});
 assert.equal(t.button('Set up autopay'),undefined);assert.ok(t.button('Pay ₹192 once'));
 assert.match(text(t,'Review and confirm'),/for one payment/);
});
test('the plan page names the discount, the next price and why autopay ended',()=>{
 const t=setup({current:{...activePlan,next_amount_paise:16000,discount:{label:'20% off',package_code:'pro',billing_cycle:'monthly',payments_left:2},autopay:{status:'completed',live:false,message:'Discount complete'}}});
 assert.ok(t.nodes.some(n=>t.text(n)==='Hash gave you a discount: 20% off'));
 assert.ok(t.nodes.some(n=>/On Pro, monthly billing\. It applies to your next 2 payments/.test(t.text(n))));
 assert.match(text(t,'Current plan'),/₹160 \/ month/);assert.ok(t.nodes.some(n=>t.text(n)==='Discount complete'));
});
test('a new price for running autopay asks for approval',()=>{
 const t=setup({current:activePlan,purchases:[{...deal,state:'mandate_pending',period_start:'2027-01-20',reschedule:{kind:'price',approve_by:'2027-01-10'}}]});
 assert.ok(t.nodes.some(n=>t.text(n)==='Approve your new price: ₹192'));
});

test('a demo cafe sees no plans or prices',()=>{
 const t=setup({current:{demo_access:true}});
 const page=t.nodes.map(n=>typeof n.props?.children==='string'?n.props.children:'').join(' ');
 assert.match(page,/This is a demo cafe/);assert.doesNotMatch(page,/₹/);
 assert.equal(t.button('Get Pro'),undefined);
});

test('plan buttons avoid the colour classes that Settings repaints',()=>{
 const t=setup({plans:sold,current:onStarter});
 for(const card of ['Starter','Growth','Pro']){
  const article=t.nodes.find(n=>n.type==='article'&&n.props['aria-label']===card);
  const find=n=>!n||typeof n!=='object'?null:Array.isArray(n)?n.map(find).find(Boolean):n.type==='button'?n:find(n.props?.children);
  assert.doesNotMatch(find(article).props.className,/bg-(zinc|blue|purple)-/);
 }
});

test('leaving a plan that is no longer sold says switch or upgrade, and what is lost',()=>{
 const old={...plan,code:'grow',name:'Grow Plan',price:2499,cyclePrices:{monthly:2499},features:{...plan.features,legacy:true}};
 const current={...activePlan,commercial_terms:{...activePlan.commercial_terms,package_name:'Grow Plan',package_code:'grow',recurring_paise:0,entitlements:['kiosk','passes','insights']}};
 const t=setup({plans:[...sold,old],current,stations:10});
 assert.ok(t.button('Switch to Starter'));assert.ok(t.button('Upgrade to Growth'));
 assert.match(text(t,'Starter'),/pay only for the days left until 31 Dec 2026/);
 assert.match(text(t,'Starter'),/You would lose: Passes and memberships, Owner analytics and growth coach/);
 assert.doesNotMatch(text(t,'Pro'),/You would lose/);
});
