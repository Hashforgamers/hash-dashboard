const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript')
const root=path.join(__dirname,'..')
function load(file,mocks){
 const source=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const mod={exports:{}}
 new Function('exports','module','require',source)(mod.exports,mod,n=>mocks[n]||require(n))
 return mod.exports
}
const wire=load('lib/gateway-wire.ts',{})
const tick=()=>new Promise(r=>setTimeout(r,30))

/** Stands in for Socket.IO's own WebSocket transport. */
class Plain{
 readyState='opening';query={};got=[];errors=[]
 doOpen(){this.ws={readyState:1,sent:[],send(d){this.sent.push(d)}};return this}
 doWrite(_,data){this.ws.send(data)}
 onData(data){this.got.push(data)}
 onError(reason){this.errors.push(reason)}
}
const {SealedWebSocket}=load('lib/live-socket.ts',{'engine.io-client':{WebSocket:Plain},'@/lib/gateway-wire':wire})

async function open(){const t=new SealedWebSocket();t.doOpen();await tick();return t}
async function serverKey(t){
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits']),salt=crypto.getRandomValues(new Uint8Array(16))
 const key=await wire.deriveKey(pair.privateKey,new Uint8Array(Buffer.from(t.query.k,'base64url')),salt,'hfg-live-v1')
 t.ws.onmessage({data:wire.concat(new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey)),salt).buffer})
 return key
}
async function seal(key,text){const iv=crypto.getRandomValues(new Uint8Array(12));return wire.concat(iv,new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,Buffer.from('\0'+text)))).buffer}

test('live updates are unreadable both ways and stay in order',async()=>{
 const t=await open(),key=await serverKey(t)
 const texts=Array.from({length:40},(_,i)=>`42["booking",${i},"${'x'.repeat(i*90%3000)}"]`)
 for(const box of await Promise.all(texts.map(x=>seal(key,x))))t.ws.onmessage({data:box})
 await tick();assert.deepEqual(t.got,texts)
 for(const x of texts)t.doWrite({},x)
 await tick()
 assert.ok(t.ws.sent.every(f=>typeof f!=='string'&&!Buffer.from(f).includes('booking')))
 const opened=await Promise.all(t.ws.sent.map(async f=>Buffer.from(await crypto.subtle.decrypt({name:'AES-GCM',iv:f.slice(0,12)},key,f.slice(12))).toString().slice(1)))
 assert.deepEqual(opened,texts);assert.deepEqual(t.errors,[])
})
test('a server without sealing still works',async()=>{
 const t=await open()
 t.ws.onmessage({data:'0{"sid":"a"}'});await tick()
 t.doWrite({},'40');assert.deepEqual([t.got,t.ws.sent],[['0{"sid":"a"}'],['40']])
})
test('a damaged update is reported so that Socket.IO reconnects',async()=>{
 const t=await open();await serverKey(t)
 t.ws.onmessage({data:new Uint8Array(40).buffer});await tick()
 assert.equal(t.errors.length,1);assert.deepEqual(t.got,[])
})
