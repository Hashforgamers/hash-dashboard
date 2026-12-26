const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript')
const {pathToFileURL}=require('node:url')
const root=path.join(__dirname,'..')

/** Loads a TypeScript file with its environment and imports replaced. */
function load(file,mocks,env,globals={}){
 const source=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
 const mod={exports:{}}
 new Function('exports','module','require','process',...Object.keys(globals),source)(mod.exports,mod,n=>mocks[n]||require(n),{env},...Object.values(globals))
 return mod.exports
}
const wire=load('lib/gateway-wire.ts',{},{})
const URLS={GATEWAY_DASHBOARD_URL:'https://dash.test',GATEWAY_LOGIN_URL:'https://login.test',GATEWAY_BOOKING_URL:'https://booking.test',GATEWAY_VENDOR_ONBOARD_URL:'https://onboard.test',GATEWAY_USER_ONBOARD_URL:'https://user.test'}

async function setup(backend,{clientEnv}={}){
 const {gatewayBuildEnv}=await import(pathToFileURL(path.join(root,'scripts/gateway-env.mjs')))
 const env={...URLS,...gatewayBuildEnv({...URLS,NODE_ENV:'production'}),DEMO_PROXY_SECRET:'s3'}
 const window={location:{origin:'https://dashboard.test.in'}}
 const upstream=[]
 const route=load('app/api/g/route.ts',{'@/lib/gateway-wire':wire},env,{fetch:async(url,init)=>{upstream.push({url:String(url),init});return backend(String(url),init)}})
 const client=load('lib/api-gateway.ts',{'@/lib/gateway-wire':wire},clientEnv?clientEnv(env):env,{window})
 const seen=[]
 const send=async(url,init)=>{
  if(url!=='/api/g'){seen.push({url,body:init.body});return new Response('plain')}
  const {NextRequest}=require('next/server')
  const res=await route.POST(new NextRequest('https://dashboard.test.in/api/g',{method:'POST',body:init.body,headers:{...init.headers,'x-real-ip':'9.9.9.9',cookie:'jwt=secret'}}))
  const bytes=Buffer.from(await res.arrayBuffer())
  seen.push({url,body:Buffer.from(init.body),reply:bytes,status:res.status})
  return new Response(bytes,{status:res.status,headers:res.headers})
 }
 return {client,send,seen,upstream}
}
const json=(data,init)=>new Response(JSON.stringify(data),{headers:{'content-type':'application/json','x-render-origin-server':'gunicorn'},...init})

test('a call reaches the right backend and nothing on the wire is readable',async()=>{
 const rows=Array.from({length:200},(_,id)=>({id,name:'Gamer Kumar'}))
 const {client,send,seen,upstream}=await setup(()=>json(rows))
 const res=await client.gatewayFetch('/api/hfg/booking/api/vendor/7/users?limit=8',{method:'POST',body:'{"phone":"98765"}',headers:{Authorization:'Bearer abc','Content-Type':'application/json'}},send)
 assert.deepEqual(await res.json(),rows)
 assert.equal(res.headers.get('x-render-origin-server'),null)
 assert.equal(upstream[0].url,'https://booking.test/api/vendor/7/users?limit=8')
 assert.equal(upstream[0].init.headers.get('authorization'),'Bearer abc')
 assert.equal(upstream[0].init.headers.get('cookie'),null)
 assert.equal(upstream[0].init.headers.get('x-hash-client-ip'),'9.9.9.9')
 assert.equal(Buffer.from(upstream[0].init.body).toString(),'{"phone":"98765"}')
 assert.deepEqual(seen.map(s=>s.url),['/api/g'])
 for(const word of ['98765','booking','abc','users'])assert.ok(!seen[0].body.includes(word),word)
 for(const word of ['Gamer','Kumar','json'])assert.ok(!seen[0].reply.includes(word),word)
 assert.ok(seen[0].reply.length<JSON.stringify(rows).length/2,'the answer is compressed')
})

test('error status, empty answers and pictures come through unchanged',async()=>{
 const picture=new Uint8Array([255,216,0,1,2,250])
 const {client,send}=await setup(url=>url.endsWith('/none')?new Response(null,{status:204}):url.endsWith('/pic')?new Response(picture,{headers:{'content-type':'image/jpeg','x-captured-at':'now'}}):json({error:'Vendor mismatch'},{status:403,headers:{'content-type':'application/json'}}))
 const refused=await client.gatewayFetch('/api/hfg/dashboard/x',{},send)
 assert.equal(refused.status,403);assert.equal((await refused.json()).error,'Vendor mismatch')
 assert.equal((await client.gatewayFetch('/api/hfg/dashboard/none',{method:'DELETE'},send)).status,204)
 const pic=await client.gatewayFetch('/api/hfg/dashboard/pic',{},send)
 assert.deepEqual(new Uint8Array(await pic.arrayBuffer()),picture);assert.equal(pic.headers.get('x-captured-at'),'now')
})

test('a photo upload keeps its form boundary, and a very large one uses the plain proxy',async()=>{
 const {client,send,seen,upstream}=await setup(()=>json({ok:true}))
 const form=new FormData();form.append('photo',new Blob([new Uint8Array(5000)],{type:'image/png'}),'menu.png')
 await client.gatewayFetch('/api/hfg/dashboard/upload',{method:'POST',body:form,headers:{'Content-Type':'multipart/form-data'}},send)
 const got=await new Response(upstream[0].init.body,{headers:upstream[0].init.headers}).formData()
 assert.equal(got.get('photo').size,5000);assert.equal(got.get('photo').name,'menu.png')
 const big=new FormData();big.append('photo',new Blob([new Uint8Array(4_500_000)]),'big.png')
 await client.gatewayFetch('/api/hfg/dashboard/upload',{method:'POST',body:big},send)
 assert.equal(seen.at(-1).url,'/api/hfg/dashboard/upload')
})

test('a page from an earlier version picks up the new key without sending the call twice',async()=>{
 const {gatewayBuildEnv}=await import(pathToFileURL(path.join(root,'scripts/gateway-env.mjs')))
 const old=gatewayBuildEnv({...URLS,NODE_ENV:'production'}).NEXT_PUBLIC_GATEWAY_PUBLIC_KEY
 const {client,send,upstream,seen}=await setup(()=>json({ok:1}),{clientEnv:env=>({...env,NEXT_PUBLIC_GATEWAY_PUBLIC_KEY:old})})
 assert.equal((await client.gatewayFetch('/api/hfg/login/api/login',{method:'POST',body:'{}'},send)).status,200)
 assert.deepEqual(seen.map(s=>s.status),[409,200]);assert.equal(upstream.length,1)
})

test('only the five backends can be reached',async()=>{
 const {client,send,upstream}=await setup(()=>json({}))
 assert.equal(client.isGatewayUrl('/api/hfg/evil/x'),false)
 assert.equal(client.isGatewayUrl('https://other.test/api/hfg/login/x'),false)
 assert.equal((await client.gatewayFetch('/api/hfg/evil/x',{},send)).status,400)
 await client.gatewayFetch('/api/hfg/login//evil.test/x',{},send)
 assert.ok(upstream.every(call=>call.url.startsWith('https://login.test/')))
})

test('the build switches the gateway on only when every backend is known',async()=>{
 const {gatewayBuildEnv}=await import(pathToFileURL(path.join(root,'scripts/gateway-env.mjs')))
 assert.equal(gatewayBuildEnv({...URLS,NODE_ENV:'production'}).NEXT_PUBLIC_API_GATEWAY,'true')
 assert.equal(gatewayBuildEnv({...URLS,NODE_ENV:'development'}).NEXT_PUBLIC_API_GATEWAY,'false')
 assert.equal(gatewayBuildEnv({...URLS,NODE_ENV:'production',NEXT_PUBLIC_API_GATEWAY:'false'}).NEXT_PUBLIC_API_GATEWAY,'false')
 assert.equal(gatewayBuildEnv({NODE_ENV:'production'}).NEXT_PUBLIC_API_GATEWAY,'false')
})
