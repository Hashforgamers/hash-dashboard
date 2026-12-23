const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/menu-photos.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const loaded={exports:{}};
vm.runInNewContext(code,{module:loaded,exports:loaded.exports});
const m=loaded.exports;
const plain=v=>JSON.parse(JSON.stringify(v));
const photo=(source,n=1)=>({url:`https://x.test/${n}.jpg`,thumb_url:`https://x.test/${n}s.jpg`,title:'Sprite',credit:'c',source});

test('short names are not searched and spaces are tidied',()=>{
  assert.equal(m.photoSearchName(' Sp '),'');
  assert.equal(m.photoSearchName('  Red   Bull '),'Red Bull');
});

test('only usable photos are kept, and an older backend gives none',()=>{
  const rows=[photo('openfoodfacts'),photo('other'),{...photo('pixabay'),url:'javascript:alert(1)'},null];
  assert.deepEqual(plain(m.parseMenuPhotos({photos:rows})),[photo('openfoodfacts')]);
  assert.deepEqual(plain(m.parseMenuPhotos({error:'Not found'})),[]);
  assert.deepEqual(plain(m.parseMenuPhotos(null)),[]);
});

test('each photo site is credited once',()=>{
  const labels=m.photoSourceLinks([photo('pixabay'),photo('pixabay',2),photo('openfoodfacts',3)]).map(s=>s.label);
  assert.deepEqual(plain(labels),['Pixabay','Open Food Facts (CC BY-SA)']);
});
