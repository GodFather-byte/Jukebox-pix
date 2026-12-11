import crypto from 'node:crypto';
import { db, agora, novoId, ehSessaoInterna, SESSAO_CASA, SESSAO_SISTEMA } from '../database.js';
import { config } from '../config.js';

// SESSAO_TTL_MIN=0: créditos nunca vencem. As contas abaixo comparam com `limite()`, que nesse caso é '' (nada é menor).
const NUNCA = '2999-12-31T00:00:00.000Z';
const vence = () => config.sessaoTtlMin > 0;
const limite = () => (vence() ? agora() : '');
const novaExpiracao = () => (vence() ? new Date(Date.now() + config.sessaoTtlMin * 60_000).toISOString() : NUNCA);

export function criarSessao() {
  const id = novoId();
  db.prepare('INSERT INTO sessoes (id, saldo, criado_em, expira_em) VALUES (?, 0, ?, ?)')
    .run(id, agora(), novaExpiracao());
  return obterSessao(id);
}

// `saldo` é o total que o cliente pode gastar (pago + cortesia); `saldo_cortesia` é a parte grátis.
// Créditos vencidos são zerados na leitura, sem depender do job rodar antes.
export function obterSessao(id) {
  if (!id || ehSessaoInterna(id)) return null;
  const sessao = db.prepare('SELECT * FROM sessoes WHERE id = ?').get(id);
  if (!sessao) return null;

  if ((sessao.saldo > 0 || sessao.saldo_cortesia > 0) && sessao.expira_em < limite()) {
    db.prepare('UPDATE sessoes SET saldo = 0, saldo_cortesia = 0 WHERE id = ?').run(id);
    sessao.saldo = 0;
    sessao.saldo_cortesia = 0;
  }

  const total = sessao.saldo + sessao.saldo_cortesia;
  const restanteMs = Date.parse(sessao.expira_em) - Date.now();
  return {
    id: sessao.id,
    saldo: total,
    saldo_cortesia: sessao.saldo_cortesia,
    expira_em: sessao.expira_em,
    minutos_restantes: total > 0 && vence() ? Math.max(0, Math.ceil(restanteMs / 60_000)) : null,
  };
}

// Pagamento, reembolso e cortesia renovam o prazo; saldo vencido que ainda não foi zerado não é somado.
export function creditar(id, pago, cortesia = 0) {
  const agoraIso = limite();
  db.prepare(`
    UPDATE sessoes
       SET saldo = CASE WHEN expira_em < @agora THEN 0 ELSE saldo END + @pago,
           saldo_cortesia = CASE WHEN expira_em < @agora THEN 0 ELSE saldo_cortesia END + @cortesia,
           expira_em = @expira
     WHERE id = @id
  `).run({ agora: agoraIso, pago, cortesia, expira: novaExpiracao(), id });
}

// Gasta primeiro a cortesia e só então o saldo pago. Retorna quanto saiu de cada um
// ({ cortesia, pago }) ou null se não há saldo suficiente ou a sessão venceu.
export function debitar(id, creditos) {
  const sessao = db.prepare('SELECT saldo, saldo_cortesia, expira_em FROM sessoes WHERE id = ?').get(id);
  if (!sessao || sessao.expira_em < limite()) return null;

  const cortesia = Math.min(sessao.saldo_cortesia, creditos);
  const pago = creditos - cortesia;
  if (sessao.saldo < pago) return null;

  db.prepare('UPDATE sessoes SET saldo = saldo - ?, saldo_cortesia = saldo_cortesia - ?, expira_em = ? WHERE id = ?')
    .run(pago, cortesia, novaExpiracao(), id);
  return { cortesia, pago };
}

export function expirarSessoes() {
  if (!vence()) return [];
  const vencidas = db.prepare('SELECT id FROM sessoes WHERE (saldo > 0 OR saldo_cortesia > 0) AND expira_em < ?').all(agora());
  if (vencidas.length) {
    db.prepare('UPDATE sessoes SET saldo = 0, saldo_cortesia = 0 WHERE (saldo > 0 OR saldo_cortesia > 0) AND expira_em < ?').run(agora());
  }
  return vencidas.map((s) => s.id);
}

// Sessões abandonadas (nunca pagaram nem tocaram nada) não precisam ficar no banco. Com o pedido pelo celular cada
// aparelho que abre o app cria uma: saem as vazias criadas há mais de um dia (com os créditos sem vencer, a data de
// vencimento nunca chega), menos a da máquina e as que ainda têm algo a caminho (música da internet, recado).
export function limparSessoesVazias() {
  const limite = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  db.prepare(`
    DELETE FROM sessoes
     WHERE saldo = 0 AND saldo_cortesia = 0 AND (expira_em < @limite OR criado_em < @limite)
       AND id NOT IN (@sistema, @casa)
       AND id <> COALESCE((SELECT valor FROM configuracoes WHERE chave = 'sessao_quiosque'), '')
       AND NOT EXISTS (SELECT 1 FROM pagamentos p WHERE p.session_id = sessoes.id)
       AND NOT EXISTS (SELECT 1 FROM fila f WHERE f.session_id = sessoes.id)
       AND NOT EXISTS (SELECT 1 FROM pedidos_youtube y WHERE y.session_id = sessoes.id AND y.status = 'baixando')
       AND NOT EXISTS (SELECT 1 FROM recados r WHERE r.session_id = sessoes.id AND r.status IN ('pendente', 'aprovado', 'exibindo'))
  `).run({ limite, sistema: SESSAO_SISTEMA, casa: SESSAO_CASA });
}

// Quem pediu, como aparece na fila e no telão. O id da sessão (que vale como senha do saldo) nunca sai: o celular de
// cada cliente vira um apelido estável ("Convidado 4F2A") e o que foi pedido na tela da máquina é "Pedido no jukebox".
let consultaDoQuiosque; // preparada uma vez: a fila inteira passa por aqui a cada atualização de cada celular
export function rotulo(sessionId) {
  if (sessionId === SESSAO_SISTEMA) return 'Playlist automática';
  if (sessionId === SESSAO_CASA) return 'Pedido da casa';
  consultaDoQuiosque ??= db.prepare("SELECT valor FROM configuracoes WHERE chave = 'sessao_quiosque'");
  if (sessionId === consultaDoQuiosque.get()?.valor) return 'Pedido no jukebox';
  const marca = crypto.createHash('sha256').update(String(sessionId)).digest('hex');
  return `Convidado ${marca.slice(0, 4).toUpperCase()}`;
}
