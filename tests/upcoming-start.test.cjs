const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');

// The console picker behind Start on the Front Desk (booking-actions.tsx).
function load(){
  const pass=tag=>({children})=>React.createElement(tag,null,children);
  const modules={
    react:React,'react/jsx-runtime':require('react/jsx-runtime'),
    'lucide-react':new Proxy({},{get:()=>()=>null}),
    '@/components/ui/button-variants':{buttonVariants:()=>''},
    '@/lib/utils':{cn:(...c)=>c.filter(Boolean).join(' ')},
    '@/app/hooks/useStationLabels':{useStationLabels:()=>({labelFor:(id,name)=>name})},
    '@/components/ui/dialog':{Dialog:({open,children})=>open?children:null,DialogContent:pass('div'),DialogDescription:pass('p'),DialogTitle:pass('h2')},
    '@/components/ui/section-skeleton':{SectionSkeleton:()=>React.createElement('i',null,'Loading consoles')},
  };
  const exports={};
  const source=fs.readFileSync(path.join(__dirname,'../app/components/session-console-dialog.tsx'),'utf8');
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText;
  vm.runInNewContext(code,{exports,require:name=>{assert.ok(name in modules,name);return modules[name];}});
  return exports.SessionConsoleDialog;
}
const consoles=[{consoleId:9,consoleModelNumber:'PC 9',brand:'Asus'},{consoleId:10,consoleModelNumber:'PC 10',brand:'Asus'}];
const props=(over={})=>({open:true,onClose(){},consoles,selectedIds:[],requiredCount:1,system:'PC',loading:false,submitting:false,error:'',onSelect(){},onRetry(){},onStart(){},...over});
const html=over=>renderToStaticMarkup(React.createElement(load(),props(over)));
const startDisabled=markup=>{
  const button=markup.match(/<button[^>]*>(?:(?!<\/button>).)*(?:Start session|Starting session…)<\/button>/g).pop();
  return /disabled=""/.test(button.slice(0,button.indexOf('>')));
};

test('Start opens the console picker and waits for a station before it can submit',()=>{
  assert.equal(html({open:false}),'');
  assert.match(html(),/PC 9/);
  assert.equal(startDisabled(html()),true);
  assert.equal(startDisabled(html({selectedIds:[9]})),false);
});

test('Start stays off while loading, submitting or short of a squad',()=>{
  assert.equal(startDisabled(html({selectedIds:[9],loading:true})),true);
  assert.equal(startDisabled(html({selectedIds:[9],submitting:true})),true);
  assert.equal(startDisabled(html({selectedIds:[9],requiredCount:2})),true);
  assert.equal(startDisabled(html({selectedIds:[9,10],requiredCount:2})),false);
});
