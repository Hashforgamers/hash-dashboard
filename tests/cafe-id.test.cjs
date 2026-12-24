const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'..','lib/cafe-id.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,require})
const {cafeIdFromToken}=mod.exports
const token=claims=>`e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`

test('A staff token gives the cafe, never the staff number',()=>{
 const staff={id:'7',name:'Asha',role:'staff',permissions:['booking.manage']}
 assert.equal(cafeIdFromToken(token({sub:'7',scope:'vendor_access',vendor_id:41,staff})),41)
 assert.equal(cafeIdFromToken(token({sub:'7',scope:'vendor_access',staff})),null)
})
test('Owner tokens still give their cafe',()=>{
 assert.equal(cafeIdFromToken(token({sub:{id:41,type:'vendor'}})),41)
 assert.equal(cafeIdFromToken(token({sub:'41'})),41)
 assert.equal(cafeIdFromToken(token({sub:'owner-41',scope:'vendor_access',vendor_id:41,staff:{role:'owner'}})),41)
})
test('A missing or broken token gives no cafe',()=>{
 for(const t of [null,undefined,'','nonsense',token({}),token({sub:'owner-41'})])assert.equal(cafeIdFromToken(t),null)
})
test('No screen reads the cafe straight from the token subject',()=>{
 const own=new Set(['transaction-table.tsx','manage-pass.tsx']) // these check vendor_id first
 const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):/\.tsx?$/.test(e.name)?[path.join(dir,e.name)]:[])
 const bad=walk(path.join(__dirname,'..','app')).filter(f=>!own.has(path.basename(f))&&/jwtDecode/.test(fs.readFileSync(f,'utf8'))&&/\.sub\??\.id/.test(fs.readFileSync(f,'utf8')))
 assert.deepEqual(bad,[])
})
