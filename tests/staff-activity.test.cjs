const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const load=(name,mocks={},globals={})=>{
  const mod={exports:{}},js=ts.transpileModule(fs.readFileSync(path.join(__dirname,`../lib/${name}.ts`),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
  vm.runInNewContext(js,{module:mod,exports:mod.exports,require:n=>mocks[n]||{},Object,String,Date,...globals});return mod.exports
}

test('a change under the shared cafe login also names the staff member',async()=>{
  const store={jwtToken:'login',rbac_access_token_v1:'staff'}
  const localStorage={getItem:k=>store[k]??null}
  const {staffNameHeader}=load('auth-session',{'jwt-decode':{jwtDecode:()=>({exp:4e9})},'@/lib/demo':{isLocalDemoToken:()=>false}},{window:{},localStorage,Map})
  const url='/api/hfg/dashboard/api/vendor/7/extra-services/category/1/menu/2'
  assert.equal(await staffNameHeader('DELETE',url,'Bearer login'),'staff')
  assert.equal(await staffNameHeader('GET',url,'Bearer login'),null)
  assert.equal(await staffNameHeader('DELETE',url,'Bearer staff'),null)              // already named
  assert.equal(await staffNameHeader('DELETE','https://other.example/api','Bearer login'),null) // never leaves this site
})

test('activity reads as plain words',()=>{
  const {activityLabel,activityDetails}=load('cafe-activity',{'./cafe-api':{rupees:p=>`₹${p/100}`}})
  assert.equal(activityLabel('menu.hidden'),'Food item switched off')
  assert.equal(activityLabel('save_new_thing'),'save new thing')
  assert.equal(activityDetails({item:'Nimbus',stock:20}),'Item: Nimbus · Stock: 20')
  assert.equal(activityDetails({item:'Nimbus',from:24,to:30}),'Item: Nimbus · Was: 24 · Now: 30')
  assert.equal(activityDetails({path:'/api/x',method:'PUT',changes:{default_price:5}}),'Changed: default price')
})
