const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const vm=require('node:vm');
const out={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/analytics-details.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:out,require:()=>({})});
const {itemTotals,unsold,isItem,people,playedAt,windowHours,perDay,weekdayOf}=out;
const plain=v=>JSON.parse(JSON.stringify(v));
const item=(name,qty,revenue,user_id=1,gamer='Asha',date='2027-01-01')=>({name,category:'Drinks',qty,revenue,date,time:null,user_id,gamer,station:null,staff:null,source:'session',booking_id:1});
const report=(items,before={})=>({from:'2026-12-31',to:'2027-01-01',items,before,sales:[],menu:[
 {name:'Coke',category:'Drinks',price:40,stock:3,unit:'cans',low:5},{name:'Maggi',category:'Snacks',price:60,stock:null,unit:null,low:0},{name:'Chips',category:'Snacks',price:20,stock:9,unit:null,low:2}]});

test('items add up per name, whatever the capitals, and full returns drop out',()=>{
 const r=report([item('Coke',2,80),item('coke',1,40,null,'Walk-in'),item('Maggi',1,60),item('Maggi',-1,-60)],{Coke:{qty:1,revenue:40}});
 assert.deepEqual(plain(itemTotals(r)),[{name:'Coke',category:'Drinks',qty:3,revenue:120,before:1,buyers:2,stock:3,unit:'cans',low:true}]);
 assert.deepEqual(plain(unsold(r)).map(m=>m.name),['Maggi','Chips']);
 assert.equal(r.items.filter(isItem('COKE')).length,2);
 assert.equal(itemTotals(report([item('Coke',1,40)]))[0].before,null);   // nothing earlier to compare with
});

test('walk-ins without an account are told apart by name',()=>{
 assert.deepEqual(plain(people([item('a',1,1),item('b',1,1),item('c',1,1,null,'Ravi'),item('d',1,1,null,'ravi '),item('e',1,1,null,'Dev')])).map(g=>g.lines.length),[2,2,1]);
});

test('an hour of the week finds the sessions running in it, past midnight too',()=>{
 const s={start:'2027-01-01T22:30',end:'2027-01-02T01:00'};   // a Friday night
 assert.equal(weekdayOf('2027-01-01'),'Fri');
 assert.deepEqual([['Fri',[22]],['Friday',[21]],['Saturday',[0]],['Sat',[1]],['Fri',[0]]].map(([d,h])=>playedAt(s,d,h)),[true,false,true,false,false]);
 assert.deepEqual(plain(windowHours('6 PM–9 PM')),[18,19,20]);
 assert.deepEqual(plain(windowHours('11 PM–2 AM')),[23,0,1]);
 assert.deepEqual(plain(windowHours('?')),[]);
});

test('days without sales stay in the chart',()=>{
 assert.deepEqual(plain(perDay('2026-12-30','2027-01-01',[item('a',1,5),item('b',1,7)],i=>i.date,i=>i.revenue)).map(d=>d.value),[0,0,12]);
});
