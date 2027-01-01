import { useState } from 'react';
import Anuncio from '../components/Anuncio.jsx';
import Icone from '../components/Icone.jsx';
import { api, useBusca } from './conexao.js';
import { plural } from './pecas.jsx';

const SITUACAO = { pendente: 'esperando a casa aprovar', aprovado: 'aprovado, já vai para a TV', exibindo: 'na TV agora!', exibido: 'já passou na TV', recusado: 'recusado, crédito devolvido', expirado: 'não deu tempo, crédito devolvido' };

export default function Ofertas({ estado, avisar, aoPagar, atualizar }) {
  const ofertas = useBusca('/ofertas');
  const [recado, setRecado] = useState('');
  const [vale, setVale] = useState(() => window.location.pathname.match(/^\/vale\/([\w-]+)/)?.[1] ?? '');
  const r = estado.regras.recados;
  const enviar = (acao, ok) => async (e) => {
    e.preventDefault();
    try { ok(await acao()); atualizar(); } catch (x) { if (x.codigo === 'SALDO_INSUFICIENTE') aoPagar(); else avisar(x.message, true); }
  };
  return (
    <>
      <h1 className="titulo">Ofertas da casa</h1>
      {ofertas.dados?.ofertas.length ? <div className="ofertas">{ofertas.dados.ofertas.map((a) => <Anuncio key={a.id} a={a} className="cartao-oferta" />)}</div> : <p className="vazio">{ofertas.dados ? 'Nenhuma oferta agora.' : ofertas.erro ?? 'Carregando…'}</p>}
      {r.ativo && (
        <form className="bloco" onSubmit={enviar(() => api('/recado', { texto: recado }), () => { setRecado(''); avisar('Recado enviado! Ele aparece na TV depois que a casa aprovar.'); })}>
          <h2><Icone nome="recado" />Recado na TV</h2>
          <input className="campo" maxLength={r.max_caracteres} placeholder="Ex.: Parabéns, Ana! 🎂" aria-label="Recado" value={recado} onChange={(e) => setRecado(e.target.value)} />
          <button className="btn" disabled={recado.trim().length < 3 || !r.telao_online}>Enviar recado<b>R$ {r.preco}</b></button>
          <small className="rodape">{r.telao_online ? 'Se a casa não aprovar, o crédito volta.' : 'A TV está desligada agora.'}</small>
          {estado.recados.length > 0 && <ul className="meus-recados">{estado.recados.map((x) => <li key={x.id}>“{x.texto}” <small>{SITUACAO[x.status]}</small></li>)}</ul>}
        </form>
      )}
      <form className="bloco" onSubmit={enviar(() => api('/vale', { codigo: vale }), (d) => { setVale(''); window.history.replaceState(window.history.state, '', '/'); avisar(`🎁 Você ganhou ${plural(d.creditos, 'crédito', 'créditos')}!`); })}>
        <h2><Icone nome="vale" />Tenho um vale-música</h2>
        <input className="campo" autoCapitalize="characters" placeholder="ABCD-1234" aria-label="Código do vale" value={vale} onChange={(e) => setVale(e.target.value)} />
        <button className="btn claro" disabled={vale.trim().length < 8}>Usar vale</button>
      </form>
    </>
  );
}
