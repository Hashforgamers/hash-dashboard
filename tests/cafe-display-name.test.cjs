const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
function fixture(success=true){
 const source=fs.readFileSync(require('node:path').join(__dirname,'../app/components/my-account.tsx'),'utf8');
 const tree=ts.createSourceFile('account.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const snippets=[];
 function visit(node){if(ts.isVariableDeclaration(node)&&['handleSaveBusiness'].includes(node.name.getText(tree)))snippets.push('const '+node.getText(tree)+';');ts.forEachChild(node,visit);}visit(tree);
 const calls=[];
 const scope={vendorId:1,DASHBOARD_URL:'https://test',
  businessDetails:{businessName:'Legal Pvt Ltd',displayName:''},data:{businessDetails:{businessName:'Legal Pvt Ltd',displayName:''},cafeProfile:{name:'Legal Pvt Ltd'}},
  console:{log(){},error(){}},alert(){},toast:{success(){},error(){},info(){}},
  setData:fn=>scope.data=fn(scope.data),
  api:{patch:async(url,body)=>{calls.push(JSON.parse(body));return success?{success:true,data:{displayName:'Neon Arena',publicName:'Neon Arena',businessName:'Legal Pvt Ltd'}}:{success:false,message:'Failed'};}},module:{exports:{}}};
 vm.runInNewContext(ts.transpileModule(snippets.join('\n')+'\nmodule.exports={handleSaveBusiness};',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,scope);
 return {scope,calls};
}
test('display-name save sends only branding and uses server-normalized public name',async()=>{
 const {scope,calls}=fixture();assert.equal(await scope.module.exports.handleSaveBusiness({displayName:'  Neon   Arena '}),null);
 assert.deepEqual(calls,[{displayName:'  Neon   Arena '}]);
 assert.equal(scope.data.businessDetails.businessName,'Legal Pvt Ltd');
 assert.equal(scope.data.businessDetails.displayName,'Neon Arena');
 assert.equal(scope.data.cafeProfile.name,'Neon Arena');
});
test('failed display-name save preserves confirmed profile',async()=>{
 const {scope}=fixture(false);assert.equal(await scope.module.exports.handleSaveBusiness({displayName:'Neon Arena'}),'Failed');
 assert.equal(scope.data.cafeProfile.name,'Legal Pvt Ltd');
 assert.equal(scope.data.businessDetails.displayName,'');
});
test('phone and address are saved together and leave the name alone',async()=>{
 const {scope,calls}=fixture();await scope.module.exports.handleSaveBusiness({phone:'8000000000',address:'14 Test Road, Pune'});
 assert.deepEqual(calls,[{phone:'8000000000',address:'14 Test Road, Pune'}]);
 assert.equal(scope.data.businessDetails.phone,'8000000000');assert.equal(scope.data.businessDetails.displayName,'');assert.equal(scope.data.cafeProfile.name,'Legal Pvt Ltd');
});
