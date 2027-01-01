import { useState } from 'react';
import { textoEspera } from '../api.js';
import Arte, { corDe } from '../components/Arte.jsx';
import Icone from '../components/Icone.jsx';
import Progresso from '../components/Progresso.jsx';
import { api } from './conexao.js';
import { Folha, Ondas, useAcoes } from './pecas.jsx';

const REACOES = ['🔥', '❤️', '👏', '😂', '🍻', '🎉'];
const quem = (i) => (i.minha ? 'Seu pedido' : i.automatica ? 'Playlist da casa' : i.quem);
const para = (i) => (i.dedicada_a ? ` · para ${i.dedicada_a} ❤️` : '');

// Barrinha fixa em cima do menu: o que está tocando na casa.
export function MiniPlayer({ atual, aoAbrir }) {
  if (!atual) return null;
  return (
    <button className="mini" style={{ '--m': corDe(atual.musica) }} onClick={aoAbrir} aria-label={`Tocando agora: ${atual.musica.titulo}. Abrir`}>
      <Arte de={atual.musica} /><span><strong>{atual.musica.titulo}</strong><small>{atual.musica.artista}</small></span><Ondas /><Progresso item={atual} />
    </button>
  );
}

function Reacoes() {
  const [subindo, setSubindo] = useState(null);
  const reagir = (e) => { setSubindo(e); setTimeout(() => setSubindo(null), 500); api('/reacao', { emoji: e }).catch(() => {}); };
  return <div className="reacoes">{REACOES.map((e) => <button key={e} aria-label={`Reagir com ${e}`} className={subindo === e ? 'foi' : ''} onClick={() => reagir(e)}>{e}</button>)}</div>;
}

export function Player({ estado, aoFechar, aoVerFila, aoBuscar }) {
  const { curtidas, curtir } = useAcoes();
  const atual = estado.agora_tocando;
  const proxima = estado.fila[0];
  const curtida = atual && curtidas.tem(atual.musica.id);
  return (
    <Folha titulo="Tocando agora" aoFechar={aoFechar} cheia className="player">
      {!atual ? <p className="vazio">A música acabou. Escolha a próxima!</p> : (
        <div className="player-corpo" style={{ '--m': corDe(atual.musica) }}>
          <Arte de={atual.musica} jaCarrega />
          <div className="player-nome"><div><strong>{atual.musica.titulo}</strong><span>{atual.musica.artista}</span></div><button className={`curtir ${curtida ? 'sim' : ''}`} aria-pressed={curtida} aria-label="Curtir" onClick={() => curtir(atual.musica)}><Icone nome="coracao" cheio={curtida} /></button></div>
          <Progresso item={atual} mostrarTempo />
          <p className="player-quem">{quem(atual)}{para(atual)}</p>
          <Reacoes />
          <small className="rodape">Sua reação aparece na TV</small>
          {proxima && <button className="a-seguir" onClick={aoVerFila}><small>A seguir</small><Arte de={proxima.musica} /><strong>{proxima.musica.titulo}</strong><Icone nome="seta" /></button>}
          {atual.automatica && <button className="btn claro" onClick={aoBuscar}>Escolher a próxima</button>}
        </div>
      )}
    </Folha>
  );
}

export function Fila({ estado, aoAbrir, aoBuscar }) {
  const { agora_tocando: atual, fila, total_aguardando: total } = estado;
  const minhas = fila.filter((i) => i.minha).length;
  return (
    <>
      <h1 className="titulo">Fila</h1>
      {atual ? (
        <button className="tocando" style={{ '--m': corDe(atual.musica) }} onClick={aoAbrir}>
          <Arte de={atual.musica} jaCarrega /><span><small className="no-ar"><Ondas />Tocando agora</small><strong>{atual.musica.titulo}</strong><small>{atual.musica.artista} · {quem(atual)}{para(atual)}</small><Progresso item={atual} mostrarTempo /></span>
        </button>
      ) : <div className="vazio"><strong>Silêncio na casa…</strong><p>Peça a primeira música!</p></div>}
      <h2>A seguir{total > 0 && <small>{total} na fila{minhas > 0 && `, ${minhas} ${minhas === 1 ? 'sua' : 'suas'}`}</small>}</h2>
      {fila.length === 0 && <div className="vazio"><p>Fila livre: a sua toca logo em seguida.</p><button className="btn" onClick={aoBuscar}>Escolher música</button></div>}
      <ol className="fila">
        {fila.map((i, n) => (
          <li key={i.id} className={i.minha ? 'minha' : ''}>
            <b>{i.prioridade ? <Icone nome="raio" /> : n + 1}</b><Arte de={i.musica} />
            <span><strong>{i.musica.titulo}</strong><small>{i.musica.artista} · {quem(i)}{para(i)}</small></span><small>{textoEspera(i.espera_segundos)}</small>
          </li>
        ))}
      </ol>
    </>
  );
}
