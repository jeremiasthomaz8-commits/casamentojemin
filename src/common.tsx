import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Menu, X, ShoppingBag, CalendarDays, Clock3, MapPin, ArrowUpRight, Copy, Check } from 'lucide-react'
import { brand, canonical, displayDate, displayTime, errorMessage, type Settings } from './model'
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
  const {data,cart}=useStore()
  const [open,setOpen]=useState(false)
  const menu=useRef<HTMLButtonElement>(null)
  const location=useLocation()
  const count=cart.reduce((sum,item)=>sum+item.quantity,0)
  useEffect(()=>setOpen(false),[location.pathname, location.hash])
  return <header className="public-header">
    <Link to="/" className="home-mark" aria-label="Jeremias e Yasmin, início"><Mark src={data.settings.visual.monogram} /></Link>
    <nav aria-label="Navegação principal" id="public-navigation" className={open?'navigation open':'navigation'}
      onKeyDown={event=>{if(event.key==='Escape'){setOpen(false);menu.current?.focus()}}}>
      {routes.map(([to,label])=><Link to={to} key={to} onClick={()=>setOpen(false)}>{label}</Link>)}
      <Button to="/#confirmar-presenca" className="mobile-menu-rsvp">Confirmar presença</Button>
    </nav>
    <div className="header-actions">
      <Link className="bag" to="/carrinho" aria-label={'Carrinho com '+count+' presentes'}><ShoppingBag size={20} />{count>0&&<span>{count}</span>}</Link>
      <Button to="/#confirmar-presenca" className="desktop-rsvp">Confirmar presença</Button>
      <button ref={menu} className="icon-button menu-toggle" aria-expanded={open} aria-controls="public-navigation"
        aria-label={open?'Fechar menu':'Abrir menu'} onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button>
    </div>
  </header>
}
export function ScrollToRoute() {
  const {pathname,hash}=useLocation()
  useEffect(()=>{
    if (hash) requestAnimationFrame(()=>document.getElementById(hash.slice(1))?.scrollIntoView())
    else window.scrollTo(0,0)
  },[pathname,hash])
  return null
}
export function Facts({settings}:{settings:Settings}) {
  return <div className="facts">
    <div className="facts-group">
      <span><CalendarDays size={20}/>{displayDate(settings.wedding_date)}</span>
      {settings.ceremony_time&&<span><Clock3 size={20}/><time dateTime={settings.ceremony_time}>{displayTime(settings.ceremony_time)}</time></span>}
    </div>
    <div className="facts-group">
      <span><MapPin size={20}/>{settings.venue_name}</span><span>{settings.city}</span>
    </div>
  </div>
}
export function Footer() {
  const {data}=useStore()
  const {settings}=data
  return <footer className="public-footer">
    <Signature src={settings.visual.logo} loading="lazy" />
    <p className="footer-quote">O nosso caminho sempre foi um ao encontro do outro.</p>
    <nav aria-label="Atalhos do rodapé">{routes.slice(1).map(([to,label])=><Link key={to} to={to}>{label}</Link>)}<Link to="/privacidade">Privacidade</Link></nav>
    <p className="made-with-love">Feito com amor, para celebrar o nosso amor.</p>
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
export function OutsideLink({href,children}:{href:string;children:ReactNode}) {
  return <a className="button outline" href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={16}/></a>
}
export function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current?.showModal()},[])
  return <dialog ref={ref} aria-label={title} className="dialog" onCancel={onClose}
    onClick={event=>{if(event.target===event.currentTarget)onClose()}}>
    <div className="dialog-inner"><button type="button" className="icon-button close-modal" aria-label="Fechar" onClick={onClose}><X/></button>{children}</div>
  </dialog>
}

type TurnstileApi={render:(element:HTMLElement,options:Record<string,unknown>)=>string;remove:(id:string)=>void}
declare global {interface Window {turnstile?:TurnstileApi}}
let loadChallenge:Promise<TurnstileApi>|undefined
function turnstile() {
  if(window.turnstile)return Promise.resolve(window.turnstile)
  if(!loadChallenge) loadChallenge=new Promise<TurnstileApi>((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async=true
    script.onload=()=>window.turnstile?resolve(window.turnstile):reject(new Error('A verificação de segurança está indisponível.'))
    script.onerror=()=>{script.remove();loadChallenge=undefined;reject(new Error('Não foi possível carregar a verificação.'))}
    document.head.append(script)
  })
  return loadChallenge
}
export function Challenge({action,onToken}:{action:string;onToken:(token:string)=>void}) {
  const ref=useRef<HTMLDivElement>(null)
  const [error,setError]=useState('')
  const [retry,setRetry]=useState(0)
  const key=import.meta.env.VITE_TURNSTILE_SITE_KEY
  useEffect(()=>{
    if(!key)return
    let active=true
    let cleanup=()=>{}
    turnstile().then(widget=>{
      if(!active||!ref.current)return
      const id=widget.render(ref.current,{sitekey:key,action,language:'pt-br',size:'flexible',
        callback:onToken,'expired-callback':()=>onToken(''),'error-callback':()=>{onToken('');setError('A verificação falhou. Tente novamente.')}})
      cleanup=()=>widget.remove(id)
    }).catch(error=>{if(active)setError(errorMessage(error))})
    return ()=>{active=false;cleanup()}
  },[action,key,onToken,retry])
  if(!key)return <Problem message="A confirmação ainda não está disponível."/>
  return <div className="challenge"><div ref={ref}/><Problem message={error}/>{error&&
    <button type="button" className="text-button" onClick={()=>{setError('');setRetry(retry+1)}}>Recarregar verificação</button>}</div>
}
