import { Router } from 'express';
import { ErroApi } from '../erros.js';
import { origemDe } from '../middleware/acesso.js';
import { criarLimite } from '../middleware/limite.js';
import { pedidosRecentes } from '../services/catalogo.js';
import { criarSessao, obterSessao } from '../services/sessoes.js';

const router = Router();

// Celular de cliente: cada aparelho cria a sua sessão uma vez e guarda. O limite por endereço é folgado porque uma
// casa inteira pode sair pela mesma internet; o total segura quem tenta encher o banco de sessões vazias.
const JANELA_MS = 10 * 60_000;
const porAparelho = criarLimite({ janelaMs: JANELA_MS, maximo: 30 });
const noTotal = criarLimite({ janelaMs: JANELA_MS, maximo: 300 });

router.post('/', (req, res) => {
  if (req.deFora && !(porAparelho(origemDe(req)) && noTotal('todos'))) {
    throw new ErroApi(429, 'Muitos acessos seguidos. Espere um minuto e abra de novo.', 'LIMITE_SESSOES');
  }
  res.status(201).json(criarSessao());
});

router.get('/:id', (req, res) => {
  const sessao = obterSessao(req.params.id);
  if (!sessao) throw new ErroApi(404, 'Sessão não encontrada');
  res.json(sessao);
});

router.get('/:id/pedidos', (req, res) => {
  if (!obterSessao(req.params.id)) throw new ErroApi(404, 'Sessão não encontrada');
  res.json({ pedidos: pedidosRecentes(req.params.id) });
});

export default router;
