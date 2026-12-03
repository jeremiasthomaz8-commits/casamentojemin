import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

registerHooks({resolve(specifier,context,next){
  const name=specifier.startsWith('npm:') ? specifier.slice(4,specifier.lastIndexOf('@')) : specifier
  return next(name,context)
}})
const config={
  APP_ORIGINS:'https://invitation.example',
  SUPABASE_URL:'https://database.example',
  SUPABASE_SERVICE_ROLE_KEY:'isolated-test-backend-key',
  SUPABASE_ANON_KEY:'isolated-test-public-key',
}
let handler
globalThis.Deno={env:{get:name=>config[name]},serve:callback=>{handler=callback}}
await import('../supabase/functions/wedding/index.ts')

function call(action,headers={},method='POST'){
  return handler(new Request('http://localhost/functions/v1/wedding/'+action,{
    method,headers,...method==='POST'&&{body:'{}'},
  }))
}
test('Edge HTTP handler rejects anonymous access to private actions', async()=>{
  for(const action of ['admin-session','admin-data','admin-receipt','admin-report','admin-group',
    'admin-settings','admin-external','admin-reconcile','admin-catalog','admin-retention','admin-upload']){
    const response=await call(action)
    assert.equal(response.status,403,action)
    assert.equal(response.headers.get('Cache-Control'),'no-store')
  }
})
test('Edge HTTP handler rejects missing or malformed guest capabilities',async()=>{
  for(const action of ['guest','order','claim']){
    assert.equal((await call(action)).status,401,action)
    assert.equal((await call(action,{'x-guest-token':'invalid'})).status,401,action)
  }
})
test('Edge HTTP handler only advertises configured browser origins',async()=>{
  const wrong=await call('public',{origin:'https://unrelated.example'},'OPTIONS')
  assert.equal(wrong.status,403)
  assert.equal(wrong.headers.get('Access-Control-Allow-Origin'),null)
  const allowed=await call('public',{origin:config.APP_ORIGINS},'OPTIONS')
  assert.equal(allowed.status,204)
  assert.equal(allowed.headers.get('Access-Control-Allow-Origin'),config.APP_ORIGINS)
})
