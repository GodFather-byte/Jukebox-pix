import { Router } from 'express';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { conectar } from '../events.js';
import { precisaDoWifi, textoWifi, urlDoCelular } from '../rede.js';
import { lerRegras } from '../services/configuracoes.js';

const router = Router();

// Os QR do telão mudam pouco (só se o IP ou o endereço público mudar): guarda os últimos desenhados.
const desenhados = new Map();
async function qr(texto) {
  if (!desenhados.has(texto)) {
    if (desenhados.size >= 8) desenhados.clear();
    desenhados.set(texto, await QRCode.toDataURL(texto, { margin: 2, width: 480, errorCorrectionLevel: 'M' }));
  }
  return desenhados.get(texto);
}

// Pedido pelo celular: o endereço do app do cliente e o QR que o telão mostra. O QR do WiFi leva a senha da rede:
// vai só para o telão deste computador, e só quando o cliente precisa do WiFi (com endereço na internet, não precisa).
async function dadosDoCelular(req) {
  if (!config.celular) return { ativo: false };
  const url = urlDoCelular();
  const wifi = !req.deFora && precisaDoWifi() ? textoWifi(config.wifi) : null;
  return { ativo: true, url, qr: await qr(url), wifi: wifi ? { nome: config.wifi.nome, qr: await qr(wifi) } : null };
}

router.get('/info', async (req, res) => {
  res.json({
    nome: config.nomeLocal,
    modo_teste: config.pagamento.provedor === 'mock',
    valores: config.valoresPix,
    valor_min: config.valorMin,
    valor_max: config.valorMax,
    sessao_ttl_min: config.sessaoTtlMin,
    // `maquina`: quem pergunta pode usar a tela da máquina (este computador, ou qualquer aparelho quando o dono
    // abriu a rede inteira com ACESSO_REDE=1). Falso é o celular de um cliente: para ele o endereço puro abre o app.
    maquina: !req.deFora || config.acessoRede,
    celular: await dadosDoCelular(req),
  });
});

// Regras da casa que o app precisa conhecer (vendas abertas, prioridade, limites, aviso).
router.get('/config', (req, res) => {
  res.json(lerRegras());
});

// ?tela=1 identifica o monitor (conta como "telão ligado" para o recado pago). Celular de cliente não é telão:
// só vale para a tela deste computador (ou de fora, se o dono abriu a rede inteira com ACESSO_REDE=1).
router.get('/eventos', (req, res) => {
  const tela = req.query.tela === '1' && (!req.deFora || config.acessoRede);
  conectar(req, res, req.query.session_id ? String(req.query.session_id) : null, { tela });
});

export default router;
