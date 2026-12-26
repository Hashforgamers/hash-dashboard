const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const vm=require('node:vm');
const load=(file,deps={})=>{const out={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:out,require:(n)=>deps[n]||{},Intl,encodeURIComponent});return out;};
const {messages,reportText}=load('lib/analytics-messages.ts',{'./analytics-api':load('lib/analytics-api.ts')});

test('messages use the first name and read naturally on the last day',()=>{
 assert.match(messages.owed('Asha Rao',1250),/^Hi Asha, .*₹1,250/);
 assert.match(messages.passEnding('Dev','Monthly Pass',0),/ends today/);
 assert.match(messages.passEnding('Dev','Monthly Pass',1),/ends tomorrow/);
 assert.match(messages.passEnding('Dev','Monthly Pass',4),/ends in 4 days/);
});

const base={period:{days:30},kpis:{revenue:52000,revenue_change:12.5,gaming_revenue:43000,fnb_revenue:9000,visits:130,visits_change:-3,avg_spend_per_visit:400,gamers:61,new_gamers:14,utilization:32},
 series:[{weekday:'Fri',label:'11 Dec',revenue:1800},{weekday:'Sat',label:'12 Dec',revenue:4100}],console_types:[{name:'pc',label:'PC',revenue:30000}]};

test('the shared report covers the period in plain lines',()=>{
 const text=reportText({...base,hours:{busiest:[{day:'Saturday',window:'6 PM–9 PM'}]},money:{to_collect:{total:700}}});
 for(const line of ['Sales: ₹52,000 (+12.5%)','Visits: 130 (-3%), ₹400 each','Best day: Sat, 12 Dec with ₹4,100','Busiest: Saturday 6 PM–9 PM','Top earner: PC, ₹30,000','Still to collect: ₹700']) assert.ok(text.includes(line),line);
});

test('the report works with an older server and an empty cafe',()=>{
 const text=reportText({...base,kpis:{...base.kpis,revenue:0,revenue_change:null,visits_change:null},series:[],console_types:[]});
 assert.ok(text.includes('Sales: ₹0\n')&&!text.includes('undefined')&&!text.includes('Best day'));
});
