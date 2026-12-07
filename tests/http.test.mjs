import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { solveChallenge } from 'altcha-lib'
import { deriveKey } from 'altcha-lib/algorithms/web/pbkdf2'

registerHooks({resolve(specifier,context,next){
  const name=specifier.replace(/^npm:((?:@[^/]+\/)?[^/@]+)@[^/]+/,'$1')
  return next(name,context)
}})
const config={
  APP_ORIGINS:'https://invitation.example',
  SUPABASE_URL:'https://database.example',
  SUPABASE_SERVICE_ROLE_KEY:'isolated-test-backend-key-for-wedding',
  SUPABASE_ANON_KEY:'isolated-test-public-key',
}
let handler
const savedGroups=[]
globalThis.fetch=async (input,options)=>{
  const url=new URL(input)
  assert.equal(url.origin,config.SUPABASE_URL)
  if (url.pathname==='/rest/v1/rpc/wedding_limit') return Response.json(true)
  if (url.pathname==='/rest/v1/guest_sessions') return Response.json(null)
  if (url.pathname==='/rest/v1/rpc/wedding_save_group') {
    savedGroups.push(JSON.parse(options.body).p_data)
    return Response.json(crypto.randomUUID())
  }
  assert.fail('Unexpected database request: '+url.pathname)
}
globalThis.Deno={env:{get:name=>config[name]},serve:callback=>{handler=callback}}
await import('../supabase/functions/wedding/index.ts')
const {orderInput}=await import('../supabase/functions/wedding/validation.ts')

function call(action,headers={},method='POST',body={}){
  return handler(new Request('http://localhost/functions/v1/wedding/'+action,{
    method,headers,...method==='POST'&&{body:JSON.stringify(body)},
  }))
}
test('Edge HTTP handler rejects anonymous access to private actions', async()=>{
  for(const action of ['admin-session','admin-data','admin-receipt','admin-report','admin-group','admin-group-archive',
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

test('Order validation accepts a contribution without catalog items',()=>{
  const key=crypto.randomUUID()
  const custom={items:[],key,contribution_cents:5975}
  assert.equal(orderInput.parse(custom).contribution_cents,5975)
  assert.ok(orderInput.safeParse({...custom,items:[{id:crypto.randomUUID(),quantity:1}]}).success)
  for(const amount of [undefined,0,-1,1.5,10000001]) {
    assert.equal(orderInput.safeParse({...custom,contribution_cents:amount}).success,false)
  }
})

test('RSVP and independent gift checkout verify their own submissions',async()=>{
  const key=crypto.randomUUID()
  const form={responsible_name:'Convidada Teste',phone:'11900000000',attendance_status:'yes',consent:true}
  const post=(action,body)=>call(action,{origin:config.APP_ORIGINS},'POST',body)
  const requested=await post('verify-form',{action:'rsvp',key})
  assert.equal(requested.status,200)
  const challenge=await requested.json()
  const solution=await solveChallenge({challenge,deriveKey})
  assert.ok(solution)
  const proof={challenge,solution}

  assert.equal((await post('rsvp',{group:form,key})).status,403)
  assert.equal((await post('rsvp',{group:form,key:crypto.randomUUID(),proof})).status,403)
  const identify={...form,attendance_status:'unreported'}
  assert.equal((await post('identify',{group:identify,key,proof})).status,403)
  assert.equal(savedGroups.length,0)

  const confirmed=await post('rsvp',{group:form,key,proof})
  assert.equal(confirmed.status,200)
  assert.match((await confirmed.json()).token,/^[a-f0-9]{64}$/)
  assert.equal(savedGroups[0].attendance_status,'yes')

  const giftKey=crypto.randomUUID()
  const giftChallenge=await (await post('verify-form',{action:'identify',key:giftKey})).json()
  const giftSolution=await solveChallenge({challenge:giftChallenge,deriveKey})
  const identified=await post('identify',{group:identify,key:giftKey,proof:{challenge:giftChallenge,solution:giftSolution}})
  assert.equal(identified.status,200)
  assert.equal(savedGroups[1].attendance_status,'unreported')
})
