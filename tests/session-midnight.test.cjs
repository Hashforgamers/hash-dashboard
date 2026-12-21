const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ts=require('typescript')
const root=path.join(__dirname,'..')

function load(file){
 const module={exports:{}}
 const code=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
 vm.runInNewContext(code,{module,exports:module.exports,Date,Math,Number,String,Array,Set,Map,Object,JSON,Intl,
  require:name=>load(name.startsWith('@/')?name.slice(2)+'.ts':path.join(path.dirname(file),name+'.ts'))})
 return module.exports
}
// Pull the timer helpers out of the live sessions list.
function timerHelpers(now){
 const source=ts.createSourceFile('x.tsx',fs.readFileSync(path.join(root,'app/components/current-slot.tsx'),'utf8'),ts.ScriptTarget.ES2020,true,ts.ScriptKind.TSX)
 const wanted=['IST_OFFSET_MINUTES','IST_OFFSET_MS','getIstDateKey','parseTwelveHourTime','liveRowKey','calculateElapsedTime','calculateExtraTime','calculateDuration']
 const text=source.statements.filter(s=>ts.isVariableStatement(s)&&wanted.includes(s.declarationList.declarations[0].name.text)).map(s=>s.getText()).join('\n')
 class Clock extends Date{static now(){return Date.parse(now)}}
 const context={Date:Clock,Math,Number,String,Intl,out:{}}
 vm.runInNewContext(ts.transpile(`${text}\nout={${wanted.join(',')}}`,{target:ts.ScriptTarget.ES2020}),context)
 return context.out
}

test('11:40 PM for 2 hours has no extra time before 1:40 AM and counts up after it',()=>{
 const row=['01:40 AM','2026-12-21','11:40 PM']
 assert.equal(timerHelpers('2026-12-21T23:50:00+05:30').calculateExtraTime(...row),0)
 assert.equal(timerHelpers('2026-12-22T00:30:00+05:30').calculateExtraTime(...row),0)
 assert.equal(timerHelpers('2026-12-22T01:45:00+05:30').calculateExtraTime(...row),300)
 const after=timerHelpers('2026-12-22T00:30:00+05:30')
 assert.equal(after.calculateElapsedTime('11:40 PM','2026-12-21'),50*60)
 assert.equal(after.calculateDuration('11:40 PM','01:40 AM'),7200)
 assert.equal(timerHelpers('2026-12-21T21:10:00+05:30').calculateExtraTime('09:00 PM','2026-12-21','08:00 PM'),600)
})

test('Two gamers in the same slot on two PCs keep their own clocks',()=>{
 const {liveRowKey}=timerHelpers('2026-12-21T20:00:00+05:30')
 assert.notEqual(liveRowKey({slotId:7,bookId:1,consoleId:3}),liveRowKey({slotId:7,bookId:2,consoleId:4}))
 assert.equal(liveRowKey({slotId:7,bookId:1,consoleId:3}),liveRowKey({slotId:7,bookingId:1,consoleId:3}))
})

test('Back-to-back rows of one gamer merge by real time, also over midnight',()=>{
 const {mergeConsecutiveBookings}=load('app/utils/slot-utils.tsx')
 const row=(bookId,date,startTime,endTime)=>({bookId,slotId:String(bookId),username:'A',consoleType:'PC 1',consoleNumber:'1',date,startTime,endTime})
 const shape=rows=>mergeConsecutiveBookings(rows).map(r=>[r.startTime,r.endTime,r.bookings.length])
 const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b))
 same(shape([row(2,'2026-12-22','12:00 AM','01:00 AM'),row(1,'2026-12-21','11:00 PM','12:00 AM')]),[['11:00 PM','01:00 AM',2]])
 same(shape([row(1,'2026-12-21','10:00 PM','11:40 PM'),row(2,'2026-12-21','11:40 PM','01:40 AM')]),[['10:00 PM','01:40 AM',2]])
 same(shape([row(1,'2026-12-21','02:00 PM','03:00 PM'),row(2,'2026-12-21','03:00 PM','04:00 PM')]),[['02:00 PM','04:00 PM',2]])
 assert.equal(shape([row(1,'2026-12-21','02:00 PM','03:00 PM'),row(2,'2026-12-22','02:00 PM','03:00 PM')]).length,2)
})

test('The start date follows the clock past midnight',()=>{
 const {flexStartDate,isRollingStart}=load('lib/desk-bill.ts')
 const day='2026-12-31',next='2027-01-01'
 assert.equal(flexStartDate(day,day,'now','23:40','23:40'),day)
 assert.equal(flexStartDate(day,day,'+30','00:10','23:40'),next)
 assert.equal(flexStartDate(day,day,'custom','00:30','23:50'),next)   // typed for tonight
 assert.equal(flexStartDate(day,day,'custom','23:30','23:50'),day)    // sat down 20 minutes ago
 assert.equal(flexStartDate(next,day,'custom','00:30','23:50'),next)  // date already chosen
 assert.deepEqual(['now','+15','+30','custom','slot:20:00'].map(isRollingStart),[true,true,true,false,false])
})
