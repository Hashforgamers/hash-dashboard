const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const vm=require('node:vm');
function load(file){
 const out={};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
  {exports:out,Intl,Date,encodeURIComponent,require:id=>load(id.replace('@/','')+'.ts')});
 return out;
}
const p=load('lib/cafe-profile.ts');
const DAYS=['mon','tue','wed','thu','fri','sat','sun'];
const week=(open,close,over={})=>DAYS.map(day=>({day,open,close,slotDurationMinutes:30,isEnabled:true,...over[day]}));
const status=(rows,day,minutes)=>{const s=p.openStatus(rows,{day,minutes},'12h');return s&&`${s.label} ${s.detail}`;};

test('open status follows the saved hours, also past midnight',()=>{
 const rows=week('10:00','02:00',{tue:{isEnabled:false}});
 assert.equal(status(rows,0,11*60),'Open now until 2:00 AM');
 assert.equal(status(rows,1,60),'Open now until 2:00 AM'); // Monday's night on a closed Tuesday
 assert.equal(status(rows,1,120),'Closed now opens tomorrow 10:00 AM');
 assert.equal(status(rows,0,9*60),'Closed now opens 10:00 AM');
 assert.equal(status(week('09:00','09:00'),3,5),'Open now 24 hours');
 const monday=week('10:00','22:00',Object.fromEntries(DAYS.slice(1).map(d=>[d,{isEnabled:false}])));
 assert.equal(status(monday,0,23*60),'Closed now opens Mon 10:00 AM');
 assert.equal(status([],0,600),null);
 assert.equal(status(week('',''),0,600),null);
});

test('india time does not depend on the computer time zone',()=>{
 const now=p.indiaNow(new Date('2026-12-27T19:00:00Z')); // Monday 00:30 in India
 assert.equal(now.day,0);assert.equal(now.minutes,30);
});

test('weekly hours are grouped',()=>{
 assert.equal(p.weeklyHours(week('10:00','02:00')),'Every day 10:00 AM – 2:00 AM');
 assert.equal(p.weeklyHours(week('10:00','22:00',{sat:{close:'23:00'},sun:{close:'23:00'}})),'Mon–Fri 10:00 AM – 10:00 PM, Sat–Sun 10:00 AM – 11:00 PM');
 assert.equal(p.weeklyHours(week('00:00','00:00')),'Open 24 hours, every day');
 assert.equal(p.weeklyHours([]),'');
});

test('stations and starting price',()=>{
 assert.equal(p.stationSummary(['PlayStation','PC','PC','']),'2 PC, 1 PlayStation');
 assert.equal(p.priceFrom([0,60,120],30),'From ₹60 for 30 min');
 assert.equal(p.priceFrom([1200],60),'From ₹1,200 for 1 hour');
 assert.equal(p.priceFrom([100],null),'From ₹100 per slot');
 assert.equal(p.priceFrom([0,NaN],30),'');
 assert.equal(p.slotMinutes(week('10:00','22:00',{sun:{slotDurationMinutes:60}})),null);
});

test('share links carry the message and link safely',()=>{
 const text=p.shareMessage({name:'Ace & Co',address:'',hours:'',stations:'2 PC',price:''});
 assert.equal(text,'🎮 Book your gaming slot at Ace & Co\n\n🕹️ 2 PC');
 const url='https://www.hashforgamers.com/book/ace-7?utm_source=whatsapp&utm_medium=share';
 const input={name:'Ace & Co',text,url};
 const wa=new URL(p.shareHref('whatsapp',input));
 assert.equal(wa.host,'wa.me');assert.equal(wa.searchParams.get('text'),`${text}\n\nBook here: ${url}`);
 assert.equal(new URL(p.shareHref('facebook',input)).searchParams.get('u'),url);
 const x=new URL(p.shareHref('x',input)).searchParams;
 assert.equal(x.get('text'),'🎮 Book your gaming slot at Ace & Co');assert.equal(x.get('url'),url);
 assert.equal(new URL(p.shareHref('telegram',input)).searchParams.get('url'),url);
 assert.ok(p.shareHref('email',input).startsWith('mailto:?subject=Book%20a%20gaming%20slot%20at%20Ace%20%26%20Co&body='));
});
