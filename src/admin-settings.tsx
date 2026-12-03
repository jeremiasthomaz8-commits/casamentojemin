import { useState, type FormEvent } from 'react'
import { api, auth } from './api'
import { Button, CopyButton, Field, Problem } from './common'
import { brl, canonical, dayCopy, errorMessage, giftIntro, heroCopy, milestones, slugify, story, type Photo, type Settings, type Visual } from './model'
import { type AdminCategory, type AdminData, type AdminGift, type PaymentSettings, cents } from './admin-model'

export function Upload({value,onChange,label='Imagem'}:{value:string;onChange:(url:string)=>void;label?:string}) {
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  return <div className="upload">
    {value&&<img src={value} alt={'Prévia de '+label.toLowerCase()}/>}
    <Field label={label} help="JPG, PNG ou WebP de até 8 MB."><input type="file" accept="image/jpeg,image/png,image/webp"
      disabled={busy} onChange={async event=>{
        const file=event.target.files?.[0];event.target.value=''
        if(!file)return
        setError('')
        if(file.size>8*1024*1024){setError('Escolha uma imagem de até 8 MB.');return}
        const form=new FormData();form.set('file',file)
        setBusy(true)
        try{onChange((await api<{url:string}>('admin-upload',form)).url)}
        catch(error){setError(errorMessage(error))}finally{setBusy(false)}
      }}/></Field>
    {busy&&<p role="status">Enviando imagem...</p>}
    {value&&<button type="button" className="text-button" onClick={()=>onChange('')} disabled={busy}>Remover imagem</button>}
    <Problem message={error}/>
  </div>
}

type CatalogKind='gift'|'category'|'gallery'
type CatalogValues={name:string;slug:string;category_id:string;description:string;image_url:string;price:string;initial_quantity:number;display_order:number;is_active:boolean;alt_text:string;caption:string}
type CatalogEdit={kind:CatalogKind;id?:string;value:CatalogValues}
const empty={name:'',slug:'',category_id:'',description:'',image_url:'',price:'',initial_quantity:1,display_order:0,is_active:true,alt_text:'',caption:''}
export function CatalogManager({data,reload,mode='catalog'}:{data:AdminData;reload:()=>Promise<void>;mode?:'catalog'|'gallery'}) {
  const [edit,setEdit]=useState<CatalogEdit|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [saved,setSaved]=useState('')
  const [categoryFilter,setCategoryFilter]=useState('')
  const categories=[...data.categories].sort((a,b)=>a.display_order-b.display_order)
  const categoryNames=new Map(categories.map(category=>[category.id,category.name]))
  const gifts=[...data.gifts].sort((a,b)=>a.display_order-b.display_order).filter(gift=>!categoryFilter||gift.category_id===categoryFilter)
  const gallery=[...data.gallery].sort((a,b)=>a.display_order-b.display_order)
  const reservations=data.orders.flatMap(order=>order.inventory_reservations)
  const stock=(gift:AdminGift,statuses:string[])=>reservations.reduce((sum,item)=>sum+(item.gift_id===gift.id&&statuses.includes(item.status)?item.quantity:0),0)
  function show(kind:CatalogKind,row?:AdminGift|AdminCategory|Photo) {
    setError('');setSaved('')
    setEdit({kind,id:row?.id,value:{...empty,category_id:categories[0]?.id??'',...row,
      image_url:row&&'image_url'in row?row.image_url??'':'',caption:row&&'caption'in row?row.caption??'':'',
      price:row&&'price_cents'in row?(row.price_cents/100).toFixed(2).replace('.',','):'',
      is_active:row?.is_active??true}})
  }
  const update=(value:Partial<CatalogValues>)=>setEdit(current=>current&&({...current,value:{...current.value,...value}}))
  async function save(event:FormEvent) {
    event.preventDefault()
    if(!edit||busy)return
    setError('');setSaved('');setBusy(true)
    const v=edit.value
    const base={display_order:v.display_order,is_active:v.is_active}
    const category={...base,name:v.name,slug:v.slug||slugify(v.name)}
    const value=edit.kind==='gift'?{...category,category_id:v.category_id,image_url:v.image_url,
      description:v.description,price_cents:cents(v.price),initial_quantity:v.initial_quantity}:edit.kind==='gallery'?
      {...base,image_url:v.image_url,alt_text:v.alt_text,caption:v.caption}:category
    try{
      await api('admin-catalog',{id:edit.id,kind:edit.kind,value})
      await reload();setEdit(null);setSaved('Alterações salvas.')
    } catch(error){setError(errorMessage(error))}
    finally{setBusy(false)}
  }
  const photoMode=mode==='gallery'
  return <section className="admin-section">
    <div className="admin-row"><h2>{photoMode?'Galeria de fotos':'Catálogo de presentes'}</h2><div className="button-row">
      {photoMode?<button className="button primary" onClick={()=>show('gallery')}>Adicionar fotografia</button>:<>
        <button className="button outline" onClick={()=>show('category')}>Criar categoria</button>
        <button className="button primary" disabled={!categories.length} onClick={()=>show('gift')}>Adicionar presente</button></>}</div></div>
    {saved&&<p role="status">{saved}</p>}
    {edit&&<form className="admin-form" onSubmit={save}>
      <h3>{edit.id?'Editar':'Adicionar'} {edit.kind==='gift'?'presente':edit.kind==='category'?'categoria':'fotografia'}</h3>
      {edit.kind!=='gallery'&&<><Field label="Nome"><input required value={edit.value.name} onChange={event=>update({name:event.target.value})}/></Field>
        <Field label="Identificador da URL (opcional)"><input value={edit.value.slug} onChange={event=>update({slug:event.target.value})}/></Field></>}
      {edit.kind==='gift'&&<><div className="form-grid"><Field label="Categoria"><select value={edit.value.category_id} onChange={event=>update({category_id:event.target.value})}>
        {categories.map(category=><option value={category.id} key={category.id}>{category.name}</option>)}</select></Field>
        <Field label="Preço em reais"><input required inputMode="decimal" value={edit.value.price} onChange={event=>update({price:event.target.value})}/></Field>
        <Field label="Quantidade total"><input required min={0} max={10000} type="number" value={edit.value.initial_quantity} onChange={event=>update({initial_quantity:Number(event.target.value)})}/></Field></div>
        <Field label="Descrição"><textarea value={edit.value.description} onChange={event=>update({description:event.target.value})}/></Field></>}
      {edit.kind!=='category'&&<Upload value={edit.value.image_url} onChange={image_url=>update({image_url})}/>}
      {edit.kind==='gallery'&&<><Field label="Texto alternativo"><input required value={edit.value.alt_text} onChange={event=>update({alt_text:event.target.value})}/></Field>
        <Field label="Legenda (opcional)"><input value={edit.value.caption} onChange={event=>update({caption:event.target.value})}/></Field></>}
      <Field label="Ordem de exibição" help="Números menores aparecem primeiro."><input type="number" min={0} max={10000} value={edit.value.display_order}
        onChange={event=>update({display_order:Number(event.target.value)})}/></Field>
      <label className="choice"><input type="checkbox" checked={edit.value.is_active} onChange={event=>update({is_active:event.target.checked})}/> Visível no site</label>
      {edit.kind==='gallery'&&edit.id&&<button type="button" className="text-button" onClick={()=>update({is_active:false})}>Remover da galeria pública</button>}
      <Problem message={error}/>
      <div className="button-row"><button className="button primary" disabled={busy}>{busy?'Salvando...':'Salvar'}</button>
        <button type="button" className="button outline" onClick={()=>setEdit(null)}>Fechar edição</button></div>
    </form>}
    {photoMode?<div className="admin-media-grid">{gallery.length?gallery.map(photo=><article key={photo.id}>
      <img src={photo.image_url} alt={photo.alt_text}/><div><p>{photo.caption||photo.alt_text}</p>
        <small>{photo.is_active?'Visível':'Oculta'} · Ordem {photo.display_order}</small><button className="text-button" onClick={()=>show('gallery',photo)}>Editar</button></div></article>)
      :<p>Nenhuma fotografia cadastrada.</p>}</div>:<>
      <div className="admin-categories">{categories.map(category=><button className="button outline" key={category.id} onClick={()=>show('category',category)}>{category.name} · Editar</button>)}</div>
      <Field label="Filtrar por categoria"><select value={categoryFilter} onChange={event=>setCategoryFilter(event.target.value)}>
        <option value="">Todas as categorias</option>{categories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
      <div className="table-wrap"><table><thead><tr><th>Presente</th><th>Categoria</th><th>Preço</th><th>Quantidade</th><th>Reservados</th><th>Recebidos</th><th>Status</th><th>Ações</th></tr></thead>
        <tbody>{gifts.map(gift=><tr key={gift.id}><td>{gift.name}</td><td>{categoryNames.get(gift.category_id)}</td><td>{brl(gift.price_cents)}</td>
          <td>{gift.initial_quantity}</td><td>{stock(gift,['active','held'])}</td><td>{stock(gift,['fulfilled'])}</td>
          <td>{gift.is_active?'Ativo':'Oculto'}</td><td><button className="text-button" onClick={()=>show('gift',gift)}>Editar</button></td></tr>)}</tbody></table></div>
      {!gifts.length&&<p>Nenhum presente registrado até o momento.</p>}
    </>}
  </section>
}
type TextSetting=Exclude<keyof Settings,'visual'|'rsvp_enabled'|'gifts_enabled'|'retention_days'>
const fields:[TextSetting,string,string?][]=[
  ['groom_name','Nome do noivo'],['bride_name','Nome da noiva'],['wedding_date','Data do casamento','date'],
  ['ceremony_time','Horário da cerimônia','time'],['venue_name','Local'],['city','Cidade'],['venue_address','Endereço completo'],
  ['maps_url','URL verificada do Google Maps','url'],['rsvp_deadline','Prazo do RSVP (horário de São Paulo)','datetime-local'],
  ['dress_code','Traje sugerido'],
]
function localDateTime(value:string) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    .formatToParts(new Date(value))
  const get=(name:string)=>parts.find(item=>item.type===name)?.value
  return get('year')+'-'+get('month')+'-'+get('day')+'T'+get('hour')+':'+get('minute')
}
function Mfa() {
  const [factor,setFactor]=useState<{id:string;image:string}|null>(null)
  const [code,setCode]=useState('')
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  return <section className="admin-section"><h2>Autenticação em duas etapas</h2>
    <button className="button outline" disabled={!!factor} onClick={async()=>{
      setError('')
      const result=await auth!.auth.mfa.enroll({factorType:'totp',friendlyName:'Casamento'})
      if(result.error){setError('Não foi possível iniciar a configuração. Confira os fatores já cadastrados.');return}
      setFactor({id:result.data.id,image:result.data.totp.qr_code})
    }}>Configurar aplicativo autenticador</button>
    {factor&&<form className="admin-form" onSubmit={async event=>{
      event.preventDefault();setError('')
      const result=await auth!.auth.mfa.challengeAndVerify({factorId:factor.id,code})
      if(result.error){setError('Confira o código e tente novamente.');return}
      setFactor(null);setCode('');setMessage('Autenticação em duas etapas ativada.')
    }}><img className="mfa-code" src={factor.image} alt="QR Code para configurar o aplicativo autenticador"/>
      <Field label="Código do aplicativo"><input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={event=>setCode(event.target.value)}/></Field>
      <button className="button primary">Ativar autenticação</button></form>}
    <Problem message={error}/>{message&&<p role="status">{message}</p>}
    </section>
}
export default function AdminSettings({data,reload}:{data:AdminData;reload:()=>Promise<void>}) {
  const [settings,setSettings]=useState<Settings>({...data.settings,rsvp_deadline:data.settings.rsvp_deadline?localDateTime(data.settings.rsvp_deadline):''})
  const [payment,setPayment]=useState<PaymentSettings>(data.payment)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [purge,setPurge]=useState(false)
  const visual=settings.visual
  const setVisual=(value:Partial<Visual>)=>setSettings(current=>({...current,visual:{...current.visual,...value}}))
  async function save(event:FormEvent) {
    event.preventDefault()
    setError('');setMessage('');setBusy(true)
    const clean=(value:object)=>Object.fromEntries(Object.entries(value).map(([key,field])=>[key,field??'']))
    try {
      await api('admin-settings',{settings:{...clean(settings),retention_days:settings.retention_days??180,
        rsvp_deadline:settings.rsvp_deadline?settings.rsvp_deadline+'-03:00':null},payment:clean(payment)})
      await reload();setMessage('Configurações salvas.')
    } catch(error){setError(errorMessage(error))}
    finally{setBusy(false)}
  }
  const url=new URL('/',canonical).href
  const wa='https://wa.me/?text='+encodeURIComponent('Jeremias e Yasmin convidam você para celebrar o nosso casamento! '+url)
  return <div className="admin-settings">
    <section className="admin-section"><h2>Compartilhar o convite</h2><Field label="Link público do convite"><input readOnly value={url}/></Field>
      <div className="button-row"><CopyButton value={url} label="Copiar link do convite"/>
        <a className="button outline" href={wa} target="_blank" rel="noreferrer">Compartilhar pelo WhatsApp</a><Button to="/" variant="outline">Visualizar convite</Button></div></section>
    <form onSubmit={save}>
      <section className="admin-section"><h2>Informações do casamento</h2>
        <div className="form-grid">{fields.map(([key,label,type])=><Field label={label} key={key}><input type={type??'text'}
          required={['groom_name','bride_name','wedding_date','venue_name','city'].includes(key)}
          value={((settings[key] as string|null)??'').slice(0,key==='ceremony_time'?5:500)} onChange={event=>setSettings({...settings,[key]:event.target.value})}/></Field>)}</div>
        <Field label="Estacionamento"><textarea value={settings.parking??''} onChange={event=>setSettings({...settings,parking:event.target.value})}/></Field>
        <Field label="Orientações aos convidados"><textarea value={settings.additional_information??''} onChange={event=>setSettings({...settings,additional_information:event.target.value})}/></Field>
        <label className="choice"><input type="checkbox" checked={settings.rsvp_enabled} onChange={event=>setSettings({...settings,rsvp_enabled:event.target.checked})}/> Receber confirmações de presença</label>
        <label className="choice"><input type="checkbox" checked={settings.gifts_enabled} onChange={event=>setSettings({...settings,gifts_enabled:event.target.checked})}/> Exibir lista de presentes</label>
        <Field label="Retenção de dados após o casamento (dias)"><input type="number" min={30} max={730} required value={settings.retention_days??180} onChange={event=>setSettings({...settings,retention_days:Number(event.target.value)})}/></Field>
      </section>
      <section className="admin-section"><h2>Conteúdo do convite</h2>
        <div className="admin-media-grid">{([['logo','Assinatura visual'],['monogram','Monograma'],['hero','Foto principal'],['secondary_one','Foto secundária 1'],['secondary_two','Foto secundária 2'],['story_photo','Foto da história']] as const).map(([key,label])=>
          <div key={key}><Upload label={label} value={visual[key]??''} onChange={value=>setVisual({[key]:value})}/>
            {key!=='logo'&&key!=='monogram'&&<Field label="Texto alternativo"><input value={visual[(key+'_alt') as keyof Visual] as string??''}
              onChange={event=>setVisual({[key+'_alt']:event.target.value})}/></Field>}</div>)}</div>
        {([
          ['hero_intro','Introdução do convite','O amor sempre soube o caminho.'],
          ['hero_copy','Texto da página inicial',heroCopy],['day_copy','Texto do grande dia',dayCopy],
          ['story','Nossa história',story.join('\n\n')],['gift_intro','Introdução à lista de presentes',giftIntro],
        ] as const).map(([key,label,fallback])=><Field key={key} label={label}><textarea rows={key==='story'?12:3} value={visual[key]??fallback}
          onChange={event=>setVisual({[key]:event.target.value})}/></Field>)}
        <details><summary>Fotos da linha do tempo</summary><div className="admin-media-grid">
          {milestones.map(([date],index)=><Upload key={date} label={date} value={visual.timeline?.[index]??''}
            onChange={value=>setVisual({timeline:{...visual.timeline,[index]:value}})}/>)}</div></details>
      </section>
      <section className="admin-section"><h2>Pagamentos via Pix</h2>
        <p>Uma chave aleatória preserva identificadores pessoais. Confira os dados no aplicativo do banco antes de ativar o checkout.</p>
        <div className="form-grid">
          <Field label="Tipo de chave Pix"><select value={payment.pix_key_type??''} onChange={event=>setPayment({...payment,pix_key_type:event.target.value as PaymentSettings['pix_key_type']})}>
            <option value="">Selecione</option><option value="random">Chave aleatória</option><option value="email">E-mail</option>
            <option value="phone">Telefone (+55 e DDD)</option><option value="cpf">CPF (dígitos)</option><option value="cnpj">CNPJ (dígitos)</option></select></Field>
          {([['pix_key','Chave Pix'],['beneficiary_name','Nome do beneficiário'],['beneficiary_city','Cidade do beneficiário']] as const).map(([key,label])=>
            <Field key={key} label={label}><input value={payment[key]??''} onChange={event=>setPayment({...payment,[key]:event.target.value})}/></Field>)}
          <Field label="Duração da reserva (minutos)"><input type="number" min={5} max={1440} value={payment.reservation_minutes}
            onChange={event=>setPayment({...payment,reservation_minutes:Number(event.target.value)})}/></Field>
        </div>
        <Field label="Instruções de pagamento"><textarea value={payment.payment_instructions??''} onChange={event=>setPayment({...payment,payment_instructions:event.target.value})}/></Field>
        <label className="choice"><input type="checkbox" checked={payment.payment_enabled} onChange={event=>setPayment({...payment,payment_enabled:event.target.checked})}/> Ativar checkout via Pix</label>
      </section>
      <Problem message={error}/>{message&&<p role="status">{message}</p>}
      <button className="button primary" disabled={busy}>{busy?'Salvando...':'Salvar configurações'}</button>
    </form>
    <CatalogManager data={data} reload={reload} mode="gallery"/>
    <Mfa/>
    <section className="admin-section"><h2>Retenção de comprovantes</h2>
      <label className="choice"><input type="checkbox" checked={purge} onChange={event=>setPurge(event.target.checked)}/> Remover permanentemente comprovantes após o prazo de retenção</label>
      <button type="button" className="button outline" disabled={!purge} onClick={async()=>{
        setPurge(false);setError('');setMessage('')
        try{await api('admin-retention');await reload();setMessage('Rotina de retenção concluída.')}
        catch(error){setError(errorMessage(error))}
      }}>Executar rotina de retenção</button>
    </section>
  </div>
}
