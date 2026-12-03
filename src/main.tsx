import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Outlet, Route, Routes } from 'react-router-dom'
import { Button, Footer, Header, ScrollToRoute } from './common'
import Invitation from './invitation'
import { Cart, Checkout, Marketplace, Thanks } from './shop'
import { Store, useStore } from './state'
import './style.css'

const Admin=lazy(()=>import('./admin'))
function PublicLayout(){
  const {notice}=useStore()
  return <><a className="skip" href="#conteudo">Ir para o conteúdo</a><Header/><Outlet/><Footer/>
    <div className={notice?'toast':'sr-only'} role="status" aria-live="polite">{notice}</div></>
}
function Privacy(){
  return <main id="conteudo" className="content-wrap checkout-wrap privacy">
    <h1>Privacidade</h1>
    <p>Jeremias e Yasmin usam os dados informados no convite para organizar a lista de presença, entrar em contato quando necessário e identificar contribuições via Pix.</p>
    <h2>Quais dados são usados</h2>
    <p>O formulário registra seu nome, WhatsApp, resposta de presença e, se você informar, e-mail, mensagem e dados dos familiares convidados.
      O pagamento pode incluir o nome do contribuinte, o pedido, a comunicação do pagamento e um comprovante opcional.</p>
    <h2>Quem tem acesso</h2>
    <p>Os noivos acessam os registros e os comprovantes. A equipe do evento pode receber uma lista de presença com os nomes dos convidados confirmados.
      O link privado é pessoal e permite acompanhar somente o seu registro e os seus pedidos.</p>
    <h2>Retenção e solicitações</h2>
    <p>A retenção dos dados de organização é configurada pelos noivos. Informações necessárias à conciliação financeira são conservadas conforme a finalidade aplicável.
      Para pedir acesso, correção ou exclusão dos dados, fale com os noivos pelo mesmo canal por onde recebeu o convite.</p>
    <Button to="/" variant="outline">Voltar ao convite</Button>
  </main>
}
function Missing(){return <main id="conteudo" className="content-wrap checkout-wrap empty"><h1>Página indisponível</h1><Button to="/">Voltar ao convite</Button></main>}

createRoot(document.getElementById('root')!).render(<BrowserRouter><Store><ScrollToRoute/><Routes>
  <Route path="/admin/*" element={<Suspense fallback={<main className="empty">Carregando...</main>}><Admin/></Suspense>}/>
  <Route element={<PublicLayout/>}>
    <Route index element={<Invitation/>}/><Route path="/presentes" element={<Marketplace/>}/>
    <Route path="/carrinho" element={<Cart/>}/><Route path="/pagamento" element={<Checkout/>}/>
    <Route path="/agradecimento" element={<Thanks/>}/><Route path="/privacidade" element={<Privacy/>}/>
    <Route path="*" element={<Missing/>}/>
  </Route>
</Routes></Store></BrowserRouter>)
