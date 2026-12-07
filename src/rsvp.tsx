import { useEffect, useRef, useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { Check, Plus, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { submitGuestResponse } from './api'
import { Button, Field, PrivateLink, Problem } from './common'
import { displayDate, errorMessage, type Member } from './model'
import { useStore } from './state'

type ResponseForm={
  responsible_name:string;phone:string;email:string;attendance_status:'yes'|'no'|'';
  family:'one'|'many';members:Member[];guest_message:string;consent:boolean
}
export const nameInput=z.string().trim().min(3,'Informe o nome completo.').max(120,'Use até 120 caracteres.')
  .regex(/^[\p{L}\p{M} .’'-]+$/u,'Use letras e espaços no nome.')
export const phoneInput=z.string().trim().max(24,'Confira o número de WhatsApp.')
  .refine(value=>/^(?:55)?[1-9]\d{9,10}$/.test(value.replace(/\D/g,'')),'Informe o WhatsApp com DDD.')
const identitySchema=z.object({responsible_name:nameInput,phone:phoneInput,
  email:z.union([z.email('Informe um e-mail válido.'),z.literal('')]),
  attendance_status:z.enum(['yes','no'],{error:'Selecione uma opção de presença.'})})
const familySchema=z.array(z.object({full_name:nameInput,attendance_status:z.enum(['yes','no'])})).min(1,'Adicione pelo menos uma pessoa da família.')

export default function Rsvp() {
  const navigateTo=useNavigate()
  const store=useStore()
  const {data,guest,loading,online,recover,forget}=store
  const [step,setStep]=useState(0)
  const [success,setSuccess]=useState<'yes'|'no'|null>(null)
  const [error,setError]=useState('')
  const [saving,setSaving]=useState(false)
  const heading=useRef<HTMLHeadingElement>(null)
  const requestKey=useRef<string|undefined>(undefined)
  const {register,control,watch,getValues,handleSubmit,reset}=useForm<ResponseForm>({
    defaultValues:{responsible_name:'',phone:'',email:'',attendance_status:'',family:'one',members:[],guest_message:'',consent:false},
  })
  const {fields,append,remove}=useFieldArray({control,name:'members'})
  const state=watch()
  const members=state.family==='many'?state.members:[]
  const confirmed=Number(state.attendance_status==='yes')+members.filter(member=>member.attendance_status==='yes').length
  const saved=success ?? (guest?.attendance_status==='unreported'?null:guest?.attendance_status)
  useEffect(()=>{
    if(success) heading.current?.focus()
  },[success])

  function navigate(next:number) {
    setError('');setStep(next);requestAnimationFrame(()=>heading.current?.focus())
  }
  function next() {
    const values=getValues()
    const parsed=step===0?identitySchema.safeParse(values):values.family==='many'?familySchema.safeParse(values.members):null
    if(parsed && !parsed.success){setError(parsed.error.issues[0].message);return}
    if(step===1 && values.family==='many'){
      const names=values.members.map(member=>member.full_name.trim().toLocaleLowerCase('pt-BR'))
      if(new Set(names).size!==names.length || names.includes(values.responsible_name.trim().toLocaleLowerCase('pt-BR'))){
        setError('Informe cada pessoa uma única vez.');return
      }
    }
    navigate(step+1)
  }
  async function submit(values:ResponseForm) {
    if(saving)return
    setError('')
    if(!values.consent){setError('Confirme que você leu o aviso de privacidade.');return}
    setSaving(true)
    const {family, ...input}=values
    requestKey.current ??=crypto.randomUUID()
    try {
      const response=await submitGuestResponse('rsvp',requestKey.current,{...input,members:family==='many'?values.members:[]})
      const hasConfirmed=values.attendance_status==='yes' || family==='many' && values.members.some(member=>member.attendance_status==='yes')
      void recover(response.token).catch(()=>{})
      if(hasConfirmed && data.settings.gifts_enabled) {
        navigateTo('/presentes',{state:{attendanceConfirmed:true}})
      } else {
        setSuccess(values.attendance_status as 'yes'|'no')
      }
    } catch(error) {
      setError(errorMessage(error))
    } finally {setSaving(false)}
  }
  if(saved){
    const people=guest?.rsvp_members.filter(member=>member.attendance_status==='yes') ?? []
    return <div className="rsvp-panel rsvp-success" role="status">
      <Check className="success-icon" size={38} strokeWidth={1.2}/>
      <h3 ref={heading} tabIndex={-1}>{saved==='yes'?'Confirmação registrada!':'Resposta registrada!'}</h3>
      <p>{saved==='yes'?'Estamos muito felizes por ter você com a gente nesse dia tão especial. Obrigado por fazer parte da nossa história!'
        :'Vamos sentir a sua falta. Obrigado por nos avisar e por fazer parte da nossa história!'}</p>
      {people.length>0&&<p><strong>{people.length} {people.length===1?'pessoa confirmada':'pessoas confirmadas'}</strong><br/>{people.map(member=>member.full_name).join(', ')}</p>}
      <p>Presentear é opcional.</p>
      <div className="button-row">
        {saved==='yes'&&data.settings.gifts_enabled&&<Button to="/presentes">Ver lista de presentes</Button>}
        <Button to="/#conteudo" variant="outline">Voltar ao convite</Button>
      </div>
      <PrivateLink/>
      <button className="text-button" type="button" onClick={()=>{forget();setSuccess(null);requestKey.current=undefined;reset();navigate(0)}}>Preencher outra confirmação</button>
    </div>
  }
  return <form className="rsvp-panel" onSubmit={handleSubmit(values=>step===2?submit(values):next())} noValidate>
    <div className="form-steps" aria-label="Etapas de confirmação">
      {['Seus dados','Família','Revisão'].map((name,index)=><span key={name} aria-current={index===step?'step':undefined} className={index<=step?'current':''}><b>{index+1}</b>{name}</span>)}
    </div>
    {loading?<p role="status">Carregando...</p>:!data.rsvp?<Problem message="O período de confirmação de presença está encerrado."/>:<>
      {data.settings.rsvp_deadline&&<p className="muted">Confirme até {displayDate(data.settings.rsvp_deadline)}.</p>}
      {step===0&&<>
        <h3 ref={heading} tabIndex={-1}>Quem está respondendo?</h3>
        <div className="form-grid">
          <Field label="Nome completo"><input autoComplete="name" maxLength={120} required {...register('responsible_name')}/></Field>
          <Field label="WhatsApp"><input autoComplete="tel" type="tel" placeholder="(11) 99999-9999" maxLength={24} required {...register('phone')}/></Field>
          <Field label="E-mail (opcional)"><input autoComplete="email" type="email" maxLength={254} {...register('email')}/></Field>
        </div>
        <fieldset><legend>Você poderá estar presente no nosso casamento?</legend>
          <label className="choice"><input type="radio" value="yes" {...register('attendance_status')}/>Sim, estarei presente!</label>
          <label className="choice"><input type="radio" value="no" {...register('attendance_status')}/>Infelizmente, não poderei comparecer.</label>
        </fieldset>
      </>}
      {step===1&&<>
        <h3 ref={heading} tabIndex={-1}>Sua família também foi convidada?</h3>
        <fieldset><legend>{state.attendance_status==='yes'?'Você está confirmando apenas a sua presença ou a presença da sua família?':'Você quer registrar a presença de alguém da sua família?'}</legend>
          <label className="choice"><input type="radio" value="one" {...register('family')}/>{state.attendance_status==='yes'?'Apenas minha presença.':'Apenas a minha resposta.'}</label>
          <label className="choice"><input type="radio" value="many" {...register('family')}/>{state.attendance_status==='yes'?'Minha presença e de outras pessoas da minha família.':'Minha resposta e a presença de pessoas da minha família.'}</label>
        </fieldset>
        {state.family==='many'&&<div className="family-fields">
          <p>Inclua somente familiares que constam no convite original.</p>
          {fields.map((field,index)=><fieldset className="family-member" key={field.id}>
            <legend>Pessoa {index+1}</legend>
            <div className="form-grid">
              <Field label="Nome completo"><input maxLength={120} {...register(`members.${index}.full_name`)}/></Field>
              <Field label="Status de presença"><select {...register(`members.${index}.attendance_status`)}><option value="yes">Estará presente</option><option value="no">Não poderá comparecer</option></select></Field>
              <Field label="Faixa etária (opcional)"><select {...register(`members.${index}.age_group`)}><option value="">Prefiro não informar</option><option value="adult">Adulto</option><option value="child">Criança</option></select></Field>
            </div>
            <button type="button" onClick={()=>remove(index)} className="text-button"><Trash2 size={15}/> Remover pessoa</button>
          </fieldset>)}
          {fields.length<25&&<button type="button" className="button outline" onClick={()=>append({full_name:'',attendance_status:'yes',age_group:''})}><Plus size={17}/> Adicionar outra pessoa</button>}
        </div>}
        <p aria-live="polite" className="rsvp-count">{confirmed} {confirmed===1?'pessoa confirmada':'pessoas confirmadas'}</p>
      </>}
      {step===2&&<>
        <h3 ref={heading} tabIndex={-1}>Confira sua resposta</h3>
        <ul className="review-list">
          <li><strong>{state.responsible_name}</strong><span>{state.attendance_status==='yes'?'Confirmado':'Não comparecerá'}</span></li>
          {members.map((member,index)=><li key={index}><strong>{member.full_name}</strong><span>{member.attendance_status==='yes'?'Confirmado':'Não comparecerá'}</span></li>)}
        </ul>
        <p className="rsvp-count">{confirmed} {confirmed===1?'pessoa confirmada':'pessoas confirmadas'}</p>
        <p className="muted">Presentear é opcional.</p>
        <Field label="Deixe uma mensagem para os noivos (opcional)"><textarea rows={3} maxLength={1000} {...register('guest_message')}/></Field>
        <label className="choice consent"><input type="checkbox" {...register('consent')}/><span>Li o <Link to="/privacidade" target="_blank">aviso de privacidade</Link> e estou ciente de que os dados serão usados para organizar o casamento.</span></label>
        {!online&&<Problem message="O formulário está temporariamente indisponível. Tente novamente mais tarde."/>}
      </>}
      <Problem message={error}/>
      <div className="button-row step-actions">
        {step>0&&<button className="button outline" type="button" onClick={()=>navigate(step-1)} disabled={saving}>Voltar</button>}
        <button className="button primary" type="submit" disabled={saving || step===2&&(!online||!state.consent)}>
          {saving?'Salvando sua resposta…':step===2?(state.attendance_status==='yes'?'Confirmar presença':'Registrar resposta'):'Continuar'}
        </button>
      </div>
    </>}
  </form>
}
