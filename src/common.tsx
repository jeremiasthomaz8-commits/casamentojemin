import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Menu, X, ShoppingBag, CalendarDays, Clock3, MapPin, ArrowUpRight, Copy, Check } from 'lucide-react'
import { brand, canonical, displayDate, displayTime, type Settings } from './model'
import { useStore } from './state'

export const Mark=({src, className='mark'}:{src?:string;className?:string})=><img className={className} src={src || brand.mark} alt="Monograma de Yasmin e Jeremias" />
export const Signature=({src,loading}:{src?:string;loading?:'lazy'})=>
  <img className="wedding-signature" src={src||brand.logo} alt="Jeremias e Yasmin" width={867} height={502} loading={loading}/>
export const Button=({children,to,variant='primary',className=''}:{children:ReactNode;to:string;variant?:string;className?:string})=>
  <Link className={'button '+variant+' '+className} to={to}>{children}</Link>
export const Field=({label,children,help}:{label:string;children:ReactNode;help?:string})=>
  <label className="field"><span>{label}</span>{children}{help&&<small>{help}</small>}</label>
export const Problem=({message}:{message:string})=>message?<p role="alert" className="problem">{message}</p>:null

const routes=[['/','Início'],['/#nossa-historia','Nossa história'],['/#o-grande-dia','O grande dia'],['/presentes','Lista de presentes']]
export function Header() {
  const {cart,contribution,data,guest}=useStore()
  const [open,setOpen]=useState(false)
  const menu=useRef<HTMLButtonElement>(null)
  const navigation=useRef<HTMLElement>(null)
  const location=useLocation()
  const count=cart.reduce((sum,item)=>sum+item.quantity,Number(contribution>0))
  const answered=guest && guest.attendance_status!=='unreported'
  useEffect(()=>setOpen(false),[location.key])
  useEffect(()=>{
    if(!open)return
    navigation.current?.querySelector('a')?.focus({preventScroll:true})
    function dismiss(event:Event){
      if(event.target instanceof Node && !navigation.current?.contains(event.target) && !menu.current?.contains(event.target))setOpen(false)
    }
    document.addEventListener('pointerdown',dismiss)
    document.addEventListener('focusin',dismiss)
    return ()=>{
      document.removeEventListener('pointerdown',dismiss)
      document.removeEventListener('focusin',dismiss)
    }
  },[open])
  return <header className="public-header" onKeyDown={event=>{if(open&&event.key==='Escape'){setOpen(false);menu.current?.focus()}}}>
    <Link to="/" className="home-mark" aria-label="Jeremias e Yasmin, início"><Mark src={data.settings.visual.monogram} /></Link>
    <nav ref={navigation} aria-label="Navegação principal" id="public-navigation" className={open?'navigation open':'navigation'}>
      {routes.filter(([to])=>to!=='/presentes'||data.settings.gifts_enabled).map(([to,label])=>
        <Link to={to} key={to} aria-current={location.pathname+location.hash===to?'location':undefined} onClick={()=>setOpen(false)}>{label}</Link>)}
    </nav>
    <div className="header-actions">
      <Link className="bag" to="/carrinho" aria-label={'Carrinho com '+count+' presentes'}><ShoppingBag size={20} />{count>0&&<span>{count}</span>}</Link>
      <Button to="/#confirmar-presenca" className="header-rsvp">{answered?'Minha resposta':'Confirmar presença'}</Button>
      <button ref={menu} className="icon-button menu-toggle" aria-expanded={open} aria-controls="public-navigation"
        aria-label={open?'Fechar menu':'Abrir menu'} onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button>
    </div>
  </header>
}
export function ScrollToRoute() {
  const {pathname,hash,key}=useLocation()
  const {loading}=useStore()
  const pending=Boolean(hash)&&loading
  useEffect(()=>{
    if(pending)return
    if(!hash){
      window.scrollTo({top:0,behavior:'instant'})
      return
    }
    const frame=requestAnimationFrame(()=>document.getElementById(hash.slice(1))?.scrollIntoView())
    return ()=>cancelAnimationFrame(frame)
  },[pathname,hash,key,pending])
  return null
}
export function Facts({settings}:{settings:Settings}) {
  return <div className="facts">
    <div className="facts-group">
      <span><CalendarDays size={20}/><time dateTime={settings.wedding_date}>{displayDate(settings.wedding_date,'full')}</time></span>
      {settings.ceremony_time&&<span><Clock3 size={20}/><time dateTime={settings.ceremony_time}>{displayTime(settings.ceremony_time)}</time></span>}
    </div>
    <div className="facts-group">
      <span><MapPin size={20}/>{settings.venue_name}</span>
      <span>{settings.city}</span>
    </div>
  </div>
}
export function Footer() {
  const {data}=useStore()
  const {settings}=data
  return <footer className="public-footer">
    <div className="footer-inner">
      <Signature src={settings.visual.logo} loading="lazy" />
      <p className="footer-quote">O nosso caminho sempre foi um ao encontro do outro.</p>
      <nav aria-label="Atalhos do rodapé">
        <Link to="/#nossa-historia">História</Link>
        <Link to="/#o-grande-dia">O grande dia</Link>
        <Link to="/presentes">Presentes</Link>
        <Link to="/privacidade">Privacidade</Link>
      </nav>
    </div>
  </footer>
}
export function CopyButton({value,label='Copiar link privado'}:{value:string;label?:string}) {
  const [copied,setCopied]=useState(false)
  const [failed,setFailed]=useState(false)
  return <div className="copy-group">
    <button className="button outline" type="button" onClick={async()=>{
      try{await navigator.clipboard.writeText(value);setCopied(true);setFailed(false)}
      catch{setFailed(true)}
    }}>{copied?<Check size={17}/>:<Copy size={17}/>} {copied?'Copiado':label}</button>
    {failed&&<Field label="Copie este conteúdo"><input readOnly value={value} onFocus={event=>event.target.select()}/></Field>}
  </div>
}
export function PrivateLink() {
  const {token}=useStore()
  if(!token) return null
  return <div className="private-link"><p>Guarde este link para acessar apenas sua confirmação e seus pedidos. Compartilhe somente com pessoas de confiança.</p>
    <CopyButton value={new URL('/agradecimento#chave='+token,canonical).href} /></div>
}
export function OutsideLink({href,children,variant='outline'}:{href:string;children:ReactNode;variant?:'primary'|'outline'}) {
  return <a className={'button '+variant} href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={16}/></a>
}
export function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current?.showModal()},[])
  return <dialog ref={ref} aria-label={title} className="dialog" onCancel={onClose}
    onClick={event=>{if(event.target===event.currentTarget)onClose()}}>
    <div className="dialog-inner"><button type="button" className="icon-button close-modal" aria-label="Fechar" onClick={onClose}><X/></button>{children}</div>
  </dialog>
}
