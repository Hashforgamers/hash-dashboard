const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const vm=require('node:vm');
const out={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/booking-poster.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
 {exports:out,process,require:()=>({})});

// An 8x8 logo: `mark` in the middle 4x4, `around` everywhere else (both RGBA).
const logo=(mark,around=[0,0,0,0])=>Array.from({length:64},(_,i)=>{
 const x=i%8,y=i>>3;return x>1&&x<6&&y>1&&y<6?mark:around;
}).flat();

test('a see-through white or silver logo goes on the dark base',()=>{
 assert.equal(out.logoBackdrop(logo([255,255,255,255]),8),'#0b0d12');
 assert.equal(out.logoBackdrop(logo([215,215,218,255]),8),'#0b0d12');
});

test('a see-through dark or mid-tone logo stays on white',()=>{
 assert.equal(out.logoBackdrop(logo([10,10,10,255]),8),'#ffffff');
 assert.equal(out.logoBackdrop(logo([200,30,40,255]),8),'#ffffff');
});

test('a logo with its own solid background continues that colour',()=>{
 assert.equal(out.logoBackdrop(logo([255,255,255,255],[150,10,20,255]),8),'rgb(150, 10, 20)');
 assert.equal(out.logoBackdrop(logo([10,10,10,255],[255,255,255,255]),8),'rgb(255, 255, 255)');
});
