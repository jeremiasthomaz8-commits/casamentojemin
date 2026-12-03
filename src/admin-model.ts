import type { Gift, Member, Order, Photo, Settings } from './model'
export type Group = {
  id:string;responsible_name:string;phone:string|null;email:string|null;attendance_status:'yes'|'no'|'unreported';guest_message:string|null;
  admin_notes:string|null;duplicate_review_status:'clear'|'review'|'reviewed';archived_at:string|null;anonymized_at:string|null;
  created_at:string;rsvp_members:Member[];
}
export type Payment = {
  id:string;payment_status:'claim'|'verified';verified_amount_cents:number|null;submitted_at:string;confirmed_at:string|null;
  receipt_storage_path:string|null;confirmed_by:string|null;bank_transaction_reference:string|null;admin_notes:string|null;
}
export type Reservation = {gift_id:string;status:'active'|'held'|'fulfilled'|'released';quantity:number;expires_at:string}
export type AdminOrder = Omit<Order,'pix'|'can_claim'> & {
  rsvp_group_id:string;contributor_message:string|null;admin_notes:string|null;updated_at:string;payments:Payment[];inventory_reservations:Reservation[];
}
export type AdminGift = Omit<Gift,'available'> & {category_id:string;initial_quantity:number;display_order:number;is_active:boolean}
export type AdminCategory = {id:string;name:string;slug:string;display_order:number;is_active:boolean}
export type PaymentSettings = {
  pix_key:string|null;pix_key_type:''|'random'|'email'|'phone'|'cpf'|'cnpj'|null;beneficiary_name:string|null;beneficiary_city:string|null;
  payment_enabled:boolean;payment_instructions:string|null;reservation_minutes:number;
}
export type Audit = {id:string;admin_user_id:string|null;action:string;entity_type:string;entity_id:string|null;created_at:string}
export type AdminData = {
  groups:Group[];orders:AdminOrder[];gifts:AdminGift[];categories:AdminCategory[];gallery:Photo[];settings:Settings;
  payment:PaymentSettings;audit:Audit[];administrators:{auth_user_id:string;full_name:string}[];
}
export const verified=(order:AdminOrder)=>order.payments.reduce((sum,payment)=>sum+(payment.payment_status==='verified'?payment.verified_amount_cents??0:0),0)
export const confirmedMembers=(group:Group)=>group.rsvp_members.filter(member=>member.attendance_status==='yes')
export const openOrder=(order:AdminOrder)=>!['paid','reconciled','canceled','expired','unidentified'].includes(order.payment_status)
export const due=(order:AdminOrder)=>openOrder(order)?Math.max(0,order.total_cents-verified(order)):0
export const attendanceLabel={yes:'Confirmado',no:'Não comparecerá',unreported:'Somente presente'}
export const actionLabel:Record<string,string>={guest_created:'Convidado registrado',guest_updated:'Convidado atualizado',
  guest_archived:'Convidado removido da lista',guest_restored:'Convidado restaurado',
  settings_updated:'Configurações atualizadas',catalog_updated:'Catálogo atualizado',verify:'Transação verificada',
  receipt:'Revisão solicitada',unidentified:'Pagamento não identificado',cancel:'Pedido cancelado',note:'Observação atualizada',resolve:'Conciliação encerrada'}
export function cents(value:string) {
  const parts=value.trim().replace(',','.').match(/^(\d{1,7})(?:\.(\d{1,2}))?$/)
  return parts?Number(parts[1])*100+Number((parts[2]??'').padEnd(2,'0')):0
}
