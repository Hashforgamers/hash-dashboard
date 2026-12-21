// Loads lib/money.ts for tests that run components in a vm with stubbed imports.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/money.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const loaded={exports:{}};
vm.runInNewContext(code,{module:loaded,exports:loaded.exports,Number,Math});
Object.assign(exports,loaded.exports);
