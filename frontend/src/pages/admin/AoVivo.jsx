import { useCallback, useEffect, useState } from 'react';
import Arte from '../../components/Arte.jsx';
import Icone from '../../components/Icone.jsx';
import Progresso from '../../components/Progresso.jsx';

// Barra fixa embaixo do painel, como num tocador: o que está tocando, a próxima, pausar e pular.
export default function AoVivo({ chamar, versao, aoAbrir }) {
  const [estado, setEstado] = useState(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => {
    chamar('/admin/player').then((e) => { setEstado(e); setErro(''); }).catch(() => {});
  }, [chamar]);

  useEffect(() => {
    carregar();
    const id = setInterval(carregar, 8000);
    return () => clearInterval(id);
  }, [carregar, versao]);

  if (!estado) return null;

  const atual = estado.agora_tocando;
  const rotulo = atual ? atual.musica.titulo : estado.vinheta ? 'Tocando vinheta' : estado.pausado ? 'Fila pausada' : 'Nada tocando';

  const acao = (caminho, opcoes) => chamar(caminho, opcoes).then(carregar).catch((e) => setErro(e.message));

  const proxima = estado.fila?.[0];

  return (
    <footer className="painel-tocador">
      <button className="tocador-musica" onClick={aoAbrir} aria-label="Abrir player e fila">
        {atual ? <Arte de={atual.musica} /> : <span className="tocador-vazio"><Icone nome="nota" /></span>}
        <span><strong>{rotulo}</strong><small>{erro || (atual ? `${atual.musica.artista} · ${atual.quem}` : estado.pausado ? 'Toque em continuar' : 'Esperando o próximo pedido')}</small></span>
      </button>
      <div className="tocador-meio">
        <div>
          {estado.pausado
            ? <button className="principal" aria-label="Continuar" title="Continuar" onClick={() => acao('/admin/player/retomar', { metodo: 'POST' })}><Icone nome="tocar" /></button>
            : <button className="principal" aria-label="Pausar" title="Pausar" onClick={() => acao('/admin/player/pausar', { metodo: 'POST' })}><Icone nome="pausar" /></button>}
          <button aria-label="Pular música" title="Pular música" disabled={!atual && !estado.vinheta} onClick={() => acao('/admin/player/pular', { metodo: 'POST' })}><Icone nome="pular" /></button>
        </div>
        {atual && <Progresso item={atual} mostrarTempo />}
      </div>
      <p className="tocador-proxima">{proxima ? <><small>A seguir</small><strong>{proxima.musica.titulo}</strong></> : <small>Fila vazia</small>}</p>
    </footer>
  );
}
