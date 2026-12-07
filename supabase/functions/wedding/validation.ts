import { z } from 'npm:zod@4.6.7'

export { z }
export const id = z.uuid()
export const short = z.string().trim().max(180)
export const text = z.string().trim().max(6000)
export const person = z.string().trim().min(3).max(120).regex(/^[\p{L}\p{M} .’'-]+$/u)
export const phone = z.string().trim().max(24).transform(input => input.replace(/\D/g,''))
  .transform(value => value.length > 11 && value.startsWith('55') ? value.slice(2) : value)
  .refine(value => /^[1-9][0-9]{9,10}$/.test(value))
export const email = z.union([z.email().max(254),z.literal('')]).optional()
export const member = z.object({
  full_name: person, attendance_status: z.enum(['yes','no']), age_group: z.enum(['','adult','child']).optional(),
})
export const group = z.object({
  responsible_name: person, phone, email, attendance_status:z.enum(['yes','no','unreported']),
  guest_message:z.string().trim().max(1000).optional(), members:z.array(member).max(25).default([]),
})
export const publicGroup = group.extend({consent:z.literal(true)})
export const groupAdmin = group.extend({
  phone: z.union([z.literal(''),phone]),
  admin_notes:text.optional(), archived:z.boolean().optional(),
  duplicate_review_status:z.enum(['clear','review','reviewed']).optional(),
})
export const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120)
export const orderInput = z.object({
  items:z.array(z.object({id,quantity:z.number().int().min(1).max(99)})).max(48)
    .refine(value => new Set(value.map(item => item.id)).size === value.length),
  contribution_cents:z.number().int().min(1).max(10000000).optional(),
  message:z.string().trim().max(1000).optional(),
  key:id,
}).refine(order=>order.items.length>0 || order.contribution_cents!==undefined)
export const reportInput = z.object({
  kind:z.enum(['attendance','received','pending','complete']),
  query:short.optional(), from:z.iso.date().optional(), to:z.iso.date().optional(), check:z.boolean().default(false),
  status:short.optional(),
})
export const amount = z.number().int().positive().max(1000000000)
export const reference = z.string().trim().regex(/^[a-zA-Z0-9._-]{8,100}$/)
export const sort = z.number().int().min(0).max(10000)
export const nameKey = (value: string) => value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z]+/g,' ').trim()
