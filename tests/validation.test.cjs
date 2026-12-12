const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript')
const source=fs.readFileSync(path.join(__dirname,'../lib/validation.ts'),'utf8')
const mod={exports:{}}
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:mod,exports:mod.exports,Number,Math,String,Object,Date,URL})
const v=mod.exports

test('Indian mobile accepts 10 digits with optional +91 / 91 / 0 and normalises',()=>{
  for (const ok of ['9812345678','+919812345678','+91 98123 45678','919812345678','09812345678','98123-45678','6000000001'])
    assert.equal(v.normalizeIndianMobile(ok)?.length,10,ok)
  assert.equal(v.toE164India('098123 45678'),'+919812345678')
  assert.equal(v.phoneError('9812345678'),null)
  assert.equal(v.phoneError('011 2345 6789',{landline:true}),null)
  assert.ok(v.phoneError('011 2345 6789'))
})

test('Indian mobile rejects junk, wrong length and landline-like starts',()=>{
  for (const bad of ['98547586558998555','12345','5876543210','1234567890','9876543210','9999999999','98765432101','abc9876543210','+1 415 555 0100','00000000000','9876 54321x'])
    assert.ok(v.phoneError(bad),bad)
  assert.equal(v.phoneError('',{required:false}),null)
  assert.ok(v.phoneError(''))
})

test('email',()=>{
  assert.equal(v.emailError('owner@cafe.in'),null)
  for (const bad of ['owner','owner@','owner@cafe','a b@c.com','@cafe.com']) assert.ok(v.emailError(bad),bad)
  assert.equal(v.emailError('  ',{required:false}),null)
})

test('names need letters, sane length and no junk',()=>{
  assert.equal(v.nameError('Aarav Mehta'),null)
  assert.equal(v.nameError('श्रेया'),null)
  for (const bad of ['','a','12345','!!!!','aaaaaaaa','<script>',' x '.repeat(40)]) assert.ok(v.nameError(bad),JSON.stringify(bad))
  assert.equal(v.nameError('',{required:false}),null)
  assert.match(v.nameError('x'.repeat(3)+'y'.repeat(70),{label:'Item name',max:60}),/Item name must be at most 60/)
})

test('money: non-negative, two decimals, capped',()=>{
  assert.equal(v.amountError('120'),null);assert.equal(v.amountError('99.50'),null);assert.equal(v.amountError(0),null)
  assert.match(v.amountError('-5'),/negative/)
  assert.match(v.amountError('1.234'),/2 decimals/)
  assert.match(v.amountError('1e5'),/number/)
  assert.match(v.amountError('100001'),/at most/)
  assert.match(v.amountError('0',{allowZero:false}),/more than/)
  assert.equal(v.amountError('',{required:false}),null)
})

test('whole numbers and percent',()=>{
  assert.equal(v.intError('30',{min:1,max:720}),null)
  assert.match(v.intError('1.5'),/whole/);assert.match(v.intError('0',{min:1}),/at least 1/);assert.match(v.intError('9999',{max:720,unit:'minutes'}),/720 minutes/)
  assert.equal(v.percentError('12.5'),null);assert.ok(v.percentError('101'));assert.ok(v.percentError('-1'))
})

test('PIN',()=>{
  assert.equal(v.pinError('4821'),null);assert.equal(v.pinError('739105',{max:6}),null);assert.match(v.pinError('73910'),/4 digits/)
  for (const bad of ['12','1111','1234','9876','12a4','1234567','0000']) assert.ok(v.pinError(bad),bad)
})

test('website and date ranges',()=>{
  assert.equal(v.urlError('vortex.in'),null);assert.equal(v.urlError('https://vortex.example.com/x'),null);assert.equal(v.urlError(''),null)
  assert.ok(v.urlError('not a site'));assert.ok(v.urlError('localhost'))
  assert.equal(v.rangeError('2026-12-12','2026-12-13'),null)
  assert.match(v.rangeError('2026-12-13T10:00','2026-12-13T09:00',{label:'End date'}),/End date must be after/)
  assert.ok(v.rangeError('10:00','10:00'));assert.equal(v.rangeError('10:00','10:00',{allowEqual:true}),null)
  assert.equal(v.rangeError('',''),null)
})

test('collectErrors and input sanitisers',()=>{
  const c=v.collectErrors({a:null,b:'Bad',c:'Worse'});assert.equal(c.hasErrors,true);assert.equal(c.firstError,'Bad')
  assert.equal(v.collectErrors({a:null}).hasErrors,false)
  assert.equal(v.sanitizeAmountInput('₹1,20a.505'),'120.50')
  assert.equal(v.sanitizePhoneInput('+91 98765-43210 999'),'+919876543210')
})

test('forms use the shared validators',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')
  for (const f of [
    'app/(features)/employee-access/page.tsx',
    'app/components/gamers-credit-control.tsx',
    'app/components/cafe-managed-accounts.tsx',
    'app/components/cafe-wallet-workspace.tsx',
  ]) assert.match(read(f),/@\/lib\/validation/,f)
})
