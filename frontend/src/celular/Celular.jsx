import { useEffect, useRef, useState } from 'react';
import Anuncio from '../components/Anuncio.jsx';
import Capa from '../components/Capa.jsx';
import Progresso from '../components/Progresso.jsx';
import { textoEspera } from '../api.js';
import { bonusPara } from '../bonus.js';
import { api, guardar, ler, useAtraso, useBusca, useEstado } from './conexao.js';

const PIX = 'ea_pix';
const REACOES = ['🔥', '❤️', '👏', '😂', '🍻', '🎉'];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// ---------- Peças ----------

function Folha({ titulo, aoFechar, children }) {
  const caixa = useRef(null);
  useEffect(() => { caixa.current?.showModal(); }, []);
  return (
    <dialog ref={caixa} className="folha" aria-label={titulo} onCancel={(e) => { e.preventDefault(); aoFechar(); }} onClick={(e) => e.target === caixa.current && aoFechar()}>
      <div><header><h2>{titulo}</h2><button className="fechar" onClick={aoFechar} aria-label="Fechar">✕</button></header>{children}</div>
    </dialog>
  );
}

function Lista({ musicas, aoEscolher }) {
  return (
    <ul className="musicas">
      {musicas.map((m) => (
        <li key={m.id}><button onClick={() => aoEscolher(m)}>
          <Capa capa={m.capa} icone={m.icone} cor={m.cor} titulo="" />
          <span><strong>{m.titulo}</strong><small>{m.artista}</small></span>
          <b>R$ {m.creditos}</b>
        </button></li>
      ))}
    </ul>
  );
}

const Espera = ({ erro }) => <p className="vazio">{erro ?? 'Carregando…'}</p>;

// ---------- Escolher música ----------

function Musicas({ aoEscolher }) {
  const [texto, setTexto] = useState('');
  const [onde, setOnde] = useState(null); // { tipo: 'generos' | 'artistas' | 'cds', id, antes }
  const termo = useAtraso(texto.trim(), 350);
  const inicio = useBusca('/inicio');
  const busca = useBusca(termo.length >= 2 ? `/buscar?q=${encodeURIComponent(termo)}` : null);
  const lugar = useBusca(onde ? `/${onde.tipo}/${encodeURIComponent(onde.id)}` : null);
  const ir = (tipo, id) => { setOnde({ tipo, id, antes: onde }); window.scrollTo(0, 0); };

  let corpo;
  if (texto.trim().length >= 2) {
    corpo = busca.dados
      ? busca.dados.resultados.length ? <Lista musicas={busca.dados.resultados} aoEscolher={aoEscolher} /> : <Sugerir texto={texto} />
      : <Espera erro={busca.erro} />;
  } else if (onde) {
    const d = lugar.dados;
    corpo = (
      <>
        <button className="voltar" onClick={() => setOnde(onde.antes)}>‹ Voltar</button>
        {!d && <Espera erro={lugar.erro} />}
        {d?.genero && <><h2>{d.genero.icone} {d.genero.nome}</h2><ul className="artistas">{d.artistas.map((a) => <li key={a.id}><button onClick={() => ir('artistas', a.id)}>{a.nome}<span>›</span></button></li>)}</ul></>}
        {d?.musicas && <><h2>{d.artista?.nome ?? d.cd.titulo}</h2><Lista musicas={d.musicas} aoEscolher={aoEscolher} /></>}
      </>
    );
  } else if (!inicio.dados) corpo = <Espera erro={inicio.erro} />;
  else {
    const { top, sugestoes, generos, lancamentos, recentes } = inicio.dados;
    corpo = (
      <>
        {generos.length > 0 && <><h2>Ritmos</h2><div className="generos">{generos.map((g) => <button key={g.id} style={{ '--cor': g.cor }} onClick={() => ir('generos', g.id)}><span>{g.icone}</span>{g.nome}</button>)}</div></>}
        {recentes.length > 0 && <><h2>Pedir de novo</h2><Lista musicas={recentes} aoEscolher={aoEscolher} /></>}
        {lancamentos.length > 0 && <><h2>Lançamentos</h2><div className="cds">{lancamentos.map((c) => <button key={c.id} onClick={() => ir('cds', c.id)}><Capa capa={c.capa} icone={c.icone} cor={c.cor} titulo="" /><strong>{c.titulo}</strong><small>{c.artista}</small></button>)}</div></>}
        <h2>{top.length ? 'Mais tocadas aqui' : 'Para começar'}</h2>
        <Lista musicas={top.length ? top : sugestoes} aoEscolher={aoEscolher} />
      </>
    );
  }
  return (
    <>
      <label className="busca"><span aria-hidden="true">🔎</span><input type="search" enterKeyHint="search" placeholder="Música ou artista" aria-label="Pesquisar música ou artista" value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
      {corpo}
    </>
  );
}

function Sugerir({ texto }) {
  const [msg, setMsg] = useState('');
  return (
    <div className="vazio">
      <p>Não achei “{texto.trim()}” por aqui.</p>
      {msg ? <p>{msg}</p> : <button className="btn claro" onClick={() => api('/sugestao', { texto }).then(() => setMsg('✔ Anotado! A casa vai ver seu pedido.')).catch((e) => setMsg(e.message))}>Pedir para a casa colocar</button>}
    </div>
  );
}

// ---------- Confirmar pedido ----------

function Pedido({ musica, estado, aoFechar, aoPedir, aoPagar }) {
  const [nome, setNome] = useState(estado.apelido ?? '');
  const [para, setPara] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const { prioridade, vendas_abertas: vendas } = estado.regras;
  const naFila = estado.total_aguardando;

  async function pedir(frente) {
    const custo = musica.creditos + (frente ? prioridade.extra : 0);
    setErro('');
    setEnviando(true);
    try {
      if (nome.trim() !== (estado.apelido ?? '')) await api('/apelido', { apelido: nome }, 'PUT');
      if (estado.saldo < custo) return aoPagar(custo - estado.saldo);
      const r = await api('/pedir', { musica_id: musica.id, prioridade: frente, dedicada_a: para });
      aoPedir(r.premio);
    } catch (e) {
      if (e.codigo === 'SALDO_INSUFICIENTE') aoPagar(custo);
      else setErro(e.message);
    } finally { setEnviando(false); }
  }

  const preco = (frente) => {
    const custo = musica.creditos + (frente ? prioridade.extra : 0);
    return estado.saldo >= custo ? `R$ ${custo}` : `R$ ${custo} · pagar no Pix`;
  };
  return (
    <Folha titulo="Pedir música" aoFechar={aoFechar}>
      <div className="pedido-musica"><Capa capa={musica.capa} icone={musica.icone} cor={musica.cor} titulo="" /><div><strong>{musica.titulo}</strong><span>{musica.artista}</span></div></div>
      <div className="dupla">
        <label>Seu nome na TV<input className="campo" maxLength={20} placeholder="Opcional" value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Dedicar para<input className="campo" maxLength={24} placeholder="Opcional" value={para} onChange={(e) => setPara(e.target.value)} /></label>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {!vendas && estado.saldo < musica.creditos ? <p className="erro">A casa não está vendendo créditos agora.</p> : (
        <>
          <button className="btn" disabled={enviando} onClick={() => pedir(false)}><span>PEDIR</span><b>{preco(false)}</b></button>
          {prioridade.ativa && naFila > 0 && <button className="btn ouro" disabled={enviando} onClick={() => pedir(true)}><span>⚡ FURAR A FILA</span><b>{preco(true)}</b></button>}
          <small className="nota">{naFila ? `${plural(naFila, 'música', 'músicas')} na sua frente na fila normal.` : 'Fila livre: a sua é a próxima.'}</small>
        </>
      )}
    </Folha>
  );
}

// ---------- Créditos (Pix) ----------

function Creditos({ estado, falta, aoFechar, aoConfirmar }) {
  const { valores, bonus, vendas_abertas: vendas } = estado.regras;
  const [pix, setPix] = useState(null);
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState(false);
  const [gerando, setGerando] = useState(false);
  const confirmar = useRef(aoConfirmar);
  confirmar.current = aoConfirmar;

  // Voltou do app do banco e a página recarregou? Retoma o Pix que estava aberto.
  useEffect(() => {
    const id = ler(PIX);
    if (id) api(`/pix/${id}`).then((p) => (p.status === 'pendente' && !p.expirado ? setPix(p) : guardar(PIX, null))).catch(() => guardar(PIX, null));
  }, []);

  const id = pix?.id;
  useEffect(() => {
    if (!id) return undefined;
    const conferir = () => api(`/pix/${id}`).then((p) => {
      if (p.status === 'confirmado') { guardar(PIX, null); confirmar.current(p); }
      else if (p.status === 'falho') { guardar(PIX, null); setPix(null); setErro('Esse Pix venceu ou foi cancelado. Gere outro.'); }
      else setPix(p);
    }).catch(() => {});
    const relogio = setInterval(conferir, 3000);
    const voltou = () => { if (document.visibilityState === 'visible') conferir(); };
    document.addEventListener('visibilitychange', voltou);
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', voltou); };
  }, [id]);

  async function gerar(valor) {
    setErro('');
    setGerando(true);
    try { const p = await api('/pix', { valor }); guardar(PIX, p.id); setPix(p); } catch (e) { setErro(e.message); } finally { setGerando(false); }
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(pix.qr_code); } catch {
      const t = document.getElementById('codigo-pix');
      t.focus(); t.select(); t.setSelectionRange(0, 9999);
      document.execCommand('copy');
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 4000);
  }
  async function cancelar() {
    try { await api(`/pix/${pix.id}/cancelar`, {}); guardar(PIX, null); setPix(null); } catch (e) { setErro(e.message); }
  }

  return (
    <Folha titulo={pix ? `Pix de R$ ${pix.valor}` : 'Colocar créditos'} aoFechar={aoFechar}>
      {!vendas && !pix && <p className="erro">A casa não está vendendo créditos agora.</p>}
      {vendas && !pix && (
        <>
          <p>{falta ? `Faltam R$ ${falta} para essa música. ` : ''}Cada R$ 1 vale uma música e o que sobrar fica guardado neste celular.</p>
          <div className="valores">
            {valores.filter((v) => !falta || v >= falta).map((v) => {
              const b = bonusPara(v, bonus);
              return <button key={v} disabled={gerando} onClick={() => gerar(v)}><b>R$ {v}</b><span>{plural(v + b, 'música', 'músicas')}</span>{b > 0 && <em>+{b} grátis</em>}</button>;
            })}
          </div>
          {gerando && <p className="nota">Gerando o Pix…</p>}
        </>
      )}
      {pix && (
        <>
          <ol className="passos"><li>Copie o código</li><li>No app do banco: Pix → Copia e cola</li><li>Volte aqui: o crédito entra sozinho</li></ol>
          <textarea id="codigo-pix" className="codigo" readOnly rows={2} value={pix.qr_code} aria-label="Código Pix" />
          <button className="btn" onClick={copiar}><span>{copiado ? '✔ CÓDIGO COPIADO' : 'COPIAR CÓDIGO PIX'}</span></button>
          <p className="aguardando" role="status"><i /> Esperando o pagamento…</p>
          <details><summary>Pagar com outro celular (QR code)</summary><img className="qr" src={pix.qr_imagem} alt="QR code do Pix" /></details>
          {estado.modo_teste && <button className="btn claro" onClick={() => api(`/pix/${pix.id}/simular`, {})}>Simular pagamento (modo de teste)</button>}
          <button className="link" onClick={cancelar}>Cancelar este Pix</button>
        </>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </Folha>
  );
}

// ---------- Fila ----------

function Fila({ estado }) {
  const { agora_tocando: atual, fila, total_aguardando: total } = estado;
  const [subindo, setSubindo] = useState(null);
  const linha = (i) => `${i.musica.artista} · ${i.minha ? 'seu pedido' : i.automatica ? 'playlist da casa' : i.quem}${i.dedicada_a ? ` ❤️ para ${i.dedicada_a}` : ''}`;
  return (
    <>
      <h2>Tocando agora</h2>
      {atual ? (
        <div className={`tocando ${atual.minha ? 'minha' : ''}`}>
          <Capa capa={atual.musica.capa} icone={atual.musica.icone} cor={atual.musica.cor} titulo="" />
          <div><strong>{atual.musica.titulo}</strong><span>{linha(atual)}</span><Progresso item={atual} mostrarTempo /></div>
          <div className="reacoes">{REACOES.map((e) => <button key={e} aria-label={`Reagir com ${e}`} className={subindo === e ? 'foi' : ''} onClick={() => { setSubindo(e); setTimeout(() => setSubindo(null), 500); api('/reacao', { emoji: e }).catch(() => {}); }}>{e}</button>)}</div>
        </div>
      ) : <p className="vazio">Silêncio… peça a primeira música!</p>}
      <h2>Próximas {total > 0 && `(${total})`}</h2>
      {fila.length === 0 && <p className="vazio">Fila livre.</p>}
      <ol className="fila">
        {fila.map((i, n) => (
          <li key={i.id} className={i.minha ? 'minha' : ''}><b>{i.prioridade ? '⚡' : n + 1}</b><span><strong>{i.musica.titulo}</strong><small>{linha(i)}</small></span><small>{textoEspera(i.espera_segundos)}</small></li>
        ))}
      </ol>
    </>
  );
}

// ---------- Ofertas, recado e vale ----------

const SITUACAO = { pendente: 'esperando a casa aprovar', aprovado: 'aprovado, já vai para a TV', exibindo: 'na TV agora!', exibido: 'já passou na TV', recusado: 'recusado, crédito devolvido', expirado: 'não deu tempo, crédito devolvido' };

function Mais({ estado, avisar, aoPagar, atualizar }) {
  const ofertas = useBusca('/ofertas');
  const [recado, setRecado] = useState('');
  const [vale, setVale] = useState(() => window.location.pathname.match(/^\/vale\/([\w-]+)/)?.[1] ?? '');
  const r = estado.regras.recados;
  const enviar = (acao, ok) => async (e) => {
    e.preventDefault();
    try { ok(await acao()); atualizar(); } catch (x) { if (x.codigo === 'SALDO_INSUFICIENTE') aoPagar(r.preco - estado.saldo); else avisar(x.message, true); }
  };
  return (
    <>
      <h2>Ofertas da casa</h2>
      {ofertas.dados?.ofertas.length ? <div className="ofertas">{ofertas.dados.ofertas.map((a) => <Anuncio key={a.id} a={a} className="cartao" />)}</div> : <p className="vazio">{ofertas.dados ? 'Nenhuma oferta agora.' : ofertas.erro ?? 'Carregando…'}</p>}
      {r.ativo && (
        <form className="cartao-form" onSubmit={enviar(() => api('/recado', { texto: recado }), () => { setRecado(''); avisar('✔ Recado enviado! Ele aparece na TV depois que a casa aprovar.'); })}>
          <h2>💬 Recado na TV</h2>
          <input className="campo" maxLength={r.max_caracteres} placeholder="Ex.: Parabéns, Ana! 🎂" aria-label="Recado" value={recado} onChange={(e) => setRecado(e.target.value)} />
          <button className="btn" disabled={recado.trim().length < 3 || !r.telao_online}><span>ENVIAR RECADO</span><b>R$ {r.preco}</b></button>
          <small className="nota">{r.telao_online ? 'Se a casa não aprovar, o crédito volta.' : 'A TV está desligada agora.'}</small>
          {estado.recados.length > 0 && <ul className="meus-recados">{estado.recados.map((x) => <li key={x.id}>“{x.texto}” <small>{SITUACAO[x.status]}</small></li>)}</ul>}
        </form>
      )}
      <form className="cartao-form" onSubmit={enviar(() => api('/vale', { codigo: vale }), (d) => { setVale(''); window.history.replaceState(null, '', '/'); avisar(`🎁 Você ganhou ${plural(d.creditos, 'crédito', 'créditos')}!`); })}>
        <h2>🎟 Tenho um vale-música</h2>
        <input className="campo" autoCapitalize="characters" placeholder="ABCD-1234" aria-label="Código do vale" value={vale} onChange={(e) => setVale(e.target.value)} />
        <button className="btn claro" disabled={vale.trim().length < 8}>Usar vale</button>
      </form>
    </>
  );
}

// ---------- Aplicativo ----------

export default function Celular() {
  const { estado, caiu, atualizar } = useEstado();
  const [aba, setAba] = useState(() => (window.location.pathname.startsWith('/vale/') ? 'mais' : 'musicas'));
  const [musica, setMusica] = useState(null);
  const [pagando, setPagando] = useState(() => (ler(PIX) ? { falta: 0 } : null));
  const [aviso, setAviso] = useState(null);

  const avisar = (texto, erro = false) => setAviso({ texto, erro });
  useEffect(() => {
    if (!aviso) return undefined;
    const id = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(id);
  }, [aviso]);

  // "A sua é a próxima": avisa uma vez por pedido.
  const proxima = estado?.fila[0];
  const avisada = useRef(null);
  useEffect(() => {
    if (!proxima?.minha || avisada.current === proxima.id) return;
    avisada.current = proxima.id;
    navigator.vibrate?.([200, 100, 200]);
    avisar(`🎶 “${proxima.musica.titulo}” é a próxima!`);
  }, [proxima?.id, proxima?.minha]);

  if (!estado) return <main className="entrada"><img src="/logo.webp" alt="E&A Superações Adega e Tabacaria" /><p>{caiu ? 'A jukebox está sem conexão. Tentando de novo…' : 'Entrando…'}</p></main>;

  const abas = [['musicas', '🎵', 'Músicas'], ['fila', '📜', 'Fila'], ['mais', '🔥', 'Ofertas']];
  return (
    <>
      <header className="topo">
        <img src="/logo-p.webp" alt="" />
        <h1>E&amp;A SUPERAÇÕES<em> MUSIC</em></h1>
        <button onClick={() => setPagando({ falta: 0 })} aria-label={`Saldo ${estado.saldo} créditos. Colocar mais`}><b>{estado.saldo}</b><small>{estado.saldo === 1 ? 'crédito' : 'créditos'}</small><i>+</i></button>
      </header>
      {caiu && <p className="faixa">Sem conexão. Tentando de novo…</p>}
      {estado.modo_teste && <p className="faixa">MODO DE TESTE: nada é cobrado</p>}
      {estado.regras.aviso && <p className="faixa azul">📣 {estado.regras.aviso}</p>}
      <main>
        <div hidden={aba !== 'musicas'}><Musicas aoEscolher={setMusica} /></div>
        {aba === 'fila' && <Fila estado={estado} />}
        {aba === 'mais' && <Mais estado={estado} avisar={avisar} atualizar={atualizar} aoPagar={(falta) => setPagando({ falta })} />}
      </main>
      <nav>{abas.map(([id, icone, nome]) => <button key={id} aria-current={aba === id ? 'page' : undefined} onClick={() => { setAba(id); window.scrollTo(0, 0); }}><span>{icone}</span>{nome}{id === 'fila' && estado.total_aguardando > 0 && <b>{estado.total_aguardando}</b>}</button>)}</nav>

      {/* Fica aberto por baixo do Pix: o nome e a dedicatória não se perdem. */}
      {musica && (
        <Pedido musica={musica} estado={estado} aoFechar={() => setMusica(null)} aoPagar={(falta) => setPagando({ falta })}
          aoPedir={(premio) => { setMusica(null); atualizar(); setAba('fila'); window.scrollTo(0, 0); avisar(premio ? '🎁 Pedido feito e você ganhou 1 crédito!' : '✔ Música na fila! Olha a TV.'); }} />
      )}
      {pagando && (
        <Creditos estado={estado} falta={pagando.falta} aoFechar={() => setPagando(null)}
          aoConfirmar={async (p) => { await atualizar(); setPagando(null); avisar(`✔ Pix recebido! +${plural(p.creditos + p.bonus, 'crédito', 'créditos')}.${musica ? ' Agora é só confirmar.' : ''}`); }} />
      )}
      {aviso && <p className={`torrada ${aviso.erro ? 'ruim' : ''}`} role="status" popover="manual" ref={(e) => e?.showPopover?.()}>{aviso.texto}</p>}
    </>
  );
}
