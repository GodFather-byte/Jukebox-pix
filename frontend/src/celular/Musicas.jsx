import { useEffect, useRef, useState } from 'react';
import Arte from '../components/Arte.jsx';
import Icone from '../components/Icone.jsx';
import { api, useBusca, usePesquisa } from './conexao.js';
import { Cartao, Destaque, Esqueleto, Generos, Musicas, Trilho, useAcoes } from './pecas.jsx';

const saudacao = () => { const h = new Date().getHours(); return h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite'; };

// ---------- Início ----------

export function Inicio({ inicio, estado, aoBuscar }) {
  const { escolher, abrir, curtidas } = useAcoes();
  const ids = curtidas.lista.slice(0, 30).join(',');
  const favoritas = useBusca(ids ? `/curtidas?ids=${ids}` : null);
  if (!inicio.dados) return <Esqueleto erro={inicio.erro} />;
  const { top, sugestoes, generos, lancamentos, recentes } = inicio.dados;
  const minhas = favoritas.dados?.musicas ?? [];
  return (
    <>
      <h2 className="saudacao">{saudacao()}{estado.apelido ? `, ${estado.apelido}` : ''}!<small>Escolha a música que vai tocar na TV</small></h2>
      <button className="busca falsa" onClick={aoBuscar}><Icone nome="busca" />Música, artista ou ritmo</button>
      {recentes.length > 0 && (
        <section><h2>Pedir de novo</h2><div className="atalhos">{recentes.slice(0, 6).map((m) => <button key={m.id} onClick={() => escolher(m)}><Arte de={m} /><strong>{m.titulo}</strong></button>)}</div></section>
      )}
      {top.length > 0 && <Trilho titulo="Em alta na casa">{top.slice(0, 10).map((m, n) => <Cartao key={m.id} de={m} titulo={m.titulo} sub={m.artista} selo={n + 1} aoTocar={() => escolher(m)} />)}</Trilho>}
      {minhas.length > 0 && <Trilho titulo="Suas curtidas">{minhas.map((m) => <Cartao key={m.id} de={m} titulo={m.titulo} sub={m.artista} aoTocar={() => escolher(m)} />)}</Trilho>}
      {generos.length > 0 && <section><h2>Ritmos</h2><Generos generos={generos} /></section>}
      {lancamentos.length > 0 && <Trilho titulo="Lançamentos">{lancamentos.map((c) => <Cartao key={c.id} de={c} titulo={c.titulo} sub={c.artista} aoTocar={() => abrir('cds', c.id)} />)}</Trilho>}
      {sugestoes.length > 0 && <section><h2>Para você descobrir</h2><Musicas lista={sugestoes} /></section>}
    </>
  );
}

// ---------- Buscar ----------

export function Buscar({ inicio, texto, setTexto, pesquisas }) {
  const { abrir } = useAcoes();
  const campo = useRef(null);
  const p = usePesquisa(texto);
  useEffect(() => { if (!texto) campo.current?.focus(); }, []);
  // Guarda a pesquisa quando ela serviu para alguma coisa (o cliente tocou num resultado).
  const serviu = () => texto.trim().length >= 2 && pesquisas.porNaFrente(texto.trim());

  const d = p.dados;
  const termo = d?.corrigido ?? texto;
  const nada = d && !d.resultados.length;
  const artista = d?.artistas[0];
  return (
    <>
      <div className="busca-topo">
        <label className="busca">
          <Icone nome="busca" />
          <input ref={campo} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={80}
            placeholder="O que você quer ouvir?" aria-label="Pesquisar música, artista ou ritmo" value={texto}
            onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
          {texto && <button className="limpar" aria-label="Limpar pesquisa" onClick={() => { setTexto(''); campo.current?.focus(); }}><Icone nome="fechar" /></button>}
        </label>
      </div>

      {!texto.trim() ? (
        <>
          {pesquisas.lista.length > 0 && (
            <section>
              <h2>Últimas pesquisas<button onClick={pesquisas.limpar}>Limpar</button></h2>
              <ul className="ultimas">{pesquisas.lista.map((t) => <li key={t}><button onClick={() => setTexto(t)}><Icone nome="relogio" />{t}</button><button aria-label={`Tirar ${t}`} onClick={() => pesquisas.tirar(t)}><Icone nome="fechar" /></button></li>)}</ul>
            </section>
          )}
          <section><h2>Explorar por ritmo</h2>{inicio.dados ? <Generos generos={inicio.dados.generos} /> : <Esqueleto erro={inicio.erro} linhas={3} />}</section>
        </>
      ) : !d ? <Esqueleto erro={p.erro} /> : (
        <div className={p.atual ? '' : 'buscando'} onClickCapture={(e) => e.target.closest('button') && serviu()}>
          {d.corrigido && <p className="corrigido">Mostrando resultados para <b>{d.corrigido}</b></p>}
          {nada && p.atual && <SemResultado texto={texto} />}
          {artista && (
            <button className="melhor" onClick={() => abrir('artistas', artista.id)}><Arte de={artista} redonda /><span><strong><Destaque texto={artista.nome} termo={termo} /></strong><small>Artista · ver todas as músicas</small></span><Icone nome="seta" /></button>
          )}
          {d.generos.map((g) => <button key={g.id} className="melhor" onClick={() => abrir('generos', g.id)}><span className="melhor-icone" style={{ '--cor': g.cor }}>{g.icone}</span><span><strong>{g.nome}</strong><small>Ritmo</small></span><Icone nome="seta" /></button>)}
          {d.resultados.length > 0 && <section><h2>Músicas</h2><Musicas lista={d.resultados} termo={termo} /></section>}
          {d.artistas.length > 1 && <Trilho titulo="Artistas">{d.artistas.slice(1).map((a) => <Cartao key={a.id} de={a} redonda titulo={a.nome} sub="Artista" aoTocar={() => abrir('artistas', a.id)} />)}</Trilho>}
          {d.cds.length > 0 && <Trilho titulo="CDs">{d.cds.map((c) => <Cartao key={c.id} de={c} titulo={c.titulo} sub={c.artista} aoTocar={() => abrir('cds', c.id)} />)}</Trilho>}
          {nada && p.atual && inicio.dados && <section><h2>Que tal uma destas?</h2><Musicas lista={inicio.dados.top.slice(0, 5)} /></section>}
        </div>
      )}
    </>
  );
}

function SemResultado({ texto }) {
  const [msg, setMsg] = useState('');
  return (
    <div className="vazio">
      <strong>Não achei “{texto.trim()}”</strong>
      {msg ? <p>{msg}</p> : <><p>Confira o nome ou peça para a casa colocar no acervo.</p><button className="btn claro" onClick={() => api('/sugestao', { texto }).then(() => setMsg('Anotado! A casa vai ver seu pedido.')).catch((e) => setMsg(e.message))}>Pedir para a casa colocar</button></>}
    </div>
  );
}

// ---------- Página de artista, CD ou ritmo ----------

export function Pagina({ tipo, id, aoVoltar }) {
  const { abrir } = useAcoes();
  const { dados: d, erro } = useBusca(`/${tipo}/${encodeURIComponent(id)}`);
  const quem = d?.artista ?? d?.cd ?? d?.genero;
  const capa = d && { ...quem, capa: quem.capa ?? d.cds?.find((c) => c.capa)?.capa ?? d.musicas?.find((m) => m.capa)?.capa };
  return (
    <>
      <button className="redondo voltar" onClick={aoVoltar} aria-label="Voltar"><Icone nome="voltar" /></button>
      {!d ? <Esqueleto erro={erro} /> : (
        <>
          <header className="capa-pagina">
            {d.genero ? <span className="melhor-icone" style={{ '--cor': quem.cor }}>{quem.icone}</span> : <Arte de={capa} redonda={Boolean(d.artista)} jaCarrega />}
            <h1>{quem.nome ?? quem.titulo}</h1>
            <p>{d.artista ? 'Artista' : d.genero ? 'Ritmo' : `${quem.artista}${quem.ano ? ` · ${quem.ano}` : ''}`}</p>
          </header>
          {d.genero && d.artistas.length > 0 && <Trilho titulo="Artistas">{d.artistas.map((a) => <Cartao key={a.id} de={a} redonda titulo={a.nome} sub="Artista" aoTocar={() => abrir('artistas', a.id)} />)}</Trilho>}
          <section><h2>{d.cd ? 'Músicas' : 'Mais pedidas'}</h2>{d.musicas.length ? <Musicas lista={d.musicas} numerar={Boolean(d.cd)} /> : <p className="vazio">Nenhuma música por aqui.</p>}</section>
          {d.artista && d.cds.length > 0 && <Trilho titulo="CDs">{d.cds.map((c) => <Cartao key={c.id} de={c} titulo={c.titulo} sub={c.ano ?? 'CD'} aoTocar={() => abrir('cds', c.id)} />)}</Trilho>}
        </>
      )}
    </>
  );
}
