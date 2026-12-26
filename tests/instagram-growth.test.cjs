const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
function load(file,mocks={}){
  const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
  const module={exports:{}};
  vm.runInNewContext(code,{module,exports:module.exports,require:name=>mocks[name]??require(name),process:{env:{}},URLSearchParams,encodeURIComponent,Intl,AbortSignal});
  return module.exports;
}
const plain=value=>JSON.parse(JSON.stringify(value));
const poster=load('lib/booking-poster.ts',{'@/lib/qr-code':{}});
const {instagramLink,instagramLinkTarget,isLinkPreview}=load('lib/instagram-link.ts',{'@/lib/booking-poster':poster});
const {waitingChats,replyActions,change}=load('lib/instagram-api.ts',{'@/src/config/env':{DASHBOARD_URL:''},'@/lib/demo':{demoInstagramAnswer:()=>null}});

test('the cafe link opens its booking page and says where it was tapped',()=>{
  const link=instagramLink('https://dashboard.hashforgamers.com/',41,'Vortex Gaming Cafe');
  assert.equal(link,'https://dashboard.hashforgamers.com/ig/vortex-gaming-cafe-41');
  assert.equal(instagramLink('https://d.test',41,'',"story"),'https://d.test/ig/41?from=story');
  assert.deepEqual(plain(instagramLinkTarget('vortex-gaming-cafe-41')),{vendorId:41,source:'bio',url:'https://www.hashforgamers.com/book/vortex-gaming-cafe-41?utm_source=instagram&utm_medium=bio'});
  assert.equal(instagramLinkTarget('41','story').source,'story');
  assert.equal(instagramLinkTarget('41','<script>').source,'bio');
});

test('a link that names no cafe goes to the list and never to another site',()=>{
  for(const cafe of ['','vortex','https://evil.test','41x','12345678901'])
    assert.deepEqual(plain(instagramLinkTarget(cafe)),{vendorId:null,source:'bio',url:'https://www.hashforgamers.com/book'});
  assert.match(instagramLinkTarget('//evil.test-41').url,/^https:\/\/www\.hashforgamers\.com\/book\/evil-test-41\?/);
});

test('link previews are not customers, the Instagram app is',()=>{
  for(const ua of ['','facebookexternalhit/1.1','Googlebot/2.1','WhatsApp/2.23','meta-externalagent/1.1']) assert.equal(isLinkPreview(ua),true,ua);
  assert.equal(isLinkPreview('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Instagram 360.0'),false);
});

const now=Date.parse('2026-12-27T12:00:00Z');
const chat=(hours,from_cafe=false)=>({id:String(hours),customer:{},last_message:{text:'hi',from_cafe,created_time:new Date(now-hours*36e5).toISOString().replace(/\.\d+Z/,'+0000')}});

test('only chats the cafe can still answer are counted, with the soonest deadline',()=>{
  assert.deepEqual(plain(waitingChats([chat(20.5),chat(3),chat(1,true),chat(30),{id:'x',customer:{},last_message:null}],now)),{count:2,soonestHours:3});
  assert.deepEqual(plain(waitingChats([],now)),{count:0,soonestHours:null});
});

test('replies become steps only when someone is waiting',()=>{
  assert.equal(replyActions({count:0,soonestHours:null},0).length,0);
  assert.equal(replyActions(null,null).length,0);
  const [dm,comments]=replyActions({count:1,soonestHours:1},2);
  assert.match(dm.detail,/in 1 hour\./);assert.equal(comments.title,'2 comments have no reply');assert.ok(dm.score>comments.score);
});

test('change is left out when there is too little to compare',()=>{
  assert.equal(change(120,100),20);assert.equal(change(50,100),-50);
  assert.equal(change(6,2),null);assert.equal(change(6,undefined),null);assert.equal(change(null,100),null);
});
