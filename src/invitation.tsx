import { useEffect, useState } from 'react'
import { CalendarPlus, ChevronDown, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Facts, Modal, OutsideLink, Signature } from './common'
import { addCalendar, brand, dayCopy, displayDate, displayTime, giftIntro, heroCopy, milestones, story, storyLead, weddingTarget, weekday, type Photo, type Settings } from './model'
import Rsvp from './rsvp'
import { GiftCategories } from './shop'
import { useStore } from './state'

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
    <img src="/brand/concha-oficial.svg" className="shell-mark" alt="" />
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
        <img loading="lazy" src={brand.hero} alt="Convite em papel com a identidade visual do casamento"/>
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
  ['Como funciona a lista de presentes?','Os presentes são contribuições simbólicas. O valor recebido via Pix ajuda a cobrir os custos do casamento.'],
  ['Posso escolher mais de um presente?','Sim. Adicione diferentes presentes ao carrinho e ajuste as quantidades conforme a disponibilidade.'],
  ['Como faço o pagamento via Pix?','Quando o Pix estiver disponível, finalize seu carrinho, escaneie o QR Code ou copie o código no aplicativo do banco. Depois, informe o pagamento e, se desejar, envie o comprovante.'],
  ['Como posso saber se meu pagamento foi confirmado?','Os noivos vão conferir o recebimento no banco. Você pode acompanhar a confirmação pelo link privado fornecido durante o pagamento.'],
  ['Como chego ao local do casamento?','O casamento será no Gaúcho Grill e Pizza, em Jundiaí. As orientações atualizadas ficam na seção “O grande dia”.'],
]

export default function Invitation() {
  const {data,guest,cart}=useStore()
  const {settings}=data
  const v=settings.visual
  const completed=guest&&guest.attendance_status!=='unreported'
  const paragraphs=v.story?.split(/\n\s*\n/).filter(Boolean) ?? story
  const facts=[
    ['Data',displayDate(settings.wedding_date)],['Dia da semana',weekday(settings.wedding_date)],
    ['Local',settings.venue_name],['Cidade',settings.city],['Horário da cerimônia',displayTime(settings.ceremony_time)],
    ['Endereço',settings.venue_address],['Estacionamento',settings.parking],['Traje sugerido',settings.dress_code],
    ['Orientações',settings.additional_information],
  ]
  const categories=data.categories.filter(category=>category.gifts.length>0)
  const hasCart=settings.gifts_enabled && cart.length>0
  return <main id="conteudo">
    <section className="hero" aria-labelledby="title">
      <div className="hero-content">
        <h1 id="title"><Signature src={v.logo}/></h1>
        <h2 className="hero-intro">{v.hero_intro||'O amor sempre soube o caminho.'}</h2>
        <p className="hero-copy">{v.hero_copy||heroCopy}</p>
        <div className="hero-actions"><Button to="/#confirmar-presenca">Confirmar minha presença</Button>
          {settings.gifts_enabled&&<Button to="/#lista-de-presentes" variant="outline">Ver lista de presentes</Button>}
          <Link className="story-link" to="/#nossa-historia">Conheça nossa história</Link></div>
      </div>
      <div className="hero-media">
        <figure className="hero-portrait">
          <img className="hero-image" fetchPriority="high" src={v.hero||brand.hero}
            alt={v.hero?v.hero_alt||'Jeremias e Yasmin':'Convite oficial com aquarela e monograma'}/>
        </figure>
        <figure className="hero-mini hero-mini-one"><img src={v.secondary_one||brand.detail}
          alt={v.secondary_one?v.secondary_one_alt||'Uma lembrança de Jeremias e Yasmin':'Monograma em linho'}/></figure>
        <figure className="hero-mini hero-mini-two"><img src={v.secondary_two||brand.table}
          alt={v.secondary_two?v.secondary_two_alt||'Uma lembrança de Jeremias e Yasmin':'Mesa posta do casamento'}/></figure>
      </div>
    </section>
    <Facts settings={settings}/>
    <Countdown settings={settings}/>
    <section className="story section-pad" id="nossa-historia">
      <div className="story-spread">
        <figure className="story-aside">
          <img className="story-photo" loading="lazy" decoding="async" src={v.story_photo||v.secondary_one||brand.detail}
            alt={(v.story_photo?v.story_photo_alt:v.secondary_one_alt)||(v.story_photo||v.secondary_one?'Uma lembrança do casal':'Monograma aplicado à papelaria oficial')}/>
        </figure>
        <article className="story-article">
          <h2>Nossa história</h2>
          <p className="lead-quote">{storyLead}</p>
          {paragraphs.map((paragraph,index)=><p className={!v.story && index>=paragraphs.length-3?'story-last':''} key={index}>
            {!v.story && [paragraphs.length-3,paragraphs.length-1].includes(index)?<strong>{paragraph}</strong>:paragraph}
          </p>)}
        </article>
      </div>
      <section className="timeline-panel" aria-labelledby="timeline-title">
        <h2 id="timeline-title">O nosso caminho até aqui.</h2>
        <ol className="timeline">
          {milestones.map(([date,description],index)=><li key={date}>
            <span className="timeline-date">{index===6?displayDate(settings.wedding_date):date}</span>
            <div className="timeline-entry">
              <h3>{description}</h3>
              {v.timeline?.[index]&&<img src={v.timeline[index]} loading="lazy" decoding="async" alt="Jeremias e Yasmin neste momento da história"/>}
            </div>
          </li>)}
        </ol>
      </section>
    </section>
    <Gallery photos={data.gallery}/>
    <section className="event section-pad" id="o-grande-dia">
      <div className="event-inner"><div className="event-title"><img className="shell-mark" src="/brand/concha-oficial.svg" alt=""/>
        <h2>O grande dia.</h2><p>{v.day_copy || dayCopy}</p>
        <div className="button-row">{settings.maps_url&&<OutsideLink href={settings.maps_url}><MapPin size={17}/> Como chegar</OutsideLink>}
          <button className="button outline" onClick={()=>addCalendar(settings)}><CalendarPlus size={17}/> Adicionar ao calendário</button></div>
      </div>
      <dl>{facts.filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>
    </section>
    <section className="rsvp section-pad" id="confirmar-presenca">
      <div className="rsvp-intro"><h2>Sua presença é muito especial para nós.</h2>
        <p>Queremos compartilhar esse momento com as pessoas que fazem parte da nossa história. Confirme sua presença e, se o convite for destinado à sua família, informe também os nomes de todos que estarão com você.</p></div>
      <Rsvp/>
    </section>
    {settings.gifts_enabled&&<section className="gift-catalog section-pad" id="lista-de-presentes" aria-labelledby="gift-catalog-title">
      <div className="section-heading"><h2 id="gift-catalog-title">Lista de presentes</h2><p>{v.gift_intro||giftIntro}</p></div>
      {categories.length>0?<div className="gift-catalog-inner">
        {categories.length>1&&<nav className="gift-category-links" aria-label="Ir para uma categoria de presentes">
          {categories.map(category=><Button key={category.slug} to={'/#gift-category-'+category.slug} variant="outline">{category.name}</Button>)}
        </nav>}
        <GiftCategories categories={categories} heading="h3"/>
      </div>:<p className="empty">A lista está indisponível no momento.</p>}
    </section>}
    <section className="faq section-pad">
      <div className="section-heading"><h2>Dúvidas sobre o grande dia.</h2></div>
      {faq.map(([question,answer])=><details key={question}><summary>{question}<ChevronDown size={18}/></summary><p>{answer}</p></details>)}
    </section>
    <div className={hasCart?'sticky-mobile has-cart':'sticky-mobile'}><Button to="/#confirmar-presenca">
      {completed?'Ver minha resposta':'Confirmar presença'}</Button>
      {hasCart&&<Button to="/carrinho" variant="outline">Ver carrinho</Button>}
    </div>
  </main>
}
