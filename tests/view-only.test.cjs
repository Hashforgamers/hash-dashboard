const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const compile=file=>ts.transpileModule(read(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
function load(file,mocks={},globals={}){
  const module={exports:{}};
  vm.runInNewContext(compile(file),{module,exports:module.exports,require:name=>mocks[name]??require(name),...globals});
  return module.exports;
}
function setup(clicked=true){
  const events=[];let sent=0;
  const window={navigator:{userActivation:{isActive:clicked}},dispatchEvent:e=>events.push(e.type),
    fetch:async()=>{sent++;return new Response('{}')}};
  const globals={window,CustomEvent:class{constructor(type){this.type=type}},Response,Request,Headers,URL,AbortController,setTimeout,clearTimeout,localStorage:{getItem:()=>null}};
  const view=load('lib/view-only.ts',{react:{useSyncExternalStore:()=>false}},globals);
  const viewAxios=load('lib/view-only-axios.ts',{'@/lib/view-only':view});
  return {view,viewAxios,window,globals,events,get sent(){return sent}};
}
const base='https://api.test';

test('off by default: writes go out as before',()=>{
  const {view}=setup();
  assert.equal(view.viewOnlyRefusal('POST',base+'/api/newBooking/vendor/7','{}'),null);
});

test('view only refuses bookings, money, sessions, settings and PC or TV control',()=>{
  const {view,events}=setup();view.setViewOnly(true);
  for(const [method,url] of [['POST','/api/newBooking/vendor/7'],['POST','/api/cafe/7/wallets/3/topups'],['POST','/api/cafe/7/extensions/9/staff-end'],
    ['POST','/api/cafe/7/shifts/open'],['POST','/api/cafe/7/pc-commands'],['POST','/api/bookings/cancel'],['PUT','/api/vendor/7/console-screen-sizes'],
    ['PATCH','/api/dashboard/orders/1'],['DELETE','/api/console/7/1'],['POST','/api/pass/redeem/dashboard'],['POST','/api/booking/5/settle-pending'],
    ['POST','/api/vendor/7/access/staff'],['PUT','/api/vendor/7/access/role-permissions']])
    assert.equal(view.viewOnlyRefusal(method,base+url)?.code,'view_only',`${method} ${url}`);
  assert.ok(events.length&&events.every(type=>type==='hash:view-only-blocked'));
});

test('reads, quotes and sign-in keep working, also through the /api/hfg proxy',()=>{
  const {view}=setup();view.setViewOnly(true);
  for(const [method,url] of [['GET','/api/cafe/7/shifts/current'],['POST','/api/getSlotsBatch/vendor/7?refresh=1'],['POST','/api/vendor/7/desk-consoles/2/available'],
    ['POST','/api/vendor/7/flex-booking/quote'],['POST','/api/vendor/7/access/unlock?t=1'],['POST','/api/vendor/7/access/session/owner?t=1'],
    ['POST','/api/validatePin?t=1'],['POST','/api/refresh-token'],['POST','/api/cafe/7/logout']])
    for(const host of [base,'/api/hfg/dashboard']) assert.equal(view.viewOnlyRefusal(method,host+url),null,`${method} ${host}${url}`);
});

test('the Shop is told apart by its operation',()=>{
  const {view}=setup();view.setViewOnly(true);
  assert.equal(view.viewOnlyRefusal('POST','/api/shop',JSON.stringify({op:'products'})),null);
  for(const body of [JSON.stringify({op:'checkout.pay'}),JSON.stringify({op:'cart.add'}),'not json',undefined])
    assert.ok(view.viewOnlyRefusal('POST','/api/shop',body));
});

test('background calls are refused quietly',()=>{
  const {view,events}=setup(false);view.setViewOnly(true);
  assert.ok(view.viewOnlyRefusal('POST',base+'/api/x'));assert.equal(events.length,0);
});

test('fetch and both axios clients never send a write in view only',async()=>{
  const s=setup();const axios=require('axios');const interceptors=[];
  const fakeAxios={defaults:{headers:{common:{}}},interceptors:{request:{use:f=>interceptors.push(f)},response:{use(){}}},create:()=>({interceptors:{request:{use:f=>interceptors.push(f)}}})};
  const auth={shouldAttachAuth:()=>false,ensureFreshLoginToken:async()=>null,getPreferredAuthToken:()=>null,renewRequestAuthorization:async v=>v,staffNameHeader:async()=>null};
  const demo={demoInstagramAnswer:()=>null,shouldInterceptWrite:()=>false,isLocalDemoToken:()=>false};
  const mocks={axios:{...fakeAxios,default:fakeAxios,AxiosError:axios.AxiosError,__esModule:true},'@/lib/api-gateway':{isGatewayUrl:()=>false},'@/lib/api-gateway-axios':{},'@/lib/auth-session':auth,
    '@/lib/demo':demo,'@/lib/view-only':s.view,'@/lib/view-only-axios':s.viewAxios};
  load('lib/network-runtime.ts',mocks,s.globals).installNetworkRuntime();
  load('lib/tv-http.ts',mocks,s.globals);
  s.view.setViewOnly(true);
  const refused=await s.window.fetch(base+'/api/newBooking/vendor/7',{method:'POST',body:'{}'});
  assert.equal(refused.status,403);assert.equal((await refused.json()).code,'view_only');assert.equal(s.sent,0);
  assert.equal((await s.window.fetch(base+'/api/cafe/7/shifts/current')).status,200);assert.equal(s.sent,1);
  assert.equal(interceptors.length,2);
  for(const run of interceptors){
    await assert.rejects(async()=>run({url:base+'/api/x',method:'post',headers:{}}),e=>e.response.status===403&&e.response.data.code==='view_only');
    await run({url:base+'/api/x',method:'get',headers:{}});
  }
  s.view.setViewOnly(false);
  assert.equal((await s.window.fetch(base+'/api/newBooking/vendor/7',{method:'POST',body:'{}'})).status,200);assert.equal(s.sent,2);
});
