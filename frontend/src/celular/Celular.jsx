import { useEffect, useMemo, useRef, useState } from 'react';
import Icone from '../components/Icone.jsx';
import { Fila, MiniPlayer, Player } from './Agora.jsx';
import { useBusca, useEstado, useLista, useVista } from './conexao.js';
import { Buscar, Inicio, Pagina } from './Musicas.jsx';
import Ofertas from './Ofertas.jsx';
import { Creditos, Feito, Pedido } from './Pagar.jsx';
import { Acoes, plural } from './pecas.jsx';
import { usePix } from './usePix.js';

const ABAS = [['inicio', 'inicio', 'Início'], ['buscar', 'busca', 'Buscar'], ['fila', 'fila', 'Fila'], ['ofertas', 'ofertas', 'Ofertas']];
const PRIMEIRA = { aba: window.location.pathname.startsWith('/vale/') ? 'ofertas' : 'inicio', pagina: null, folha: null };
const SEM_FOLHA = { folha: null, musica: null, pedido: null, feito: null };

export default function Celular() {
  const { estado, caiu, atualizar } = useEstado();
  const { vista, ir, trocar, voltar } = useVista(PRIMEIRA);
  const [aviso, setAviso] = useState(null);
  const [texto, setTexto] = useState('');
  const inicio = useBusca('/inicio');
  const curtidas = useLista('ea_curtidas', 30);
  const pesquisas = useLista('ea_pesquisas', 6);

  const avisar = (t, erro = false) => setAviso({ texto: t, erro });
  useEffect(() => {
    if (!aviso) return undefined;
    const id = setTimeout(() => setAviso(null), 4500);
    return () => clearTimeout(id);
  }, [aviso]);

  const pix = usePix(async (p) => {
    await atualizar();
    const feito = p.pedido?.status === 'na_fila' ? { musicaId: p.pedido.musica_id, titulo: p.pedido.titulo } : null;
    // Só abre a folha de "deu certo" por cima de nada ou do próprio Pix: não atrapalha quem já está noutra coisa.
    if (feito && (!vista.folha || vista.folha === 'pix')) trocar({ ...SEM_FOLHA, folha: 'feito', feito });
    else if (vista.folha === 'pix') trocar(SEM_FOLHA);
    if (p.pedido?.status === 'falhou') avisar(`Pix recebido, mas a música não entrou: ${p.pedido.motivo} Seu crédito está guardado.`, true);
    else if (!feito) avisar(`Pix recebido! +${plural(p.creditos + p.bonus, 'crédito', 'créditos')}`);
  });

  // "A sua é a próxima": avisa uma vez por pedido.
  const proxima = estado?.fila[0];
  const avisada = useRef(null);
  useEffect(() => {
    if (!proxima?.minha || avisada.current === proxima.id) return;
    const primeira = avisada.current === null;
    avisada.current = proxima.id;
    navigator.vibrate?.([200, 100, 200]);
    if (!primeira || vista.folha !== 'feito') avisar(`🎶 “${proxima.musica.titulo}” é a próxima!`);
  }, [proxima?.id, proxima?.minha]);

  useEffect(() => { window.scrollTo(0, 0); }, [vista.aba, vista.pagina?.id]);

  const irAba = (aba) => { if (vista.aba === 'buscar' && aba === 'buscar' && !vista.pagina) setTexto(''); ir({ ...SEM_FOLHA, aba, pagina: null }); };
  const acoes = useMemo(() => ({
    curtidas,
    curtir: (m) => (curtidas.tem(m.id) ? curtidas.tirar(m.id) : curtidas.porNaFrente(m.id)),
    escolher: (musica) => ir({ ...SEM_FOLHA, folha: 'pedido', musica }),
    abrir: (tipo, id) => ir({ ...SEM_FOLHA, pagina: { tipo, id } }),
  }), [curtidas.lista, ir]);

  // Escolheu outra música com um Pix esperando: o antigo sai, para ninguém pagar pela música errada.
  async function pagar(pedido) {
    try { if (await pix.cancelar() === 'confirmado') return; } catch (e) { avisar(e.message, true); }
    ir({ folha: 'pix', pedido });
  }

  if (!estado) return <main className="entrada"><img src="/logo.webp" alt="E&A Superações Adega e Tabacaria" /><p>{caiu ? 'A jukebox está sem conexão. Tentando de novo…' : 'Entrando…'}</p></main>;
  const { aba, pagina, folha } = vista;
  return (
    <Acoes.Provider value={acoes}>
      <header className="topo">
        <img src="/logo-p.webp" alt="" />
        <h1>E&amp;A Superações <em>Music</em></h1>
        <button onClick={() => ir({ ...SEM_FOLHA, folha: 'pix' })} aria-label={`Saldo: ${plural(estado.saldo, 'crédito', 'créditos')}. Colocar mais`}><b>{estado.saldo}</b><small>{estado.saldo === 1 ? 'crédito' : 'créditos'}</small><Icone nome="mais" /></button>
      </header>
      {caiu && <p className="faixa">Sem conexão. Tentando de novo…</p>}
      {estado.modo_teste && <p className="faixa">Modo de teste: nada é cobrado</p>}
      {estado.regras.aviso && <p className="faixa azul">{estado.regras.aviso}</p>}

      <main>
        {pagina && <Pagina key={`${pagina.tipo}${pagina.id}`} {...pagina} aoVoltar={voltar} />}
        {!pagina && aba === 'inicio' && <Inicio inicio={inicio} estado={estado} aoBuscar={() => irAba('buscar')} />}
        {!pagina && aba === 'buscar' && <Buscar inicio={inicio} texto={texto} setTexto={setTexto} pesquisas={pesquisas} />}
        {!pagina && aba === 'fila' && <Fila estado={estado} aoAbrir={() => ir({ folha: 'player' })} aoBuscar={() => irAba('buscar')} />}
        {!pagina && aba === 'ofertas' && <Ofertas estado={estado} avisar={avisar} atualizar={atualizar} aoPagar={() => ir({ folha: 'pix', pedido: null })} />}
      </main>

      <div className="baixo">
        {pix.atual && folha !== 'pix' && <button className="pix-aberto" onClick={() => ir({ ...SEM_FOLHA, folha: 'pix' })}><i />Pix de R$ {pix.atual.valor} esperando pagamento<Icone nome="seta" /></button>}
        {aba !== 'fila' && <MiniPlayer atual={estado.agora_tocando} aoAbrir={() => ir({ folha: 'player' })} />}
        <nav>
          {ABAS.map(([id, icone, nome]) => (
            <button key={id} aria-current={aba === id ? 'page' : undefined} onClick={() => irAba(id)}><Icone nome={icone} />{nome}{id === 'fila' && estado.total_aguardando > 0 && <b>{estado.total_aguardando}</b>}</button>
          ))}
        </nav>
      </div>

      {/* O pedido fica aberto por baixo do Pix: o nome e a dedicatória não se perdem ao voltar. */}
      {vista.musica && ['pedido', 'pix'].includes(folha) && (
        <Pedido key={vista.musica.id} musica={vista.musica} estado={estado} aoFechar={voltar} aoPagar={pagar}
          aoPedir={async (premio) => { await atualizar(); trocar({ ...SEM_FOLHA, folha: 'feito', feito: { musicaId: vista.musica.id, titulo: vista.musica.titulo, premio } }); }} />
      )}
      {folha === 'pix' && <Creditos estado={estado} pedido={vista.pedido} pix={pix} aoFechar={voltar} />}
      {folha === 'feito' && <Feito {...vista.feito} estado={estado} aoFechar={() => trocar(SEM_FOLHA)} aoVerFila={() => trocar({ ...SEM_FOLHA, aba: 'fila', pagina: null })} />}
      {folha === 'player' && <Player estado={estado} aoFechar={voltar} aoVerFila={() => trocar({ ...SEM_FOLHA, aba: 'fila', pagina: null })} aoBuscar={() => trocar({ ...SEM_FOLHA, aba: 'buscar', pagina: null })} />}
      {aviso && <p className={`torrada ${aviso.erro ? 'ruim' : ''}`} role="status" popover="manual" ref={(e) => e?.showPopover?.()}>{aviso.texto}</p>}
    </Acoes.Provider>
  );
}
