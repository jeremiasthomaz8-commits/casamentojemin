import { useEffect, useState } from 'react'
import { CalendarPlus, ChevronDown, Gift, MailCheck, MapPin, Utensils } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Facts, Modal, OutsideLink, Signature } from './common'
import { addCalendar, brand, dayCopy, displayDate, displayTime, giftIntro, heroCopy, story, storyLead, weddingTarget, type Photo, type Settings } from './model'
import Rsvp from './rsvp'
import { GiftCategories, GiftContribution } from './shop'
import { useStore } from './state'
import WeddingTimeline from './timeline'

function Countdown({settings}:{settings:Settings}) {
  const target=weddingTarget(settings)
  const [now,setNow]=useState(Date.now)
  useEffect(()=>{
    if(Date.now()>=target)return
    const timer=setInterval(()=>{const next=Date.now();setNow(next);if(next>=target)clearInterval(timer)},1000)
    return ()=>clearInterval(timer)
  },[target])
  const left=Math.max(0,Math.floor((target-now)/1000))
  const units=[[Math.floor(left/86400),'Dias'],[Math.floor(left%86400/3600),'Horas'],[Math.floor(left%3600/60),'Minutos'],[left%60,'Segundos']]
  return <section className="countdown">
    <div className="ornament"><img src="/brand/concha-oficial.svg" className="shell-mark" alt="" /></div>
    <h2>{now>=target?'Nosso para sempre começou!':'Contando os dias para o nosso para sempre.'}</h2>
    {now<target&&<div className="countdown-clock" aria-label="Contagem regressiva para o casamento">
      {units.map(([value,unit])=><div key={unit}><strong>{String(value).padStart(2,'0')}</strong><span>{unit}</span></div>)}
    </div>}
  </section>
}

function Gallery({photos}:{photos:Photo[]}) {
  const [current,setCurrent]=useState<number|null>(null)
  const active=current===null?null:photos[current]
  return <section className="gallery section-pad" aria-labelledby="galeria">
    <div className="section-heading"><h2 id="galeria">Memórias que nos<br/> trouxeram até aqui.</h2></div>
    {photos.length?<div className="gallery-grid">{photos.map((photo,index)=><button className="gallery-tile" key={photo.id}
      type="button" aria-label={'Ampliar foto: '+photo.alt_text} onClick={()=>setCurrent(index)}>
      <img loading="lazy" src={photo.image_url} alt={photo.alt_text}/>{photo.caption&&<span>{photo.caption}</span>}</button>)}</div>
      :<div className="gallery-papers"><img loading="lazy" src={brand.table} alt="Mesa posta da identidade visual do casamento"/>
        <img loading="lazy" src={brand.invitation} alt="Convite em papel com a identidade visual do casamento"/>
        <img loading="lazy" src={brand.detail} alt="Guardanapo com monograma do casamento"/></div>}
    {active&&current!==null&&<Modal title={active.alt_text} onClose={()=>setCurrent(null)}>
      <figure className="lightbox" onKeyDown={event=>{
        if(event.key==='ArrowLeft')setCurrent((current+photos.length-1)%photos.length)
        if(event.key==='ArrowRight')setCurrent((current+1)%photos.length)
      }}><img src={active.image_url} alt={active.alt_text}/><figcaption>{active.caption||active.alt_text}</figcaption>
        {photos.length>1&&<div className="button-row"><button className="button outline" onClick={()=>setCurrent((current+photos.length-1)%photos.length)}>Anterior</button>
          <button className="button outline" onClick={()=>setCurrent((current+1)%photos.length)}>Próxima</button></div>}</figure>
    </Modal>}
  </section>
}

const faq=[
  ['Como faço para confirmar minha presença?','Vá até “Confirmar presença”, preencha seus dados, indique sua resposta e revise as informações antes de enviar.'],
  ['Posso confirmar a presença de outras pessoas da minha família?','Sim. Na etapa “Família”, adicione as pessoas incluídas no convite original e informe quem poderá comparecer.'],
  ['Preciso escolher um presente para confirmar minha presença?','A lista de presentes é opcional. Você pode confirmar sua presença independentemente de escolher um presente.'],
  ['Como funciona a lista de presentes?','Você pode escolher um presente da lista ou indicar o valor que quiser. Os presentes são simbólicos e as contribuições via Pix ajudam a cobrir os custos do casamento.'],
  ['Posso escolher mais de um presente?','Sim. Adicione diferentes presentes ao carrinho e ajuste as quantidades conforme a disponibilidade.'],
  ['Como faço o pagamento via Pix?','Quando o Pix estiver disponível, finalize seu carrinho, escaneie o QR Code ou copie o código no aplicativo do banco. Depois, informe o pagamento e, se desejar, envie o comprovante.'],
  ['Como posso saber se meu pagamento foi confirmado?','Os noivos vão conferir o recebimento no banco. Você pode acompanhar a confirmação pelo link privado fornecido durante o pagamento.'],
  ['Como chego ao local do casamento?','O casamento será no Gaúcho Grill e Pizza, em Jundiaí. As orientações atualizadas ficam na seção “O grande dia”.'],
]

export default function Invitation() {
  const {data,cart,contribution,guest}=useStore()
  const {settings}=data
  const v=settings.visual
  const answered=guest && guest.attendance_status!=='unreported'
  const paragraphs=v.story?.split(/\n\s*\n/).filter(Boolean) ?? story
  const facts=[
    ['Data',displayDate(settings.wedding_date,'full')],['Cerimônia',displayTime(settings.ceremony_time)],
    ['Local',settings.venue_name],['Endereço',settings.venue_address||settings.city],
    ['Estacionamento',settings.parking],['Traje sugerido',settings.dress_code],
  ]
  const categories=data.categories.filter(category=>category.gifts.length>0)
  const hasCart=settings.gifts_enabled && (cart.length>0 || contribution>0)
  return <main id="conteudo">
    <section className="hero" aria-labelledby="title">
      <div className="hero-media">
        <img className="hero-image" fetchPriority="high" src={v.hero||brand.invitation} width={1672} height={941}
          alt={v.hero?v.hero_alt||'Jeremias e Yasmin':'Convite em papel com a identidade visual do casamento'}/>
      </div>
      <div className="hero-content">
        <h1 id="title"><Signature src={v.logo}/></h1>
        <h2 className="hero-intro">{v.hero_intro||'O amor sempre soube o caminho.'}</h2>
        <p className="hero-copy">{v.hero_copy||heroCopy}</p>
        <div className="hero-actions">
          <Button to="/#confirmar-presenca"><MailCheck/>{answered?'Minha resposta':'Confirmar presença'}</Button>
          {settings.gifts_enabled&&<Button to="/#lista-de-presentes" variant="outline"><Gift/>Lista de presentes</Button>}
        </div>
        <Link className="story-link" to="/#nossa-historia">Conheça nossa história <ChevronDown size={17}/></Link>
      </div>
    </section>
    <Facts settings={settings}/>
    <Countdown settings={settings}/>
    <section className="story section-pad" id="nossa-historia">
      <div className="story-spread">
        <figure className="story-aside">
          <img className="story-photo" loading="lazy" decoding="async" src={v.story_photo||brand.detail}
            alt={v.story_photo?v.story_photo_alt||'Uma lembrança do casal':'Monograma aplicado à papelaria oficial'}/>
        </figure>
        <article className="story-article">
          <h2>Nossa história</h2>
          <p className="lead-quote">{storyLead}</p>
          {paragraphs.map((paragraph,index)=><p className={!v.story && index>=paragraphs.length-3?'story-last':''} key={index}>
            {!v.story && [paragraphs.length-3,paragraphs.length-1].includes(index)?<strong>{paragraph}</strong>:paragraph}
          </p>)}
        </article>
      </div>
      <WeddingTimeline settings={settings}/>
    </section>
    <Gallery photos={data.gallery}/>
    <section className="event section-pad" id="o-grande-dia">
      <div className="event-inner"><div className="event-title"><img className="shell-mark" src="/brand/arco-oficial.svg" alt=""/>
        <h2>O grande dia.</h2><p>{v.day_copy || dayCopy}</p>
        <div className="button-row">{settings.maps_url&&<OutsideLink href={settings.maps_url} variant="primary"><MapPin size={17}/> Como chegar</OutsideLink>}
          <button className="button outline" onClick={()=>addCalendar(settings)}><CalendarPlus size={17}/> Adicionar ao calendário</button></div>
      </div>
      <div className="event-details">
        <dl>{facts.filter(([,value])=>value).map(([label,value])=><div className={label==='Endereço'?'event-address':undefined} key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {settings.additional_information&&<aside className="event-notes" id="orientacoes-aos-convidados" aria-labelledby="event-notes-title">
          <h3 id="event-notes-title">Orientações aos convidados</h3>
          <p>{settings.additional_information}</p>
        </aside>}
      </div></div>
    </section>
    <section className="rsvp section-pad" id="confirmar-presenca">
      <div className="rsvp-intro"><h2>Sua presença é muito especial para nós.</h2>
        <p>Confirme se poderá estar conosco. Se o convite incluir sua família, informe também quem vai acompanhar você.</p>
        {settings.additional_information&&<p><Link className="text-button" to="/#orientacoes-aos-convidados"><Utensils size={16}/> Informações sobre a refeição</Link></p>}
      </div>
      <Rsvp/>
    </section>
    {settings.gifts_enabled&&<section className="gift-catalog section-pad" id="lista-de-presentes" aria-labelledby="gift-catalog-title">
      <div className="section-heading"><h2 id="gift-catalog-title">Lista de presentes</h2><p>{v.gift_intro||giftIntro}</p></div>
      <div className="gift-catalog-inner">
        <GiftContribution heading="h3"/>
        {categories.length>0&&<GiftCategories categories={categories} heading="h3"/>}
      </div>
    </section>}
    <section className="faq section-pad">
      <div className="section-heading"><h2>Dúvidas sobre o grande dia.</h2></div>
      {faq.map(([question,answer])=><details key={question}><summary>{question}<ChevronDown size={18}/></summary><p>{answer}</p></details>)}
    </section>
    {hasCart&&<div className="sticky-mobile"><Button to="/carrinho">Ver carrinho</Button></div>}
  </main>
}
