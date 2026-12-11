import QRCode from 'qrcode';
import { db, agora, novoId } from '../database.js';
import { config } from '../config.js';
import { ErroApi } from '../erros.js';
import { emitirSessao, emitirTodos } from '../events.js';
import { acordar } from '../player.js';
import { VISIVEL } from './catalogo.js';
import * as configuracoes from './configuracoes.js';
import { adicionar as pedirNaFila } from './fila.js';
import { gatewayPorNome, obterGateway, obterGatewayCartao } from './gateways/index.js';
import { creditar, criarSessao, obterSessao } from './sessoes.js';

const MAX_PENDENTES_POR_SESSAO = 3;
// Pix de celular esperando pagamento ao mesmo tempo. Cada um é consultado no provedor a cada 5 s até pagar ou vencer.
const MAX_PIX_DE_CELULAR_PENDENTES = 40;
const TOLERANCIA_EXPIRACAO_MS = 2 * 60_000; // Pix pago no último segundo ainda pode confirmar
const DESISTENCIA_MAQUININHA_MS = 30 * 60_000; // maquininha sem resposta ao cancelar: desiste de esperar
export const METODOS = ['pix', 'cartao', 'nota'];

const paraCliente = (p) => ({
  id: p.id,
  session_id: p.session_id,
  valor: p.valor,
  creditos: p.creditos,
  bonus: p.bonus,
  metodo: p.metodo,
  status: p.status,
  qr_code: p.qr_code,
  qr_imagem: p.qr_imagem,
  expira_em: p.expira_em,
  expirado: p.status === 'pendente' && p.expira_em < agora(),
  // A música que foi junto com o Pix (pedido pelo celular) e o que aconteceu com ela depois do pagamento.
  pedido: p.musica_id ? {
    musica_id: p.musica_id, titulo: p.musica_titulo ?? '', prioridade: Boolean(p.musica_prioridade),
    status: p.pedido_status ?? 'esperando', motivo: p.pedido_motivo ?? null,
  } : null,
});

// Pix (QR na tela) ou cartão (maquininha). Notas entram direto por registrarNota.
// `doCelular`: o pedido veio do aparelho de um cliente (fora da máquina): só Pix, e na sessão que o aparelho já tem.
// `musicaId`: a música que o cliente escolheu antes de pagar; entra na fila sozinha quando o pagamento confirmar.
export async function iniciar({ valor, sessionId, metodo = 'pix', tipoCartao = 'credito', doCelular = false, musicaId = null, prioridade = false }) {
  if (!['pix', 'cartao'].includes(metodo)) throw new ErroApi(400, 'Forma de pagamento inválida.');
  // Conferida antes de gerar a cobrança: ninguém paga por uma música que saiu do acervo.
  if (musicaId != null) {
    const existe = typeof musicaId === 'string'
      && db.prepare(`SELECT 1 FROM musicas m JOIN cds c ON c.id = m.cd_id WHERE m.id = ? AND ${VISIVEL}`).get(musicaId);
    if (!existe) throw new ErroApi(404, 'Música não encontrada');
  }
  if (doCelular && metodo !== 'pix') throw new ErroApi(400, 'Pelo celular o pagamento é só no Pix.', 'SO_PIX');
  if (doCelular && !sessionId) throw new ErroApi(400, 'Abra o jukebox de novo pelo QR code.', 'SEM_SESSAO');
  if (!['credito', 'debito'].includes(tipoCartao)) throw new ErroApi(400, 'Escolha débito ou crédito.');
  if (!configuracoes.lerRegras().vendas_abertas) {
    throw new ErroApi(403, 'As vendas de créditos estão encerradas por enquanto.', 'VENDAS_FECHADAS');
  }
  if (!Number.isInteger(valor) || valor < config.valorMin || valor > config.valorMax) {
    throw new ErroApi(400, `Informe um valor inteiro entre R$ ${config.valorMin} e R$ ${config.valorMax}.`);
  }

  let sessao = sessionId ? obterSessao(sessionId) : null;
  if (sessionId && !sessao) throw new ErroApi(404, 'Sessão não encontrada');
  sessao ??= criarSessao();

  // Limite por tempo (ex.: R$ 100 a cada 30 min): quem bebeu demais não fica pagando sem parar.
  // Conta só o que foi pago de fato (QR abandonado não trava ninguém), por Pix ou cartão, no saldo de quem paga:
  // a máquina tem um saldo só, então para ela é o limite da máquina; cada celular tem o limite dele.
  const limite30 = configuracoes.lerRegras().limite_30min;
  if (limite30 > 0) {
    const desde = new Date(Date.now() - 30 * 60_000).toISOString();
    const { total } = db.prepare(`
      SELECT COALESCE(SUM(valor), 0) AS total FROM pagamentos
       WHERE session_id = ? AND metodo IN ('pix', 'cartao') AND status = 'confirmado' AND confirmado_em >= ?
    `).get(sessao.id, desde);
    if (total + valor > limite30) {
      throw new ErroApi(429, doCelular
        ? `Limite de R$ ${limite30} a cada 30 minutos por aparelho. Tente de novo mais tarde.`
        : `Limite de R$ ${limite30} a cada 30 minutos nesta máquina. Tente de novo mais tarde ou use dinheiro.`, 'LIMITE_PERIODO');
    }
  }

  if (doCelular) {
    const { esperando } = db.prepare(
      "SELECT COUNT(*) AS esperando FROM pagamentos WHERE metodo = 'pix' AND status = 'pendente' AND expira_em > ?",
    ).get(agora());
    if (esperando >= MAX_PIX_DE_CELULAR_PENDENTES) {
      throw new ErroApi(429, 'Muita gente pagando ao mesmo tempo. Tente de novo em um minuto.', 'PIX_CHEIO');
    }
  }

  const { pendentes } = db.prepare(
    "SELECT COUNT(*) AS pendentes FROM pagamentos WHERE session_id = ? AND status = 'pendente' AND expira_em > ?",
  ).get(sessao.id, agora());
  if (pendentes >= MAX_PENDENTES_POR_SESSAO) {
    throw new ErroApi(429, 'Já há pagamentos aguardando. Conclua ou aguarde expirar.');
  }
  // A maquininha atende uma cobrança por vez: a anterior que ficou na tela dela sai antes.
  if (metodo === 'cartao') {
    const anteriores = db.prepare("SELECT id FROM pagamentos WHERE metodo = 'cartao' AND status = 'pendente'").all();
    for (const { id: anterior } of anteriores) {
      const resultado = await cancelar(anterior).catch(() => null);
      if (resultado?.status === 'pendente' || !resultado) {
        throw new ErroApi(409, 'A maquininha ainda está com um pagamento em andamento. Termine ou cancele nela.', 'MAQUININHA_OCUPADA');
      }
    }
  }

  // O bônus vale o que estava na tela quando o Pix foi gerado, mesmo que o dono mude as faixas depois.
  const bonus = configuracoes.bonusPara(valor);

  const gateway = metodo === 'cartao' ? obterGatewayCartao() : obterGateway();
  const id = novoId();
  const minutos = metodo === 'cartao' ? config.pagamento.cartaoExpiraMin : config.pagamento.pixExpiraMin;
  const expiraEm = new Date(Date.now() + minutos * 60_000);

  const cobranca = await gateway.criarCobranca({
    valor,
    referencia: id,
    descricao: `Créditos ${config.nomeLocal}`,
    expiraEm,
    tipoCartao,
  });
  const qrCode = metodo === 'pix' ? cobranca.qr_code : null;
  const qrImagem = qrCode ? await QRCode.toDataURL(qrCode, { margin: 2, width: 360, errorCorrectionLevel: 'M' }) : null;

  db.prepare(`
    INSERT INTO pagamentos (id, session_id, valor, creditos, bonus, pix_id, provedor, qr_code, qr_imagem, metodo, status, criado_em, expira_em,
                            musica_id, musica_prioridade)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendente', ?, ?, ?, ?)
  `).run(id, sessao.id, valor, valor, bonus, cobranca.pix_id, gateway.nome, qrCode, qrImagem, metodo, agora(), expiraEm.toISOString(),
    musicaId, musicaId && prioridade ? 1 : 0);

  return paraCliente(obterRegistro(id));
}

// Com o título da música que foi junto (NULL se ela saiu do acervo depois).
const obterRegistro = (id) => db.prepare(`
  SELECT p.*, (SELECT titulo FROM musicas WHERE id = p.musica_id) AS musica_titulo FROM pagamentos p WHERE p.id = ?
`).get(id);

export function obter(id) {
  const pagamento = obterRegistro(id);
  return pagamento ? paraCliente(pagamento) : null;
}

// Só cancela Pix ainda pendente. Se o provedor recusar (ex.: acabou de ser pago), nada muda aqui:
// a próxima consulta confirma o pagamento normalmente.
export async function cancelar(id) {
  const pagamento = obterRegistro(id);
  if (!pagamento) throw new ErroApi(404, 'Pagamento não encontrado');
  if (pagamento.status !== 'pendente') return paraCliente(pagamento);

  const gateway = gatewayPorNome(pagamento.provedor);
  if (gateway) {
    try {
      await gateway.cancelar(pagamento.pix_id);
    } catch (erro) {
      if (erro.status === 503) throw erro;
      throw new ErroApi(409, 'Não foi possível cancelar agora. Se você já pagou, o crédito entra em instantes.');
    }
  }
  marcarFalho(pagamento);
  return paraCliente(obterRegistro(id));
}

const confirmarNoBanco = db.transaction((id) => {
  const pagamento = obterRegistro(id);
  if (!pagamento || pagamento.status === 'confirmado') return null; // idempotente: webhook repetido não credita de novo
  db.prepare("UPDATE pagamentos SET status = 'confirmado', confirmado_em = ? WHERE id = ?").run(agora(), id);
  // O bônus entra no saldo de cortesia: é custo da casa e não entra no faturamento dividido com a boate.
  creditar(pagamento.session_id, pagamento.creditos, pagamento.bonus);
  return pagamento;
});

// A música que o cliente escolheu antes de pagar entra na fila aqui, com o crédito já na conta. Não espera ele
// voltar à página: com o app do banco aberto, o navegador do celular fica parado e não pediria nada.
// Se ela não puder entrar (regra da casa, fila cheia, saiu do acervo), o crédito fica no saldo e o motivo é guardado.
function pedirMusicaDoPagamento(pagamento) {
  if (!pagamento.musica_id) return null;
  let status = 'na_fila';
  let motivo = null;
  try {
    pedirNaFila(pagamento.session_id, pagamento.musica_id, { prioridade: Boolean(pagamento.musica_prioridade) });
  } catch (erro) {
    status = 'falhou';
    motivo = erro instanceof ErroApi ? erro.message : 'Não foi possível pedir a música agora.';
    if (!(erro instanceof ErroApi)) console.error(`[pagamento] erro ao pedir a música do pagamento ${pagamento.id}: ${erro.message}`);
  }
  db.prepare('UPDATE pagamentos SET pedido_status = ?, pedido_motivo = ? WHERE id = ?').run(status, motivo, pagamento.id);
  if (status === 'na_fila') {
    emitirTodos('fila');
    acordar();
  }
  return { musica_id: pagamento.musica_id, titulo: pagamento.musica_titulo ?? '', status, motivo };
}

// Também confirma Pix marcado como expirado: se o dinheiro entrou, o crédito é devido.
export function confirmar(id) {
  const pagamento = confirmarNoBanco(id);
  if (!pagamento) return false;

  console.log(`[pagamento] confirmado R$ ${pagamento.valor} via ${pagamento.metodo} (${pagamento.id})`);
  // Daqui para baixo o crédito já está garantido: nada do pedido da música pode desfazer a confirmação.
  let pedido = null;
  try {
    pedido = pedirMusicaDoPagamento(pagamento);
  } catch (erro) {
    console.error(`[pagamento] erro ao registrar o pedido do pagamento ${pagamento.id}: ${erro.message}`);
  }
  emitirSessao(pagamento.session_id, 'sessao', obterSessao(pagamento.session_id));
  emitirSessao(pagamento.session_id, 'pagamento', {
    id: pagamento.id, status: 'confirmado', metodo: pagamento.metodo, valor: pagamento.valor, creditos: pagamento.creditos + pagamento.bonus,
    pedido,
  });
  return true;
}

function marcarFalho(pagamento) {
  db.prepare("UPDATE pagamentos SET status = 'falho' WHERE id = ? AND status = 'pendente'").run(pagamento.id);
  emitirSessao(pagamento.session_id, 'pagamento', { id: pagamento.id, status: 'falho' });
}

async function sincronizar(pagamento) {
  const gateway = gatewayPorNome(pagamento.provedor);
  const status = gateway && gateway.nome !== 'mock' ? await gateway.consultar(pagamento.pix_id) : 'pendente';

  if (status === 'confirmado') return confirmar(pagamento.id);
  if (status === 'falho') return marcarFalho(pagamento);
  if (pagamento.status !== 'pendente') return;
  const passou = Date.now() - Date.parse(pagamento.expira_em);
  if (pagamento.metodo === 'cartao' && passou > 0) {
    // O tempo acabou: tira a cobrança da maquininha para ninguém pagar sem receber o crédito.
    // Se ela não deixar cancelar (o cliente acabou de pagar), a próxima consulta confirma.
    try {
      await gateway?.cancelar(pagamento.pix_id);
      return marcarFalho(pagamento);
    } catch {
      if (passou > DESISTENCIA_MAQUININHA_MS) marcarFalho(pagamento);
      return;
    }
  }
  if (passou > TOLERANCIA_EXPIRACAO_MS) marcarFalho(pagamento);
}

// Nota que o noteiro aceitou: o dinheiro já está na máquina, então entra confirmado, com o bônus da hora.
export function registrarNota(sessionId, valor) {
  if (!Number.isInteger(valor) || valor < 1 || valor > 500) throw new ErroApi(400, 'Valor de nota inválido.');
  const id = novoId();
  const bonus = configuracoes.bonusPara(valor);
  const momento = agora();
  db.prepare(`
    INSERT INTO pagamentos (id, session_id, valor, creditos, bonus, provedor, metodo, status, criado_em, expira_em)
    VALUES (?, ?, ?, ?, ?, 'noteiro', 'nota', 'pendente', ?, ?)
  `).run(id, sessionId, valor, valor, bonus, momento, momento);
  confirmar(id);
  return paraCliente(obterRegistro(id));
}

export async function sincronizarPorPixId(pixId) {
  const pagamento = db.prepare('SELECT * FROM pagamentos WHERE pix_id = ?').get(pixId);
  if (pagamento) await sincronizar(pagamento);
}

// Fallback do webhook: o notebook na boate normalmente não é alcançável pela internet,
// então perguntamos ao provedor pelos Pix em aberto.
export async function verificarPendentes() {
  const pendentes = db.prepare("SELECT * FROM pagamentos WHERE status = 'pendente'").all();
  for (const pagamento of pendentes) {
    try {
      await sincronizar(pagamento);
    } catch (erro) {
      if (erro.status !== 503) console.error(`[pagamento] erro ao consultar ${pagamento.id}: ${erro.message}`);
    }
  }
}
