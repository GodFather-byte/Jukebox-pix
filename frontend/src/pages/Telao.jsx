import { useEffect, useRef, useState } from 'react';
import Capa from '../components/Capa.jsx';
import Progresso from '../components/Progresso.jsx';
import { api, capaUrl, textoEspera } from '../api.js';
import { useAgora, useApi, useManterAceso } from '../hooks.js';

const SEM_CARTAZES = { ativo: false, intervalo: 90, cartazes: [] };
const ANUNCIO_SEGUNDOS = 8;

function relogio(agora) {
  return new Date(agora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

// Telão para a TV do salão (ou um segundo monitor): o que está tocando, a fila, os recados pagos e os cartazes.
// Só mostra. Com o pedido pelo celular ligado, traz o QR que abre o app do cliente; sem ele, manda à tela do jukebox.
export default function Telao() {
  useManterAceso();
  // O endereço do QR muda se o roteador der outro IP ao computador: confere de tempos em tempos.
  const conferirInfo = useAgora(5 * 60_000);
  const info = useApi('/info', [conferirInfo]);
  const celular = info.dados?.celular?.ativo ? info.dados.celular : null;
  const agora = useAgora(1000);
  // `inicial`: ainda não veio a primeira resposta do servidor (o que já estava na fila não é pedido novo).
  const [fila, setFila] = useState({ agora_tocando: null, fila: [], total_aguardando: 0, inicial: true });
  const [anuncios, setAnuncios] = useState([]); // pedidos que acabaram de entrar, à espera de passar na tela
  const [top, setTop] = useState([]);
  const [aviso, setAviso] = useState('');
  const [recado, setRecado] = useState(null); // { id, texto, ate }
  const [cartazes, setCartazes] = useState(SEM_CARTAZES);
  const [cartazAtual, setCartazAtual] = useState(null);
  const [conectado, setConectado] = useState(true);
  const [telaCheia, setTelaCheia] = useState(false);

  useEffect(() => {
    const carregarFila = () => api('/fila').then(setFila).catch(() => {});
    const carregarTop = () => api('/musicas/top-tocadas').then((d) => setTop(d.top)).catch(() => {});
    const carregarAviso = () => api('/config').then((c) => setAviso(c.aviso)).catch(() => {});
    const carregarRecado = () => api('/recados/atual').then((d) => setRecado(d.atual)).catch(() => {});
    // Só troca o estado se mudou de verdade: senão o rodízio dos cartazes reiniciaria a cada consulta.
    const carregarCartazes = () => api('/cartazes')
      .then((c) => setCartazes((atual) => (JSON.stringify(atual) === JSON.stringify(c) ? atual : c)))
      .catch(() => {});
    const carregarTudo = () => { carregarFila(); carregarTop(); carregarAviso(); carregarRecado(); carregarCartazes(); };
    carregarTudo();

    // ?tela=1 avisa o servidor que há um telão ligado (só então ele aceita recados pagos).
    const eventos = new EventSource('/api/eventos?tela=1');
    let ativo = true;
    let avisoQueda;
    eventos.addEventListener('fila', carregarFila);
    eventos.addEventListener('top', carregarTop);
    eventos.addEventListener('config', carregarAviso);
    eventos.addEventListener('recado', (e) => setRecado(JSON.parse(e.data).atual ?? null));
    eventos.addEventListener('cartazes', carregarCartazes);
    eventos.onopen = () => { if (!ativo) return; clearTimeout(avisoQueda); setConectado(true); carregarTudo(); };
    eventos.onerror = () => {
      clearTimeout(avisoQueda);
      avisoQueda = setTimeout(() => { if (ativo) setConectado(false); }, 2500);
    };
    const reserva = setInterval(carregarFila, 15_000);
    const reservaCartazes = setInterval(carregarCartazes, 5 * 60_000); // datas de validade mudam sozinhas
    return () => {
      ativo = false;
      clearTimeout(avisoQueda);
      eventos.close();
      clearInterval(reserva);
      clearInterval(reservaCartazes);
    };
  }, []);

  useEffect(() => {
    const aoMudar = () => setTelaCheia(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', aoMudar);
    return () => document.removeEventListener('fullscreenchange', aoMudar);
  }, []);

  function alternarTelaCheia() {
    if (document.fullscreenElement) document.exitFullscreen()?.catch(() => {});
    else document.documentElement.requestFullscreen()?.catch(() => {});
  }

  useEffect(() => {
    const aoTecla = (e) => {
      if ((e.key === 'f' || e.key === 'F') && !e.repeat && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        alternarTelaCheia();
      }
    };
    window.addEventListener('keydown', aoTecla);
    return () => window.removeEventListener('keydown', aoTecla);
  }, []);

  // O recado some sozinho na hora marcada pelo servidor (mesmo se o aviso de "acabou" se perder).
  useEffect(() => {
    if (!recado?.ate) return undefined;
    const restante = Date.parse(recado.ate) - Date.now();
    const id = setTimeout(() => setRecado(null), Math.max(0, restante));
    return () => clearTimeout(id);
  }, [recado]);

  // Cartazes: de tempos em tempos um ocupa a tela por alguns segundos, em rodízio. Cada exibição é contada.
  useEffect(() => {
    if (!cartazes.ativo || cartazes.cartazes.length === 0) { setCartazAtual(null); return undefined; }
    let encerrado = false;
    let relogioCartaz;
    let vez = 0;
    const mostrar = () => {
      if (encerrado) return;
      const cartaz = cartazes.cartazes[vez % cartazes.cartazes.length];
      vez += 1;
      setCartazAtual(cartaz);
      api(`/cartazes/${cartaz.id}/exibido`, { metodo: 'POST' }).catch(() => {});
      relogioCartaz = setTimeout(() => {
        setCartazAtual(null);
        relogioCartaz = setTimeout(mostrar, cartazes.intervalo * 1000);
      }, cartaz.segundos * 1000);
    };
    relogioCartaz = setTimeout(mostrar, Math.min(cartazes.intervalo, 20) * 1000); // o primeiro aparece logo depois de abrir
    return () => { encerrado = true; clearTimeout(relogioCartaz); setCartazAtual(null); };
  }, [cartazes]);

  // Pedido novo: um aviso passa na TV por alguns segundos. É a confirmação de quem acabou de pagar pelo celular,
  // mesmo quando a música entra lá no fim (a lista mostra só as 6 próximas). O que já toca aparece no cartão grande.
  const conhecidos = useRef(null);
  useEffect(() => {
    if (fila.inicial) return;
    const ids = new Set([fila.agora_tocando, ...fila.fila].filter(Boolean).map((item) => item.id));
    const antes = conhecidos.current;
    conhecidos.current = ids;
    if (!antes) return;
    const novos = fila.fila.filter((item) => !antes.has(item.id) && !item.automatica && !item.casa);
    if (novos.length) setAnuncios((lista) => [...lista, ...novos].slice(-5));
  }, [fila]);
  const anuncio = celular ? anuncios[0] ?? null : null;
  const idDoAnuncio = anuncios[0]?.id;
  useEffect(() => {
    if (!idDoAnuncio) return undefined;
    const id = setTimeout(() => setAnuncios((lista) => lista.filter((item) => item.id !== idDoAnuncio)), ANUNCIO_SEGUNDOS * 1000);
    return () => clearTimeout(id);
  }, [idDoAnuncio]);

  const atual = fila.agora_tocando;
  const seguinte = fila.fila[0];
  const capa = atual?.musica.capa ? encodeURI(capaUrl(atual.musica.capa)) : null;

  useEffect(() => {
    const nome = info.dados?.nome || 'Jukebox';
    document.title = atual ? `${atual.musica.titulo} · ${nome}` : nome;
    return () => { document.title = 'Jukebox'; };
  }, [atual?.musica.titulo, info.dados?.nome]);

  return (
    <main className="tela">
      <div
        className="tela-fundo"
        key={capa || atual?.musica.cor || 'vazio'}
        style={capa ? { backgroundImage: `url("${capa}")` } : { background: atual?.musica.cor || '#121835' }}
      />

      <aside className="tela-qr">
        <h1>🎵 {info.dados?.nome ?? 'Jukebox'}</h1>
        {celular ? (
          <>
            <p className="tela-chamada">Escolha a música <b>pelo celular</b></p>
            <img className="tela-qr-app" src={celular.qr} alt={`QR code para abrir ${celular.url}`} />
            <p className="tela-passos"><b>1.</b> Aponte a câmera<br /><b>2.</b> Escolha a música<br /><b>3.</b> Pague no Pix</p>
            <code>{celular.url.replace(/^https?:\/\//, '')}</code>
            {celular.wifi && (
              <div className="tela-wifi">
                <img src={celular.wifi.qr} alt={`QR code do WiFi ${celular.wifi.nome}`} />
                <small>Não abriu? Conecte antes no WiFi <b>{celular.wifi.nome}</b></small>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="tela-passos">Escolha sua música<br />na <b>tela do jukebox</b></p>
            <p className="tela-ou">Pix · Débito · Crédito · Dinheiro</p>
          </>
        )}
      </aside>

      <section className="tela-principal">
        <div className="tela-controles">
          <time className="tela-relogio mono" dateTime={new Date(agora).toISOString()}>{relogio(agora)}</time>
          <button type="button" className="btn btn-pequeno btn-fantasma tela-cheia" onClick={alternarTelaCheia}>
            {telaCheia ? 'Sair da tela cheia' : 'Tela cheia'}
          </button>
        </div>
        {!conectado && <div className="tela-offline" role="alert">Sem conexão com a jukebox. Tentando de novo…</div>}
        {aviso && <div className="tela-aviso" role="status">📣 {aviso}</div>}
        {/* Com o pedido pelo celular o cartaz fica só nesta coluna: o QR code não pode sumir da TV.
            O aviso de pedido novo (abaixo) passa por cima dele. */}
        {cartazAtual && celular && (
          <div className="tela-cartaz tela-cartaz-lado" key={cartazAtual.id}>
            <img src={cartazAtual.imagem} alt={cartazAtual.legenda ?? 'Cartaz'} />
            {cartazAtual.legenda && <p>{cartazAtual.legenda}</p>}
          </div>
        )}
        {anuncio && (
          <div className="tela-novo" role="status" key={anuncio.id}>
            <span className="selo selo-rosa">🎶 PEDIDO NOVO</span>
            <strong>{anuncio.musica.titulo}</strong>
            <span>{anuncio.musica.artista} · {anuncio.quem} · toca {textoEspera(anuncio.espera_segundos) || 'em breve'}</span>
          </div>
        )}

        <div className="tela-agora">
          <div className="tela-agora-topo">
            <span className="selo selo-ciano">{atual ? '▶ TOCANDO AGORA' : '♪ AGUARDANDO'}</span>
            {atual && (
              <span className="eq" aria-hidden="true"><span /><span /><span /><span /><span /></span>
            )}
          </div>
          {atual ? (
            <div className="tela-agora-corpo" key={atual.id}>
              <Capa capa={atual.musica.capa} icone={atual.musica.icone} cor={atual.musica.cor} titulo={atual.musica.cd} className="capa-grande" prioridade />
              <div>
                <strong aria-live="polite">{atual.musica.titulo}</strong>
                <span>{atual.musica.artista}</span>
                <small>{atual.automatica ? '🎲 Playlist automática' : atual.casa ? '🏠 Pedido da casa' : `pedida por ${atual.quem}`}</small>
              </div>
            </div>
          ) : (
            <p className="tela-vazio">{celular ? 'Aponte a câmera para o QR e escolha a próxima música 🎶' : 'Escolha a próxima música na tela do jukebox 🎶'}</p>
          )}
          <Progresso item={atual} mostrarTempo />
          {seguinte && (
            <p className="tela-seguir">
              A seguir: <strong>{seguinte.prioridade ? '⚡ ' : ''}{seguinte.musica.titulo}</strong>
              <span> · {seguinte.musica.artista} · {textoEspera(seguinte.espera_segundos)}</span>
            </p>
          )}
        </div>

        <div className="tela-listas">
          <div>
            <h2>Próximas</h2>
            {fila.fila.length === 0 && <p className="vazio">Fila livre!</p>}
            <ol className="fila-lista">
              {fila.fila.slice(0, 6).map((item, i) => (
                <li key={item.id} className={`fila-item ${i === 0 ? 'seguir' : ''}`}>
                  <span className="fila-pos mono">{i + 1}</span>
                  <Capa capa={item.musica.capa} icone={item.musica.icone} cor={item.musica.cor} titulo="" className="capa-pequena" />
                  <div className="fila-item-info"><strong>{item.prioridade ? '⚡ ' : ''}{item.musica.titulo}</strong><span>{item.musica.artista}</span></div>
                  <small>{item.quem} · {textoEspera(item.espera_segundos)}</small>
                </li>
              ))}
            </ol>
            {fila.total_aguardando > 6 && <p className="fila-mais">+ {fila.total_aguardando - 6} na fila</p>}
          </div>

          {top.length > 0 && (
            <div>
              <h2>🏆 Mais tocadas</h2>
              <ol className="fila-lista">
                {top.map((m, i) => (
                  <li key={m.id} className="fila-item">
                    <span className="fila-pos">{['🥇', '🥈', '🥉'][i] ?? i + 1}</span>
                    <div className="fila-item-info"><strong>{m.titulo}</strong><span>{m.artista}</span></div>
                    <small className="mono">{m.vezes_tocada}x</small>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </section>

      {cartazAtual && !celular && (
        <div className="tela-cartaz" key={cartazAtual.id}>
          <img src={cartazAtual.imagem} alt={cartazAtual.legenda ?? 'Cartaz'} />
          {cartazAtual.legenda && <p>{cartazAtual.legenda}</p>}
        </div>
      )}

      {recado && (
        <div className="tela-recado" role="alert" key={recado.id}>
          <span className="selo selo-rosa">💬 RECADO PARA O SALÃO</span>
          <p>{recado.texto}</p>
        </div>
      )}
    </main>
  );
}
