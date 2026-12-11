import { Router } from 'express';
import { emitirSessao } from '../events.js';
import { origemDe } from '../middleware/acesso.js';
import { obterSessao } from '../services/sessoes.js';
import * as vales from '../services/vales.js';

const router = Router();

router.post('/resgatar', (req, res) => {
  const sessionId = req.body?.session_id;
  // Erros de código são contados por aparelho: pelo túnel a conexão vem sempre do 127.0.0.1, vale a origem de fora.
  const resultado = vales.resgatar(sessionId, req.body?.codigo, { ip: origemDe(req) });
  emitirSessao(sessionId, 'sessao', obterSessao(sessionId));
  res.json({ sucesso: true, ...resultado });
});

export default router;
