import { useEffect, useState } from 'react'
import { CalendarPlus, ChevronDown, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Facts, Modal, OutsideLink } from './common'
import { addCalendar, brand, compactDate, dayCopy, displayDate, heroCopy, milestones, story, storyLead, weddingTarget, weekday, type Photo, type Settings } from './model'
import Rsvp from './rsvp'
import { GiftCard } from './shop'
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
  const {data,guest}=useStore()
  const {settings}=data
  const v=settings.visual
  const completed=guest&&guest.attendance_status!=='unreported'
  const paragraphs=v.story?.split(/\n\s*\n/).filter(Boolean) ?? story
  const facts=[
    ['Data',displayDate(settings.wedding_date)],['Dia da semana',weekday(settings.wedding_date)],
    ['Local',settings.venue_name],['Cidade',settings.city],['Horário da cerimônia',settings.ceremony_time?.slice(0,5)],
    ['Endereço',settings.venue_address],['Estacionamento',settings.parking],['Traje sugerido',settings.dress_code],
    ['Orientações',settings.additional_information],
  ]
  const previews=data.categories.flatMap(category=>category.gifts.filter(gift=>gift.available).slice(0,1)).slice(0,8)
  return <main id="conteudo">
    <section className="hero" aria-labelledby="title">
      <div className="hero-content">
        <p className="hero-intro">{v.hero_intro||'O amor sempre soube o caminho.'}</p>
        <h1 id="title">{settings.groom_name} <i>&amp;</i><br/>{' '}{settings.bride_name}</h1>
        <div className="hero-rule"/>
        <p className="hero-copy">{v.hero_copy||heroCopy}</p>
        <div className="hero-actions"><Button to="/#confirmar-presenca">Confirmar minha presença</Button>
          <Link className="story-link" to="/#nossa-historia">Conheça nossa história</Link></div>
      </div>
      <div className="hero-center">
        <div className={'hero-arch'+(v.hero?' portrait':'')}>
          <img className="hero-image" fetchPriority="high" src={v.hero||brand.hero}
            alt={v.hero?(v.hero_alt||'Jeremias e Yasmin'):'Detalhe do convite oficial com aquarela e o monograma do casal'}/>
        </div>
        <div className="hero-seal"><img src={v.monogram||brand.mark} alt=""/></div>
      </div>
      <div className="hero-side">
        <figure className="hero-mini hero-mini-one"><img src={v.secondary_one||brand.detail}
          alt={v.secondary_one?v.secondary_one_alt||'Uma lembrança de Jeremias e Yasmin':'Monograma em linho'} /></figure>
        <figure className="hero-mini hero-mini-two"><img src={v.secondary_two||brand.table}
          alt={v.secondary_two?v.secondary_two_alt||'Uma lembrança de Jeremias e Yasmin':'Mesa posta com a papelaria oficial'} /></figure>
        <div className="hero-date"><span>{compactDate(settings.wedding_date)}</span><p>O começo do nosso<br/>para sempre.</p></div>
      </div>
    </section>
    <Facts settings={settings}/>
    <Countdown settings={settings}/>
    <section className="story section-pad" id="nossa-historia">
      <div className="story-spread">
        <div className="story-aside">
          <img className="story-photo" loading="lazy" src={v.secondary_one||brand.detail}
            alt={v.secondary_one?v.secondary_one_alt||'Uma lembrança do casal':'Monograma aplicado à papelaria oficial'}/>
          <img className="signature" loading="lazy" src={v.logo||brand.logo} alt="Assinatura visual de Jeremias e Yasmin"/>
        </div>
        <article className="story-article">
          <h2>Nossa história</h2>
          <p className="lead-quote"><i>{storyLead}</i></p>
          {paragraphs.map((paragraph,index)=><p className={!v.story && index>=paragraphs.length-3?'story-last':''} key={index}>
            {!v.story && [paragraphs.length-3,paragraphs.length-1].includes(index)?<strong>{paragraph}</strong>:paragraph}
          </p>)}
        </article>
      </div>
      <ol className="timeline" aria-label="Linha do tempo do casal">
        {milestones.map(([date,description],index)=><li key={date}>
          {v.timeline?.[index]&&<img src={v.timeline[index]} loading="lazy" alt={description}/>}
          <strong>{index===6?displayDate(settings.wedding_date):date}</strong><span>{description}</span>
        </li>)}
      </ol>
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
    {data.settings.gifts_enabled&&<section className="gift-preview section-pad">
      <div className="section-heading"><h2>Um carinho para o<br/> nosso novo capítulo.</h2>
        <p>Ter você ao nosso lado já é um presente. Mas, se desejar nos presentear, preparamos uma lista especial de presentes simbólicos que nos ajudarão a realizar esse sonho.</p></div>
      {previews.length>0&&<div className="product-grid preview-grid">{previews.map(gift=><GiftCard gift={gift} key={gift.id}/>)}</div>}
      <Button to="/presentes">Ver lista completa de presentes</Button>
    </section>}
    <section className="faq section-pad">
      <div className="section-heading"><h2>Dúvidas sobre o grande dia.</h2></div>
      {faq.map(([question,answer])=><details key={question}><summary>{question}<ChevronDown size={18}/></summary><p>{answer}</p></details>)}
    </section>
    <div className="sticky-mobile"><Button to={completed?'/presentes':'/#confirmar-presenca'}>
      {completed?'Ver lista de presentes':'Confirmar presença'}</Button></div>
  </main>
}
