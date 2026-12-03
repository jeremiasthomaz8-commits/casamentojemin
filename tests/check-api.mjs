import assert from 'node:assert/strict'

const { WEDDING_TEST_URL:url, WEDDING_TEST_PUBLISHABLE_KEY:key, WEDDING_TEST_UNLISTED_JWT:unlisted,
  WEDDING_TEST_GROOM_JWT:groom, WEDDING_TEST_BRIDE_JWT:bride, WEDDING_TEST_GUEST_TOKEN_A:a,
  WEDDING_TEST_ORDER_B:otherOrder } = process.env
if (!url || !key) throw new Error('Set the staging Supabase URL and publishable key.')
function call(path,{jwt,token,body={},method='POST'}={}) {
  return fetch(url.replace(/\/$/,'')+path,{method,headers:{
    apikey:key,...jwt&&{Authorization:'Bearer '+jwt},...token&&{'x-guest-token':token},
    ...!(body instanceof FormData)&&{'Content-Type':'application/json'},
  },...method==='POST'&&{body:body instanceof FormData?body:JSON.stringify(body)}})
}
function edge(action,parameters){return call('/functions/v1/wedding/'+action,parameters)}
for(const table of ['rsvp_groups','guest_sessions','gift_orders','payments','payment_settings','audit_logs']){
  const response=await call('/rest/v1/'+table+'?select=*',{method:'GET'})
  if(response.ok)assert.deepEqual(await response.json(),[],table)
  else assert.ok([401,403,404].includes(response.status),table)
}
for(const action of ['admin-session','admin-data','admin-report','admin-receipt','admin-settings','admin-reconcile']){
  assert.equal((await edge(action)).status,403,action)
  if(unlisted)assert.equal((await edge(action,{jwt:unlisted})).status,403,action)
}
for(const jwt of [groom,bride]) if(jwt){
  assert.equal((await edge('admin-session',{jwt})).status,200)
  const response=await edge('admin-report',{jwt,body:{kind:'attendance'}})
  assert.equal(response.status,200)
  assert.equal(response.headers.get('Content-Type'),'application/pdf')
}
const publicData=await edge('public')
assert.equal(publicData.status,200)
const raw=await publicData.text()
for(const phrase of ['"pix_key"','"initial_quantity"','"receipt_storage_path"','"verified_amount_cents"'])assert.ok(!raw.includes(phrase),phrase)
assert.equal((await edge('guest')).status,401)
if(a&&otherOrder){
  const form=new FormData();form.set('order',otherOrder)
  const response=await fetch(url.replace(/\/$/,'')+'/functions/v1/wedding/claim',{
    method:'POST',headers:{apikey:key,'x-guest-token':a},body:form,
  })
  assert.equal(response.status,404,'Guest A must not claim an order owned by guest B')
}
console.log('Direct API authorization checks passed')
