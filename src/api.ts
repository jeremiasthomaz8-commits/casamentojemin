import { createClient } from '@supabase/supabase-js'
import type { Challenge } from 'altcha-lib'

const url = import.meta.env.VITE_SUPABASE_URL as string|undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string|undefined
export const configured=Boolean(url && key)
const fragment=new URLSearchParams(window.location.hash.slice(1))
export const passwordSetup=['recovery','invite'].includes(fragment.get('type')??'') && fragment.has('access_token')
if(passwordSetup && location.pathname!=='/admin/login'){
  history.replaceState(history.state,'','/admin/login'+location.hash)
}
export const auth = url && key ? createClient(url,key,{
  auth:{persistSession:true,storage:window.sessionStorage,autoRefreshToken:true,flowType:'implicit'},
}) : null

const guestKey='jemin.guest'
const recovery=fragment.get('chave')
if (recovery && /^[a-f0-9]{64}$/.test(recovery)) {
  sessionStorage.setItem(guestKey,recovery)
  history.replaceState(history.state,'',location.pathname+location.search)
}
export const guestToken = () => sessionStorage.getItem(guestKey)
export const setGuestToken = (token:string|null) => token ? sessionStorage.setItem(guestKey,token) : sessionStorage.removeItem(guestKey)

export class RequestError extends Error {
  constructor(message:string, public status:number, public code?:string) { super(message) }
}
export async function api<T>(action:string, input:unknown={}, token?:string):Promise<T> {
  if (!url || !key) throw new RequestError('O serviço está temporariamente indisponível. Tente novamente mais tarde.',503)
  const body=input instanceof FormData?input:JSON.stringify(input)
  const headers:Record<string,string>={apikey:key}
  if (!(input instanceof FormData)) headers['Content-Type']='application/json'
  if (action.startsWith('admin-')) {
    const {data}=await auth!.auth.getSession()
    if (data.session) headers.Authorization='Bearer '+data.session.access_token
  } else if (token) {
    headers['x-guest-token']=token
  }
  let response:Response
  try { response=await fetch(url.replace(/\/$/,'')+'/functions/v1/wedding/'+action,{method:'POST',headers,body,cache:'no-store'}) }
  catch { throw new RequestError('Não foi possível conectar. Verifique sua internet e tente novamente.',503) }
  if (!response.ok) {
    const result=await response.json().catch(()=>({}))
    throw new RequestError(result.error ?? 'Não foi possível concluir sua solicitação. Tente novamente.',response.status,result.code)
  }
  if (response.headers.get('Content-Type')?.startsWith('application/pdf')) return await response.blob() as T
  return await response.json() as T
}

export async function submitGuestResponse(action:'rsvp'|'identify', key:string, group:unknown) {
  const [{solveChallenge},{deriveKey},challenge]=await Promise.all([
    import('altcha-lib'),
    import('altcha-lib/algorithms/web/pbkdf2'),
    api<Challenge>('verify-form',{action,key}),
  ])
  const solution=await solveChallenge({challenge,deriveKey,timeout:20000})
  if(!solution) throw new Error('A verificação demorou mais que o esperado. Tente enviar novamente.')
  return api<{token:string}>(action,{group,key,proof:{challenge,solution}})
}
