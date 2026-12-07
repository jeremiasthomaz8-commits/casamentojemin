import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const migrations = new URL('../supabase/migrations/',import.meta.url)
const get = async (db,query,params=[]) => (await db.query(query,params)).rows
const fixture = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key);
  create table auth.sessions (id uuid primary key,user_id uuid references auth.users(id),not_after timestamptz);
  create table auth.mfa_factors (user_id uuid references auth.users(id),status text);
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
  create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
`
const identity = (name,number,status='yes',members=[]) => ({
  responsible_name:name,match_name:name.toLowerCase(),phone:number,attendance_status:status,members,
})
const hash = () => randomUUID().replaceAll('-','')+randomUUID().replaceAll('-','')

test('Wedding migrations and transactional security rules',async context=>{
  const db=new PGlite()
  try {
    await db.exec(fixture)
    for(const file of (await readdir(migrations)).filter(name=>name.endsWith('.sql')).sort()){
      await db.exec(await readFile(new URL(file,migrations),'utf8'))
    }
    const group = async (data,key=randomUUID(),token=hash()) => (await get(db,
      'select public.wedding_save_group($1::jsonb,$2,$3) as id',[data,key,token]))[0].id
    const order = async (groupId,gift,quantity,key=randomUUID()) => (await get(db,
      'select public.wedding_create_order($1,$2,$3::jsonb,null) as id',
      [groupId,key,JSON.stringify([{id:gift,quantity}])]))[0].id
    const verify = (admin,order,amount,reference) => get(db,
      "select public.wedding_reconcile($1,$2,'verify',$3,$4,null)",[admin,order,amount,reference])
    const alice=identity('Alice Costa','11999990001','yes',[
      {full_name:'Ana Costa',attendance_status:'yes',age_group:'child'},
      {full_name:'José Costa',attendance_status:'no'},
    ])
    const bruno=identity('Bruno Silva','11999990002','no')
    const key=randomUUID(),token=hash()
    const family=await group(alice,key,token)
    const declined=await group(bruno)
    const single=await group(identity('Luiza Torres','11999990003'))
    const direct=await group(identity('Paulo Pereira','11999990004','unreported'))

    await context.test('isolates RSVPs, counts individuals and preserves idempotency',async()=>{
      assert.notEqual(family,declined)
      assert.equal(await group(alice,key,token),family)
      await assert.rejects(()=>group(bruno,key,hash()),/forbidden/)
      const [{confirmed}]=await get(db,"select count(*)::int confirmed from public.rsvp_members where attendance_status='yes'")
      assert.equal(confirmed,3)
      assert.deepEqual(await get(db,'select id from public.rsvp_members where rsvp_group_id=$1',[direct]),[])
      const duplicate=await group(identity('Alice Costa Souza','11999990001'))
      assert.notEqual(duplicate,family)
      const review=await get(db,'select duplicate_review_status from public.rsvp_groups where id in ($1,$2)',[family,duplicate])
      assert.deepEqual(review.map(row=>row.duplicate_review_status),['review','review'])
    })

    await context.test('seeds all 48 official gifts and keeps internal inventory private',async()=>{
      const fixture=JSON.parse(await readFile(new URL('../src/data/catalog.json',import.meta.url),'utf8'))
      const catalog=(await get(db,'select public.wedding_catalog() data'))[0].data
      assert.equal(catalog.length,6)
      assert.equal(catalog.flatMap(category=>category.gifts).length,48)
      assert.deepEqual(catalog.map(({name,gifts})=>[name,gifts.map(({name,price_cents})=>[name,price_cents])]),
        fixture.map(({name,gifts})=>[name,gifts.map(({name,price_cents})=>[name,price_cents])]))
      assert.ok(catalog.flatMap(category=>category.gifts).every(item=>item.available && !Object.hasOwn(item,'initial_quantity')))
    })

    const [groom,bride,stranger]=[randomUUID(),randomUUID(),randomUUID()]
    const sessions=[randomUUID(),randomUUID(),randomUUID()]
    for (const [i,person] of [groom,bride,stranger].entries()) {
      await db.query('insert into auth.users values($1)',[person])
      await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sessions[i],person])
    }
    await db.query("insert into public.admin_users(auth_user_id,full_name,role) values ($1,'Noivo teste','groom'),($2,'Noiva teste','bride')",[groom,bride])
    const [mixer]=await get(db,"select id from public.gifts where slug='batedeira-planetaria'")
    const [kettle]=await get(db,"select id from public.gifts where slug='chaleira-eletrica'")

    await context.test('enforces grants, RLS, both owners and activated MFA',async()=>{
      await db.exec('set role anon')
      try {
        await assert.rejects(()=>get(db,'select * from public.rsvp_groups'),/permission denied/)
        await assert.rejects(()=>get(db,'select public.wedding_catalog()'),/permission denied/)
        await assert.rejects(()=>get(db,'select * from public.payment_settings'),/permission denied/)
        await assert.rejects(()=>get(db,'select * from public.payments'),/permission denied/)
      } finally {await db.exec('reset role')}
      for (const [i,person] of [groom,bride,stranger].entries()) {
        await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:person,session_id:sessions[i],aal:'aal1'})])
        await db.exec('set role authenticated')
        try {
          const records=await get(db,'select id from public.rsvp_groups')
          assert.equal(records.length,i===2?0:5)
          await assert.rejects(()=>get(db,'update public.payment_settings set payment_enabled=true'),/permission denied/)
          await assert.rejects(()=>verify(person,randomUUID(),10,'INV-TEST-001'),/permission denied/)
        } finally {await db.exec('reset role')}
      }
      await db.query("insert into auth.mfa_factors values ($1,'verified')",[groom])
      for(const [level,visible] of [['aal1',false],['aal2',true]]) {
        await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:groom,session_id:sessions[0],aal:level})])
        await db.exec('set role authenticated')
        try {assert.equal((await get(db,'select id from public.rsvp_groups')).length>0,visible)}
        finally {await db.exec('reset role')}
      }
    })

    let first,second,attempt
    await context.test('locks inventory, expires reservations and preserves order snapshots',async()=>{
      await assert.rejects(()=>order(family,mixer.id,1),/pix_disabled/)
      await db.query("update public.payment_settings set pix_key=$1,pix_key_type='random',beneficiary_name='Conta de Teste',beneficiary_city='Jundiaí',payment_enabled=true",[randomUUID()])
      const results=await Promise.allSettled([order(family,mixer.id,1),order(declined,mixer.id,1)])
      assert.deepEqual(results.map(item=>item.status).sort(),['fulfilled','rejected'])
      first=results[0].value??results[1].value
      await db.query("update public.inventory_reservations set expires_at=now()-interval '1 second' where order_id=$1",[first])
      await db.query("update public.gift_orders set expires_at=now()-interval '1 second' where id=$1",[first])
      await get(db,'select public.wedding_expire()')
      second=await order(declined,mixer.id,1)
      assert.notEqual(first,second)
      await db.query("update public.gifts set price_cents=90000 where id=$1",[mixer.id])
      assert.equal((await get(db,'select unit_price_cents from public.gift_order_items where order_id=$1',[second]))[0].unit_price_cents,85000)
      attempt=randomUUID()
      const created=await order(single,kettle.id,2,attempt)
      assert.equal(await order(single,kettle.id,2,attempt),created)
    })

    await context.test('scopes claims, deduplicates receipts and counts only bank verification',async()=>{
      await assert.rejects(()=>get(db,'select public.wedding_claim($1,$2,null,null)',[family,second]),/not_found/)
      const receipt=hash()
      await get(db,'select public.wedding_claim($1,$2,$3,$4)',[declined,second,'test-receipt.pdf',receipt])
      assert.equal((await get(db,'select payment_status from public.gift_orders where id=$1',[second]))[0].payment_status,'review')
      assert.equal((await get(db,'select status from public.inventory_reservations where order_id=$1',[second]))[0].status,'held')
      await get(db,'select public.wedding_claim($1,$2,$3,$4)',[declined,second,'test-receipt-v2.pdf',hash()])
      const late=(await get(db,'select rsvp_group_id from public.gift_orders where id=$1',[first]))[0].rsvp_group_id
      await assert.rejects(()=>get(db,'select public.wedding_claim($1,$2,$3,$4)',[late,first,'duplicate.pdf',receipt]),/receipt_duplicate/)
      assert.equal((await get(db,"select count(*)::int n from public.payments where payment_status='verified'"))[0].n,0)
      await verify(groom,second,40000,'TESTBANK01')
      assert.equal((await get(db,'select payment_status from public.gift_orders where id=$1',[second]))[0].payment_status,'partial')
      await verify(bride,second,45000,'TESTBANK02')
      await verify(bride,second,45000,'TESTBANK02')
      assert.equal((await get(db,'select payment_status from public.gift_orders where id=$1',[second]))[0].payment_status,'paid')
      await assert.rejects(()=>verify(groom,first,45000,'TESTBANK02'),/transaction_duplicate/)
      assert.equal((await get(db,"select sum(verified_amount_cents)::int n from public.payments where payment_status='verified'"))[0].n,85000)
      assert.equal((await get(db,'select status from public.inventory_reservations where order_id=$1',[second]))[0].status,'fulfilled')
      assert.equal((await get(db,'select count(*)::int n from public.audit_logs where entity_id=$1',[second]))[0].n,2)
    })

    await context.test('records a custom Pix gift alone or with catalog items',async()=>{
      const create=(items,key=randomUUID())=>get(db,'select public.wedding_create_order($1,$2,$3::jsonb,null) as id',[direct,key,items])
      const key=randomUUID()
      const selection=[{amount_cents:12345}]
      const [{id:custom}]=await create(selection,key)
      assert.deepEqual(await create(selection,key),[{id:custom}])
      assert.deepEqual(await get(db,'select gift_id,gift_name_snapshot,subtotal_cents from public.gift_order_items where order_id=$1',[custom]),
        [{gift_id:null,gift_name_snapshot:'Presente de valor livre',subtotal_cents:12345}])
      assert.deepEqual(await get(db,'select gift_id from public.inventory_reservations where order_id=$1',[custom]),[])
      const [blender]=await get(db,"select id,price_cents from public.gifts where slug='liquidificador'")
      const [{id:mixed}]=await create([{id:blender.id,quantity:1}, {amount_cents:1234}])
      assert.deepEqual(await get(db,'select total_cents from public.gift_orders where id=$1',[mixed]),[{total_cents:blender.price_cents+1234}])
      assert.deepEqual(await get(db,'select gift_id from public.inventory_reservations where order_id=$1',[mixed]),[{gift_id:blender.id}])
      await assert.rejects(()=>create([{amount_cents:0}]),/invalid/)
      await assert.rejects(()=>create([{amount_cents:10000001}]),/invalid/)
      await assert.rejects(()=>create([{amount_cents:100},{amount_cents:200}]),/invalid/)
      await assert.rejects(()=>create([{id:blender.id,quantity:1,amount_cents:1}]),/invalid/)
      await verify(groom,custom,12345,'TESTBANK-CUSTOM')
      assert.deepEqual(await get(db,'select payment_status from public.gift_orders where id=$1',[custom]),[{payment_status:'paid'}])
    })

    await context.test('archives and restores guests without altering linked records',async()=>{
      const archive=(actor,id,archived)=>get(db,'select public.wedding_save_group($1::jsonb,null,null,$2,$3)',[
        {set_archived:archived},actor,id,
      ])
      const guestMembers=()=>get(db,'select * from public.rsvp_members where rsvp_group_id=$1 order by id',[family])
      const attendance=()=>get(db,'select archived_at from public.rsvp_groups where id=$1',[family])
      const originalMembers=await guestMembers()
      await assert.rejects(()=>archive(stranger,family,true),/forbidden/)
      await db.exec('set role authenticated')
      try {await assert.rejects(()=>archive(groom,family,true),/permission denied/)}
      finally {await db.exec('reset role')}
      await archive(groom,family,true)
      await archive(groom,family,true)
      assert.ok((await attendance())[0].archived_at)
      assert.deepEqual(await guestMembers(),originalMembers)
      assert.equal((await get(db,'select token_hash from public.guest_sessions where rsvp_group_id=$1',[family]))[0].token_hash,token)
      assert.equal((await get(db,"select count(*)::int n from public.audit_logs where entity_id=$1 and action='guest_archived'",[family]))[0].n,1)
      await assert.rejects(()=>order(family,kettle.id,1),/forbidden/)
      await get(db,'select public.wedding_save_group($1::jsonb,null,null,$2,$3)',[alice,bride,family])
      assert.ok((await attendance())[0].archived_at)

      await archive(bride,family,false)
      assert.equal((await attendance())[0].archived_at,null)
      assert.equal((await get(db,"select count(*)::int n from public.audit_logs where entity_id=$1 and action='guest_restored'",[family]))[0].n,1)
      await archive(groom,declined,true)
      assert.equal((await get(db,'select payment_status from public.gift_orders where id=$1',[second]))[0].payment_status,'paid')
      assert.equal((await get(db,"select sum(verified_amount_cents)::int n from public.payments where order_id=$1 and payment_status='verified'",[second]))[0].n,85000)
      await assert.rejects(()=>archive(groom,randomUUID(),true),/not_found/)
    })
  } finally {await db.close()}
})
