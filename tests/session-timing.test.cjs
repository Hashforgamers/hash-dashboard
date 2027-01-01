const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ts=require('typescript')
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')
const module_={exports:{}}
vm.runInNewContext(ts.transpile(read('lib/session-timing.ts'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}),{module:module_,exports:module_.exports,Math})
const {lateCheckInNote,sessionTimingHref}=module_.exports
const ms=text=>Date.parse(`${text}:00+05:30`)
const clock=value=>new Date(value+330*60000).toISOString().slice(11,16)
const note=(start,end,now,late_arrival_policy='keep_end',flex_enabled=true)=>lateCheckInNote(ms(start),ms(end),ms(now),{flex_enabled,late_arrival_policy},clock)

test('A late check-in says when the gamer stops, by the cafe rule',()=>{
 const booked=['2026-12-21T20:00','2026-12-21T21:00','2026-12-21T20:13']
 assert.equal(note(...booked),'13m late. Plays 47m, until the booked end at 21:00.')
 assert.match(note(...booked,'shift_if_free'),/^13m late\. Plays the full 1h, until 21:13, or less/)
 assert.match(note(...booked,'shift_if_free',false),/until the booked end at 21:00/) // needs custom start times
})
test('The note works over midnight and stays away when nobody is late',()=>{
 const night=['2026-12-21T23:40','2026-12-22T01:40']
 assert.equal(note(...night,'2026-12-22T00:10'),'30m late. Plays 1h 30m, until the booked end at 01:40.')
 assert.match(note(...night,'2026-12-22T00:10','shift_if_free'),/full 2h, until 02:10/)
 assert.equal(note(...night,'2026-12-21T23:36'),null)
 assert.equal(note(...night,'2026-12-22T01:40'),null)
})
test('Every linkable setting is on the Session Timing page',()=>{
 const page=read('app/components/flex-booking-settings.tsx')+read('app/components/unused-time-settings.tsx')+read('app/components/extra-time-settings.tsx')
 for(const id of ['custom-start','shortest-session','duration-step','slot-overlap','late-arrival','closing-time','ending-early','extra-time','round-off']){
  assert.ok(page.includes(`"${id}"`),id)
  assert.equal(sessionTimingHref(id),`/account?section=session-timing&setting=${id}`)
 }
})
test('The End session bill links to the extra time setting on both kinds of extra time',()=>{
 const bill=read('app/components/extraBookingOverlay.tsx')
 assert.match(bill,/<SessionTimingLink setting="extra-time"/)
 assert.equal(bill.split('{extraTimeSetting}').length-1,2)
})
