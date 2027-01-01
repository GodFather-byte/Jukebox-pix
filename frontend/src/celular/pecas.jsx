import { createContext, useContext, useEffect, useRef } from 'react';
import Arte from '../components/Arte.jsx';
import Icone from '../components/Icone.jsx';

export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Ações que qualquer lista de música usa: escolher, curtir e abrir uma página.
export const Acoes = createContext(null);
export const useAcoes = () => useContext(Acoes);

export function Folha({ titulo, aoFechar, cheia = false, className = '', children }) {
  const caixa = useRef(null);
  useEffect(() => { caixa.current?.showModal(); }, []);
  return (
    <dialog ref={caixa} className={`folha ${cheia ? 'cheia' : ''} ${className}`} aria-label={titulo}
      onCancel={(e) => { e.preventDefault(); aoFechar(); }} onClick={(e) => e.target === caixa.current && aoFechar()}>
      <div>
        <header>
          {cheia && <button className="redondo" onClick={aoFechar} aria-label="Fechar"><Icone nome="baixo" /></button>}
          <h2>{titulo}</h2>
          {!cheia && <button className="redondo" onClick={aoFechar} aria-label="Fechar"><Icone nome="fechar" /></button>}
        </header>
        {children}
      </div>
    </dialog>
  );
}

const semAcento = (t) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

// Destaca o pedaço do nome que o cliente digitou.
export function Destaque({ texto, termo }) {
  const base = semAcento(texto);
  const t = semAcento(termo ?? '').trim();
  const i = t && base.length === texto.length ? base.search(new RegExp(`(^|[^a-z0-9])${t.replace(/[^a-z0-9 ]/g, '.')}`)) : -1;
  if (i < 0) return texto;
  const de = base.startsWith(t, i) ? i : i + 1;
  return <>{texto.slice(0, de)}<mark>{texto.slice(de, de + t.length)}</mark>{texto.slice(de + t.length)}</>;
}

export function Musica({ m, termo, numero }) {
  const { escolher, curtidas, curtir } = useAcoes();
  const curtida = curtidas.tem(m.id);
  return (
    <li className="musica">
      <button className="musica-corpo" onClick={() => escolher(m)}>
        {numero && <b className="musica-numero">{numero}</b>}
        <Arte de={m} />
        <span><strong><Destaque texto={m.titulo} termo={termo} /></strong><small><Destaque texto={m.artista} termo={termo} /></small></span>
      </button>
      <button className={`curtir ${curtida ? 'sim' : ''}`} aria-pressed={curtida} aria-label={`Curtir ${m.titulo}`} onClick={() => curtir(m)}><Icone nome="coracao" cheio={curtida} /></button>
      <button className="por" onClick={() => escolher(m)} aria-label={`Pedir ${m.titulo} por ${m.creditos} reais`}><Icone nome="mais" />R$ {m.creditos}</button>
    </li>
  );
}

export const Musicas = ({ lista, termo, numerar = false }) => (
  <ul className="musicas">{lista.map((m, n) => <Musica key={m.id} m={m} termo={termo} numero={numerar ? n + 1 : null} />)}</ul>
);

// Fileira que desliza para o lado, com capas grandes.
export function Trilho({ titulo, children }) {
  return <section><h2>{titulo}</h2><div className="trilho">{children}</div></section>;
}
export const Cartao = ({ de, titulo, sub, redonda, selo, aoTocar }) => (
  <button className="cartao" onClick={aoTocar}><span className="cartao-arte"><Arte de={de} redonda={redonda} />{selo && <b>{selo}</b>}</span><strong>{titulo}</strong><small>{sub}</small></button>
);

export const Generos = ({ generos }) => {
  const { abrir } = useAcoes();
  return <div className="generos">{generos.map((g) => <button key={g.id} style={{ '--cor': g.cor }} onClick={() => abrir('generos', g.id)}><strong>{g.nome}</strong><span aria-hidden="true">{g.icone}</span></button>)}</div>;
};

// Blocos cinzas enquanto carrega, no formato do que vai aparecer.
export const Esqueleto = ({ erro, linhas = 7 }) => (erro
  ? <p className="vazio">{erro}</p>
  : <div className="esqueleto" role="status" aria-label="Carregando">{Array.from({ length: linhas }, (_, i) => <div key={i}><i /><span><i /><i /></span></div>)}</div>);

export const Ondas = () => <span className="ondas" aria-hidden="true"><i /><i /><i /></span>;
