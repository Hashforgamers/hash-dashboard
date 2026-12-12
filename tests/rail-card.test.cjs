const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react')
const {renderToStaticMarkup}=require('react-dom/server')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../app/components/dashboard/rail-card.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,require,Set,setTimeout,clearTimeout})
const m=mod.exports
const Icon=()=>null
const card=n=>renderToStaticMarkup(React.createElement(m.RailCard,{title:'Pay at Cafe',count:n,icon:Icon},Array.from({length:n},(_,i)=>React.createElement('button',{key:i},`row ${i}`))))
const rootClass=html=>html.match(/^<section class="([^"]+)"/)[1]
const bodyClass=html=>html.match(/<div class="(rail-card-body[^"]*)"/)[1]

test('a rail card is the same box with 0, 1 or 20 items: height comes from the rail, items scroll inside',()=>{
  const sizes=[0,1,20].map(card)
  assert.equal(new Set(sizes.map(rootClass)).size,1)
  assert.equal(new Set(sizes.map(bodyClass)).size,1)
  assert.match(rootClass(sizes[0]),/overflow-hidden/);assert.match(rootClass(sizes[0]),/min-h-0/)
  assert.match(bodyClass(sizes[0]),/overflow-y-auto/);assert.match(bodyClass(sizes[0]),/flex-1/)
  assert.doesNotMatch(rootClass(sizes[2]),/\bh-auto\b|max-h-/)
})
test('rail regions are fixed rows in the stylesheet, never content-sized',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../app/workspace.css'),'utf8')
  const block=css.slice(css.indexOf('.overview-rail {'))
  assert.match(block,/grid-template-rows:\s*minmax\(150px, 38fr\) minmax\(170px, 24fr\) minmax\(170px, 38fr\)/)
  assert.match(block,/\.rail-slot-attention \{ height: 260px; \}/)
  assert.match(block,/\.rail-slot-pay \{ height: 230px; \}/)
  assert.match(block,/\.rail-slot-coming \{ height: 300px; \}/)
  assert.doesNotMatch(block.split('@media')[1]||'',/\bauto\b(?!;)/)
})
test('only items that arrive after the first load are highlighted',()=>{
  assert.equal(m.freshKeys(null,['a','b']).size,0)
  assert.equal([...m.freshKeys(new Set(['a']),['b','a'])].join(),'b')
  assert.equal(m.freshKeys(new Set(['a','b']),['a']).size,0)
})
