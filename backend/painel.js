import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { config } from './config.js';
import { db } from './database.js';
import { ErroApi } from './erros.js';
import { capasDir } from './services/biblioteca.js';
import { cartazesDir } from './services/cartazes.js';
import { entrar, tokenValido } from './services/painelRemoto.js';
import * as telegram from './services/telegram.js';
import adminRoutes from './routes/admin.js';

// Painel do dono pela internet (de casa, no PC ou no celular). Outro aplicativo, em outra porta: só tem o painel.
// Máquina, caixa, noteiro, créditos e Pix de teste não existem aqui. Entra quem tem a senha E o código do autenticador.
const MINUTO = 60_000;
const entradas = new Map();
function limitarEntrada(req, res, next) {
  const agora = Date.now();
  for (const [ip, e] of entradas) if (e.ate < agora) entradas.delete(ip);
  // Esta porta só escuta neste computador e quem chega nela é o túnel, que informa o IP de verdade.
  const ip = req.get('cf-connecting-ip') || req.socket.remoteAddress || '?';
  const atual = entradas.get(ip) ?? { total: 0, ate: agora + MINUTO };
  atual.total += 1;
  entradas.set(ip, atual);
  if (atual.total > 6) throw new ErroApi(429, 'Muitas tentativas. Aguarde um minuto.');
  next();
}

export function criarAppDoPainel(tratarErro) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
      'Strict-Transport-Security': 'max-age=31536000',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    });
    next();
  });
  app.get('/healthz', (req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ ok: true });
  });

  app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.post('/api/admin/login', limitarEntrada, express.json({ limit: '2kb' }), (req, res) => {
    const { novo, ...credenciais } = entrar(req.body);
    if (novo) telegram.enviar('🔐 O painel da jukebox foi aberto num aparelho novo. Se não foi você, troque a senha no painel → Computador.').catch(() => {});
    res.json(credenciais);
  });
  // Daqui para baixo, só com o token desta entrada (o do painel local não serve).
  app.use('/api', (req, res, next) => {
    if (!tokenValido((req.get('authorization') || '').replace(/^Bearer\s+/i, ''))) throw new ErroApi(401, 'Entre de novo no painel.');
    req.painelRemoto = true;
    next();
  });
  app.use('/api', express.json({ limit: '100kb' }));
  app.get('/api/info', (req, res) => res.json({ nome: config.nomeLocal }));
  app.use('/api/admin', adminRoutes);
  app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada' }));

  app.use('/capas', express.static(capasDir, { maxAge: '1d' }));
  app.use('/cartazes', express.static(cartazesDir, { maxAge: '1d' }));

  const indexHtml = path.join(config.frontendDist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    // A mesma página do painel local, avisada de que está do lado de fora (frontend/src/remoto.js).
    const pagina = fs.readFileSync(indexHtml, 'utf8')
      .replace('<div id="raiz">', '<div id="raiz" data-remoto="1">')
      .replace('/manifest.webmanifest', '/painel.webmanifest')
      .replace(/<title>.*?<\/title>/, '<title>Painel E&amp;A Music</title>');
    app.use(express.static(config.frontendDist, { index: false }));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.set('Cache-Control', 'no-cache').type('html').send(pagina);
    });
  }
  app.use(tratarErro);
  return app;
}
