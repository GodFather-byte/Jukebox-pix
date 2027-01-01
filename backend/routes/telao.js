import { Router } from 'express';
import { config } from '../config.js';
import { db } from '../database.js';
import { situacao } from '../services/acesso.js';
import { lerRegras, nomesNaTv } from '../services/configuracoes.js';

const router = Router();
const NOITE_MS = 12 * 60 * 60_000;

// "DJs da noite": quem mais ouviu música pedida nas últimas 12 h. Só entra quem escolheu um nome no celular.
function ranking() {
  if (!nomesNaTv()) return [];
  return db.prepare(`
    SELECT s.apelido AS nome, COUNT(*) AS musicas
      FROM fila f JOIN sessoes s ON s.id = f.session_id
     WHERE f.status IN ('tocando', 'tocado') AND f.iniciado_em >= ? AND s.apelido IS NOT NULL
     GROUP BY s.id ORDER BY musicas DESC, MAX(f.iniciado_em) LIMIT 5
  `).all(new Date(Date.now() - NOITE_MS).toISOString());
}

// O que a TV mostra além da fila: o QR para o celular, o menor Pix, o "furar fila" e o ranking.
router.get('/', async (req, res) => {
  const regras = lerRegras();
  res.json({
    nome: config.nomeLocal,
    modo_teste: config.pagamento.provedor === 'mock',
    acesso: await situacao(),
    valor_min: config.valorMin,
    vendas_abertas: regras.vendas_abertas,
    prioridade: regras.prioridade,
    recados: regras.recados,
    ranking: ranking(),
  });
});

export default router;
