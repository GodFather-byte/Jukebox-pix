import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import CodigoPix from './CodigoPix.jsx';
import Estado from './Estado.jsx';
import { api, formatarReais } from '../api.js';
import { bonusPara, textoDasJanelas } from '../bonus.js';
import { useSessao } from '../context/Sessao.jsx';
import { useToast } from './Toast.jsx';
import { useAgora, useApi } from '../hooks.js';
import { esquecerPedido, pedidoPendente } from './pendente.js';
import { rota } from './rotas.js';

const CHAVE_PAGAMENTO = 'jukebox_pagamento';
const guardar = (id) => { try { id ? localStorage.setItem(CHAVE_PAGAMENTO, id) : localStorage.removeItem(CHAVE_PAGAMENTO); } catch { /* sem storage */ } };
const lembrado = () => { try { return localStorage.getItem(CHAVE_PAGAMENTO); } catch { return null; } };

function contagem(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// Colocar créditos pelo celular: escolhe o valor, copia o código do Pix e paga no app do banco.
// Quem chegou aqui por uma música sem crédito vê o nome dela. Ela vai junto com o Pix e é o servidor que a põe na
// fila quando o pagamento confirma: com o app do banco aberto, esta página fica parada e não pediria nada.
export default function Pagar() {
  const { sessao, saldo, atualizarSessao, config } = useSessao();
  const mostrarToast = useToast();
  const navigate = useNavigate();
  const info = useApi('/info');

  // O valor escolhido: um dos botões ({ botao }) ou o digitado ({ outro }). null = vale a sugestão da tela.
  const [escolha, setEscolha] = useState(null);
  const [pagamento, setPagamento] = useState(null);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState('');
  // A música que trouxe o cliente até aqui (lida uma vez: sai do aparelho quando o Pix é gerado com ela junto).
  const [pedido] = useState(pedidoPendente);

  const pendente = pagamento?.status === 'pendente';
  const agora = useAgora(1000);

  const atualizar = useCallback(async (id) => {
    try {
      const atual = await api(`/pagamento/${id}`);
      setPagamento(atual);
      if (atual.status !== 'pendente') guardar(null);
      if (atual.status === 'confirmado' && sessao?.id) api(`/sessoes/${sessao.id}`).then(atualizarSessao).catch(() => {});
    } catch { /* sem rede por um instante: tenta no próximo ciclo */ }
  }, [sessao?.id, atualizarSessao]);

  // Se o cliente saiu da tela no meio do pagamento (foi ao app do banco e o navegador recarregou), retoma o Pix que ainda vale.
  useEffect(() => {
    const id = lembrado();
    if (!id) return;
    api(`/pagamento/${id}`)
      .then(async (p) => {
        if (p.status === 'confirmado') { setPagamento(p); guardar(null); return; }
        if (p.status !== 'pendente' || p.expirado) { guardar(null); return; }
        // O cliente escolheu outra música depois de gerar aquele Pix: ele sai, e a tela oferece o da música nova.
        if (pedido && p.pedido?.musica_id !== pedido.id) {
          try {
            const cancelado = await api(`/pagamento/${id}/cancelar`, { metodo: 'POST' });
            if (cancelado.status === 'confirmado') setPagamento(cancelado); // tinha acabado de ser pago
            guardar(null);
          } catch {
            setPagamento(p); // não deu para cancelar agora: mostra o Pix que existe
          }
          return;
        }
        setPagamento(p);
      })
      .catch(() => guardar(null));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pendente) return undefined;
    const id = pagamento.id;
    const consulta = setInterval(() => atualizar(id), 3000);
    const aoEvento = (e) => e.detail.id === id && atualizar(id);
    // Voltou do app do banco: confere na hora, sem esperar o próximo ciclo.
    const aoVoltar = () => { if (document.visibilityState === 'visible') atualizar(id); };
    window.addEventListener('jukebox:pagamento', aoEvento);
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      clearInterval(consulta);
      window.removeEventListener('jukebox:pagamento', aoEvento);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [pendente, pagamento?.id, atualizar]);

  // Saiu desta tela sem deixar um Pix esperando: desistiu da música que tinha escolhido.
  const temPixEsperando = useRef(false);
  temPixEsperando.current = pendente;
  useEffect(() => () => { if (!temPixEsperando.current) esquecerPedido(); }, []);

  if (!info.dados || !sessao) return <Estado carregando erro={info.erro} />;
  const { valores, valor_min: min, valor_max: max, modo_teste: modoTeste, sessao_ttl_min: ttl } = info.dados;

  // Quanto falta para a música escolhida: é o valor que já vem marcado (o menor que a casa aceita, se faltar menos).
  const falta = pedido ? Math.max(0, pedido.custo - saldo) : 0;
  const sugerido = Math.min(max, Math.max(min, falta || min));
  const atual = escolha ?? (valores.includes(sugerido) ? { botao: sugerido } : { outro: String(sugerido) });
  const digitado = atual.outro ?? '';
  const valorFinal = atual.botao ?? (digitado === '' ? NaN : Number(digitado));
  const valorValido = Number.isInteger(valorFinal) && valorFinal >= min && valorFinal <= max;
  const bonusDoValor = valorValido ? bonusPara(valorFinal, config.bonus) : 0;

  async function gerar() {
    setErro('');
    setGerando(true);
    try {
      const novo = await api('/pagamento/iniciar', {
        metodo: 'POST',
        corpo: { valor: valorFinal, session_id: sessao.id, ...(pedido && { musica_id: pedido.id, prioridade: pedido.prioridade }) },
      });
      guardar(novo.id);
      // A música foi junto com o Pix: quem a pede agora é o servidor. Sai do aparelho para não ser pedida duas vezes.
      if (novo.pedido) esquecerPedido();
      setPagamento(novo);
    } catch (e) {
      setErro(e.message);
    } finally {
      setGerando(false);
    }
  }

  // Cancela de verdade no servidor (e no provedor): um Pix cancelado não pode ser pago depois.
  async function cancelar() {
    try {
      const resultado = await api(`/pagamento/${pagamento.id}/cancelar`, { metodo: 'POST' });
      if (resultado.status === 'confirmado') {
        setPagamento(resultado); // já tinha sido pago: não desfaz, mostra a confirmação
        return;
      }
    } catch (e) {
      mostrarToast(e.message, { tipo: 'erro' });
      return;
    }
    guardar(null);
    setPagamento(null);
  }

  function novoPix() {
    guardar(null);
    setPagamento(null);
    setEscolha(null);
  }

  if (pagamento?.status === 'confirmado') {
    return (
      <section className="card pagamento-ok">
        <div className="pagamento-icone">✅</div>
        <h1>Pagamento confirmado!</h1>
        <p><b className="mono">+{pagamento.creditos}</b> {pagamento.creditos === 1 ? 'crédito' : 'créditos'}</p>
        {pagamento.bonus > 0 && <p className="bonus-destaque">🎁 + <b className="mono">{pagamento.bonus}</b> de bônus!</p>}
        {pagamento.pedido?.status === 'na_fila' && <p>A música <b>{pagamento.pedido.titulo}</b> já foi para a fila.</p>}
        {pagamento.pedido?.status === 'falhou' && (
          <p className="aviso aviso-erro">Não deu para pedir <b>{pagamento.pedido.titulo}</b>: {pagamento.pedido.motivo} Seus créditos continuam aqui.</p>
        )}
        {pagamento.pedido?.status !== 'na_fila' && <p>Saldo atual: <b className="mono">{saldo}</b></p>}
        <button className="btn btn-grande" onClick={() => navigate(rota('/'))}>{pagamento.pedido?.status === 'na_fila' ? 'ESCOLHER MAIS MÚSICAS' : 'ESCOLHER MÚSICAS'}</button>
        <button className="btn btn-fantasma" onClick={() => navigate(rota('/fila'))}>Ver a fila</button>
        <button className="btn btn-fantasma" onClick={novoPix}>Colocar mais créditos</button>
      </section>
    );
  }

  if (pendente) {
    const restante = Date.parse(pagamento.expira_em) - agora;
    if (restante > 0) {
      return (
        <section className="card pagamento-qr">
          <h1>Pague {formatarReais(pagamento.valor)} no Pix</h1>
          {pagamento.pedido && <p className="subtitulo">Para tocar <b>{pagamento.pedido.titulo}</b>. Ela entra na fila assim que o Pix confirmar.</p>}
          {pagamento.bonus > 0 && <p className="bonus-destaque">🎁 Você ganha + <b className="mono">{pagamento.bonus}</b> {pagamento.bonus === 1 ? 'crédito' : 'créditos'} de bônus</p>}
          <CodigoPix codigo={pagamento.qr_code} imagem={pagamento.qr_imagem} comMusica={Boolean(pagamento.pedido)} />
          <p className="aguardando"><span className="carregando carregando-pequeno" /> Aguardando o pagamento… vale por <b className="mono">{contagem(restante)}</b></p>
          {modoTeste && (
            <button className="btn btn-fantasma" onClick={() => api(`/pagamento/mock/confirmar/${pagamento.id}`, { metodo: 'POST' }).then(() => atualizar(pagamento.id))}>
              🧪 Simular pagamento (modo teste)
            </button>
          )}
          <button className="btn btn-fantasma" onClick={cancelar}>Cancelar</button>
        </section>
      );
    }
  }

  if (!config.vendas_abertas) {
    return (
      <section className="card pagamento-ok">
        <div className="pagamento-icone">🌙</div>
        <h1>Vendas encerradas</h1>
        <p>No momento não estamos vendendo créditos novos. Quem já tem créditos continua pedindo músicas normalmente.</p>
        <button className="btn btn-grande" onClick={() => navigate(rota('/'))}>VOLTAR</button>
      </section>
    );
  }

  return (
    <>
      <h1>Colocar créditos</h1>
      {pedido
        ? <p className="subtitulo">Para tocar <b>{pedido.titulo}</b> {falta > 0 ? <>falta <b>{plural(falta, 'crédito', 'créditos')}</b>.</> : 'você já tem crédito.'} 1 crédito = R$ 1,00.</p>
        : <p className="subtitulo">1 crédito = R$ 1,00. Pague no Pix e a música toca na hora.</p>}

      {pagamento && <p className="aviso aviso-erro">Esse Pix venceu. Gere outro para continuar.</p>}

      {!config.bonus.ativo && config.bonus.habilitado && config.bonus.faixas.length > 0 && config.bonus.agenda.length > 0 && (
        <p className="bonus-destaque bonus-futuro">
          🎁 Bônus de recarga das {textoDasJanelas(config.bonus.agenda)}: {config.bonus.faixas.map((f) => `R$ ${f.valor} → +${f.bonus}`).join(' · ')}
        </p>
      )}

      <div className="valores" role="group" aria-label="Valor">
        {valores.map((v) => (
          <button key={v} type="button" aria-pressed={atual.botao === v} className={`valor ${atual.botao === v ? 'ativo' : ''}`} onClick={() => setEscolha({ botao: v })}>
            <b className="mono">R$ {v}</b>
            <small>{plural(v + bonusPara(v, config.bonus), 'música', 'músicas')}</small>
            {bonusPara(v, config.bonus) > 0 && <span className="valor-bonus">🎁 +{bonusPara(v, config.bonus)} bônus</span>}
          </button>
        ))}
      </div>

      <label className="campo-rotulo">
        Outro valor (R$ {min} a {max})
        <input
          className="campo mono"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder={`Ex.: ${Math.min(max, Math.max(min, 15))}`}
          value={digitado}
          onChange={(e) => setEscolha({ outro: e.target.value.replace(/\D/g, '').slice(0, 3) })}
        />
      </label>

      {bonusDoValor > 0 && (
        <p className="bonus-destaque">🎁 Com R$ {valorFinal} você ganha + <b className="mono">{bonusDoValor}</b> {bonusDoValor === 1 ? 'crédito' : 'créditos'} de bônus</p>
      )}

      {erro && <p className="aviso aviso-erro">{erro}</p>}

      <button className="btn btn-grande" onClick={gerar} disabled={!valorValido || gerando}>
        {gerando ? 'GERANDO O PIX…' : valorValido ? `PAGAR ${formatarReais(valorFinal)} NO PIX` : 'ESCOLHA UM VALOR'}
      </button>

      <p className="nota">
        {ttl > 0
          ? `Seus créditos valem por ${ttl} minutos depois do último pagamento ou música pedida.`
          : 'Seus créditos ficam guardados neste celular e não vencem.'}
      </p>
      {modoTeste && <p className="aviso">🧪 Modo de teste: o Pix é simulado e nenhum dinheiro é cobrado.</p>}
    </>
  );
}
