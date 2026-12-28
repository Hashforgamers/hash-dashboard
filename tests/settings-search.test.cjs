const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const load=(code,extra={})=>{const m={exports:{}};vm.runInNewContext(ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:m,exports:m.exports,...extra});return m.exports;};
const {searchSettings}=load(read('lib/settings-search.ts'));
const home=read('app/components/settings-home.tsx');
const icon=new Proxy({},{get:(_,k)=>k});
const source=home.slice(home.indexOf('export const SETTINGS_GROUPS'),home.indexOf('/** Things owners look for')).replace(': { title: string; items: SettingItem[] }[]','');
const names=[...new Set([...source.matchAll(/icon: (\w+)/g)].map(m=>m[1]))];
const {SETTINGS_GROUPS}=load(source,{DEMO_MODE:false,...Object.fromEntries(names.map(n=>[n,icon[n]]))});
const items=[...SETTINGS_GROUPS].flatMap(g=>[...g.items]);
const first=q=>searchSettings(items,q)[0]?.label;
test('the words cafes use find the right setting first',()=>{
 for(const [query,label] of [['timings','Operating Hours'],['close','Operating Hours'],['upi','Self QR & Wallet'],['photos','Cafe Gallery'],['phone','Business Details'],['insta','About & Social Accounts'],['bank','Bank Details'],['password','Owner Security'],['café name','Business Details'],['GST','GST Setup'],['plan','Subscription Details'],['maintenance','Stations Open for Booking']]) assert.equal(first(query),label,query);
});
test('every word must match, and an empty search finds nothing',()=>{
 assert.equal(searchSettings(items,'bank zebra').length,0);
 assert.equal(searchSettings(items,'  ').length,0);
});
test('old links to a settings section still open it',()=>{
 const slug=l=>l.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
 const slugs=new Set(items.map(i=>slug(i.label)));
 const files=['app/components/command-palette.tsx','app/components/profile-completion.tsx','app/components/mealsDetailmodal.tsx','app/components/subscription-manager.tsx'];
 for(const old of ['business-details','operating-hours','verified-documents','bank-details','cafe-gallery','session-timing','self-qr-wallet','payment-methods','notification-preferences','subscription-details','about-social-accounts','booking-link-qr']) assert.ok(slugs.has(old),old);
 for(const f of files) for(const m of read(f).matchAll(/section=([a-z-]+)/g)) assert.ok(slugs.has(m[1]),m[1]);
});
