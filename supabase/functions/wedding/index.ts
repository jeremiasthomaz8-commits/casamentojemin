import { createClient } from 'npm:@supabase/supabase-js@2.95.3'
import { createChallenge, randomInt, verifySolution } from 'npm:altcha-lib@2.9.0'
import { deriveKey } from 'npm:altcha-lib@2.9.0/algorithms/web/pbkdf2'
import { buildPix, merchantText, validPixKey } from './pix.ts'
import { localDate, money, weddingReport } from './report.ts'
import { z, id, short, text, slug, publicGroup, groupAdmin, orderInput, reportInput, amount, reference, sort, nameKey } from './validation.ts'

const url = Deno.env.get('SUPABASE_URL')!
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
const publicKey = Deno.env.get('SUPABASE_ANON_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default
const productionOrigins = url === 'https://pxxkgisdtpiwzvaatabx.supabase.co'
  ? 'https://casamentojemin.jeremiasthomaz.com,https://casamentojemin.vercel.app'
  : ''
const origins = (Deno.env.get('APP_ORIGINS') ?? productionOrigins).split(',').map(value => value.trim()).filter(Boolean)
const guestSecret = Deno.env.get('GUEST_TOKEN_SECRET') || undefined
const options = {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}
const db = createClient(url, serviceKey, options)
const enc = new TextEncoder()
const maxReceipt = 5 * 1024 * 1024
const maxMedia = 8 * 1024 * 1024
const formAction = z.enum(['rsvp','identify'])
const proofCost = 1200
const proofCounterMax = 2400
const hexBytes = z.string().regex(/^(?:[a-f0-9]{2}){1,64}$/)
const formProof = z.object({
  challenge: z.object({
    parameters:z.object({
      algorithm:z.literal('PBKDF2/SHA-256'), cost:z.literal(proofCost), keyLength:z.literal(32),
      nonce:hexBytes, salt:hexBytes, keyPrefix:hexBytes, expiresAt:z.number().int().positive(),
    }),
    signature:hexBytes,
  }),
  solution:z.object({counter:z.number().int().min(0).max(proofCounterMax),derivedKey:hexBytes}),
})
const statusLabels: Record<string,string> = {
  awaiting:'Aguardando pagamento', awaiting_receipt:'Aguardando comprovante', review:'Em análise',
  partial:'Pagamento parcial', mismatch:'Conciliação necessária', reconciled:'Valor recebido conferido', paid:'Pagamento confirmado',
  unidentified:'Pagamento não identificado', canceled:'Cancelado', expired:'Expirado',
}
type Row = Record<string, any>

class ApiError extends Error {
  readonly code: string
  readonly status: number
  constructor(code: string, status = 400) {
    super(code)
    this.code = code
    this.status = status
  }
}
const messages: Record<string,string> = {
  forbidden:'Você não tem acesso a este conteúdo.', not_found:'O registro não está disponível.',
  invalid:'Confira os campos informados e tente novamente.', rate:'Muitas solicitações. Aguarde e tente novamente.',
  challenge:'Conclua a verificação de segurança e tente novamente.', unavailable:'Um presente ou uma quantidade ficou indisponível. Confira seu carrinho.',
  pix_disabled:'Em breve, nossa lista estará disponível para pagamento. Obrigado pelo carinho!',
  rsvp_closed:'O período de confirmação de presença está encerrado.', session:'Abra o seu link privado para continuar.',
  receipt_duplicate:'Esse comprovante já foi registrado. Se precisar de ajuda, fale com os noivos.',
  transaction_duplicate:'Essa transação bancária já foi conciliada.',
  already_verified:'O pedido contém valor verificado e precisa de conciliação.',
  already_paid:'Este pedido já está confirmado.', storage:'Não foi possível salvar o arquivo. Tente novamente.',
  file:'Escolha um arquivo compatível e dentro do limite de tamanho.',
  config:'O serviço está temporariamente indisponível. Tente novamente mais tarde.',
  generic:'Não foi possível concluir sua solicitação. Tente novamente.',
}
function result<T>(response: {data:T; error: {message:string} | null}): T {
  if (response.error) {
    const code = response.error.message
    if (code in messages) throw new ApiError(code, code==='not_found' ? 404 : code==='forbidden' ? 403 : 409)
    throw new ApiError('generic',500)
  }
  return response.data
}
function required<T>(response: {data:T|null; error: {message:string} | null}): T {
  const value = result(response)
  if (value === null) throw new ApiError('generic',500)
  return value
}
const iso = (value: string | null) => value && new Date(value).toISOString()
function pixReady(payment: Row) {
  return payment.payment_enabled && validPixKey(payment.pix_key ?? '',payment.pix_key_type ?? '') &&
    !!merchantText(payment.beneficiary_name ?? '',25) && !!merchantText(payment.beneficiary_city ?? '',15)
}
const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2,'0')).join('')
const sha = async (value: Uint8Array<ArrayBuffer>) => hex(await crypto.subtle.digest('SHA-256',value))
async function hmac(value: string) {
  const secret = guestSecret ?? serviceKey
  if (!secret || secret.length < 32) throw new ApiError('config',503)
  const key = await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const message = guestSecret === undefined ? 'wedding:guest-signing:v1:'+value : value
  return hex(await crypto.subtle.sign('HMAC',key,enc.encode(message)))
}
async function body(request: Request, max: number) {
  if (!request.body || Number(request.headers.get('content-length')) > max) throw new ApiError('invalid',413)
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.length
      if (size > max) { await reader.cancel(); throw new ApiError('invalid',413) }
      chunks.push(value)
    }
  } finally { reader.releaseLock() }
  const buffer = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { buffer.set(chunk,offset); offset += chunk.length }
  return new Response(buffer,{headers:{'Content-Type':request.headers.get('content-type') ?? ''}})
}
function formSignatureSecret(action: string, key: string) {
  return hmac('form-proof:v1:'+action+':'+key)
}
async function verifyFormProof(input: unknown, action: string, key: string) {
  const proof = formProof.safeParse(input)
  if (!proof.success) throw new ApiError('challenge',403)
  const check = await verifySolution({
    ...proof.data, deriveKey, hmacSignatureSecret:await formSignatureSecret(action,key),
  })
  if (!check.verified) throw new ApiError('challenge',403)
}
const requestIp = (req: Request) => req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'unknown'
async function limit(scope: string, max: number) {
  if (!result(await db.rpc('wedding_limit',{p_scope:await hmac(scope),p_limit:max}))) throw new ApiError('rate',429)
}
async function admin(req: Request) {
  const auth = req.headers.get('authorization')
  if (!auth?.startsWith('Bearer ')) throw new ApiError('forbidden',403)
  const scoped = createClient(url,publicKey,{...options,global:{headers:{Authorization:auth}}})
  const {data,error} = await scoped.auth.getUser(auth.slice(7))
  if (error || !data.user) throw new ApiError('forbidden',403)
  const identity = result(await scoped.from('admin_users').select('auth_user_id,full_name').eq('auth_user_id',data.user.id).eq('is_active',true).maybeSingle())
  if (!identity) throw new ApiError('forbidden',403)
  return {scoped, identity}
}
async function guest(req: Request) {
  const token = req.headers.get('x-guest-token')
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new ApiError('session',401)
  const row = result(await db.from('guest_sessions').select('rsvp_group_id').eq('token_hash',await sha(enc.encode(token)))
    .is('revoked_at',null).gt('expires_at',new Date().toISOString()).maybeSingle())
  if (!row) throw new ApiError('session',401)
  return row.rsvp_group_id as string
}
function fileKind(data: Uint8Array, allowPdf: boolean) {
  const head = Array.from(data.slice(0,12))
  if (head[0]===255 && head[1]===216 && head[2]===255 && data.at(-2)===255 && data.at(-1)===217) return ['jpg','image/jpeg']
  if (head.slice(0,8).join(',')==='137,80,78,71,13,10,26,10' && data.length>45) return ['png','image/png']
  if (!allowPdf && String.fromCharCode(...head.slice(0,4))==='RIFF' && String.fromCharCode(...head.slice(8,12))==='WEBP') return ['webp','image/webp']
  if (allowPdf && String.fromCharCode(...head.slice(0,5))==='%PDF-' && new TextDecoder().decode(data.slice(-1024)).includes('%%EOF')) return ['pdf','application/pdf']
  throw new ApiError('file',415)
}
async function storeFile(bucket: string, path: string, content: Uint8Array, mime: string) {
  const {error} = await db.storage.from(bucket).upload(path,content,{contentType:mime,upsert:false,cacheControl:bucket==='wedding-media'?'31536000':'0'})
  if (error && String(error.statusCode)!=='409' && error.message!=='The resource already exists') throw new ApiError('storage',502)
}
async function expire() { result(await db.rpc('wedding_expire')) }
async function orderDetails(groupId: string, orderId?: string) {
  let query = db.from('gift_orders').select('id,order_reference,total_cents,payment_status,expires_at,created_at,pix_snapshot,gift_order_items(gift_name_snapshot,unit_price_cents,quantity,subtotal_cents)')
    .eq('rsvp_group_id',groupId).order('created_at',{ascending:false})
  if (orderId) query = query.eq('id',orderId)
  const rows = required(await query)
  const now = Date.now()
  return rows.map(({pix_snapshot,...row}) => {
    const hasExpired = row.expires_at && Date.parse(row.expires_at)<=now
    const status = hasExpired && ['awaiting','awaiting_receipt'].includes(row.payment_status) ? 'expired' : row.payment_status
    const pix = pix_snapshot && !hasExpired && ['awaiting','awaiting_receipt'].includes(status)
      ? { beneficiary:pix_snapshot.name, instructions:pix_snapshot.instructions, code:buildPix(pix_snapshot,row.total_cents,row.order_reference) }
      : null
    return {...row,payment_status:status,pix,can_claim:!!pix_snapshot && !['paid','reconciled'].includes(status)}
  })
}
const asset = z.string().trim().max(500).refine(value => {
  if (!value) return true
  if (/^\/(?:brand\/[a-z0-9.-]+|gifts\/\d\d\.webp)$/.test(value)) return true
  return value.startsWith(url.replace(/\/$/,'')+'/storage/v1/object/public/wedding-media/')
      && /^[0-9a-f-]{36}\.(?:jpg|png|webp)$/.test(value.split('/').at(-1) ?? '')
})
const visual = z.object({
  logo:asset.optional(),monogram:asset.optional(),hero:asset.optional(),hero_alt:short.optional(),
  secondary_one:asset.optional(),secondary_one_alt:short.optional(),secondary_two:asset.optional(),secondary_two_alt:short.optional(),
  story_photo:asset.optional(),story_photo_alt:short.optional(),
  hero_intro:short.optional(),hero_copy:text.optional(),story:z.string().trim().max(14000).optional(),
  day_copy:text.optional(),gift_intro:text.optional(),timeline:z.record(z.string().regex(/^[0-6]$/),asset).optional(),
})
const dateTime = z.union([z.iso.datetime({offset:true}),z.literal('')]).nullish()
const mapsUrl = z.string().trim().max(500).refine(value => {
  if (!value) return true
  try {
    const u = new URL(value)
    return u.protocol==='https:' && !u.username && !u.password && (
      (['www.google.com','google.com','maps.google.com','www.google.com.br'].includes(u.hostname) &&
        (u.pathname.startsWith('/maps') || u.hostname==='maps.google.com')) || u.hostname==='maps.app.goo.gl')
  } catch { return false }
})
const weddingInput = z.object({
  groom_name:short.min(1),bride_name:short.min(1),wedding_date:z.iso.date(),
  ceremony_time:z.string().regex(/^$|^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/),
  venue_name:short.min(1),city:short.min(1),venue_address:short,maps_url:mapsUrl,rsvp_deadline:dateTime,
  rsvp_enabled:z.boolean(),gifts_enabled:z.boolean(),dress_code:short,parking:text,additional_information:text,
  retention_days:z.number().int().min(30).max(730),visual,
})
const paymentInput = z.object({
  pix_key:z.string().trim().max(77),pix_key_type:z.enum(['','random','email','phone','cpf','cnpj']),
  beneficiary_name:short,beneficiary_city:short,payment_enabled:z.boolean(),payment_instructions:text,
  reservation_minutes:z.number().int().min(5).max(1440),
})
async function paginate(scoped: typeof db, table: string, fields: string, primary = 'id'): Promise<Row[]> {
  const pages: Row[] = []
  for (let start=0;;start+=500) {
    const rows = required(await scoped.from(table).select(fields).order(primary).range(start,start+499))
    pages.push(...rows as unknown as Row[])
    if (rows.length<500) return pages
  }
}
async function adminRecords(scoped: typeof db) {
  const [groups,orders,settings,payment,categories,gifts,gallery,audit,administrators] = await Promise.all([
    paginate(scoped,'rsvp_groups','*,rsvp_members(*)'),
    paginate(scoped,'gift_orders','id,rsvp_group_id,order_reference,total_cents,payment_status,expires_at,created_at,updated_at,contributor_message,admin_notes,gift_order_items(*),payments(*),inventory_reservations(*)'),
    scoped.from('wedding_settings').select('*').single(),scoped.from('payment_settings').select('*').single(),
    paginate(scoped,'gift_categories','*'), paginate(scoped,'gifts','*'),paginate(scoped,'gallery_images','*'),
    paginate(scoped,'audit_logs','*'),paginate(scoped,'admin_users','auth_user_id,full_name','auth_user_id'),
  ])
  return {groups,orders,settings:required(settings),payment:required(payment),categories,gifts,gallery,audit,administrators}
}
async function makeReport(scoped: typeof db, data: unknown) {
  const filters = reportInput.parse(data)
  const {groups,orders,settings} = await adminRecords(scoped)
  const byId = new Map(groups.map(row=>[row.id,row]))
  const name = (row:Row) => byId.get(row.rsvp_group_id)?.responsible_name ?? 'Convidado'
  const matches = (...values: string[]) => !filters.query || values.some(value=>nameKey(value).includes(nameKey(filters.query!)))
  const inDates = (value: string) => {
    const date = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value))
    return (!filters.from || date>=filters.from) && (!filters.to || date<=filters.to)
  }
  const groupRows = groups.filter(row => !row.archived_at && !row.anonymized_at && inDates(row.created_at) &&
    matches(row.responsible_name,...row.rsvp_members.map((member:Row)=>member.full_name)))
  const orderLines = (row:Row) => row.gift_order_items.map((item:Row)=>item.quantity + ' × ' + item.gift_name_snapshot)
  const verified = (row:Row) => row.payments.filter((p:Row)=>p.payment_status==='verified')
  let rows: {name:string;detail?:string;lines?:string[]}[] = []
  let summary = ''
  if (filters.kind==='attendance') {
    rows = groupRows.flatMap(group => group.rsvp_members.filter((member:Row)=>member.attendance_status==='yes')
      .map((member:Row)=>({name:member.full_name,detail:group.rsvp_members.length>1?'Família de '+group.responsible_name:undefined})))
    rows.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
    summary = 'Total de pessoas confirmadas: ' + rows.length
  } else if (filters.kind==='received') {
    let received = 0
    rows = orders.filter(row=>matches(name(row),row.order_reference) && (!filters.status || row.payment_status===filters.status))
      .flatMap(row=>verified(row).filter((p:Row)=>inDates(p.confirmed_at)).map((p:Row)=>{
        received+=p.verified_amount_cents
        return {name:name(row),detail:row.order_reference+' | '+money(p.verified_amount_cents)+' | '+localDate(p.confirmed_at),lines:orderLines(row)}
      }))
    summary = 'Total efetivamente recebido: ' + money(received)
  } else if (filters.kind==='pending') {
    let pending = 0
    rows = orders.filter(row=>!['paid','reconciled','canceled'].includes(row.payment_status) && inDates(row.created_at) &&
      matches(name(row),row.order_reference) && (!filters.status || row.payment_status===filters.status)).map(row=>{
      const balance=Math.max(0,row.total_cents-verified(row).reduce((sum:number,p:Row)=>sum+p.verified_amount_cents,0))
      pending+=balance
      return {name:name(row),detail:row.order_reference+' | '+statusLabels[row.payment_status]+' | Saldo '+money(balance),lines:orderLines(row)}
    })
    summary = 'Saldo dos pedidos listados: ' + money(pending)
  } else {
    rows = groupRows.filter(row=>!filters.status || row.attendance_status===filters.status).map(row=>({
      name:row.responsible_name,detail:[row.phone,row.email].filter(Boolean).join(' | '),
      lines:[...row.rsvp_members.map((member:Row)=>member.full_name+' · '+(member.attendance_status==='yes'?'Confirmado':'Não comparecerá')),
        ...orders.filter(order=>order.rsvp_group_id===row.id).flatMap(order=>[order.order_reference+' | '+statusLabels[order.payment_status] +
          ' | Recebido '+money(verified(order).reduce((sum:number,p:Row)=>sum+p.verified_amount_cents,0)),...orderLines(order)])]
    }))
    summary = 'Total de registros listados: '+rows.length
  }
  return await weddingReport(filters.kind,rows,summary,settings,filters.kind==='attendance' && filters.check)
}

Deno.serve(async req => {
  const origin = req.headers.get('origin') ?? ''
  const headers: Record<string,string> = {
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Origin',
    'Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-guest-token, x-client-info',
  }
  if (origins.includes(origin)) headers['Access-Control-Allow-Origin']=origin
  const json = (value: unknown,status=200) => new Response(JSON.stringify(value),{status,headers:{...headers,'Content-Type':'application/json'}})
  try {
    if (origin && !origins.includes(origin)) throw new ApiError('forbidden',403)
    if (req.method==='OPTIONS') return new Response(null,{status:204,headers})
    if (req.method!=='POST') return json({error:messages.invalid},405)
    const action = new URL(req.url).pathname.split('/').filter(Boolean).at(-1) ?? ''
    if (action==='public') {
      const [settings,payment,gallery,catalog] = await Promise.all([
        db.from('wedding_settings').select('groom_name,bride_name,wedding_date,ceremony_time,timezone,venue_name,city,venue_address,maps_url,rsvp_deadline,rsvp_enabled,gifts_enabled,dress_code,parking,additional_information,visual').single(),
        db.from('payment_settings').select('pix_key,pix_key_type,beneficiary_name,beneficiary_city,payment_enabled').single(),
        db.from('gallery_images').select('id,image_url,alt_text,caption,display_order,is_active').eq('is_active',true).order('display_order'),
        db.rpc('wedding_catalog'),
      ])
      const s=required(settings), p=required(payment)
      return json({settings:s,gallery:result(gallery),categories:s.gifts_enabled?result(catalog):[],
        checkout:!!(s.gifts_enabled && pixReady(p)),
        rsvp:s.rsvp_enabled && (!s.rsvp_deadline || Date.parse(s.rsvp_deadline)>Date.now())})
    }
    if (action==='verify-form') {
      const input = await (await body(req,4096)).json()
      const purpose = formAction.parse(input.action)
      const key = id.parse(input.key)
      await limit('global:form-proof',3000)
      await limit('form-proof:'+requestIp(req),120)
      return json(await createChallenge({
        algorithm:'PBKDF2/SHA-256', cost:proofCost, counter:randomInt(1400,proofCounterMax), deriveKey,
        hmacSignatureSecret:await formSignatureSecret(purpose,key), expiresAt:Math.floor(Date.now()/1000)+120,
      }))
    }
    if (action.startsWith('admin-')) {
      const {scoped,identity}=await admin(req)
      const actor=identity.auth_user_id
      if (action==='admin-session') return json(identity)
      if (action==='admin-data') { await expire(); return json(await adminRecords(scoped)) }
      if (action==='admin-upload') {
        const form=await (await body(req,maxMedia+65536)).formData()
        const file=form.get('file')
        if (!(file instanceof File) || file.size>maxMedia) throw new ApiError('file',413)
        const content=new Uint8Array(await file.arrayBuffer())
        const [ext,mime]=fileKind(content,false)
        const path=crypto.randomUUID()+'.'+ext
        await storeFile('wedding-media',path,content,mime)
        return json({url:db.storage.from('wedding-media').getPublicUrl(path).data.publicUrl})
      }
      const data=await (await body(req,65536)).json()
      if (action==='admin-report') return new Response(await makeReport(scoped,data),{
        headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="relatorio-casamento.pdf"'},
      })
      if (action==='admin-receipt') {
        const payment=result(await scoped.from('payments').select('receipt_storage_path').eq('id',id.parse(data.id)).maybeSingle())
        if (!payment?.receipt_storage_path) throw new ApiError('not_found',404)
        const signed=required(await db.storage.from('wedding-receipts').createSignedUrl(payment.receipt_storage_path,60,{download:true}))
        return json({url:signed.signedUrl})
      }
      if (action==='admin-group') {
        const group=groupAdmin.parse(data.group)
        await db.rpc('wedding_save_group',{p_data:{...group,match_name:nameKey(group.responsible_name)},p_key:null,p_hash:null,
          p_actor:actor,p_group:data.id ? id.parse(data.id) : null}).then(result)
      } else if (action==='admin-group-archive') {
        const check=z.object({id,archived:z.boolean()}).parse(data)
        result(await db.rpc('wedding_save_group',{p_data:{set_archived:check.archived},p_key:null,p_hash:null,
          p_actor:actor,p_group:check.id}))
      } else if (action==='admin-reconcile') {
        const check=z.object({id,action:z.enum(['verify','receipt','unidentified','cancel','note','resolve']),amount:amount.optional(),
          reference:reference.optional(),note:text.optional(),bank_checked:z.boolean().optional()}).parse(data)
        if (['verify','resolve'].includes(check.action) && !check.bank_checked) throw new ApiError('invalid')
        result(await db.rpc('wedding_reconcile',{p_actor:actor,p_order:check.id,p_action:check.action,p_amount:check.amount ?? null,
          p_reference:check.reference ?? null,p_note:check.note ?? null}))
      } else if (action==='admin-external') {
        const check=z.object({group:id,key:id,amount,reference,note:text.optional(),bank_checked:z.literal(true)}).parse(data)
        result(await db.rpc('wedding_external',{p_actor:actor,p_group:check.group,p_key:check.key,p_amount:check.amount,p_reference:check.reference,p_note:check.note ?? null}))
      } else if (action==='admin-settings') {
        const settings=weddingInput.parse(data.settings)
        const payment=paymentInput.parse(data.payment)
        if (payment.payment_enabled && !pixReady(payment)) throw new ApiError('invalid')
        result(await db.rpc('wedding_update_settings',{p_actor:actor,p_settings:{...settings,rsvp_deadline:iso(settings.rsvp_deadline ?? null)},p_payment:payment}))
      } else if (action==='admin-catalog') {
        const check=z.object({kind:z.enum(['gift','category','gallery']),id:id.nullish(),value:z.unknown()}).parse(data)
        const category=z.object({name:short.min(1),slug,display_order:sort,is_active:z.boolean()})
        const gift=category.extend({category_id:id, description:text,image_url:asset,price_cents:z.number().int().min(1).max(10000000),initial_quantity:sort})
        const image=z.object({image_url:asset.min(1),alt_text:short.min(1),caption:short,display_order:sort,is_active:z.boolean()})
        const value=check.kind==='gift'?gift.parse(check.value):check.kind==='category'?category.parse(check.value):image.parse(check.value)
        result(await db.rpc('wedding_update_catalog',{p_actor:actor,p_kind:check.kind,p_id:check.id ?? null,p_data:value}))
      } else if (action==='admin-retention') {
        result(await db.rpc('wedding_maintenance'))
        const groups=required(await scoped.from('rsvp_groups').select('id').not('anonymized_at','is',null))
        for (const group of groups) {
          const orders=required(await db.from('gift_orders').select('id').eq('rsvp_group_id',group.id))
          for (const item of orders) {
            const receipts=required(await db.from('receipt_files').select('receipt_hash,storage_path').eq('order_id',item.id).is('purged_at',null))
            if (!receipts.length) continue
            result(await db.storage.from('wedding-receipts').remove(receipts.map(receipt=>receipt.storage_path)))
            result(await db.from('receipt_files').update({purged_at:new Date().toISOString()}).in('receipt_hash',receipts.map(receipt=>receipt.receipt_hash)))
            result(await db.from('payments').update({receipt_storage_path:null}).eq('order_id',item.id))
          }
        }
      } else { throw new ApiError('not_found',404) }
      return json({ok:true})
    }
    if (action==='rsvp' || action==='identify') {
      const data=await (await body(req,65536)).json()
      const input=publicGroup.parse(data.group)
      if ((action==='identify')!==(input.attendance_status==='unreported') ||
          (action==='identify' && input.members.length)) throw new ApiError('invalid')
      if (new Set([input.responsible_name,...input.members.map(member=>member.full_name)].map(nameKey)).size!==input.members.length+1)
        throw new ApiError('invalid')
      const key=id.parse(data.key)
      const token=await hmac('guest:'+action+':'+key+':'+JSON.stringify(input))
      const hash=await sha(enc.encode(token))
      const current=result(await db.from('guest_sessions').select('id').eq('token_hash',hash).is('revoked_at',null).gt('expires_at',new Date().toISOString()).maybeSingle())
      if (current) return json({token})
      await limit('global:'+action,1000)
      await limit(action+':'+requestIp(req),40)
      await verifyFormProof(data.proof,action,key)
      result(await db.rpc('wedding_save_group',{p_data:{...input,match_name:nameKey(input.responsible_name)},p_key:key,p_hash:hash}))
      return json({token})
    }
    const groupId=await guest(req)
    if (action==='guest') {
      const profile=result(await db.from('rsvp_groups').select('responsible_name,attendance_status,rsvp_members(full_name,attendance_status,is_responsible)').eq('id',groupId).is('archived_at',null).is('anonymized_at',null).maybeSingle())
      if (!profile) throw new ApiError('session',401)
      return json({...profile,orders:await orderDetails(groupId)})
    }
    if (action==='order') {
      await limit('order:'+groupId,18)
      const data=orderInput.parse(await (await body(req,65536)).json())
      const previous=result(await db.from('gift_orders').select('id').eq('rsvp_group_id',groupId).eq('idempotency_key',data.key).maybeSingle())
      if (previous) return json((await orderDetails(groupId,previous.id))[0])
      const payment=required<Row>(await db.from('payment_settings').select('pix_key,pix_key_type,beneficiary_name,beneficiary_city,payment_enabled').single())
      if (!pixReady(payment)) throw new ApiError('pix_disabled',409)
      const items=data.contribution_cents===undefined?data.items:[...data.items,{amount_cents:data.contribution_cents}]
      const order=result(await db.rpc('wedding_create_order',{p_group:groupId,p_key:data.key,p_items:items,p_message:data.message ?? ''}))
      return json((await orderDetails(groupId,order))[0])
    }
    if (action==='claim') {
      await limit('claim:'+groupId,15)
      const form=await (await body(req,maxReceipt+65536)).formData()
      const order=id.parse(form.get('order'))
      const [own]=await orderDetails(groupId,order)
      if (!own) throw new ApiError('not_found',404)
      if (!own.can_claim) throw new ApiError('already_paid',409)
      const file=form.get('file')
      let path=null,hash=null
      if (file instanceof File && file.size) {
        if (file.size>maxReceipt) throw new ApiError('file',413)
        const content=new Uint8Array(await file.arrayBuffer())
        const [ext,mime]=fileKind(content,true)
        hash=await sha(content)
      const duplicate=result(await db.from('receipt_files').select('order_id').eq('receipt_hash',hash).maybeSingle())
        if (duplicate && duplicate.order_id!==order) throw new ApiError('receipt_duplicate',409)
        path=order+'/'+hash+'.'+ext
        await storeFile('wedding-receipts',path,content,mime)
      }
      const status=result(await db.rpc('wedding_claim',{p_group:groupId,p_order:order,p_path:path,p_hash:hash}))
      return json({status})
    }
    throw new ApiError('not_found',404)
  } catch (error) {
    if (error instanceof ApiError) return json({error:messages[error.code] ?? messages.generic,code:error.code},error.status)
    if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof TypeError) return json({error:messages.invalid},400)
    return json({error:messages.generic},500)
  }
})
