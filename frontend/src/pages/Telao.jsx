import { useCallback, useEffect, useRef, useState } from 'react';
import Anuncio from '../components/Anuncio.jsx';
import Arte, { corDe } from '../components/Arte.jsx';
import Icone from '../components/Icone.jsx';
import Progresso from '../components/Progresso.jsx';
import { api, formatarReais, textoEspera, capaUrl } from '../api.js';
import { useAgora, useManterAceso } from '../hooks.js';
import '../components/arte.css';
import './telao.css';

const SEM_ANUNCIOS = { ativo: false, intervalo: 300, por_vez: 1, cartazes: [] };
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Guarda o que vem da API e só troca o estado se mudou de verdade (senão tudo redesenha e os relógios reiniciam).
function useTelao() {
  const [dados, setDados] = useState({ fila: { agora_tocando: null, fila: [], total_aguardando: 0, carregando: true }, tv: null, top: [], aviso: '', anuncios: SEM_ANUNCIOS });
  const [recado, setRecado] = useState(null);
  const [mostrarJa, setMostrarJa] = useState(null);
  const [reacoes, setReacoes] = useState([]);
  const [conectado, setConectado] = useState(true);

  useEffect(() => {
    let ativo = true;
    let queda;
    const por = (chave, caminho, tratar = (d) => d) => () => api(caminho)
      .then((d) => ativo && setDados((s) => (igual(s[chave], tratar(d)) ? s : { ...s, [chave]: tratar(d) })))
      .catch(() => {});
    const fila = por('fila', '/fila');
    const tv = por('tv', '/telao');
    const top = por('top', '/musicas/top-tocadas?limite=6', (d) => d.top);
    const aviso = por('aviso', '/config', (d) => d.aviso);
    const anuncios = por('anuncios', '/cartazes');
    const recadoAtual = () => api('/recados/atual').then((d) => ativo && setRecado(d.atual)).catch(() => {});
    const tudo = () => { fila(); tv(); top(); aviso(); anuncios(); recadoAtual(); };
    tudo();

    // ?tela=1 avisa o servidor que há uma TV ligada (só então ele aceita recados e reações).
    const ev = new EventSource('/api/eventos?tela=1');
    ev.addEventListener('fila', () => { fila(); tv(); }); // o ranking muda junto
    ev.addEventListener('acesso', tv);
    ev.addEventListener('top', () => { top(); tv(); });
    ev.addEventListener('config', () => { aviso(); tv(); });
    ev.addEventListener('cartazes', anuncios);
    ev.addEventListener('recado', (e) => setRecado(JSON.parse(e.data).atual ?? null));
    ev.addEventListener('anuncio', (e) => setMostrarJa({ ...JSON.parse(e.data), vez: Date.now() }));
    let numero = 0;
    ev.addEventListener('reacao', (e) => {
      const r = { id: (numero += 1), emoji: JSON.parse(e.data).emoji, x: Math.random() * 90 };
      setReacoes((l) => [...l.slice(-24), r]);
      setTimeout(() => ativo && setReacoes((l) => l.filter((i) => i.id !== r.id)), 4000);
    });
    ev.onopen = () => { clearTimeout(queda); setConectado(true); tudo(); };
    ev.onerror = () => { clearTimeout(queda); queda = setTimeout(() => ativo && setConectado(false), 2500); };
    const reserva = setInterval(fila, 15_000);
    const lenta = setInterval(() => { tv(); anuncios(); }, 60_000); // horários das propagandas mudam sozinhos
    return () => { ativo = false; clearTimeout(queda); ev.close(); clearInterval(reserva); clearInterval(lenta); };
  }, []);

  // O recado some sozinho na hora marcada pelo servidor (mesmo se o aviso de "acabou" se perder).
  useEffect(() => {
    if (!recado?.ate) return undefined;
    const id = setTimeout(() => setRecado(null), Math.max(0, Date.parse(recado.ate) - Date.now()));
    return () => clearTimeout(id);
  }, [recado]);

  return { ...dados, recado, mostrarJa, reacoes, conectado };
}

// A cada intervalo entram N propagandas seguidas, em rodízio. "Mostrar agora" do painel passa na frente.
function usePropaganda({ ativo, intervalo, por_vez: porVez, cartazes }, mostrarJa) {
  const [atual, setAtual] = useState(null);
  const lista = useRef(cartazes);
  const ultimo = useRef(null); // continua o rodízio de onde parou, mesmo se a lista mudar
  lista.current = cartazes;
  const tem = ativo && cartazes.length > 0;

  const exibir = useCallback((a) => {
    setAtual(a);
    api(`/cartazes/${a.id}/exibido`, { metodo: 'POST' }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!tem) return undefined;
    let relogio;
    let restantes = 0;
    const proxima = () => {
      if (restantes <= 0 || !lista.current.length) {
        setAtual(null);
        relogio = setTimeout(iniciar, intervalo * 1000);
        return;
      }
      restantes -= 1;
      const l = lista.current;
      const a = l[(l.findIndex((c) => c.id === ultimo.current) + 1) % l.length];
      ultimo.current = a.id;
      exibir(a);
      relogio = setTimeout(proxima, a.segundos * 1000);
    };
    const iniciar = () => { restantes = Math.min(porVez, lista.current.length); proxima(); };
    relogio = setTimeout(iniciar, intervalo * 1000);
    return () => { clearTimeout(relogio); setAtual(null); };
  }, [tem, intervalo, porVez, exibir]);

  const [avulsa, setAvulsa] = useState(null);
  useEffect(() => {
    if (!mostrarJa) return undefined;
    setAvulsa(mostrarJa);
    api(`/cartazes/${mostrarJa.id}/exibido`, { metodo: 'POST' }).catch(() => {});
    const id = setTimeout(() => setAvulsa(null), mostrarJa.segundos * 1000);
    return () => clearTimeout(id);
  }, [mostrarJa]);
  return avulsa ?? atual;
}

function Relogio() {
  const agora = useAgora(5000);
  return <time>{new Date(agora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>;
}

// Capa reduzida a poucos pontos e esticada: parece desfocada e quase não custa. O filtro de blur do navegador em 4K
// travava a tela num PC simples.
function Fundo({ musica }) {
  const tela = useRef(null);
  useEffect(() => {
    if (!musica.capa) return undefined;
    const img = new Image();
    img.onload = () => tela.current?.getContext('2d').drawImage(img, 0, 0, 8, 5);
    img.src = capaUrl(musica.capa);
    return () => { img.onload = null; };
  }, [musica.capa]);
  return <><div className="tv-fundo-cor" style={{ '--m': corDe(musica) }} />{musica.capa && <canvas ref={tela} width="8" height="5" />}</>;
}

function Chamada({ tv }) {
  const { acesso } = tv;
  if (!tv.vendas_abertas) return <div className="tv-qr fechado"><p>Pedidos encerrados por hoje. Obrigado! 🍻</p></div>;
  if (!acesso.ativo) return <div className="tv-qr fechado"><p>Escolha sua música na tela do jukebox</p></div>;
  if (!acesso.qr) return <div className="tv-qr fechado"><p>Preparando o QR code…</p></div>;
  return (
    <div className="tv-qr">
      <h1>Peça sua música</h1>
      <img src={acesso.qr} alt="QR code para pedir música" />
      <ol><li>Escaneie</li><li>Escolha</li><li>Pix</li></ol>
      <p className="tv-valor"><b>R$ 1</b> cada música<small>Pix a partir de {formatarReais(tv.valor_min).replace(',00', '')}</small></p>
      <code>{acesso.url.replace(/^https?:\/\//, '')}</code>
    </div>
  );
}

const quemPediu = (i) => (i.automatica ? 'Playlist da casa' : i.casa ? 'Pedido da casa' : i.quem);
const dedicatoria = (i) => (i.dedicada_a ? ` ❤️ para ${i.dedicada_a}` : '');

// Aviso de "pedido novo": mostra que funciona e dá vontade de pedir também. Ignora o que já estava na fila ao ligar.
function usePedidoNovo({ agora_tocando: atual, fila, carregando }) {
  const vistos = useRef(null);
  const [novo, setNovo] = useState(null);
  useEffect(() => {
    if (carregando) return;
    const itens = [atual, ...fila].filter(Boolean);
    const chegou = vistos.current && itens.findLast((i) => !vistos.current.has(i.id) && !i.automatica);
    if (chegou) setNovo(chegou);
    vistos.current = new Set(itens.map((i) => i.id));
  }, [atual, fila, carregando]);
  useEffect(() => {
    if (!novo) return undefined;
    const id = setTimeout(() => setNovo(null), 7000);
    return () => clearTimeout(id);
  }, [novo]);
  return novo;
}

const Cartao = ({ musica, selo, vip, quem, quando }) => (
  <li className={vip ? 'vip' : ''}>
    <div className="tv-capa"><Arte de={musica} /><b>{selo}</b></div>
    <strong>{musica.titulo}</strong><span>{musica.artista}</span>{quem && <em>{quem}</em>}{quando && <small>{quando}</small>}
  </li>
);

export default function Telao() {
  useManterAceso();
  const { fila, tv, top, aviso, anuncios, recado, mostrarJa, reacoes, conectado } = useTelao();
  const propaganda = usePropaganda(anuncios, mostrarJa);
  const novo = usePedidoNovo(fila);
  const atual = fila.agora_tocando;
  const ranking = tv?.ranking ?? [];
  const temFila = fila.fila.length > 0;
  const cabem = ranking.length ? 4 : 5;

  useEffect(() => {
    const aoTecla = (e) => {
      if (e.key.toLowerCase() !== 'f' || e.repeat || e.ctrlKey) return;
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    };
    window.addEventListener('keydown', aoTecla);
    return () => window.removeEventListener('keydown', aoTecla);
  }, []);

  // Dicas que vendem: giram no rodapé junto com o aviso do dono.
  const dicas = [
    aviso && `📣 ${aviso}`,
    tv?.prioridade.ativa && `⚡ Com pressa? Por + R$ ${tv.prioridade.extra} sua música toca a seguir`,
    tv?.recados.ativo && `💬 Mande um recado aqui na TV por R$ ${tv.recados.preco}`,
    tv?.acesso.qr && '❤️ Dedique sua música para alguém: o nome aparece na TV',
    tv?.acesso.qr && '🔥 Curtiu a música? Reaja pelo celular',
  ].filter(Boolean);
  const agora = useAgora(8000);
  const dica = dicas.length ? dicas[Math.floor(agora / 8000) % dicas.length] : null;

  return (
    <main className="tv">
      {/* As cores da capa pintam o fundo: a TV muda de cara a cada música. */}
      <div className="tv-fundo" key={`f${atual?.musica.id ?? ''}`} aria-hidden="true">{atual && <Fundo musica={atual.musica} />}</div>

      <section className="tv-centro">
        <header className="tv-topo"><strong>E&amp;A Superações <em>Music</em></strong>{tv?.modo_teste && <mark>Modo de teste</mark>}<Relogio /></header>

        <div className="tv-agora" key={atual?.id ?? 'vazio'} style={atual && { '--m': corDe(atual.musica) }}>
          {atual ? (
            <>
              <Arte de={atual.musica} jaCarrega />
              <div className="tv-agora-info">
                <span className="tv-tocando"><i /><i /><i /><i /> Tocando agora</span>
                <h2 className={atual.musica.titulo.length > 26 ? 'longo' : ''}>{atual.musica.titulo}</h2>
                <p>{atual.musica.artista}</p>
                <p className="tv-quem">{quemPediu(atual)}{dedicatoria(atual)}</p>
                <Progresso item={atual} mostrarTempo />
              </div>
            </>
          ) : (
            <div className="tv-agora-vazio"><h2>A próxima música<br />é sua!</h2><p>Aponte a câmera do celular para o QR code</p></div>
          )}
        </div>

        <div className="tv-listas">
          <div className="tv-fila">
            <h3>{temFila ? 'A seguir' : 'Mais pedidas da casa'}{fila.total_aguardando > 0 && <b>{fila.total_aguardando} na fila</b>}</h3>
            {!temFila && !top.length && <p className="tv-nada">Fila livre: peça agora e toque a seguir!</p>}
            <ol style={{ '--n': cabem }}>
              {temFila
                ? fila.fila.slice(0, cabem).map((i, n) => <Cartao key={i.id} musica={i.musica} vip={i.prioridade} selo={i.prioridade ? <Icone nome="raio" /> : n + 1} quem={`${quemPediu(i)}${dedicatoria(i)}`} quando={textoEspera(i.espera_segundos)} />)
                : top.slice(0, cabem).map((m, n) => <Cartao key={m.id} musica={m} selo={n + 1} />)}
            </ol>
          </div>
          {ranking.length > 0 && (
            <div className="tv-ranking">
              <h3>DJs da noite</h3>
              <ol>{ranking.slice(0, 4).map((d, n) => <li key={n}><b>{['🥇', '🥈', '🥉'][n] ?? n + 1}</b><strong>{d.nome}</strong><small>{d.musicas} ♪</small></li>)}</ol>
            </div>
          )}
        </div>

        <footer className="tv-dica" key={dica}>{conectado ? dica : '⚠️ Sem conexão com o servidor de músicas. Tentando de novo…'}</footer>
      </section>

      <aside className="tv-lado">
        <img className="tv-logo" src="/logo.webp" alt={tv?.nome ?? 'E&A Superações'} />
        {tv && <Chamada tv={tv} />}
      </aside>

      <div className="tv-reacoes" aria-hidden="true">{reacoes.map((r) => <span key={r.id} style={{ left: `${r.x}%` }}>{r.emoji}</span>)}</div>

      {novo && !recado && (
        <div className="tv-novo" key={novo.id} role="status"><Arte de={novo.musica} /><div><small>{novo.prioridade ? '⚡ Furou a fila' : 'Pedido novo'}</small><strong>{novo.musica.titulo}</strong><span>{quemPediu(novo)}{dedicatoria(novo)}</span></div></div>
      )}
      {propaganda && <div className="tv-propaganda" key={`${propaganda.id}${propaganda.vez ?? ''}`}><Anuncio a={propaganda} /></div>}
      {recado && (
        <div className="tv-recado" key={recado.id} role="alert"><span>💬 Recado</span><p>{recado.texto}</p></div>
      )}
    </main>
  );
}
