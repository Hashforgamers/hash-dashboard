const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const vm=require('node:vm');
const out={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/photo.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{exports:out});
const {photo,originalPhoto}=out;
const original='https://res.cloudinary.com/demo/image/upload/v17/cafes/7/front.png';

test('Cloudinary photos are asked for in a small modern format',()=>{
 assert.equal(photo(original,480),'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_480/v17/cafes/7/front.png');
});

test('every other address stays as it is',()=>{
 for(const url of ['/placeholder.svg','https://cdn.example/x.png','https://res.cloudinary.com/demo/raw/upload/v1/x.pdf',
  'https://res.cloudinary.com/demo/image/upload/w_10/v1/x.png']) assert.equal(photo(url,480),url);
 assert.equal(photo(null,480),undefined);assert.equal(photo('',480),undefined);
});

test('a photo that fails falls back to the original once',()=>{
 const img={src:photo(original,480)};
 originalPhoto(original)({currentTarget:img});assert.equal(img.src,original);
 const other={src:'https://cdn.example/x.png'};let writes=0;
 originalPhoto(other.src)({currentTarget:{get src(){return 'different'},set src(v){writes++}}});assert.equal(writes,0);
});
