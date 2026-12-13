const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ts=require('typescript'),React=require('react')

const lib=f=>{const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib',f),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:m,exports:m.exports,Number,Math,Array,Set,Map,Date,String,JSON});return m.exports}
function editor(cards){
 const state=[],calls=[];let index=0
 const module={exports:{}}
 const pass=({children})=>React.createElement(React.Fragment,null,children)
 const deps={'@/components/ui/button':{buttonVariants:()=>''},'@/components/ui/button-variants':{buttonVariants:()=>''},'@/components/ui/sheet':{Sheet:pass,SheetContent:pass,SheetHeader:pass,SheetTitle:pass,SheetDescription:pass},'@/components/ui/dropdown-menu':{DropdownMenu:pass,DropdownMenuTrigger:pass,DropdownMenuContent:pass,DropdownMenuItem:pass,DropdownMenuSeparator:()=>null},'lucide-react':{MoreHorizontal:()=>null},'@/components/ui/section-skeleton':{InlineSkeleton:()=>null},'@/lib/rate-card-builder':lib('rate-card-builder.ts'),'./desk-console-mapping':{ConsoleLinks:()=>null},'./rate-card-view':{RateCardsOverview:({cards,actions})=>React.createElement('div',null,cards.map(c=>React.createElement('div',{key:c.profile},actions(c))))},react:{...React,useEffect(){},useState(initial){const i=index++;if(!(i in state))state[i]=i===1?cards:i===3?false:initial;return [state[i],v=>{state[i]=typeof v==='function'?v(state[i]):v}]}},'@/src/config/env':{BOOKING_URL:''},'@/lib/credit-auth':{creditAuthHeaders:()=>({})},'@/lib/pricing-setup':lib('pricing-setup.ts'),'@/lib/rate-card-view':lib('rate-card-view.ts')}
 const tsx=f=>ts.transpileModule(fs.readFileSync(path.join(__dirname,'../app/components',f),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText
 const sheet={exports:{}}
 deps['./desk-rate-card']=module.exports;deps['./rate-card-sheet']=sheet.exports
 const context=m=>({module:m,exports:m.exports,require:n=>deps[n]||require(n),crypto:require("node:crypto").webcrypto,fetch:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return {ok:true,json:async()=>({success:true})}}})
 vm.runInNewContext(tsx('rate-card-sheet.tsx'),context(sheet))
 vm.runInNewContext(tsx('desk-rate-card.tsx'),context(module))
 // The rate card drawer is its own component: render it inline so its form is visible here.
 const inline=new Set([sheet.exports.RateCardSheet,sheet.exports.RateCardForm])
 function render(){index=0;const nodes=[];function visit(n){if(Array.isArray(n))n.forEach(visit);else if(React.isValidElement(n)){if(inline.has(n.type))return visit(n.type(n.props));nodes.push(n);visit(n.props.children)}}visit(module.exports.default({vendor:7,games:[{id:11,game_name:'PlayStation'}],baseRate:React.createElement('input',{'aria-label':'Base slot rate'})}));return nodes}
 return {render,calls}
}
test('Saved active variants are the visible rule; switching to slot pricing preserves cards',async()=>{
 const e=editor([{game_id:11,profile:'custom_ps',definition:{name:'Screen',model_name:'My model',screen_size_inches:77,game_variant:'Custom game',controllers_included:true,rules:[{min_minutes:1,max_minutes:null,min_players:1,max_players:8,amount:'100',unit_minutes:60,per_player:true}]},revision:1,is_active:true,archived:false,pricing_mode:'variants'}])
 let nodes=e.render()
 assert.ok(nodes.some(n=>n.props.role==='radiogroup'&&n.props['aria-label']==='Dashboard pricing rule'))
 assert.equal(nodes.find(n=>n.props['aria-label']==='Rate cards').props['aria-checked'],true)
 await nodes.find(n=>n.props['aria-label']==='One price per slot').props.onClick()
 nodes=e.render()
 assert.ok(!nodes.some(n=>n.props['aria-label']==='1 player rate'))
 assert.deepEqual(e.calls,[{url:'/api/vendor/7/desk-rates/mode',body:{game_id:11,mode:'slot'}}])
})
test('A new device stays on slot pricing until its first variant is saved',async()=>{
 const e=editor([]);let nodes=e.render()
 assert.equal(nodes.find(n=>n.props['aria-label']==='One price per slot').props['aria-checked'],true)
 await nodes.find(n=>n.props['aria-label']==='Rate cards').props.onClick()
 assert.equal(e.calls.length,0)
 nodes=e.render()
 assert.ok(nodes.some(n=>n.type==='form'))
 await nodes.find(n=>n.type==='form').props.onSubmit({preventDefault(){}})
 assert.equal(e.calls[0].url,'/api/vendor/7/desk-rates')
 assert.equal(e.calls[0].body.game_id,11)
 assert.match(e.calls[0].body.profile,/^custom_[a-f0-9]{32}$/)
 assert.equal(e.calls[0].body.definition.rules.length,1)
})
