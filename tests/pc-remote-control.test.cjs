const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript')
const tick=()=>new Promise(r=>setImmediate(r))
/** Starts a session against a fake server, socket and browser connection that throws like Chrome does. */
async function connect(){
 const sent=[],peers=[],states=[],listeners={};let fallback=null
 class Peer{
  constructor(){this.signalingState='stable';this.localDescription=null;this.remoteDescription=null;this.candidates=[];this.id=peers.push(this)}
  addTransceiver(){} createDataChannel(){return {close(){}}}
  async createOffer(){return {type:'offer',sdp:`offer-${this.id}`}}
  async setLocalDescription(d){this.localDescription=d;this.signalingState='have-local-offer'}
  async setRemoteDescription(d){
   await tick()
   if(this.signalingState!=='have-local-offer')throw new Error('Failed to set remote answer sdp: Called in wrong state: stable')
   this.remoteDescription=d;this.signalingState='stable'
  }
  async addIceCandidate(c){if(c.candidate==='bad')throw new Error('bad candidate');this.candidates.push(c.candidate)}
  close(){this.closed=true}
 }
 const cafeCall=async(path,body)=>{if(path.endsWith('/signal'))sent.push(body);else if(path.endsWith('/end'))sent.push({type:'end'});return {session_id:'s1',ice_servers:[]}}
 const source=fs.readFileSync(require('node:path').join(__dirname,'../lib/pc-remote-control.ts'),'utf8')
 const mod={exports:{}}
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{
  module:mod,exports:mod.exports,require:n=>n==='./cafe-api'?{cafeCall}:{FILE_CHUNK:1},RTCPeerConnection:Peer,console:{warn(){}},
  setInterval:()=>1,clearInterval(){},setTimeout:fn=>{fallback=fn;return 1},clearTimeout(){},
 })
 const rd=new mod.exports.RemoteDesktop({on:(e,fn)=>{listeners[e]=fn},off(){}},{vendorId:1,consoleId:1,mode:'control'},{onState:s=>states.push(s)})
 await rd.start()
 const signal=d=>listeners['pc.remote_control.signal']({session_id:'s1',...d})
 return {sent,peers,states,signal,fallback:async()=>{fallback();await tick()},offers:()=>sent.filter(m=>m.type==='offer').map(m=>m.sdp)}
}
test('the PC repeating its answer does not break the connection',async()=>{
 const c=await connect()
 await c.signal({type:'ready'})
 await Promise.all([c.signal({type:'answer',sdp:'a1'}),c.signal({type:'answer',sdp:'a1'})]) // the repeat lands while the first is applied
 await c.signal({type:'answer',sdp:'a1-again'})
 assert.equal(c.states.includes('failed'),false);assert.equal(c.sent.some(m=>m.type==='end'),false)
 assert.equal(c.peers[0].remoteDescription.sdp,'a1')
})
test('a PC that is slow to say ready gets the same offer again, not a second connection',async()=>{
 const c=await connect()
 await c.fallback();assert.deepEqual(c.offers(),['offer-1'])
 await c.signal({type:'ready'})
 assert.deepEqual(c.offers(),['offer-1','offer-1']);assert.equal(c.peers.length,1)
 await c.signal({type:'answer',sdp:'a1'});await c.signal({type:'answer',sdp:'a2'}) // one answer per offer
 assert.equal(c.states.includes('failed'),false)
})
test('two ready messages at once make one offer',async()=>{
 const c=await connect()
 await Promise.all([c.signal({type:'ready'}),c.signal({type:'ready'})])
 assert.deepEqual(c.offers(),['offer-1']);assert.equal(c.peers.length,1)
})
test('a PC that restarts mid-connection gets a new connection and its late old answer is ignored',async()=>{
 const c=await connect()
 await c.signal({type:'ready'});await c.signal({type:'answer',sdp:'a1'});await c.signal({type:'ready'})
 assert.equal(c.peers.length,2);assert.equal(c.peers[0].closed,true)
 await c.signal({type:'answer',sdp:'a1'});assert.equal(c.peers[1].remoteDescription,null)
 await c.signal({type:'answer',sdp:'a2'});assert.equal(c.peers[1].remoteDescription.sdp,'a2')
 assert.equal(c.states.includes('failed'),false)
})
test('one unusable route does not end the session',async()=>{
 const c=await connect()
 await c.signal({type:'ready'});await c.signal({type:'candidate',candidate:{candidate:'early'}})
 await c.signal({type:'answer',sdp:'a1'});await c.signal({type:'candidate',candidate:{candidate:'bad'}});await c.signal({type:'candidate',candidate:{candidate:'late'}})
 assert.deepEqual(c.peers[0].candidates,['early','late']);assert.equal(c.states.includes('failed'),false)
})
