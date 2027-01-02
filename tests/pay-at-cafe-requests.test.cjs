const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const ts=require('typescript');const React=require('react');
const tx=(file,extra={})=>{const module={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,file),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{module,exports:module.exports,Date,Math,Number,String,JSON,Set,...extra});return module.exports};
const lib=tx('../lib/pay-at-cafe.ts');
const request={bookingId:11,vendorId:7,batch_id:'batch-1',username:'Aarav',game:{game_name:'PC'},date:'2026-10-31',time:'05:00 PM - 06:00 PM',total_amount:120,emitted_at:'2026-10-31T11:00:00'};
function setup({allowed=true,success=true,rows=[request,{...request,bookingId:12,batch_id:'batch-2'}]}={}){
 const states=[rows,false,false,'',{},{},{},Date.parse('2026-10-31T11:07:00Z')];let index=0;const updates=[],calls=[],events=[],effects=[],listeners=new Map();
 const modules={react:{...React,useState:()=>{const i=index++;return [states[i],value=>updates.push({i,value})]},useCallback:fn=>fn,useRef:value=>({current:value}),useEffect:fn=>effects.push(fn)},
 '@/components/ui/section-skeleton':{SectionSkeleton:()=>null,InlineSkeleton:()=>null},'@/lib/utils':{cn:(...a)=>a.filter(Boolean).join(' ')},'@/lib/pay-at-cafe':lib,'@/app/components/dashboard/rail-card':{FRESH_ROW:'fresh',useFreshKeys:()=>new Set()},'@/app/hooks/useStationLabels':{useStationLabels:()=>({labelFor:id=>id===104?'PC 04':''})},
 '@/app/context/AccessContext':{useAccess:()=>({activeStaff:{id:1},can:()=>allowed})},'@/app/context/SocketContext':{useSocket:()=>({socket:{on:(event,fn)=>listeners.set(event,fn),off:event=>listeners.delete(event)},isConnected:true})},'@/src/config/env':{BOOKING_URL:'https://test'},'@/lib/credit-auth':{creditAuthHeaders:()=>({Authorization:'Bearer test'})}};
 const module={exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../app/components/pay-at-cafe-requests.tsx'),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{module,exports:module.exports,require:n=>modules[n]||require(n),AbortController,Date,Intl,Number,setTimeout:fn=>fn(),CustomEvent:class {constructor(type){this.type=type}},window:{dispatchEvent:event=>events.push(event.type),addEventListener:(event,fn)=>listeners.set(event,fn),removeEventListener:event=>listeners.delete(event)},setInterval:()=>1,clearInterval:()=>{},fetch:async(url,options)=>{calls.push({url,options});return {ok:success,json:async()=>({success,notifications:[],message:success?'':'Request already handled'})}}});
 const nodes=[];function walk(n){if(Array.isArray(n))n.forEach(walk);else if(n&&typeof n==='object'){nodes.push(n);walk(n.props?.children)}}walk(module.exports.default({vendorId:7}));
 const text=n=>Array.isArray(n)?n.map(text).join(''):n&&typeof n==='object'?text(n.props?.children):n==null||n===false?'':String(n);
 return {nodes,updates,calls,events,effects,listeners,unique:module.exports.uniqueCafeRequests,text};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const buttons=(t,label)=>t.nodes.filter(n=>n.type==='button'&&t.text(n).includes(label));

test('name fallback: real name, else gamer username, else profile handle, else masked phone, else Guest',()=>{
 assert.equal(lib.requestDisplayName('Meera Shah','9876506567','meera_4821'),'Meera Shah');
 assert.equal(lib.requestDisplayName('tqhfk56zgb','9876508407','vortexking_2210'),'vortexking_2210');
 assert.equal(lib.requestDisplayName('tqhfk56zgb','9876508407'),'tqhfk56zgb');
 assert.equal(lib.requestDisplayName('Unknown User','+91 98765 06567','ace_77'),'ace_77');
 assert.equal(lib.requestDisplayName('Unknown User','+91 98765 06567'),'•••• 6567');
 assert.equal(lib.requestDisplayName('Unknown User','+91 98765 06567',''),'•••• 6567');
 assert.equal(lib.requestDisplayName('',null,null),'Guest');
 assert.equal(lib.requestDisplayName('1304',''),'Guest');
});
test('time, duration and waiting labels',()=>{
 const now=Date.parse('2026-11-28T15:00:00Z'); // 8:30 PM IST
 assert.equal(lib.whenLabel({date:'2026-11-28',time:'09:00 PM - 10:00 PM'},now),'Today 9:00–10:00 PM · 1h');
 assert.equal(lib.whenLabel({date:'2026-11-29',start_time_24:'11:30',end_time_24:'13:00',time:'11:30 AM - 12:30 PM'},now),'Tomorrow 11:30 AM–1:00 PM · 1h 30m');
 assert.equal(lib.whenLabel({date:'2026-11-28',time:'11:30 PM - 12:30 AM'},now),'Today 11:30 PM–12:30 AM · 1h');
 assert.equal(lib.whenLabel({date:'2026-11-28',time:'N/A'},now),'Today');
 assert.equal(lib.waitingLabel('2026-11-28T14:57:00',now).text,'waiting 3m');
 assert.equal(lib.waitingLabel('2026-11-28T14:57:00',now).stale,false);
 assert.equal(lib.waitingLabel('2026-11-28T14:54:30+00:00',now).stale,true);
 assert.equal(lib.waitingLabel('2026-11-28T13:40:00Z',now).text,'waiting 1h 20m');
 assert.equal(lib.waitingLabel(new Date(now).toISOString(),now).text,'just now');
 assert.equal(lib.requestTimeRange({start_time_24:'21:00',end_time_24:'23:00',time:'09:00 PM - 10:00 PM'}),'09:00 PM - 11:00 PM');
 assert.equal(lib.newestFirst([{bookingId:1,emitted_at:'2026-11-28T10:00:00'},{bookingId:2,emitted_at:'2026-11-28T11:00:00'}])[0].bookingId,2);
});
test('batch grouping prevents duplicate requests and ignores another cafe',()=>{
 const t=setup();const result=t.unique([request,{...request,bookingId:12},{...request,bookingId:13,vendorId:8,batch_id:'else'},{...request,bookingId:0}],7);
 assert.equal(result.length,1);assert.equal(result[0].bookingId,11);
});
test('every request is listed with its own actions; no pager',()=>{
 const t=setup({rows:[request,{...request,bookingId:12,batch_id:'b2',username:'x9k2mq7zpa',customer_phone:'9000006567',assigned_console_ids:[104]},{...request,bookingId:13,batch_id:'b3',username:'Unknown User',game_username:'ace_77'},{...request,bookingId:14,batch_id:'b4',username:'Unknown User',customer_phone:'9000008407'}]});
 assert.equal(buttons(t,'Accept').length,4);assert.equal(buttons(t,'Decline').length,4);
 const all=t.text(t.nodes[0]);
 assert.ok(all.includes('x9k2mq7zpa')&&!all.includes('•••• 6567'));
 assert.ok(all.includes('ace_77')&&all.includes('•••• 8407')&&!all.includes('Unknown User'));
 assert.ok(all.includes('PC · PC 04')&&all.includes('PC · Auto-assign'));
 assert.ok(all.includes('waiting 7m'));
 assert.ok(!t.nodes.some(n=>n.props?.['aria-label']==='Next request'));
});
test('accept confirms once, refreshes authoritative queue, and updates dashboard',async()=>{
 const t=setup();const button=buttons(t,'Accept')[0];
 button.props.onClick();button.props.onClick();await tick();
 assert.equal(t.calls.length,2);assert.equal(t.calls[0].url,'https://test/api/pay-at-cafe/accept');
 assert.equal(t.calls[0].options.body,JSON.stringify({booking_id:11,vendor_id:7,action_source:'manual_dashboard'}));
 assert.equal(t.calls[1].url,'https://test/api/pay-at-cafe/pending/7');
 assert.equal(t.events.join(','),'pay-at-cafe-requests-updated,refresh-dashboard');
});
test('decline keeps the existing payload; a failure shows on that row only',async()=>{
 const t=setup({success:false});buttons(t,'Decline')[1].props.onClick();await tick();
 assert.equal(t.calls[0].url,'https://test/api/pay-at-cafe/reject');
 assert.equal(JSON.parse(t.calls[0].options.body).rejection_reason,'Rejected by vendor');
 const rowError=t.updates.filter(u=>u.i===5).map(u=>typeof u.value==='function'?u.value({}):u.value).find(v=>v['batch:batch-2']);
 assert.equal(rowError['batch:batch-2'],'Request already handled');
 assert.equal(t.updates.some(u=>u.i===0),false);assert.equal(t.events.length,0);
});
test('staff without booking permission cannot accept or decline requests',()=>{
 const t=setup({allowed:false});assert.equal(buttons(t,'Accept').length+buttons(t,'Decline').length,0);
});
test('empty state is one subtle line',()=>{
 const t=setup({rows:[]});assert.ok(t.text(t.nodes[0]).includes('No pending requests'));
});
test('customer booking events refresh the queue and listeners are cleaned up',async()=>{
 const t=setup();const cleanup=t.effects[0]();await tick();
 assert.ok(t.listeners.has('booking'));assert.ok(t.listeners.has('pay_at_cafe_accepted'));
 t.listeners.get('booking')();await tick();
 assert.equal(t.calls.length,2);
 assert.ok(t.calls.every(call=>call.url==='https://test/api/pay-at-cafe/pending/7'));
 cleanup();assert.equal(t.listeners.size,0);
});
