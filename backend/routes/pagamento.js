import { Router } from 'express';
import { config } from '../config.js';
import { ErroApi } from '../erros.js';
import { origemDe } from '../middleware/acesso.js';
import { criarLimite } from '../middleware/limite.js';
import { obterGateway } from '../services/gateways/index.js';
import { cancelar, confirmar, iniciar, obter, sincronizarPorPixId } from '../services/pagamentos.js';

const router = Router();

// Cada Pix gerado é uma chamada ao Mercado Pago: um celular de fora não gera cobrança sem parar.
const cobrancasPorAparelho = criarLimite({ janelaMs: 10 * 60_000, maximo: 20 });

router.post('/iniciar', async (req, res) => {
  // O celular do cliente só paga no Pix: a maquininha e o noteiro ficam na máquina, com quem está na frente dela.
  const doCelular = Boolean(req.deFora) && !config.acessoRede;
  if (doCelular) {
    if ((req.body?.metodo ?? 'pix') !== 'pix') throw new ErroApi(400, 'Pelo celular o pagamento é só no Pix.', 'SO_PIX');
    if (!cobrancasPorAparelho(origemDe(req))) {
      throw new ErroApi(429, 'Muitos Pix gerados em seguida. Espere alguns minutos e tente de novo.', 'LIMITE_COBRANCAS');
    }
  }
  const pagamento = await iniciar({
    valor: Number(req.body?.valor),
    sessionId: req.body?.session_id,
    metodo: req.body?.metodo,
    tipoCartao: req.body?.tipo_cartao,
    doCelular,
    // Pedido pelo celular: a música escolhida vai junto e entra na fila quando o Pix confirmar.
    musicaId: req.body?.musica_id ?? null,
    prioridade: Boolean(req.body?.prioridade),
  });
  res.status(201).json({ ...pagamento, pagamento_id: pagamento.id });
});

router.get('/:id', (req, res) => {
  const pagamento = obter(req.params.id);
  if (!pagamento) throw new ErroApi(404, 'Pagamento não encontrado');
  res.json(pagamento);
});

router.post('/:id/cancelar', async (req, res) => {
  res.json(await cancelar(req.params.id));
});

// O corpo do webhook só diz "qual pagamento mudou"; o status real é consultado na API do provedor.
router.post('/webhook', async (req, res) => {
  let pixId;
  try {
    pixId = obterGateway().extrairPixId(req);
  } catch (erro) {
    if (erro instanceof ErroApi) return res.sendStatus(erro.status);
    throw erro;
  }

  res.sendStatus(200);
  if (pixId) {
    sincronizarPorPixId(pixId).catch((erro) => console.error('[webhook]', erro.message));
  }
});

// Só existe em modo de teste: simula o cliente pagando o Pix.
router.post('/mock/confirmar/:id', (req, res) => {
  if (config.pagamento.provedor !== 'mock') throw new ErroApi(404, 'Rota não encontrada');
  if (!obter(req.params.id)) throw new ErroApi(404, 'Pagamento não encontrado');
  confirmar(req.params.id);
  res.json({ sucesso: true });
});

export default router;
