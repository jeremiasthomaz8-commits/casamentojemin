import catalog from './data/catalog.json'
import paragraphs from './data/story.json'

export type Gift = { id:string; slug:string; name:string; description:string; image_url:string|null; price_cents:number; available:boolean }
export type Category = { slug:string;name:string;display_order:number;gifts:Gift[] }
export type Photo = {id:string;image_url:string;alt_text:string;caption:string|null;display_order:number;is_active?:boolean}
export type Visual = {
  logo?:string; monogram?:string;hero?:string;hero_alt?:string;
  hero_intro?:string;hero_copy?:string;day_copy?:string;
  gift_intro?:string;story?:string;story_photo?:string;story_photo_alt?:string;timeline?:Record<string,string>;
}
export type Settings = {
  groom_name:string;bride_name:string;wedding_date:string;ceremony_time:string|null;timezone:string;venue_name:string;
  city:string;venue_address:string|null;maps_url:string|null;rsvp_deadline:string|null;rsvp_enabled:boolean;gifts_enabled:boolean;
  dress_code:string|null;parking:string|null;additional_information:string|null;visual:Visual;retention_days?:number;
}
export type PublicData = {settings:Settings;categories:Category[];gallery:Photo[];checkout:boolean;rsvp:boolean}
export type Attendance = 'yes'|'no'|'unreported'
export type Member = { full_name:string;attendance_status:'yes'|'no';age_group?:''|'adult'|'child';is_responsible?:boolean }
export type OrderItem = {gift_name_snapshot:string; unit_price_cents:number;quantity:number;subtotal_cents:number}
export type Order = {
  id:string;order_reference:string;total_cents:number;payment_status:string;expires_at:string|null;created_at:string;
  gift_order_items:OrderItem[];can_claim:boolean;pix:{beneficiary:string;instructions:string|null;code:string}|null;
}
export type Guest = {responsible_name:string;attendance_status:Attendance;rsvp_members:Member[];orders:Order[]}

export const brand = {
  mark:'/brand/monograma-principal.svg', logo:'/brand/logo-principal.svg?v=20270321',
  foliage:'/brand/folhagem-oficial.webp', invitation:'/brand/convite-21-marco.png',
  hero:'/brand/beijo-na-testa.webp', heroAlt:'Jeremias beija a testa de Yasmin enquanto ela sorri para a câmera',
  storyPhoto:'/brand/nossa-historia.jpg', storyAlt:'Yasmin e Jeremias sorrindo lado a lado, ela de camisa rosa e colete marrom, ele de óculos e camisa marrom',
  detail:'/brand/guardanapo.webp', table:'/brand/mesa.webp',
}
export const storyLead = 'O amor sempre soube o caminho, só precisou esperar o tempo certo.'
export const story = paragraphs
export const giftIntro = 'Sua presença já é um presente. Se quiser contribuir, escolha um valor livre ou um presente simbólico da lista. Cada contribuição via Pix ajuda a cobrir os custos do nosso casamento.'
export const heroCopy = 'Uma história de amizade, reencontros e amor. Agora, queremos celebrar o nosso para sempre ao lado de pessoas especiais como você.'
export const dayCopy = 'Estamos preparando cada detalhe com muito carinho e queremos você ao nosso lado para celebrar esse momento tão especial.'
export const milestones = [
  ['2016','Onde tudo começou.','Entre corredores da escola, brincadeiras e conversas, nasceu uma grande amizade.'],
  ['2019','Caminhos diferentes.','Ficamos quase três anos sem contato.'],
  ['2022','O nosso reencontro.','Após a pandemia, o destino nos colocou novamente na mesma sala de aula.'],
  ['2023','Nosso primeiro encontro.','O lanche favorito de Yasmin, horas de conversa e muitas risadas.'],
  ['Fevereiro de 2026','A vida nos aproximou novamente.','Reencontramos aquela amizade como se o tempo nunca tivesse passado.'],
  ['Junho de 2026','O início do nosso namoro.','Na festa de aniversário de 21 anos de Yasmin, um pedido de namoro marcou o início de uma nova etapa.'],
  ['Dia do casamento','O começo do nosso para sempre.'],
] as const
export const defaults:PublicData = {
  settings:{groom_name:'Jeremias',bride_name:'Yasmin',wedding_date:'2027-03-21',ceremony_time:'09:00:00',timezone:'America/Sao_Paulo',
    venue_name:'Gaúcho Grill e Pizza',city:'Jundiaí — SP',venue_address:'R. do Retiro, 2235 – Vila das Hortências, Jundiaí – SP, 13209-355',maps_url:'https://www.google.com/maps/search/?api=1&query=Ga%C3%BAcho%20Grill%20e%20Pizza%2C%20R.%20do%20Retiro%2C%202235%2C%20Vila%20das%20Hort%C3%AAncias%2C%20Jundia%C3%AD%20-%20SP%2C%2013209-355',rsvp_deadline:null,
    rsvp_enabled:true,gifts_enabled:true,dress_code:null,parking:null,additional_information:'Cada convidado é responsável pelo pagamento da própria refeição. O valor é de R$ 80,00 por pessoa e está sujeito a alteração. Crianças de 5 a 12 anos têm 60% de desconto.',
    visual:{hero:brand.hero,hero_alt:brand.heroAlt,story_photo:brand.storyPhoto,story_photo_alt:brand.storyAlt}},
  gallery:[],categories:catalog,checkout:false,rsvp:true,
}
export const statusLabel:Record<string,string> = {
  awaiting:'Aguardando pagamento',awaiting_receipt:'Aguardando comprovante',review:'Em análise',partial:'Pagamento parcial',
  mismatch:'Conciliação necessária',reconciled:'Valor recebido conferido',paid:'Pagamento confirmado',unidentified:'Pagamento não identificado',canceled:'Cancelado',expired:'Expirado',
}
export const contributionName = 'Presente de valor livre'
export const maxContributionCents = 10_000_000
export function parseContribution(value:string) {
  const match=value.trim().match(/^(\d+)(?:[,.](\d{1,2}))?$/)
  if (!match) return null
  const cents=Number(match[1])*100+Number((match[2]??'').padEnd(2,'0'))
  return cents>0 && cents<=maxContributionCents?cents:null
}
export const brl = (cents:number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100)
export const normalized = (str:string) => str.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR')
export const slugify = (str:string) => normalized(str).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
export const displayDate = (value:string, dateStyle:'full'|'long'|'short' = 'long') =>
  new Intl.DateTimeFormat('pt-BR',{dateStyle,timeZone:'America/Sao_Paulo'})
    .format(new Date(value.includes('T')?value:value+'T12:00:00-03:00'))
export const displayTime = (value:string|null) => value?.slice(0,5).replace(':','h')
export function weddingTarget(settings:Settings) {
  const time=(settings.ceremony_time ?? '00:00').slice(0,5)
  const wall=new Date(settings.wedding_date+'T'+time+':00Z')
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:settings.timezone,timeZoneName:'longOffset'}).formatToParts(wall)
  const offset=parts.find(part=>part.type==='timeZoneName')?.value.replace('GMT','') || '+00:00'
  return Date.parse(settings.wedding_date+'T'+time+':00'+offset)
}
export const errorMessage = (error:unknown) => error instanceof Error ? error.message : 'Não foi possível concluir sua solicitação. Tente novamente.'
export const canonical = import.meta.env.VITE_PUBLIC_URL || window.location.origin
export function saveFile(blob:Blob, name:string) {
  const url=URL.createObjectURL(blob)
  const link=document.createElement('a')
  link.href=url;link.download=name;link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1500)
}
export function addCalendar(settings:Settings) {
  const escape=(text:string)=>text.replaceAll('\\','\\\\').replaceAll('\n','\\n').replaceAll(';','\\;').replaceAll(',','\\,')
  const stamp=new Date().toISOString().replace(/[-:]|\.\d{3}/g,'')
  const date=settings.wedding_date.replaceAll('-','')
  const start=settings.ceremony_time
    ? 'DTSTART:'+new Date(weddingTarget(settings)).toISOString().replace(/[-:]|\.\d{3}/g,'')
    : 'DTSTART;VALUE=DATE:'+date
  // Keep the original event UID so calendars can recognize the new date.
  const content=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Jeremias e Yasmin//Casamento//PT','CALSCALE:GREGORIAN',
    'BEGIN:VEVENT','UID:casamento-20270320@'+new URL(canonical).hostname,'SEQUENCE:1','DTSTAMP:'+stamp,start,
    'SUMMARY:'+escape('Casamento de '+settings.groom_name+' e '+settings.bride_name),
    'LOCATION:'+escape([settings.venue_name,settings.venue_address||settings.city].filter(Boolean).join(', ')),
    'END:VEVENT','END:VCALENDAR',''].join('\r\n')
  saveFile(new Blob([content],{type:'text/calendar;charset=utf-8'}),'casamento.ics')
}
