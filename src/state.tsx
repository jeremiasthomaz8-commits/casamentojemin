import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, configured, guestToken, setGuestToken, RequestError } from './api'
import { defaults, maxContributionCents, type Guest, type Gift, type PublicData } from './model'

type CartItem={slug:string;quantity:number}
type State={
  data:PublicData;loading:boolean;online:boolean;refresh:()=>Promise<void>;
  contribution:number;setContribution:(amount:number)=>void;cart:CartItem[];setQuantity:(slug:string,quantity:number)=>void;add:(gift:Gift)=>void;clear:()=>void;
  guest:Guest|null;guestError:string;token:string|null;recover:(token:string)=>Promise<Guest>;refreshGuest:()=>Promise<Guest|null>;forget:()=>void;
  notice:string;notify:(message:string)=>void;
}
const Context=createContext<State|null>(null)
const cartKey='jemin.cart.v1'
const contributionKey='jemin.contribution.v1'
function loadCart():CartItem[] {
  try {
    const value=JSON.parse(localStorage.getItem(cartKey) ?? '[]')
    return Array.isArray(value)?value.filter(item=>typeof item?.slug==='string' && Number.isInteger(item.quantity) && item.quantity>0 && item.quantity<=99).slice(0,48):[]
  } catch {return []}
}
export function Store({children}:{children:ReactNode}) {
  const [data,setData]=useState(defaults)
  const [loading,setLoading]=useState(configured)
  const [online,setOnline]=useState(false)
  const [cart,setCart]=useState(loadCart)
  const [contribution,setContribution]=useState(()=>{
    try {
      const cents=Number(localStorage.getItem(contributionKey))
      return Number.isInteger(cents) && cents>0 && cents<=maxContributionCents?cents:0
    } catch {return 0}
  })
  const [guest,setGuest]=useState<Guest|null>(null)
  const [guestError,setGuestError]=useState('')
  const [token,setToken]=useState(guestToken)
  const [notice,notify]=useState('')
  const refresh=useCallback(async()=>{
    if (!configured) return
    try {setData(await api<PublicData>('public'));setOnline(true)}
    catch {setOnline(false)}
    finally {setLoading(false)}
  },[])
  const recover=useCallback(async(key:string)=>{
    setGuestToken(key);setToken(key)
    const profile=await api<Guest>('guest',{},key)
    setGuest(profile);setGuestError('')
    return profile
  },[])
  const refreshGuest=useCallback(async()=>{
    if (!token) return null
    try { return await recover(token) }
    catch (error) {
      if (error instanceof RequestError) {
        setGuestError(error.message)
        if (error.status===401) {setGuestToken(null);setToken(null);setGuest(null)}
      }
      return null
    }
  },[recover,token])
  useEffect(()=>{void refresh()},[refresh])
  useEffect(()=>{void refreshGuest()},[refreshGuest])
  useEffect(()=>{try{localStorage.setItem(cartKey,JSON.stringify(cart))}catch{/* Storage is optional. */}},[cart])
  useEffect(()=>{try{localStorage.setItem(contributionKey,String(contribution))}catch{/* Storage is optional. */}},[contribution])
  useEffect(()=>{
    if (!notice) return
    const timer=setTimeout(()=>notify(''),3000)
    return ()=>clearTimeout(timer)
  },[notice])
  const setQuantity=(slug:string,quantity:number)=>setCart(current=>{
    const remaining=current.filter(item=>item.slug!==slug)
    if (!quantity) return remaining
    const next={slug,quantity:Math.min(99,quantity)}
    return current.some(item=>item.slug===slug)?current.map(item=>item.slug===slug?next:item):[...remaining,next].slice(0,48)
  })
  const add=(gift:Gift)=>{
    if (!gift.available) return
    setCart(current=>{
      const match=current.find(item=>item.slug===gift.slug)
      return match?current.map(item=>item===match?{...item,quantity:Math.min(99,item.quantity+1)}:item)
        :[...current,{slug:gift.slug,quantity:1}].slice(0,48)
    })
    notify('Presente adicionado ao carrinho.')
  }
  const forget=()=>{setGuestToken(null);setToken(null);setGuest(null);setGuestError('')}
  return <Context.Provider value={{data,loading,online,refresh,cart,setQuantity,add,contribution,setContribution,clear:()=>{setCart([]);setContribution(0)},
    guest,guestError,token,recover,refreshGuest,forget,notice,notify}}>{children}</Context.Provider>
}
export function useStore(){return useContext(Context)!}
