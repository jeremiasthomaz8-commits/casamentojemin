import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Check, Gift as GiftIcon, Minus, Plus, Search, ShoppingBag, Trash2 } from 'lucide-react'
import { api, submitGuestResponse } from './api'
import { Button, CopyButton, Field, Modal, PrivateLink, Problem } from './common'
import { brl, contributionName, displayDate, errorMessage, giftIntro, maxContributionCents, normalized, parseContribution, statusLabel, type Category, type Gift, type Order } from './model'
import { nameInput, phoneInput } from './rsvp'
import { useStore } from './state'

const pixUnavailable='Em breve, nossa lista estará disponível para pagamento. Obrigado pelo carinho!'
const currentOrderKey='jemin.current-order'
const orderAttemptKey='jemin.order-attempt'
const openOrder=(order:Order)=>sessionStorage.setItem(currentOrderKey,order.id)
function orderAttempt(items:{id:string;quantity:number}[],contribution:number) {
  const selection=JSON.stringify(contribution?{items,contribution}:items)
  try {
    const saved=JSON.parse(sessionStorage.getItem(orderAttemptKey)??'null')
    if(saved?.selection===selection&&typeof saved.key==='string')return saved.key as string
  } catch { /* Old or corrupt entries are replaced. */ }
  const key=crypto.randomUUID()
  sessionStorage.setItem(orderAttemptKey,JSON.stringify({selection,key}))
  return key
}

function GiftImage({gift}:{gift:Gift}) {
  return gift.image_url?<img loading="lazy" src={gift.image_url} alt={gift.name}/>:<div className="gift-image-empty" aria-label="Foto em preparação"><ShoppingBag size={35} strokeWidth={1}/></div>
}
function GiftCard({gift}:{gift:Gift}) {
  const [open,setOpen]=useState(false)
  const {add}=useStore()
  const navigate=useNavigate()
  const actions=<><button type="button" className="button primary" disabled={!gift.available} onClick={()=>{add(gift);navigate('/carrinho')}}>
    {gift.available?'Presentear':'Indisponível no momento'}</button>
    {gift.available&&<button type="button" className="text-button gift-add" onClick={()=>add(gift)}><ShoppingBag size={15}/> Adicionar ao carrinho</button>}</>
  return <article className="product-card">
    <button className="product-image" type="button" onClick={()=>setOpen(true)} aria-label={'Ver detalhes de '+gift.name}><GiftImage gift={gift}/></button>
    <div className="product-details"><button className="product-name" onClick={()=>setOpen(true)}>{gift.name}</button>
      <p className="price">{brl(gift.price_cents)}</p><div className="product-actions">{actions}</div></div>
    {open&&<Modal title={gift.name} onClose={()=>setOpen(false)}>
      <div className="product-dialog"><GiftImage gift={gift}/><h2>{gift.name}</h2>
        <p>{gift.description||'Presente simbólico para celebrar o nosso casamento.'}</p><strong className="price">{brl(gift.price_cents)}</strong>
        <div className="button-row">{actions}</div></div></Modal>}
  </article>
}

export function GiftCategories({categories,heading:Heading='h2'}:{categories:Category[];heading?:'h2'|'h3'}) {
  return categories.map(category=><section key={category.slug} className="gift-category" aria-labelledby={'gift-category-'+category.slug}>
    <Heading className="gift-category-title" id={'gift-category-'+category.slug}>{category.name}</Heading>
    <div className="product-grid">{category.gifts.map(gift=><GiftCard key={gift.id} gift={gift}/>)}</div>
  </section>)
}

export function GiftContribution({heading:Heading='h2'}:{heading?:'h2'|'h3'}) {
  const {contribution,setContribution}=useStore()
  const [value,setValue]=useState(()=>contribution?(contribution/100).toFixed(2).replace('.',','):'')
  const [error,setError]=useState('')
  const navigate=useNavigate()
  function submit(event:FormEvent) {
    event.preventDefault()
    const cents=parseContribution(value)
    if(cents===null){setError('Informe um valor entre '+brl(1)+' e '+brl(maxContributionCents)+', com até duas casas decimais.');return}
    setContribution(cents)
    navigate('/carrinho')
  }
  return <section id="valor-livre" className="gift-contribution" aria-labelledby="valor-livre-titulo">
    <div className="gift-contribution-copy">
      <GiftIcon size={25} strokeWidth={1.4} aria-hidden="true"/>
      <div><Heading id="valor-livre-titulo">{contributionName}</Heading><p>Escolha o valor da sua contribuição via Pix.</p></div>
    </div>
    <form onSubmit={submit}>
      <div className="gift-contribution-fields">
        <Field label="Valor em reais"><input inputMode="decimal" placeholder="0,00" maxLength={12}
          value={value} onChange={event=>{setValue(event.target.value);setError('')}} aria-invalid={Boolean(error)} /></Field>
        <button className="button primary" type="submit">{contribution?'Atualizar valor':'Adicionar ao carrinho'}</button>
      </div>
      <Problem message={error}/>
    </form>
  </section>
}

export function Marketplace() {
  const {data,loading,cart,contribution}=useStore()
  const location=useLocation()
  const confirmed=location.state?.attendanceConfirmed===true
  const confirmationHeading=useRef<HTMLParagraphElement>(null)
  useEffect(()=>{if(confirmed)confirmationHeading.current?.focus({preventScroll:true})},[confirmed])
  const [query,setQuery]=useState('')
  const [price,setPrice]=useState('')
  const [sort,setSort]=useState('')
  const groups=useMemo(()=>{
    const queryKey=normalized(query.trim())
    return data.categories.map(item=>{
      const gifts=item.gifts
        .filter(gift=>normalized(gift.name+' '+gift.description).includes(queryKey))
        .filter(gift=>price==='under'?gift.price_cents<=20000:price==='middle'?gift.price_cents>20000&&gift.price_cents<=50000:price==='over'?gift.price_cents>50000:true)
      if(sort)gifts.sort((a,b)=>sort==='up'?a.price_cents-b.price_cents:b.price_cents-a.price_cents)
      return {...item,gifts}
    }).filter(item=>item.gifts.length>0)
  },[data.categories,query,price,sort])
  return <main className="shop-page" id="conteudo">
    <section className="page-intro">
      {confirmed&&<div className="attendance-banner">
        <div><p role="status" tabIndex={-1} ref={confirmationHeading}><Check size={22} aria-hidden="true"/> Confirmação registrada!</p><span>Presentear é opcional.</span></div>
        <Link className="text-button" to="/agradecimento">Ver minha confirmação</Link>
      </div>}
      <h1>Lista de presentes</h1><p>{data.settings.visual.gift_intro||giftIntro}</p>
    </section>
    <section className="shop-content content-wrap">
      {data.settings.gifts_enabled&&<GiftContribution/>}
      {loading?<p role="status">Carregando...</p>:!data.settings.gifts_enabled?<p className="empty">Nossa lista está indisponível no momento.</p>:<>
        <div className="shop-filters">
          <Field label="Buscar presente"><div className="search"><Search size={18}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Ex.: cafeteira"/></div></Field>
          <Field label="Faixa de preço"><select value={price} onChange={event=>setPrice(event.target.value)}><option value="">Todos os preços</option>
            <option value="under">Até R$ 200</option><option value="middle">De R$ 200 a R$ 500</option><option value="over">Acima de R$ 500</option></select></Field>
          <Field label="Ordenar dentro da categoria"><select value={sort} onChange={event=>setSort(event.target.value)}><option value="">Ordem da lista</option>
            <option value="up">Menor preço</option><option value="down">Maior preço</option></select></Field>
        </div>
        {groups.length?<GiftCategories categories={groups}/>:<p className="empty" role="status">Nenhum presente encontrado.</p>}
      </>}
    </section>
    {(cart.length>0||contribution>0)&&<div className="sticky-mobile"><Button to="/carrinho"><ShoppingBag size={18}/> Ver carrinho</Button></div>}
  </main>
}

function useItems() {
  const {data,cart}=useStore()
  const bySlug=new Map(data.categories.flatMap(category=>category.gifts.map(gift=>[gift.slug,gift] as const)))
  return cart.map(item=>({...item,gift:bySlug.get(item.slug)}))
}
export function Cart() {
  const {data,loading,setQuantity,contribution,setContribution}=useStore()
  const items=useItems()
  const total=items.reduce((sum,item)=>sum+(item.gift?.price_cents??0)*item.quantity,contribution)
  const units=items.reduce((sum,item)=>sum+item.quantity,Number(contribution>0))
  const unavailable=items.some(item=>!item.gift?.available)
  return <main id="conteudo" className="content-wrap checkout-wrap">
    <h1>Seu carrinho</h1>
    {loading?<p role="status">Carregando...</p>:units>0?<>
      <div className="cart-layout"><div className="cart-items">{items.map(({gift,quantity,slug})=><article className="cart-row" key={slug}>
        {gift?<GiftImage gift={gift}/>:<div className="gift-image-empty"><GiftIcon size={24} aria-hidden="true"/></div>}
        <div><h2>{gift?.name||'Presente indisponível'}</h2><p>{gift?brl(gift.price_cents)+' por contribuição':'Este presente está indisponível no momento.'}</p>
          {gift&&!gift.available&&<p>Indisponível no momento</p>}</div>
        <div className="cart-controls"><div className="quantity" aria-label={'Quantidade de '+(gift?.name??'presente')}>
          <button type="button" aria-label="Diminuir quantidade" onClick={()=>setQuantity(slug,quantity-1)}><Minus size={16}/></button>
          <span>{quantity}</span>
          <button type="button" aria-label="Aumentar quantidade" disabled={!gift?.available||quantity>=99} onClick={()=>setQuantity(slug,quantity+1)}><Plus size={16}/></button></div>
          <button type="button" className="icon-button" aria-label={'Remover '+(gift?.name??'presente')} onClick={()=>setQuantity(slug,0)}><Trash2 size={17}/></button></div>
        <strong>{gift&&brl(gift.price_cents*quantity)}</strong>
      </article>)}
        {contribution>0&&<article className="cart-row">
          <div className="gift-image-empty"><GiftIcon size={26} strokeWidth={1.4} aria-hidden="true"/></div>
          <div><h2>{contributionName}</h2><Link className="text-button" to="/presentes#valor-livre">Alterar valor</Link></div>
          <div className="cart-controls"><button type="button" className="icon-button" aria-label="Remover presente de valor livre"
            onClick={()=>setContribution(0)}><Trash2 size={17}/></button></div>
          <strong>{brl(contribution)}</strong>
        </article>}
      </div>
      <aside className="checkout-card"><h2>Resumo</h2><dl><div><dt>Total de presentes</dt><dd>{units}</dd></div>
        <div><dt>Valor total</dt><dd>{brl(total)}</dd></div></dl>
        {data.checkout&&!unavailable?<Button to="/pagamento">Finalizar com Pix</Button>:<p className="muted">{unavailable?'Remova os presentes indisponíveis para continuar.':pixUnavailable}</p>}
      </aside></div>
      <Button to="/presentes" variant="outline">Continuar escolhendo</Button>
    </>:<div className="empty"><ShoppingBag size={34}/><h2>Seu carrinho está vazio.</h2><Button to="/presentes">Ver lista de presentes</Button></div>}
  </main>
}
function Identification({onReady}:{onReady:()=>void}) {
  const {recover}=useStore()
  const [name,setName]=useState('')
  const [phone,setPhone]=useState('')
  const [consent,setConsent]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const key=useRef<string|undefined>(undefined)
  async function submit(event:FormEvent) {
    event.preventDefault()
    const validName=nameInput.safeParse(name), validPhone=phoneInput.safeParse(phone)
    if(!validName.success){setError(validName.error.issues[0].message);return}
    if(!validPhone.success){setError(validPhone.error.issues[0].message);return}
    if(!consent||busy)return
    setBusy(true);setError('')
    key.current??=crypto.randomUUID()
    try {
      const data=await submitGuestResponse('identify',key.current,{responsible_name:name,phone,attendance_status:'unreported',members:[],consent})
      await recover(data.token);onReady()
    } catch(error){setError(errorMessage(error))}
    finally{setBusy(false)}
  }
  return <form className="checkout-card" onSubmit={submit}><h2>De quem é esse presente?</h2>
    <p>Se preferir, <Link to="/#confirmar-presenca">responda ao convite</Link> antes de escolher seu presente.</p>
    <Field label="Nome completo"><input autoComplete="name" required value={name} onChange={event=>{key.current=undefined;setName(event.target.value)}}/></Field>
    <Field label="WhatsApp"><input autoComplete="tel" type="tel" required value={phone} onChange={event=>{key.current=undefined;setPhone(event.target.value)}}/></Field>
    <label className="choice consent"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)}/>
      <span>Li o <Link to="/privacidade" target="_blank">aviso de privacidade</Link> e estou ciente do uso dos meus dados.</span></label>
    <Problem message={error}/>
    <button className="button primary" disabled={busy||!consent}>{busy?'Salvando...':'Continuar'}</button>
  </form>
}
function OrderSummary({order}:{order:Order}) {
  return <><p className="order-reference">Pedido {order.order_reference}</p><ul className="review-list">
    {order.gift_order_items.map(item=><li key={item.gift_name_snapshot}><span>{item.quantity} × {item.gift_name_snapshot}</span><strong>{brl(item.subtotal_cents)}</strong></li>)}
  </ul><p className="order-total">Valor total <strong>{brl(order.total_cents)}</strong></p></>
}

function Pix({order}:{order:Order}) {
  const navigate=useNavigate()
  const {token,refreshGuest}=useStore()
  const [image,setImage]=useState('')
  const [file,setFile]=useState<File|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [qrError,setQrError]=useState(false)
  useEffect(()=>{
    if(!order.pix)return
    let live=true
    const {code}=order.pix
    import('qrcode').then(qr=>qr.toDataURL(code,{width:320,margin:3,errorCorrectionLevel:'M'}))
      .then(value=>{if(live)setImage(value)}).catch(()=>{if(live)setQrError(true)})
    return ()=>{live=false}
  },[order.pix?.code])
  useEffect(()=>{
    if(!order.pix||!order.expires_at)return
    const delay=Date.parse(order.expires_at)-Date.now()
    const timer=setTimeout(()=>void refreshGuest(),Math.max(0,delay)+1000)
    return ()=>clearTimeout(timer)
  },[order.pix?.code,order.expires_at,refreshGuest])
  async function claim(event:FormEvent) {
    event.preventDefault()
    if(!token||busy)return
    if(file&&file.size>5*1024*1024){setError('Escolha um comprovante de até 5 MB.');return}
    setBusy(true);setError('')
    const payload=new FormData();payload.set('order',order.id)
    if(file)payload.set('file',file)
    try {await api('claim',payload,token);await refreshGuest();navigate('/agradecimento',{state:{claimed:true}})}
    catch(error){setError(errorMessage(error))}
    finally{setBusy(false)}
  }
  return <div className="cart-layout"><div className="checkout-card">
    <OrderSummary order={order}/><p className="status-chip">{statusLabel[order.payment_status]}</p>
    {order.pix&&<>
      <h2>Pix</h2><p>Beneficiário <strong>{order.pix.beneficiary}</strong></p>
      {image&&<img className="pix-image" src={image} alt="QR Code Pix para o valor deste pedido"/>}
      {qrError&&<p>Use o código Pix Copia e Cola abaixo.</p>}
      <Field label="Pix Copia e Cola"><textarea readOnly rows={3} value={order.pix.code} onFocus={event=>event.target.select()}/></Field>
      <CopyButton value={order.pix.code} label="Copiar código Pix"/>
      <ol className="pix-instructions">
        <li>Abra o aplicativo do seu banco.</li><li>Acesse a área Pix.</li>
        <li>Escaneie o QR Code ou utilize o código Pix Copia e Cola.</li><li>Confira o beneficiário e o valor antes de confirmar.</li>
        <li>Após o pagamento, envie seu comprovante para que possamos identificar o seu presente.</li>
      </ol>
      {order.pix.instructions&&<p>{order.pix.instructions}</p>}
      <p className="muted">{order.expires_at&&'Reserva até '+new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(order.expires_at))+'.'}</p>
    </>}
    {order.payment_status==='expired'&&<p>A reserva expirou. Se você já pagou, informe o pagamento para que os noivos possam conferir a transação.</p>}
    </div><aside className="checkout-card">
      {order.can_claim&&<form onSubmit={claim}><h2>Enviou o Pix?</h2>
        <Field label="Comprovante (opcional)" help="PDF, JPG ou PNG de até 5 MB."><input type="file" accept="application/pdf,image/jpeg,image/png" onChange={event=>setFile(event.target.files?.[0]??null)}/></Field>
        <Problem message={error}/><button className="button primary" disabled={busy}>{busy?'Enviando...':'Já realizei o pagamento'}</button>
      </form>}<PrivateLink/><Button to="/agradecimento" variant="outline">Ver meus pedidos</Button>
    </aside></div>
}
export function Checkout() {
  const {data,contribution,guest,guestError,token,loading,online,clear,refresh,refreshGuest}=useStore()
  const location=useLocation()
  const items=useItems()
  const hasItems=items.length>0 || contribution>0
  const [current,setCurrent]=useState(()=>location.state?.viewOrder || (hasItems?null:sessionStorage.getItem(currentOrderKey)))
  const [immediate,setImmediate]=useState<Order|null>(null)
  const [note,setNote]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const order=guest?.orders.find(item=>item.id===current) ?? (immediate?.id===current?immediate:null)
  async function create(event:FormEvent) {
    event.preventDefault()
    if(!token||busy||!hasItems||items.some(item=>!item.gift?.available))return
    const requested=items.map(item=>({id:item.gift!.id,quantity:item.quantity})).sort((a,b)=>a.id.localeCompare(b.id))
    const key=orderAttempt(requested,contribution)
    setBusy(true);setError('')
    try {
      const result=await api<Order>('order',{key,message:note,items:requested,contribution_cents:contribution||undefined},token)
      sessionStorage.removeItem(orderAttemptKey)
      openOrder(result);setImmediate(result);setCurrent(result.id);clear();void refreshGuest();void refresh()
    }catch(error){setError(errorMessage(error));void refresh()}
    finally{setBusy(false)}
  }
  return <main id="conteudo" className="content-wrap checkout-wrap"><h1>Pagamento via Pix</h1>
    {order?<Pix order={order}/>:guestError&&current?<Problem message={guestError}/>:loading||current&&token&&!guest?<p role="status">Carregando...</p>:
      !hasItems?<div className="empty"><p>Seu carrinho está vazio.</p><Button to="/presentes">Ver lista de presentes</Button></div>:
      !online||!data.checkout?<div className="empty"><p>{pixUnavailable}</p><Button to="/carrinho" variant="outline">Voltar ao carrinho</Button></div>:
      !guest?<Identification onReady={()=>setError('')}/>:<form className="checkout-card" onSubmit={create}>
        <h2>De quem é esse presente?</h2><p><strong>{guest.responsible_name}</strong></p>
        <Field label="Deixe uma mensagem carinhosa para os noivos (opcional)"><textarea rows={4} maxLength={1000}
          value={note} onChange={event=>setNote(event.target.value)}/></Field>
        <ul className="review-list">{items.map(item=><li key={item.slug}><span>{item.quantity} × {item.gift?.name??'Presente indisponível'}</span>
          <strong>{item.gift&&brl(item.quantity*item.gift.price_cents)}</strong></li>)}
          {contribution>0&&<li><span>{contributionName}</span><strong>{brl(contribution)}</strong></li>}
        </ul>
        <p className="order-total">Valor total <strong>{brl(items.reduce((sum,item)=>sum+item.quantity*(item.gift?.price_cents??0),contribution))}</strong></p>
        <Problem message={error}/>
        <div className="button-row"><button className="button primary" disabled={busy||items.some(item=>!item.gift?.available)}>{busy?'Preparando Pix...':'Gerar Pix'}</button>
          <Button to="/carrinho" variant="outline">Voltar ao carrinho</Button></div><PrivateLink/>
      </form>}
  </main>
}

export function Thanks() {
  const {guest,guestError,token,data,refreshGuest}=useStore()
  const active=guest?.orders.find(order=>order.id===sessionStorage.getItem(currentOrderKey)) ?? guest?.orders[0]
  const paid=active?.payment_status==='paid'
  const claimed=active&&['awaiting_receipt','review','partial','mismatch','unidentified'].includes(active.payment_status)
  return <main id="conteudo" className="content-wrap checkout-wrap thank-you">
    {(paid||claimed)&&<Check className="success-icon" size={44}/>}
    <h1>{paid?'Presente recebido com muito amor!':claimed?'Recebemos as informações do seu presente!':'Sua confirmação e seus presentes'}</h1>
    {paid?<p>Mais do que um presente, recebemos uma demonstração de carinho que fará parte do nosso novo capítulo.</p>:
      claimed?<><p>Obrigado por fazer parte desse momento tão especial. Estamos preparando tudo com muito carinho e sua contribuição significa muito para nós.</p>
        <p>Seu pagamento será conferido pelos noivos.</p></>:null}
    {(paid||claimed)&&<p className="signed">Com amor, {data.settings.bride_name} &amp; {data.settings.groom_name}.</p>}
    <Problem message={guestError}/>
    {token&&!guest&&!guestError&&<p role="status">Carregando...</p>}
    {!token&&!guestError&&<p>Abra o link privado que você guardou para ver seu registro e seus pedidos.</p>}
    {guest&&<section className="guest-summary checkout-card">
      <h2>{guest.responsible_name}</h2>
      {guest.attendance_status!=='unreported'&&<p>{guest.attendance_status==='yes'?'Presença confirmada':'Resposta registrada'}</p>}
      {guest.rsvp_members.length>0&&<ul className="review-list">{guest.rsvp_members.map((member,index)=><li key={index}>
        <span>{member.full_name}</span><span>{member.attendance_status==='yes'?'Confirmado':'Não comparecerá'}</span></li>)}</ul>}
      <h3>Meus pedidos</h3>
      {guest.orders.length===0&&<p>Nenhum presente registrado até o momento.</p>}
      {guest.orders.map(order=><div className="own-order" key={order.id}>
        <div><strong>{order.order_reference}</strong><p>{displayDate(order.created_at,'short')} · {brl(order.total_cents)}</p>
          <span className="status-chip">{statusLabel[order.payment_status]}</span></div>
        <Link className="button outline" to="/pagamento" state={{viewOrder:order.id}} onClick={()=>openOrder(order)}>Ver pedido</Link>
      </div>)}
      <button type="button" className="text-button" onClick={()=>void refreshGuest()}>Atualizar status</button><PrivateLink/>
    </section>}
    <Button to="/" variant="outline">Voltar ao convite</Button>
  </main>
}
