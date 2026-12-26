const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path')
function load(window){
 const source=fs.readFileSync(path.join(__dirname,'../lib/tv-http.ts'),'utf8')
 const mod={exports:{}}
 const handlers=[];const fakeAxios={create:()=>({interceptors:{request:{use:(fn)=>handlers.push(fn)}}})}
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,esModuleInterop:true}}).outputText,
  {window,module:mod,exports:mod.exports,require:(n)=>n==='axios'?{__esModule:true,default:fakeAxios}:n==='@/lib/view-only-axios'?{refuseInViewOnly(){}}:n.startsWith('@/lib/api-gateway')?{isGatewayUrl:()=>false}:require(n)})
 return {m:mod.exports,handlers}
}
const store=(o)=>({getItem:(k)=>o[k]??null})

test('TV calls carry the same token as PC Kiosk (RBAC first, then login)',()=>{
 const {m}=load()
 assert.equal(m.tvAuthToken(store({rbac_access_token_v1:'rbac',jwtToken:'login'})),'rbac')
 assert.equal(m.tvAuthToken(store({jwtToken:'login'})),'login')
 assert.equal(m.tvAuthToken(store({})),null)
 assert.equal(m.tvAuthToken(null),null)
})

test('the client attaches Authorization to onrender.com calls, and keeps an explicit header',()=>{
 const {handlers}=load()
 const {handlers:h}=load({localStorage:store({rbac_access_token_v1:'rbac'})})
 const out=h[0]({url:'https://hfg-dashboard.onrender.com/api/vendors/1/console-devices',headers:{}})
 assert.equal(out.headers.Authorization,'Bearer rbac')
 const kept=h[0]({url:'x',headers:{Authorization:'Bearer other'}})
 assert.equal(kept.headers.Authorization,'Bearer other')
 assert.equal(handlers.length,1)
})
