import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import { config } from './config.js';
import { db } from './database.js';
import { ErroApi } from './erros.js';
import { emitirSessao, emitirTodos, telasConectadas } from './events.js';
import { acordar } from './player.js';
import { usaTunel } from './services/acesso.js';
import { capasDir } from './services/biblioteca.js';
import * as cartazes from './services/cartazes.js';
import * as busca from './services/busca.js';
import * as catalogo from './services/catalogo.js';
import { lerRegras } from './services/configuracoes.js';
import * as fila from './services/fila.js';
import * as pagamentos from './services/pagamentos.js';
import * as recados from './services/recados.js';
import { criarSessao, obterSessao } from './services/sessoes.js';
import { sugerir } from './services/sugestoes.js';
import * as vales from './services/vales.js';

// Servidor do celular do cliente. É o ÚNICO que pode ficar na internet, por isso é outro aplicativo, em outra porta,
// e só tem o que está neste arquivo: painel, caixa, noteiro, maquininha e a sessão da máquina não existem aqui.
// O id da sessão vale como senha do saldo: vem no cabeçalho X-Sessao, nunca no endereço.

// ---------- Limites por minuto (memória; zeram ao reiniciar) ----------
// Muitos clientes podem dividir o mesmo IP (operadora, Wi-Fi da casa): os limites por IP são folgados.
const contadores = new Map();
function permitir(chave, maximo, janelaMs) {
  const agora = Date.now();
  const atual = contadores.get(chave);
  if (!atual || atual.ate < agora) {
    contadores.set(chave, { total: 1, ate: agora + janelaMs });
    return true;
  }
  atual.total += 1;
  return atual.total <= maximo;
}
setInterval(() => {
  const agora = Date.now();
  for (const [chave, c] of contadores) if (c.ate < agora) contadores.delete(chave);
}, 60_000).unref();

const MINUTO = 60_000;
// Só o túnel (que conecta pelo próprio computador) pode dizer o IP de verdade; na rede, o cabeçalho seria forjável.
const ipDe = (req) => (usaTunel() && req.get('cf-connecting-ip')) || req.socket.remoteAddress || '?';
const limitar = (nome, maximo, janelaMs, porSessao = false) => (req, res, next) => {
  const quem = porSessao ? req.sessao.id : ipDe(req);
  if (!permitir(`${nome}:${quem}`, maximo, janelaMs)) throw new ErroApi(429, 'Calma! Muitos pedidos seguidos. Espere um pouco e tente de novo.', 'MUITOS_PEDIDOS');
  next();
};

// ---------- Rotas ----------

const MAX_PIX_ABERTOS = 80; // na casa toda: ninguém enche a conta do Mercado Pago de cobrança falsa
const REACOES = ['🔥', '❤️', '👏', '😂', '🍻', '🎉'];

export const rotasDoCliente = Router();
const r = rotasDoCliente;

r.use(limitar('ip', 3000, MINUTO));
r.use(express.json({ limit: '10kb' }));

r.post('/sessao', limitar('sessao', 200, 10 * MINUTO), (req, res) => {
  res.status(201).json({ sessao: criarSessao('celular').id });
});

// Daqui para baixo, só com uma sessão de celular válida (a sessão da máquina nunca é aceita).
r.use((req, res, next) => {
  const id = String(req.get('x-sessao') ?? '');
  const linha = id && db.prepare("SELECT id, apelido FROM sessoes WHERE id = ? AND origem = 'celular'").get(id);
  if (!linha) throw new ErroApi(401, 'Sua sessão terminou. Recarregue a página.', 'SEM_SESSAO');
  req.sessao = linha;
  next();
});
r.use(limitar('geral', 400, MINUTO, true));

const mudouSaldo = (id) => emitirSessao(id, 'sessao', obterSessao(id));

// Tudo que a tela precisa de tempos em tempos, numa chamada só (o túnel rápido não aceita conexão aberta/SSE).
r.get('/estado', (req, res) => {
  const regras = lerRegras();
  const sessao = obterSessao(req.sessao.id);
  res.json({
    nome: config.nomeLocal,
    modo_teste: config.pagamento.provedor === 'mock',
    saldo: sessao.saldo,
    minutos_restantes: sessao.minutos_restantes,
    apelido: req.sessao.apelido,
    ...fila.listar(req.sessao.id, 40),
    recados: recados.listarDaSessao(req.sessao.id),
    regras: {
      vendas_abertas: regras.vendas_abertas, aviso: regras.aviso, prioridade: regras.prioridade, recados: regras.recados,
      bonus: { ativo: regras.bonus.ativo, faixas: regras.bonus.faixas }, valores: config.valoresPix, sorteio: regras.sorteio.a_cada > 0,
    },
  });
});

r.put('/apelido', limitar('apelido', 10, MINUTO, true), (req, res) => {
  const apelido = recados.nomeParaTv(req.body?.apelido, 20, 'Seu nome');
  db.prepare('UPDATE sessoes SET apelido = ? WHERE id = ?').run(apelido, req.sessao.id);
  emitirTodos('fila');
  res.json({ apelido });
});

// Acervo
r.get('/inicio', (req, res) => {
  res.json({
    top: catalogo.topTocadas(20), sugestoes: catalogo.sugestoes(12), generos: catalogo.listarCategorias(),
    lancamentos: catalogo.lancamentos().slice(0, 12), recentes: catalogo.pedidosRecentes(req.sessao.id),
  });
});
// Pesquisa enquanto digita: músicas, artistas, CDs e ritmos numa resposta só.
r.get('/buscar', limitar('busca', 300, MINUTO, true), (req, res) => {
  res.json(busca.aoDigitar(String(req.query.q ?? '').slice(0, 80)));
});
// Músicas curtidas: a lista de ids mora no celular do cliente.
r.get('/curtidas', (req, res) => {
  res.json({ musicas: catalogo.porIds(String(req.query.ids ?? '').slice(0, 3000).split(',')) });
});
r.get('/generos/:id', (req, res) => {
  const genero = catalogo.obterCategoria(req.params.id);
  if (!genero) throw new ErroApi(404, 'Ritmo não encontrado');
  res.json({ genero, artistas: catalogo.artistasDaCategoria(genero.id), musicas: catalogo.topDaCategoria(genero.id, 30) });
});
r.get('/artistas/:id', (req, res) => {
  const artista = catalogo.obterArtista(req.params.id);
  if (!artista) throw new ErroApi(404, 'Artista não encontrado');
  res.json({ artista, musicas: catalogo.musicasDoArtista(artista.id), cds: catalogo.cdsDoArtista(artista.id) });
});
r.get('/cds/:id', (req, res) => {
  const cd = catalogo.obterCd(req.params.id);
  if (!cd) throw new ErroApi(404, 'CD não encontrado');
  res.json({ cd, musicas: catalogo.musicasDoCd(cd.id) });
});

// Pix. O pagamento é sempre desta sessão: ninguém vê nem mexe no de outro.
const paraCelular = ({ session_id: _sessao, ...p }) => p;
const meuPagamento = (req) => {
  const p = pagamentos.obter(req.params.id);
  if (!p || p.session_id !== req.sessao.id) throw new ErroApi(404, 'Pagamento não encontrado');
  return p;
};
r.post('/pix', limitar('pix', 60, 10 * MINUTO), limitar('pix', 10, 10 * MINUTO, true), async (req, res) => {
  const { total } = db.prepare("SELECT COUNT(*) AS total FROM pagamentos WHERE status = 'pendente'").get();
  if (total >= MAX_PIX_ABERTOS) throw new ErroApi(429, 'Muita gente pagando agora. Tente de novo em um minuto.');
  const pedido = req.body?.musica_id ? {
    musicaId: String(req.body.musica_id), prioridade: req.body.prioridade === true, dedicadaA: recados.nomeParaTv(req.body.dedicada_a, 24, 'Dedicatória'),
  } : null;
  res.status(201).json(paraCelular(await pagamentos.iniciar({ valor: Number(req.body?.valor), sessionId: req.sessao.id, metodo: 'pix', pedido })));
});
r.get('/pix/:id', (req, res) => { res.json(paraCelular(meuPagamento(req))); });
r.post('/pix/:id/cancelar', async (req, res) => {
  res.json(paraCelular(await pagamentos.cancelar(meuPagamento(req).id)));
});
r.post('/pix/:id/simular', (req, res) => {
  if (config.pagamento.provedor !== 'mock') throw new ErroApi(404, 'Rota não encontrada');
  pagamentos.confirmar(meuPagamento(req).id);
  res.json({ sucesso: true });
});

// Pedido: entra no fim da fila, ou na frente pagando a mais.
r.post('/pedir', (req, res) => {
  const { id } = req.sessao;
  const dedicadaA = recados.nomeParaTv(req.body?.dedicada_a, 24, 'Dedicatória');
  const pedido = fila.adicionar(id, String(req.body?.musica_id ?? ''), { prioridade: req.body?.prioridade === true, dedicadaA });
  emitirTodos('fila');
  mudouSaldo(id);
  acordar();
  res.status(201).json({ saldo: pedido.saldo, premio: pedido.premio });
});

r.post('/recado', (req, res) => {
  const recado = recados.enviar(req.sessao.id, req.body?.texto);
  mudouSaldo(req.sessao.id);
  res.status(201).json(recado);
});
r.post('/vale', (req, res) => {
  const resultado = vales.resgatar(req.sessao.id, req.body?.codigo, { ip: ipDe(req) });
  mudouSaldo(req.sessao.id);
  res.json(resultado);
});
r.post('/sugestao', (req, res) => { res.status(201).json(sugerir(req.sessao.id, req.body?.texto)); });
r.get('/ofertas', (req, res) => { res.json({ ofertas: cartazes.publico().cartazes }); });

// Reação que sobe na TV. Grátis, só com música tocando.
r.post('/reacao', limitar('reacao', 20, MINUTO, true), (req, res) => {
  const emoji = REACOES.find((e) => e === req.body?.emoji);
  if (!emoji) throw new ErroApi(400, 'Reação inválida.');
  if (telasConectadas() > 0) emitirTodos('reacao', { emoji });
  res.status(202).json({ ok: true });
});

// ---------- Aplicativo da porta do cliente ----------

export function criarAppDoCliente(tratarErro) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    next();
  });
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.use('/api/cliente', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, rotasDoCliente);
  app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada' }));
  app.use('/capas', express.static(capasDir, { maxAge: '1d', index: false }));
  app.use('/cartazes', express.static(cartazes.cartazesDir, { maxAge: '1d', index: false }));

  const pagina = path.join(config.frontendDist, 'celular.html');
  if (fs.existsSync(pagina)) {
    app.use('/assets', express.static(path.join(config.frontendDist, 'assets'), { maxAge: '30d', immutable: true, index: false }));
    for (const nome of ['logo.webp', 'logo-p.webp', 'icone-180.png', 'icone-192.png', 'icone-512.png', 'celular.webmanifest']) {
      app.get(`/${nome}`, (req, res) => res.sendFile(path.join(config.frontendDist, nome), { maxAge: '1d' }));
    }
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.set('Cache-Control', 'no-cache').sendFile(pagina);
    });
  }
  app.use(tratarErro);
  return app;
}
