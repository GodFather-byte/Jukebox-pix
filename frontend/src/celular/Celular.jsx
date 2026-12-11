import { useEffect, useRef } from 'react';
import { Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { SessaoProvider, useSessao } from '../context/Sessao.jsx';
import Artistas from './Artistas.jsx';
import AvisoPreparando from './AvisoPreparando.jsx';
import Avisos from './Avisos.jsx';
import Busca from './Busca.jsx';
import Categorias from './Categorias.jsx';
import CDs from './CDs.jsx';
import FilaPagina from './FilaPagina.jsx';
import Inicio from './Inicio.jsx';
import MiniPlayer from './MiniPlayer.jsx';
import Musicas from './Musicas.jsx';
import NavInferior from './NavInferior.jsx';
import Pagar from './Pagar.jsx';
import Recado from './Recado.jsx';
import ResgatarVale from './ResgatarVale.jsx';
import Top from './Top.jsx';
import Topo from './Topo.jsx';
import { ToastProvider, useToast } from './Toast.jsx';
import { esquecerPedido, pedidoPendente } from './pendente.js';
import { rota } from './rotas.js';
import './celular.css';

// O cliente escolheu uma música sem ter crédito e foi pagar: quando o saldo chega, ela entra na fila sozinha.
// Vale em qualquer tela do app (o Pix pode confirmar com o cliente já de volta ao início).
function PedidoPendente() {
  const { saldo, sessao, adicionarMusica } = useSessao();
  const mostrar = useToast();
  const pedindo = useRef(false);

  useEffect(() => {
    const pendente = pedidoPendente();
    if (!sessao || !pendente || pedindo.current || saldo < pendente.custo) return;
    pedindo.current = true;
    esquecerPedido(); // sai antes de pedir: o saldo muda de novo com o pedido e não pode pedir duas vezes
    adicionarMusica({ id: pendente.id }, { prioridade: pendente.prioridade })
      .then(() => mostrar(`🎶 "${pendente.titulo}" entrou na fila!`, { tipo: 'ok' }))
      .catch((erro) => mostrar(`Não deu para pedir "${pendente.titulo}": ${erro.message} Seus créditos continuam aqui.`, { tipo: 'erro' }))
      .finally(() => { pedindo.current = false; });
  }, [saldo, sessao, adicionarMusica, mostrar]);

  return null;
}

function Conteudo() {
  const { sessao, erroConexao, tentarNovamente, fila, conectado } = useSessao();
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const tocando = fila.agora_tocando?.musica.titulo;
  useEffect(() => {
    document.title = tocando ? `${tocando} · Jukebox` : 'Jukebox';
    return () => { document.title = 'Jukebox'; };
  }, [tocando]);

  if (!sessao) {
    return (
      <main className="conteudo conteudo-centro">
        {erroConexao ? (
          <>
            <p className="aviso aviso-erro">{erroConexao}</p>
            <button className="btn" onClick={tentarNovamente}>Tentar de novo</button>
          </>
        ) : <span className="carregando" aria-label="Carregando" />}
      </main>
    );
  }

  const naFila = pathname === rota('/fila');
  return (
    <div className="celular">
      <Avisos />
      <PedidoPendente />
      <Topo />
      <div className="faixas-topo">
        {!conectado && <div className="banner-offline" role="status">Sem conexão com o jukebox. A música continua tocando; esta tela atualiza quando a internet voltar.</div>}
        <AvisoPreparando />
      </div>
      <main className={`conteudo ${fila.agora_tocando && !naFila ? '' : 'sem-player'}`}><Outlet /></main>
      <MiniPlayer />
      <NavInferior />
    </div>
  );
}

function Moldura() {
  return (
    <SessaoProvider celular>
      <ToastProvider>
        <Conteudo />
      </ToastProvider>
    </SessaoProvider>
  );
}

// O app do cliente no celular dele: abre pelo QR do telão, em /celular.
export default function Celular() {
  return (
    <Routes>
      <Route element={<Moldura />}>
        <Route index element={<Inicio />} />
        <Route path="categorias" element={<Categorias />} />
        <Route path="categoria/:id" element={<Artistas />} />
        <Route path="artista/:id" element={<CDs />} />
        <Route path="cd/:id" element={<Musicas />} />
        <Route path="busca" element={<Busca />} />
        <Route path="top" element={<Top />} />
        <Route path="fila" element={<FilaPagina />} />
        <Route path="pagar" element={<Pagar />} />
        <Route path="recado" element={<Recado />} />
        <Route path="vale/:codigo" element={<ResgatarVale />} />
        <Route path="*" element={<Inicio />} />
      </Route>
    </Routes>
  );
}
