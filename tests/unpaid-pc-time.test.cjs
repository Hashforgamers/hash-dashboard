const {test}=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ts=require('typescript')
const root=path.join(__dirname,'..')
function load(file){
 const module={exports:{}}
 const code=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
 vm.runInNewContext(code,{module,exports:module.exports,Date,Math,Number,String,Array,Set,Map,Object,JSON,Intl,
  require:name=>load(name.startsWith('@/')?name.slice(2)+'.ts':path.join(path.dirname(file),name+'.ts'))})
 return module.exports
}
const {mergeConsecutiveBookings,unpaidPcRun}=load('app/utils/slot-utils.tsx')
const source=ts.createSourceFile('x.tsx',fs.readFileSync(path.join(root,'app/components/current-slot.tsx'),'utf8'),ts.ScriptTarget.ES2020,true,ts.ScriptKind.TSX)
const group=source.statements.find(s=>ts.isVariableStatement(s)&&s.declarationList.declarations[0].name.text==='groupAwaitingPayment')
const context={unpaidPcRun,slotBookingIds:r=>(r.bookings||[r]).map(b=>b.bookId),out:null}
vm.runInNewContext(ts.transpile(`${group.getText()}\nout=groupAwaitingPayment`,{target:ts.ScriptTarget.ES2020}),context)
const list=rows=>Array.from(context.out(mergeConsecutiveBookings(rows)))
const run=(id,due=5000)=>({runtime_id:id,ended_at:'2026-12-24T10:00:00Z',billing:{amount_due_paise:due}})
const row=(bookId,extra={})=>({bookId,slotId:String(bookId),userId:7,username:'A',consoleType:'PC 1',consoleNumber:'1',date:'2026-12-24',startTime:'02:00 PM',endTime:'03:00 PM',awaitingPayment:true,...extra})

test('Unpaid PC time keeps its own row beside the same gamer\'s live session',()=>{
 const rows=list([row(1,{awaitingPayment:false,consoleNumber:'2'}),row(2,{runtime:run('r2')})])
 assert.equal(rows.length,2)
 assert.equal(rows.find(r=>r.bookId===2).runtime.runtime_id,'r2')
 assert.ok(!rows.find(r=>r.bookId===1).paymentDue)
})
test('Two unpaid PC runs of one gamer on one PC are two bills',()=>{
 assert.equal(list([row(1,{runtime:run('r1')}),row(2,{runtime:run('r2')})]).length,2)
})
test('Back-to-back bookings on one PC run stay one bill',()=>{
 const rows=list([row(1,{runtime:run('r1')}),row(2,{runtime:run('r1')})])
 assert.equal(rows.length,1)
 assert.deepEqual([...rows[0].billBookingIds].sort(),[1,2])
})
test('Unpaid bookings without PC time still fold into one bill',()=>{
 assert.equal(list([row(1),row(2,{date:'2026-12-23',runtime:run('r2',0)})]).length,1)
 const live=list([row(1,{awaitingPayment:false,consoleNumber:'2'}),row(2)])
 assert.equal(live.length,1);assert.equal(live[0].paymentDue,true)
})

const pick=name=>source.statements.find(s=>ts.isVariableStatement(s)&&s.declarationList.declarations[0].name.text===name).getText()
const front={mergeConsecutiveBookings,groupAwaitingPayment:context.out,normalizeLiveSlot:r=>r,out:null}
vm.runInNewContext(ts.transpile(`${pick('unpaidSessions')}\nout=unpaidSessions`,{target:ts.ScriptTarget.ES2020}),front)
test('Front Desk lists ended unpaid sessions, never live ones',()=>{
 const rows=front.out([row(1),row(2,{userId:8,username:'B',consoleNumber:'2'}),row(3,{userId:9,username:'C',consoleNumber:'3',awaitingPayment:false})])
 assert.deepEqual(Array.from(rows,r=>r.bookId).sort(),[1,2])
 assert.equal(front.out(undefined).length,0)
})
test('A gamer playing again still shows the session they have not paid for',()=>{
 const rows=front.out([row(1,{awaitingPayment:false,consoleNumber:'2'}),row(2)])
 assert.deepEqual(Array.from(rows,r=>r.bookId),[2])
})
