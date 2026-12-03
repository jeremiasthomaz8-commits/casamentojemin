import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { api, auth, passwordSetup, RequestError } from './api'
import { actionLabel, attendanceLabel, cents, confirmedMembers, due, openOrder, verified, type AdminData, type AdminOrder, type Group, type Payment } from './admin-model'
import AdminSettings, { CatalogManager } from './admin-settings'
import { Button, Field, Mark, Modal, Problem, Signature } from './common'
import { brl, canonical, displayDate, errorMessage, normalized, saveFile, statusLabel, type Member } from './model'

type Identity={auth_user_id:string;full_name:string}
type Session={identity:Identity|null;loading:boolean;verify:()=>Promise<boolean>;reload:()=>void}
type AdminContext={data:AdminData;reload:()=>Promise<void>}

function Login({session}:{session:Session}) {
  const navigate=useNavigate()
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [mode,setMode]=useState<'signIn'|'reset'|'recovery'|'mfa'>(()=>passwordSetup?'recovery':'signIn')
  const [factor,setFactor]=useState('')
  const [pin,setPin]=useState('')
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  const offerMfa=useCallback(async()=>{
    if(!auth)return false
    const {data}=await auth.auth.mfa.getAuthenticatorAssuranceLevel()
    if(data?.nextLevel==='aal2' && data.currentLevel!=='aal2'){
      const factors=await auth.auth.mfa.listFactors()
      const verifiedFactor=factors.data?.totp.find(item=>item.status==='verified')
      if(verifiedFactor){setFactor(verifiedFactor.id);setMode('mfa');return true}
    }
    return false
  },[])
  useEffect(()=>{
    const listener=auth?.auth.onAuthStateChange(event=>{
      if(event==='PASSWORD_RECOVERY')setMode('recovery')
    })
    return ()=>listener?.data.subscription.unsubscribe()
  },[])
  useEffect(()=>{if(!session.loading&&!session.identity&&mode==='signIn')void offerMfa()},[session.loading,session.identity,mode,offerMfa])

  async function submit(event:FormEvent) {
    event.preventDefault()
    if(!auth||busy)return
    setBusy(true);setError('');setMessage('')
    try {
      if(mode==='reset'){
        const {error}=await auth.auth.resetPasswordForEmail(email,{redirectTo:new URL('/admin/login',canonical).href})
        if(error)throw new Error('Não foi possível solicitar o link agora. Tente novamente em alguns minutos.')
        setMessage('Se já houver uma conta ativa para esse e-mail, você receberá o link de recuperação.')
      } else if(mode==='recovery'){
        const result=await auth.auth.updateUser({password})
        if(result.error)throw new Error('Não foi possível definir a senha. Abra seu link de ativação ou recuperação e tente novamente.')
        await auth.auth.signOut();setMode('signIn');setPassword('');setMessage('Senha definida. Entre com seu e-mail e a nova senha.')
      } else if(mode==='mfa'){
        const result=await auth.auth.mfa.challengeAndVerify({factorId:factor,code:pin})
        if(result.error)throw new Error('Confira o código de autenticação e tente novamente.')
        if(!await session.verify())throw new Error('Esta conta não tem acesso à administração.')
        navigate('/admin',{replace:true})
      } else {
        const result=await auth.auth.signInWithPassword({email,password})
        if(result.error)throw new Error('E-mail ou senha inválidos, ou muitas tentativas. Tente novamente.')
        if(await offerMfa())return
        if(!await session.verify()){
          await auth.auth.signOut()
          throw new Error('Esta conta não tem acesso à administração.')
        }
        navigate('/admin',{replace:true})
      }
    }catch(error){setError(errorMessage(error))}
    finally{setBusy(false)}
  }
  if(session.identity&&mode==='signIn'&&!busy)return <Navigate to="/admin" replace/>
  return <main className="login-page"><form className="login-card" onSubmit={submit}>
    <Mark/><h1>{mode==='reset'?'Recuperar senha':mode==='recovery'?'Definir senha':mode==='mfa'?'Verificação em duas etapas':'Administração'}</h1>
    {mode==='reset'&&<p>Para o primeiro acesso, use o link de ativação da sua conta.</p>}
    {mode!=='mfa'&&mode!=='recovery'&&<Field label="E-mail"><input type="email" autoComplete="username" required value={email} onChange={event=>setEmail(event.target.value)}/></Field>}
    {(mode==='signIn'||mode==='recovery')&&<Field label={mode==='recovery'?'Nova senha':'Senha'}><input type="password" autoComplete={mode==='recovery'?'new-password':'current-password'}
      required minLength={mode==='recovery'?12:1} value={password} onChange={event=>setPassword(event.target.value)}/></Field>}
    {mode==='mfa'&&<Field label="Código do aplicativo autenticador"><input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required
      value={pin} onChange={event=>setPin(event.target.value)}/></Field>}
    <Problem message={error||(!auth?'A administração ainda não está conectada.':'')}/>
    {message&&<p role="status">{message}</p>}
    <button className="button primary" disabled={busy||!auth}>{busy?'Aguarde...':mode==='reset'?'Enviar link':mode==='recovery'?'Atualizar senha':mode==='mfa'?'Verificar código':'Entrar'}</button>
    <button type="button" className="text-button" onClick={async()=>{
      if(mode==='mfa')await auth?.auth.signOut()
      setError('');setMessage('');setMode(mode==='signIn'?'reset':'signIn')
    }}>{mode==='signIn'?'Esqueci minha senha':'Voltar para entrar'}</button>
    <Link className="login-return" to="/">Voltar ao convite</Link>
  </form></main>
}

const nav=[['/admin','Visão geral'],['/admin/convidados','Convidados'],['/admin/presentes','Lista de presentes'],
  ['/admin/contribuicoes','Contribuições'],['/admin/relatorios','Relatórios'],['/admin/configuracoes','Configurações']]
function Dashboard({session}:{session:Session}) {
  const location=useLocation()
  const [data,setData]=useState<AdminData|null>(null)
  const [problem,setProblem]=useState('')
  const identity=session.identity?.auth_user_id
  const reload=useCallback(async()=>{
    if(!identity)return
    try{setData(await api<AdminData>('admin-data'));setProblem('')}
    catch(error){
      setProblem(errorMessage(error))
      if(error instanceof RequestError && [401,403].includes(error.status)){setData(null);session.reload()}
    }
  },[identity,session.reload])
  useEffect(()=>{void reload();const timer=setInterval(()=>void reload(),60000);return ()=>clearInterval(timer)},[reload])
  if(session.loading)return <main className="empty"><p>Carregando...</p></main>
  if(!session.identity)return <Navigate to="/admin/login" replace/>
  return <div className="admin-layout">
    <aside className="admin-sidebar"><Signature src={data?.settings.visual.logo}/><nav aria-label="Administração">
      {nav.map(([to,label])=><NavLink to={to} end={to==='/admin'} key={to}>{label}</NavLink>)}</nav>
      <button className="button outline" onClick={()=>void auth?.auth.signOut()}>Sair</button></aside>
    <main className="admin-main" id="conteudo">
      <div className="admin-top"><h1>{nav.find(([to])=>to===location.pathname)?.[1]??'Administração'}</h1><span>{session.identity.full_name}</span></div>
      <Problem message={problem}/>
      {data?<Outlet context={{data,reload} satisfies AdminContext}/>:!problem?<p role="status">Carregando...</p>:<button className="button outline" onClick={()=>void reload()}>Tentar novamente</button>}
    </main>
  </div>
}
function useAdmin(){return useOutletContext<AdminContext>()}
function Chart({title,points,monetary=false}:{title:string;points:{date:string;value:number}[];monetary?:boolean}) {
  const max=Math.max(1,...points.map(item=>item.value))
  return <section className="admin-section"><h2>{title}</h2>
    {points.length?<div className="chart">{points.map(point=><div key={point.date}>
      <span>{displayDate(point.date,'short')}</span><div aria-hidden="true"><i style={{width:point.value/max*100+'%'}}/></div>
      <strong>{monetary?brl(point.value):point.value}</strong></div>)}</div>:<p>Nenhum registro neste período.</p>}
  </section>
}
function Overview() {
  const {data}=useAdmin()
  const groups=data.groups.filter(group=>!group.archived_at)
  const yes=groups.reduce((sum,group)=>sum+confirmedMembers(group).length,0)
  const no=groups.reduce((sum,group)=>sum+group.rsvp_members.filter(member=>member.attendance_status==='no').length,0)
  const indicators=[
    ['Pessoas confirmadas',yes],['Confirmações familiares',groups.filter(group=>group.rsvp_members.length>1&&confirmedMembers(group).length).length],
    ['Pessoas que não poderão comparecer',no],['Presentes recebidos',data.orders.filter(order=>order.payment_status==='paid').flatMap(order=>order.gift_order_items).reduce((sum,item)=>sum+item.quantity,0)],
    ['Pagamentos aguardando confirmação',data.orders.filter(openOrder).length],['Valor efetivamente recebido',brl(data.orders.reduce((sum,order)=>sum+verified(order),0))],
    ['Valor de pagamentos pendentes',brl(data.orders.reduce((sum,order)=>sum+due(order),0))],
  ]
  function count(values:{date:string;value:number}[]) {
    const dates=new Map<string,number>()
    for(const item of values){const date=item.date.slice(0,10);dates.set(date,(dates.get(date)??0)+item.value)}
    return [...dates].sort(([a],[b])=>a.localeCompare(b)).slice(-10).map(([date,value])=>({date,value}))
  }
  const rsvps=count(groups.filter(group=>group.attendance_status!=='unreported').map(group=>({date:group.created_at,value:confirmedMembers(group).length})))
  const gifts=count(data.orders.flatMap(order=>order.payments.flatMap(payment=>payment.confirmed_at?[{date:payment.confirmed_at,value:payment.verified_amount_cents??0}]:[])))
  const activity=[
    ...data.audit.map(item=>({id:item.id,date:item.created_at,text:actionLabel[item.action]??'Registro atualizado'})),
    ...groups.filter(group=>group.attendance_status!=='unreported').map(group=>({id:group.id,date:group.created_at,text:'Resposta recebida · '+group.responsible_name})),
    ...data.orders.map(order=>({id:order.id,date:order.updated_at,text:order.order_reference+' · '+statusLabel[order.payment_status]})),
  ].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,12)
  return <><div className="indicators">{indicators.map(([label,value])=><article key={label}><p>{label}</p><strong>{value}</strong></article>)}</div>
    <div className="admin-charts"><Chart title="Confirmações por dia" points={rsvps}/><Chart title="Contribuições verificadas" points={gifts} monetary/></div>
    <section className="admin-section"><h2>Atividade recente</h2>{activity.length?<ul className="review-list">{activity.map(item=><li key={item.id}>
      <span>{item.text}</span><span>{displayDate(item.date,'short')}</span></li>)}</ul>:<p>Nenhuma atividade registrada.</p>}</section>
  </>
}
type GroupDraft=Omit<Group,'id'|'rsvp_members'|'created_at'|'anonymized_at'|'archived_at'> & {members:Member[]}
const emptyGroup:GroupDraft={responsible_name:'',phone:'',email:'',attendance_status:'yes',guest_message:'',admin_notes:'',duplicate_review_status:'clear',members:[]}
function Receipt({payment}:{payment:Payment}) {
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  return payment.receipt_storage_path?<div>
    <button className="text-button" type="button" disabled={busy} onClick={async()=>{
      setBusy(true);setError('')
      try{
        const {url}=await api<{url:string}>('admin-receipt',{id:payment.id})
        const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noreferrer';link.click()
      }catch(error){setError(errorMessage(error))}
      finally{setBusy(false)}
    }}>{busy?'Abrindo...':'Baixar comprovante'}</button><Problem message={error}/>
  </div>:null
}

function Guests() {
  const {data,reload}=useAdmin()
  const [search,setSearch]=useState('')
  const [filter,setFilter]=useState('')
  const [draft,setDraft]=useState<GroupDraft|null>(null)
  const [editing,setEditing]=useState<Group|null>(null)
  const [removing,setRemoving]=useState<Group|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [archiveError,setArchiveError]=useState('')
  const [archiveNotice,setArchiveNotice]=useState('')
  const orderMap=new Map<string,AdminOrder[]>()
  for(const order of data.orders)orderMap.set(order.rsvp_group_id,[...(orderMap.get(order.rsvp_group_id)??[]),order])
  const rows=data.groups.filter(group=>{
    const orders=orderMap.get(group.id)??[]
    const text=[group.responsible_name,group.phone,group.email,...group.rsvp_members.map(member=>member.full_name)].filter(Boolean).join(' ')
    if(!normalized(text).includes(normalized(search)))return false
    if(filter==='archived')return !!group.archived_at
    return !group.archived_at&&(
      filter==='yes'?confirmedMembers(group).length>0:filter==='no'?group.attendance_status==='no':
      filter==='single'?group.rsvp_members.length===1:filter==='family'?group.rsvp_members.length>1:
      filter==='paid'?orders.some(order=>verified(order)>0):filter==='pending'?orders.some(openOrder):
      filter==='none'?!orders.length:filter==='duplicates'?group.duplicate_review_status==='review':true)
  }).sort((a,b)=>a.responsible_name.localeCompare(b.responsible_name,'pt-BR'))
  const show=(group?:Group)=>{
    setError('');setEditing(group??null)
    setDraft(group?{...group,members:group.rsvp_members.filter(member=>!member.is_responsible).map(member=>({...member,age_group:member.age_group??''}))}:emptyGroup)
  }
  const update=(value:Partial<GroupDraft>)=>setDraft(current=>current&&({...current,...value}))
  async function save(event:FormEvent) {
    event.preventDefault();if(!draft||busy)return
    setBusy(true);setError('')
    try{
      await api('admin-group',{id:editing?.id,group:{...draft,phone:draft.phone??'',email:draft.email??'',guest_message:draft.guest_message??'',admin_notes:draft.admin_notes??''}})
      await reload();setDraft(null)
    }catch(error){setError(errorMessage(error))}
    finally{setBusy(false)}
  }
  async function changeArchive(group:Group,archived:boolean) {
    if(busy)return
    setBusy(true);setArchiveError('');setArchiveNotice('')
    try{
      await api('admin-group-archive',{id:group.id,archived})
      if(editing?.id===group.id){setDraft(null);setEditing(null)}
      setRemoving(null)
      await reload()
      setArchiveNotice(archived?'Registro removido da lista ativa. Você pode restaurá-lo em Removidos.':'Registro restaurado na lista ativa.')
    }catch(error){setArchiveError(errorMessage(error))}
    finally{setBusy(false)}
  }
  return <section className="admin-section">
    <div className="admin-row"><h2>Registros de presença</h2><button className="button primary" disabled={busy} onClick={()=>show()}>Registrar convidado</button></div>
    {archiveNotice&&<p role="status">{archiveNotice}</p>}
    {!removing&&<Problem message={archiveError}/>}
    {removing&&<Modal title="Remover convidado" onClose={()=>{setRemoving(null);setArchiveError('')}}>
      <div className="guest-archive-dialog">
        <h2>Remover convidado?</h2>
        <p>O registro de <strong>{removing.responsible_name}</strong> sairá da lista ativa, junto com os familiares vinculados.</p>
        <p>Você pode restaurar o registro em <strong>Removidos</strong>. Os pedidos e pagamentos ficam no histórico.</p>
        <Problem message={archiveError}/>
        <div className="button-row">
          <button type="button" className="button outline" disabled={busy} onClick={()=>{setRemoving(null);setArchiveError('')}}>Cancelar</button>
          <button type="button" className="button primary" disabled={busy} onClick={()=>void changeArchive(removing,true)}>{busy?'Removendo…':'Remover da lista'}</button>
        </div>
      </div>
    </Modal>}
    {draft&&<form className="admin-form" onSubmit={save}>
      <h3>{editing?'Editar registro':'Registrar convidado'}</h3>
      <div className="form-grid">
        {([['responsible_name','Nome do responsável'],['phone','WhatsApp'],['email','E-mail']] as const).map(([key,label])=>
          <Field key={key} label={label}><input required={key==='responsible_name'} type={key==='email'?'email':key==='phone'?'tel':'text'} value={draft[key]??''}
            onChange={event=>update({[key]:event.target.value})}/></Field>)}
        <Field label="Status da presença"><select value={draft.attendance_status} onChange={event=>update({attendance_status:event.target.value as Group['attendance_status']})}>
          {Object.entries(attendanceLabel).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field>
        <Field label="Revisão de duplicidade"><select value={draft.duplicate_review_status} onChange={event=>update({duplicate_review_status:event.target.value as Group['duplicate_review_status']})}>
          <option value="clear">Sem indicação</option><option value="review">Revisar duplicidade</option><option value="reviewed">Revisado</option></select></Field>
      </div>
      {draft.members.map((member,index)=><fieldset className="family-member" key={index}><legend>Familiar {index+1}</legend>
        <div className="form-grid"><Field label="Nome completo"><input required value={member.full_name} onChange={event=>update({
          members:draft.members.map((item,i)=>i===index?{...item,full_name:event.target.value}:item),
        })}/></Field><Field label="Status"><select value={member.attendance_status} onChange={event=>update({
          members:draft.members.map((item,i)=>i===index?{...item,attendance_status:event.target.value as Member['attendance_status']}:item),
        })}><option value="yes">Confirmado</option><option value="no">Não comparecerá</option></select></Field>
        <Field label="Faixa etária"><select value={member.age_group??''} onChange={event=>update({
          members:draft.members.map((item,i)=>i===index?{...item,age_group:event.target.value as Member['age_group']}:item),
        })}><option value="">Não informada</option><option value="adult">Adulto</option><option value="child">Criança</option></select></Field></div>
        <button type="button" className="text-button" onClick={()=>update({members:draft.members.filter((_,i)=>i!==index)})}>Remover familiar</button>
      </fieldset>)}
      <button type="button" className="button outline" disabled={draft.members.length>=25} onClick={()=>update({members:[...draft.members,{full_name:'',attendance_status:'yes'}]})}>Adicionar familiar</button>
      <p>{Number(draft.attendance_status==='yes')+draft.members.filter(member=>member.attendance_status==='yes').length} pessoas confirmadas</p>
      <Field label="Mensagem do convidado"><textarea value={draft.guest_message??''} onChange={event=>update({guest_message:event.target.value})}/></Field>
      <Field label="Observações privadas"><textarea value={draft.admin_notes??''} onChange={event=>update({admin_notes:event.target.value})}/></Field>
      {editing&&<><h3>Presentes associados</h3>
        {(orderMap.get(editing.id)??[]).map(order=><article className="admin-order-detail" key={order.id}>
          <strong>{order.order_reference} · {statusLabel[order.payment_status]}</strong><p>{order.gift_order_items.map(item=>item.gift_name_snapshot).join(', ')}</p>
          <p>Verificado {brl(verified(order))}</p>{order.payments.map(payment=><Receipt key={payment.id} payment={payment}/>)}</article>)}
        {!(orderMap.get(editing.id)??[]).length&&<p>Nenhum pedido associado.</p>}
        <h3>Histórico</h3><p>Registrado em {displayDate(editing.created_at,'short')}.</p>
        <ul>{data.audit.filter(item=>item.entity_id===editing.id).sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(item=><li key={item.id}>
          {displayDate(item.created_at,'short')} · {actionLabel[item.action]??'Registro atualizado'}</li>)}</ul>
      </>}
      <Problem message={error}/><div className="button-row"><button className="button primary" disabled={busy||!!editing?.anonymized_at}>{busy?'Salvando...':'Salvar registro'}</button>
        <button type="button" className="button outline" onClick={()=>setDraft(null)}>Fechar edição</button></div>
    </form>}
    <div className="admin-filters"><Field label="Buscar convidado"><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Nome, WhatsApp ou e-mail"/></Field>
      <Field label="Filtrar por"><select value={filter} onChange={event=>setFilter(event.target.value)}>
        {[['','Todos os registros'],['yes','Confirmados'],['no','Não comparecerão'],['single','Confirmações individuais'],['family','Confirmações familiares'],
          ['paid','Com presente confirmado'],['pending','Com pagamento pendente'],['none','Sem presente registrado'],['duplicates','Possíveis duplicidades'],['archived','Removidos']]
          .map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field></div>
    <div className="table-wrap"><table><thead><tr><th>Responsável</th><th>Familiares</th><th>Confirmados</th><th>Presença</th><th>Data</th><th>Presentes</th><th>Verificado</th><th>Pendente</th><th>Ações</th></tr></thead>
      <tbody>{rows.map(group=>{
        const orders=orderMap.get(group.id)??[]
        return <tr key={group.id}><td><strong>{group.responsible_name}</strong><br/>{group.phone??''}<br/>{group.email??''}
          {group.duplicate_review_status==='review'&&<p className="status-chip">Revisar duplicidade</p>}</td>
          <td>{group.rsvp_members.filter(member=>!member.is_responsible).map(member=>member.full_name).join(', ')||'—'}</td><td>{confirmedMembers(group).length}</td>
          <td>{attendanceLabel[group.attendance_status]}</td><td>{displayDate(group.created_at,'short')}</td>
          <td>{orders.length?orders.some(openOrder)?'Em aberto':orders.some(item=>verified(item)>0)?'Verificado':'Sem verificação':'Sem pedido'}</td>
          <td>{brl(orders.reduce((sum,item)=>sum+verified(item),0))}</td><td>{brl(orders.reduce((sum,item)=>sum+due(item),0))}</td>
          <td><div className="guest-actions">
            <button type="button" className="text-button" disabled={busy} onClick={()=>show(group)}>Abrir</button>
            {!group.anonymized_at&&(group.archived_at
              ?<button type="button" className="text-button" disabled={busy} aria-label={'Restaurar '+group.responsible_name} onClick={()=>void changeArchive(group,false)}>Restaurar</button>
              :<button type="button" className="text-button guest-remove" disabled={busy} aria-label={'Remover '+group.responsible_name}
                onClick={()=>{setArchiveError('');setRemoving(group)}}>Remover</button>)}
          </div></td></tr>
      })}</tbody></table></div>
    {!rows.length&&<p>Nenhum convidado encontrado.</p>}
  </section>
}
type Reconciliation='verify'|'receipt'|'unidentified'|'cancel'|'note'|'resolve'|'external'
const reconcileLabels:Record<Reconciliation,string>={verify:'Confirmar pagamento',receipt:'Solicitar revisão do comprovante',
  unidentified:'Marcar como não identificado',cancel:'Cancelar pedido',note:'Adicionar observação',
  resolve:'Encerrar conciliação de valor divergente',external:'Registrar pagamento recebido fora do site'}
function Contributions() {
  const {data,reload}=useAdmin()
  const [selected,setSelected]=useState<string|null>(null)
  const [action,setAction]=useState<Reconciliation>('verify')
  const [search,setSearch]=useState('')
  const [status,setStatus]=useState('')
  const [rawAmount,setRawAmount]=useState('')
  const [reference,setReference]=useState('')
  const [note,setNote]=useState('')
  const [group,setGroup]=useState('')
  const [checked,setChecked]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const key=useRef('')
  const selectedOrder=data.orders.find(order=>order.id===selected)
  const people=new Map(data.groups.map(group=>[group.id,group]))
  function setup(id:string,mode:Reconciliation='verify'){
    setSelected(id);setAction(mode);setChecked(false);setError('');setNote('');setReference('');setRawAmount('');key.current=crypto.randomUUID()
  }
  async function save(event:FormEvent) {
    event.preventDefault()
    if(busy)return
    const amount=cents(rawAmount)
    if((action==='external'||action==='verify')&&(!amount||!checked)){
      setError('Informe o valor recebido e confirme a conferência no banco.');return
    }
    if(action==='resolve'&&(!note.trim()||!checked)){
      setError('Confirme a conferência no banco e registre o motivo do encerramento.');return
    }
    setBusy(true);setError('')
    try{
      if(action==='external')await api('admin-external',{group,amount,reference,note,key:key.current,bank_checked:checked})
      else await api('admin-reconcile',{id:selected,action,amount:action==='verify'?amount:undefined,reference:action==='verify'?reference:undefined,note,bank_checked:checked})
      await reload();setSelected(null)
    }catch(error){setError(errorMessage(error))}
    finally{setBusy(false)}
  }
  const rows=data.orders.filter(order=>(!status||order.payment_status===status)&&normalized(order.order_reference+' '+(people.get(order.rsvp_group_id)?.responsible_name??'')).includes(normalized(search)))
    .sort((a,b)=>b.created_at.localeCompare(a.created_at))
  return <section className="admin-section">
    <div className="admin-row"><h2>Pedidos e conciliação</h2><button className="button primary" onClick={()=>setup('external','external')}>Registrar pagamento recebido fora do site</button></div>
    {selected&&<form className="admin-form" onSubmit={save}><h3>{selectedOrder?'Pedido '+selectedOrder.order_reference:reconcileLabels.external}</h3>
      {selectedOrder?<><p>{people.get(selectedOrder.rsvp_group_id)?.responsible_name} · {brl(selectedOrder.total_cents)} · {statusLabel[selectedOrder.payment_status]}</p>
        <p>{selectedOrder.contributor_message}</p><p>{selectedOrder.admin_notes}</p>
        <ul>{selectedOrder.gift_order_items.map(item=><li key={item.gift_name_snapshot}>{item.quantity} × {item.gift_name_snapshot}</li>)}</ul>
        {selectedOrder.payments.map(payment=><article className="admin-order-detail" key={payment.id}>
          {payment.payment_status==='verified'?<p>Confirmado em {displayDate(payment.confirmed_at!,'short')} · {brl(payment.verified_amount_cents??0)} · {payment.bank_transaction_reference}
            <br/>Responsável pela conciliação: {data.administrators.find(admin=>admin.auth_user_id===payment.confirmed_by)?.full_name??'Conta desativada'}</p>:<p>Comunicado em {displayDate(payment.submitted_at,'short')}</p>}
          <Receipt payment={payment}/></article>)}
        {selectedOrder.expires_at&&Date.parse(selectedOrder.expires_at)<Date.now()&&selectedOrder.payment_status!=='paid'&&
          <p className="status-chip">Prazo da reserva encerrado. Confira a disponibilidade e a transação no banco.</p>}
        <Field label="Ação"><select value={action} onChange={event=>{setAction(event.target.value as Reconciliation);setChecked(false)}}>
          {Object.entries(reconcileLabels).filter(([value])=>value!=='external'&&(value!=='resolve'||['partial','mismatch'].includes(selectedOrder.payment_status)))
            .map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field>
      </>:<Field label="Convidado ou família"><select required value={group} onChange={event=>setGroup(event.target.value)}><option value="">Selecione</option>
        {data.groups.filter(group=>!group.archived_at&&!group.anonymized_at).map(group=><option key={group.id} value={group.id}>{group.responsible_name}</option>)}</select></Field>}
      {(action==='verify'||action==='external')&&<><div className="form-grid">
        <Field label="Valor recebido em reais"><input inputMode="decimal" required value={rawAmount} onChange={event=>setRawAmount(event.target.value)}/></Field>
        <Field label="Identificador bancário da transação"><input required minLength={8} maxLength={100} value={reference} onChange={event=>setReference(event.target.value)}/></Field></div>
        <label className="choice"><input type="checkbox" checked={checked} onChange={event=>setChecked(event.target.checked)}/>
          Conferi no banco a transação, o valor e o pedido correspondente. Esta transação ainda não foi conciliada.</label></>}
      {action==='resolve'&&<label className="choice"><input type="checkbox" checked={checked} onChange={event=>setChecked(event.target.checked)}/>
        Conferi a divergência no banco e posso encerrar este pedido pelo valor verificado.</label>}
      <Field label="Observação privada"><textarea required={action==='resolve'} value={note} onChange={event=>setNote(event.target.value)}/></Field>
      <Problem message={error}/><div className="button-row"><button className="button primary" disabled={busy}>{busy?'Salvando...':reconcileLabels[action]}</button>
        <button className="button outline" type="button" onClick={()=>setSelected(null)}>Fechar</button></div>
    </form>}
    <div className="admin-filters"><Field label="Buscar pedido"><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Referência ou contribuinte"/></Field>
      <Field label="Status do pagamento"><select value={status} onChange={event=>setStatus(event.target.value)}><option value="">Todos os status</option>
        {Object.entries(statusLabel).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field></div>
    <div className="table-wrap"><table><thead><tr><th>Pedido</th><th>Contribuinte</th><th>Presentes</th><th>Total</th><th>Status</th>
      <th>Data</th><th>Comprovante</th><th>Confirmação</th><th>Ações</th></tr></thead><tbody>
      {rows.map(order=>{
        const person=people.get(order.rsvp_group_id)
        const confirmed=order.payments.find(payment=>payment.confirmed_at)
        return <tr key={order.id}><td>{order.order_reference}</td><td>{person?.responsible_name??'Convidado'}
          {person&&person.rsvp_members.length>1&&<><br/>Registro familiar</>}</td><td>{order.gift_order_items.map(item=>item.quantity+' × '+item.gift_name_snapshot).join(', ')||'Contribuição direta'}</td>
          <td>{brl(order.total_cents)}</td><td><span className="status-chip">{statusLabel[order.payment_status]}</span></td>
          <td>{displayDate(order.created_at,'short')}</td><td>{order.payments.some(payment=>payment.receipt_storage_path)?'Disponível':'—'}</td>
          <td>{confirmed?.confirmed_at?displayDate(confirmed.confirmed_at,'short'):'—'}</td><td><button className="text-button" onClick={()=>setup(order.id)}>Abrir</button></td></tr>
      })}
    </tbody></table></div>
    {!rows.length&&<p>Nenhum presente registrado até o momento.</p>}
  </section>
}
function Reports() {
  const [kind,setKind]=useState('attendance')
  const [query,setQuery]=useState('')
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const [status,setStatus]=useState('')
  const [check,setCheck]=useState(false)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  async function generate(print=false){
    setError('');setBusy(true)
    const tab=print?window.open('about:blank','_blank'):null
    if(tab)tab.opener=null
    try{
      const blob=await api<Blob>('admin-report',{kind:print?'attendance':kind,query,from:from||undefined,to:to||undefined,status:print?'':status,check})
      if(print&&tab){
        const url=URL.createObjectURL(blob);tab.location.href=url
        setTimeout(()=>{try{tab.print()}catch{/* PDF viewer may require its own print control. */}},1300)
        setTimeout(()=>URL.revokeObjectURL(url),120000)
      }else saveFile(blob,'casamento-'+(print?'presenca':kind)+'.pdf')
    } catch(error){tab?.close();setError(errorMessage(error))}
    finally{setBusy(false)}
  }
  return <form className="admin-section" onSubmit={event=>{event.preventDefault();void generate()}}>
    <h2>Relatórios em PDF</h2><div className="form-grid">
      <Field label="Relatório"><select value={kind} onChange={event=>{setKind(event.target.value);setStatus('')}}>
        <option value="attendance">Lista de presença</option><option value="received">Presentes recebidos</option>
        <option value="pending">Pagamentos pendentes</option><option value="complete">Relatório completo dos convidados</option></select></Field>
      <Field label="Buscar por nome ou referência"><input value={query} onChange={event=>setQuery(event.target.value)}/></Field>
      <Field label="Data inicial"><input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></Field>
      <Field label="Data final"><input type="date" min={from||undefined} value={to} onChange={event=>setTo(event.target.value)}/></Field>
      {kind!=='attendance'&&<Field label="Status"><select value={status} onChange={event=>setStatus(event.target.value)}><option value="">Todos os status</option>
        {Object.entries(kind==='complete'?attendanceLabel:statusLabel).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field>}
    </div>
    {kind==='attendance'&&<label className="choice"><input type="checkbox" checked={check} onChange={event=>setCheck(event.target.checked)}/> Incluir coluna de check-in</label>}
    <Problem message={error}/>
    <div className="button-row"><button className="button primary" disabled={busy}>{busy?'Gerando PDF...':kind==='attendance'?'Exportar lista em PDF':'Baixar relatório'}</button>
      {kind==='attendance'&&<button className="button outline" type="button" disabled={busy} onClick={()=>void generate(true)}>Imprimir lista</button>}</div>
  </form>
}
function CatalogPage(){const {data,reload}=useAdmin();return <CatalogManager data={data} reload={reload}/>}
function SettingsPage(){const {data,reload}=useAdmin();return <AdminSettings data={data} reload={reload}/>}
export default function Admin() {
  const [identity,setIdentity]=useState<Identity|null>(null)
  const [loading,setLoading]=useState(!!auth)
  const latest=useRef(0)
  const verify=useCallback(async()=>{
    const request=++latest.current
    try{
      const {data}=await auth?.auth.getSession()??{data:{session:null}}
      const identity=data.session?await api<Identity>('admin-session'):null
      if(request===latest.current)setIdentity(identity)
      return !!identity
    }catch{
      if(request===latest.current)setIdentity(null)
      return false
    }finally{if(request===latest.current)setLoading(false)}
  },[])
  const reload=useCallback(()=>{void verify()},[verify])
  useEffect(()=>{
    void verify()
    const listener=auth?.auth.onAuthStateChange(event=>{
      if(event==='SIGNED_OUT'){latest.current++;setIdentity(null);setLoading(false)}
      else if(event!=='INITIAL_SESSION')setTimeout(()=>void verify(),0)
    })
    return ()=>listener?.data.subscription.unsubscribe()
  },[verify])
  const session={identity,loading,verify,reload}
  return <Routes><Route path="login" element={<Login session={session}/>}/>
    <Route element={<Dashboard session={session}/>}>
      <Route index element={<Overview/>}/><Route path="convidados" element={<Guests/>}/>
      <Route path="presentes" element={<CatalogPage/>}/><Route path="contribuicoes" element={<Contributions/>}/>
      <Route path="relatorios" element={<Reports/>}/><Route path="configuracoes" element={<SettingsPage/>}/>
      <Route path="*" element={<Navigate to="/admin" replace/>}/>
    </Route></Routes>
}
