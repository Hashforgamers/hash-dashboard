const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const vm=require('node:vm');
const output={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/tournament-setup.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:output,Date});
const {localDateTime,suggestedSchedule,quickTournamentStart,playerCapacity}=output;

test('Saturday shortcut finds Saturday rather than blindly adding three days',()=>{
 const start=quickTournamentStart('weekend',new Date(2026,8,21,10));
 assert.equal(start.getDay(),6);assert.equal(start.getDate(),26);assert.equal(start.getHours(),18);
 const lateSaturday=quickTournamentStart('weekend',new Date(2026,8,19,19));
 assert.equal(lateSaturday.getDate(),26);
});
test('today shortcut never starts in the past and leaves registration time',()=>{
 const now=new Date(2026,8,19,23,30);const start=quickTournamentStart('today',now);
 assert.ok(start>now);assert.ok(suggestedSchedule(start).deadline>now);
});
test('suggested schedule crosses midnight correctly',()=>{
 const start=new Date(2026,8,19,22);const schedule=suggestedSchedule(start,new Date(2026,8,19,12));
 assert.equal(schedule.end.getDate(),20);assert.equal(schedule.end.getHours(),3);
 assert.equal(schedule.deadline.getHours(),21);
});
test('capacity uses whole positive teams and respects team size',()=>{
 assert.equal(playerCapacity('16',5),'80');assert.equal(playerCapacity('8',1),'8');
 for(const value of ['', '-2','2.5','oops']) assert.equal(playerCapacity(value,5),'');
});
test('datetime input retains local hours and handles cleared values',()=>{
 assert.equal(localDateTime(new Date(2026,8,19,18,30)),'2026-09-19T18:30');
 assert.equal(localDateTime(null),'');assert.equal(localDateTime(new Date('bad')),'');
});

// ── Create / edit form ──
const {emptyForm,formErrors,formPayload,formFromEvent,feeWithPrize,nextStep,roundName,csvCell,entriesCsv}=output;
const now=new Date(2026,11,20,12);
const ready=(over={})=>({...emptyForm(),title:'Friday Cup',start:new Date(2026,11,25,18),end:new Date(2026,11,25,23),deadline:new Date(2026,11,25,17),...over});
const keys=(form)=>Object.keys(formErrors(form,now));
const plain=(value)=>JSON.parse(JSON.stringify(value));

test('the default form is free, has no prize and only needs a name and a time',()=>{
 assert.deepEqual(keys(emptyForm()),['title','start','end']);
 const form=ready();assert.deepEqual(keys(form),[]);
 const body=plain(formPayload(form));
 assert.equal(body.registration_fee,0);assert.equal(body.prize_pool,0);assert.equal(body.accept_fee_with_prize,false);
 assert.equal(body.team_size,5);assert.equal(body.capacity_player,40);assert.equal(body.allow_individual,false);
 assert.equal(new Date(body.start_at)-new Date(body.check_in_starts_at),3600000);
});
test('a fee with a prize must be accepted by the cafe; either one alone needs nothing',()=>{
 const prizes=['₹2,000','Gaming mouse',' '];
 assert.deepEqual(keys(ready({prizes})),[]);
 assert.deepEqual(keys(ready({charge:true,fee:'200'})),[]);
 const both=ready({prizes,charge:true,fee:'200'});
 assert.equal(feeWithPrize(both),true);assert.deepEqual(keys(both),['acceptFeeWithPrize']);
 const body=plain(formPayload({...both,acceptFeeWithPrize:true}));
 assert.equal(body.accept_fee_with_prize,true);assert.equal(body.prize_pool,2000);
 assert.deepEqual(body.prize_breakdown,[{rank:1,label:'',amount:2000},{rank:2,label:'Gaming mouse',amount:0}]);
});
test('sponsors are saved, copied to the next cup and checked',()=>{
 const sponsors=[{name:' Big Mouse ',url:'bigmouse.in/cup',logo:'https://cdn/x.png',main:true},{name:'Pizza',url:'',logo:'',main:false}];
 const body=plain(formPayload(ready({sponsors})));
 assert.deepEqual(body.sponsors[0],{name:'Big Mouse',url:'bigmouse.in/cup',logo_url:'https://cdn/x.png',presenter:true});
 assert.deepEqual(plain(formFromEvent({title:'x',start_at:body.start_at,end_at:body.end_at,sponsors:body.sponsors},true).sponsors),[{...sponsors[0],name:'Big Mouse'},sponsors[1]]);
 for(const bad of [{name:' '},{name:'pizza'},{name:'X',url:'not a site'},{name:'X',url:'javascript:alert(1)'}])
  assert.deepEqual(keys(ready({sponsors:[sponsors[1],{url:'',logo:'',main:false,...bad}]})),['sponsors']);
});
test('a prize is typed in one field',()=>{
 const {parsePrize}=output;
 for(const [text,amount,label] of [['5000',5000,''],['₹ 1,500',1500,''],['Rs. 500/-',500,''],['5 free hours',0,'5 free hours'],['2000 + mouse',2000,'mouse'],['',0,''],['1st pick',0,'1st pick']])
  assert.deepEqual(plain(parsePrize(text)),{amount,label},text);
 const again=formFromEvent({title:'x',start_at:'2026-12-25T12:00:00Z',end_at:'2026-12-25T17:00:00Z',prize_breakdown:[{rank:1,amount:2000,label:'mouse'},{rank:3,amount:0,label:'cap'}]});
 assert.deepEqual(plain(again.prizes),['2000 + mouse','','cap']);
 assert.deepEqual(plain(formPayload(ready({prizes:again.prizes})).prize_breakdown),[{rank:1,amount:2000,label:'mouse'},{rank:3,amount:0,label:'cap'}]);
});
test('a new tournament cannot start in the past, and gets a name from its game and day',()=>{
 const {suggestedTitle}=output;const past={...ready(),start:new Date(2026,11,20,9),deadline:null};
 assert.deepEqual(Object.keys(formErrors(past,now,true)),['start']);assert.deepEqual(keys(past),[]);
 assert.equal(suggestedTitle('Valorant',new Date(2026,11,26,18)),'Saturday Night Valorant Cup');assert.equal(suggestedTitle('BGMI',new Date(2026,11,27,11)),'Sunday BGMI Cup');
 const soon=new Date(2026,11,20,12,30);assert.equal(+suggestedSchedule(soon,now).deadline,+soon);
});
test('wrong values are named on their own field',()=>{
 assert.deepEqual(keys(ready({teams:'1'})),['teams']);
 assert.deepEqual(keys(ready({teamSize:'0'})),['teamSize']);
 assert.deepEqual(keys(ready({game:'other'})),['otherGame']);
 assert.deepEqual(keys(ready({charge:true,fee:'0'})),['fee']);
 assert.deepEqual(keys(ready({prizes:['99999999']})),['prizes']);
 assert.deepEqual(keys(ready({prizeSource:'sponsor',prizes:['5']})),['sponsor']);
 assert.deepEqual(keys(ready({end:new Date(2026,11,25,17,30)})),['end']);
 assert.deepEqual(keys(ready({deadline:new Date(2026,11,25,19)})),['deadline']);
});
test('a saved tournament opens in the form unchanged, and a copy asks for new dates',()=>{
 const form=ready({game:'other',otherGame:'Rocket League',substitutes:'1',teamSize:'3',maps:'A, B',prizes:['500'],charge:true,fee:'100',acceptFeeWithPrize:true});
 const saved={...plain(formPayload(form)),fee_prize_ack_at:'2026-12-20T00:00:00Z'};
 assert.deepEqual(plain(formFromEvent(saved)),plain(form));
 const copy=formFromEvent(saved,true);
 assert.equal(copy.start,null);assert.equal(copy.acceptFeeWithPrize,false);assert.equal(copy.title,'Friday Cup');
 // From the old form: only a total, "custom" as the game.
 const old=formFromEvent({title:'Old',game:'custom',start_at:'2026-12-25T12:00:00Z',end_at:'2026-12-25T17:00:00Z',prize_pool:5000});
 assert.equal(old.game,'other');assert.deepEqual(plain(old.prizes),['5000']);
});
test('the next step follows the day',()=>{
 const event=(status,format)=>({status,format:format||'single_elimination',start_at:new Date(2026,11,20,13).toISOString()});
 const entry=(here)=>({status:'confirmed',payment_status:'paid',checked_in_at:here?'x':null});
 const step=(event,registrations=[],matches=[],standings=[],published=false)=>nextStep({event,registrations,matches,standings},published,now);
 assert.equal(step(event('draft')).action,'publish');
 assert.equal(step(event('published')).tab,'share');
 assert.equal(step(event('published'),[entry(),entry()]).action,'Check in');
 assert.equal(step(event('ongoing'),[entry(1),entry(1)]).action,'Make bracket');
 assert.equal(step(event('ongoing'),[entry(1),entry(1)],[{winner_team_id:null}]).title,'1 match to play');
 assert.equal(step(event('ongoing'),[entry(1),entry(1)],[{winner_team_id:'a'}],[{}]).tab,'results');
 assert.equal(step(event('ongoing','points_table'),[entry(1),entry(1)],[],[{}]).tab,'play');
 assert.equal(step(event('completed'),[entry(1),entry(1)],[],[],true).title,'The results are public');
 assert.match(step({...event('canceled'),registration_fee:100},[entry()]).hint,/1 paid/);
});
test('rounds are named from the final',()=>{
 assert.equal(roundName(3,3),'Final');assert.equal(roundName(1,3),'Quarter-finals');assert.equal(roundName(1,5),'Round 1');
});
test('the entries file quotes commas and does not run formulas',()=>{
 assert.equal(csvCell('a "b", c'),'"a ""b"", c"');assert.equal(csvCell('=HYPERLINK("x")'),'"\'=HYPERLINK(""x"")"');assert.equal(csvCell('+919876512345'),'"+919876512345"');
 assert.match(entriesCsv([{team_name:'A, B',contact_name:null,contact_phone:null,contact_email:null,status:'confirmed',payment_status:'paid',created_at:'',notes:null}]),/\r\n"A, B","",/);
});
