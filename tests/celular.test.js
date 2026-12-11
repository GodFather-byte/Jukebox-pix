// Pedido pelo celular (CELULAR=1): o aparelho do cliente alcança só as rotas do cliente, cada um com o seu saldo,
// e a máquina (sessão do quiosque, menu do operador, painel) continua atendendo só o próprio computador.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ambiente = (extras) => ({
  ...process.env, DOTENV_CONFIG_PATH: path.join(raiz, 'tests', '.env-inexistente'), DOTENV_CONFIG_QUIET: 'true',
  NODE_ENV: 'test', PLAYER: 'sim', PAYMENT_PROVIDER: 'mock', PUBLIC_URL: '', CELULAR: '', ACESSO_REDE: '',
  WIFI_NOME: '', WIFI_SENHA: '', VALOR_MIN: '', VALOR_MAX: '', ...extras,
});
// No Windows o banco fica preso até o processo sair de vez: tenta apagar de novo por alguns instantes.
const apagar = (pasta) => fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
const novaPasta = () => {
  const pasta = path.join(raiz, 'tests', `.celular-${randomUUID()}`);
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
};

async function portaLivre() {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

function rodar(t, codigo, extras = {}) {
  const dados = novaPasta();
  t.after(() => apagar(dados));
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codigo], {
    cwd: raiz, env: ambiente({ JUKEBOX_DATA_DIR: dados, ...extras }), encoding: 'utf8', timeout: 20_000,
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
}

// Sobe o servidor de verdade. `acervo: true` popula o banco com o acervo de teste antes.
async function servidor(t, extras = {}, { acervo = false } = {}) {
  const porta = await portaLivre();
  const dados = novaPasta();
  if (acervo) {
    const seed = spawnSync(process.execPath, ['backend/seed.js'], { cwd: raiz, env: ambiente({ JUKEBOX_DATA_DIR: dados }), encoding: 'utf8', timeout: 30_000 });
    assert.equal(seed.status, 0, seed.stderr);
  }
  const filho = spawn(process.execPath, ['backend/server.js'], {
    cwd: raiz, env: ambiente({ JUKEBOX_DATA_DIR: dados, HOST: '127.0.0.1', PORT: String(porta), ...extras }), stdio: 'ignore',
  });
  const saiu = once(filho, 'exit');
  t.after(async () => {
    if (filho.exitCode === null && filho.signalCode === null) filho.kill('SIGKILL');
    await saiu;
    apagar(dados);
  });
  const base = `http://127.0.0.1:${porta}`;
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(2000) })).ok) break; } catch { /* subindo */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  // `ip` simula o aparelho de fora: o túnel conecta pelo 127.0.0.1 e traz o endereço do cliente no cabeçalho.
  const chamar = (ip) => async (rota, corpo, metodo) => {
    const r = await fetch(`${base}${rota.startsWith('/api') || rota.startsWith('/API') ? '' : '/api'}${rota}`, {
      method: metodo ?? (corpo === undefined ? 'GET' : 'POST'),
      headers: { ...(corpo !== undefined && { 'Content-Type': 'application/json' }), ...(ip && { 'X-Forwarded-For': ip }) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(10_000),
    });
    return { status: r.status, dados: await r.json().catch(() => null) };
  };
  return { base, maquina: chamar(null), celular: chamar('203.0.113.9'), outroCelular: chamar('203.0.113.77'), deOutroIp: chamar };
}

test('de fábrica o celular não entra: nem página, nem acervo, nem sessão', { timeout: 30_000 }, async (t) => {
  const { base, maquina, celular } = await servidor(t);
  const info = (await maquina('/info')).dados;
  assert.equal(info.maquina, true);
  assert.deepEqual(info.celular, { ativo: false });
  for (const rota of ['/info', '/categorias', '/fila', '/config']) assert.equal((await celular(rota)).status, 403, rota);
  assert.equal((await celular('/sessoes', {})).status, 403);
  const pagina = await fetch(`${base}/celular`, { headers: { 'X-Forwarded-For': '203.0.113.9' }, signal: AbortSignal.timeout(10_000) });
  assert.equal(pagina.status, 403);
});

test('com o celular ligado, de fora passam as rotas do cliente e só elas', { timeout: 30_000 }, async (t) => {
  const { base, maquina, celular } = await servidor(t, { CELULAR: '1', WIFI_NOME: 'Adega; do Zé', WIFI_SENHA: 'senha:123' });

  // O telão (local) recebe o endereço, o QR do app e o QR do WiFi; o celular não recebe a senha do WiFi.
  const local = (await maquina('/info')).dados;
  assert.equal(local.maquina, true);
  assert.equal(local.celular.ativo, true);
  assert.match(local.celular.url, /^http:\/\/[^/]+:\d+\/celular$/);
  assert.ok(local.celular.qr.startsWith('data:image/png;base64,'));
  assert.equal(local.celular.wifi.nome, 'Adega; do Zé');
  assert.ok(local.celular.wifi.qr.startsWith('data:image/png;base64,'));
  const deFora = (await celular('/info')).dados;
  assert.equal(deFora.maquina, false);
  assert.equal(deFora.celular.ativo, true);
  assert.equal(deFora.celular.wifi, null);

  // O que o app do cliente usa.
  for (const rota of ['/config', '/categorias', '/cds', '/cds/lancamentos', '/musicas/top-tocadas', '/musicas/buscar?q=ab', '/fila', '/recados/atual']) {
    assert.equal((await celular(rota)).status, 200, rota);
  }
  const sessao = (await celular('/sessoes', {})).dados;
  assert.equal((await celular(`/sessoes/${sessao.id}`)).dados.saldo, 0);
  assert.equal((await celular(`/fila/${sessao.id}`)).status, 200);
  assert.equal((await celular(`/sessoes/${sessao.id}/pedidos`)).status, 200);

  // O que é da máquina, do telão e do dono continua só neste computador (inclusive com maiúsculas e barra no fim).
  const quiosque = (await maquina('/quiosque')).dados;
  assert.ok(quiosque.sessao.id);
  for (const [rota, corpo, metodo] of [
    ['/quiosque'], ['/quiosque/'], ['/API/quiosque'], ['/API/QUIOSQUE/relogio'], ['/quiosque/relogio'],
    ['/quiosque/relogio/fechar', {}], ['/quiosque/nota-teste', { valor: 50 }], ['/quiosque/pulso', {}],
    ['/admin/login', { senha: 'admin' }], ['/admin/stats'], ['/cartazes'], ['/cartazes/x/exibido', {}],
    ['/sessoes', undefined, 'DELETE'], ['/fila/adicionar', undefined, 'DELETE'], ['/rota-que-nao-existe'],
  ]) {
    const r = await celular(rota, corpo, metodo);
    assert.equal(r.status, 403, `${metodo ?? (corpo ? 'POST' : 'GET')} ${rota}`);
  }
  assert.equal((await maquina(`/sessoes/${quiosque.sessao.id}`)).dados.saldo, 0, 'ninguém de fora pôs nota de teste na máquina');
  const cartaz = await fetch(`${base}/cartazes/x.png`, { headers: { 'X-Forwarded-For': '203.0.113.9' }, signal: AbortSignal.timeout(10_000) });
  assert.equal(cartaz.status, 403);
  // A página do app abre (sem o frontend compilado o servidor responde 404, nunca 403).
  const pagina = await fetch(`${base}/celular`, { headers: { 'X-Forwarded-For': '203.0.113.9' }, signal: AbortSignal.timeout(10_000) });
  assert.notEqual(pagina.status, 403);
});

test('cada celular paga no Pix e tem o seu saldo; cartão e saldo da máquina ficam na máquina', { timeout: 30_000 }, async (t) => {
  const { maquina, celular, outroCelular } = await servidor(t, { CELULAR: '1', VALOR_MIN: '1', VALOR_MAX: '50' });
  assert.deepEqual((await celular('/info')).dados.valores, [1, 2, 5, 10, 20, 50]);

  const ana = (await celular('/sessoes', {})).dados.id;
  const bia = (await outroCelular('/sessoes', {})).dados.id;
  const maquinaId = (await maquina('/quiosque')).dados.sessao.id;

  // Pelo celular: só Pix, e sempre na sessão do aparelho.
  assert.equal((await celular('/pagamento/iniciar', { valor: 10, session_id: ana, metodo: 'cartao' })).dados.codigo, 'SO_PIX');
  assert.equal((await celular('/pagamento/iniciar', { valor: 10 })).dados.codigo, 'SEM_SESSAO');
  assert.equal((await celular('/pagamento/iniciar', { valor: 0, session_id: ana })).status, 400);
  const pix = (await celular('/pagamento/iniciar', { valor: 1, session_id: ana })).dados;
  assert.equal(pix.metodo, 'pix');
  assert.ok(pix.qr_code.length > 10, 'o copia e cola vem para o celular');
  assert.equal((await celular(`/pagamento/${pix.id}`)).dados.status, 'pendente');
  await celular(`/pagamento/mock/confirmar/${pix.id}`, {});
  assert.equal((await celular(`/sessoes/${ana}`)).dados.saldo, 1);
  assert.equal((await outroCelular(`/sessoes/${bia}`)).dados.saldo, 0, 'o saldo de um celular não aparece no outro');
  assert.equal((await maquina(`/sessoes/${maquinaId}`)).dados.saldo, 0, 'nem na máquina');

  // Cancelar pelo celular cancela de verdade.
  const desistiu = (await outroCelular('/pagamento/iniciar', { valor: 5, session_id: bia })).dados;
  assert.equal((await outroCelular(`/pagamento/${desistiu.id}/cancelar`, {})).dados.status, 'falho');

  // Na máquina o cartão continua valendo.
  assert.equal((await maquina('/pagamento/iniciar', { valor: 10, session_id: maquinaId, metodo: 'cartao' })).status, 201);
});

test('o pedido do celular entra na fila com apelido, e o da máquina como "Pedido no jukebox"', { timeout: 60_000 }, async (t) => {
  const { maquina, celular, outroCelular } = await servidor(t, { CELULAR: '1', VALOR_MIN: '1' }, { acervo: true });
  const [m1, m2, m3] = (await celular('/musicas/top-tocadas?limite=3')).dados.top.map((m) => m.id);
  assert.ok(m1 && m2 && m3, 'o acervo de teste tem músicas');

  const ana = (await celular('/sessoes', {})).dados.id;
  assert.equal((await celular('/fila/adicionar', { session_id: ana, musica_id: m1 })).dados.codigo, 'SALDO_INSUFICIENTE');
  const pix = (await celular('/pagamento/iniciar', { valor: 2, session_id: ana })).dados;
  await celular(`/pagamento/mock/confirmar/${pix.id}`, {});
  assert.equal((await celular('/fila/adicionar', { session_id: ana, musica_id: m1 })).dados.saldo, 1);
  assert.equal((await celular('/fila/adicionar', { session_id: ana, musica_id: m2 })).dados.saldo, 0);

  const maquinaId = (await maquina('/quiosque')).dados.sessao.id;
  await maquina('/quiosque/nota-teste', { valor: 2 });
  assert.equal((await maquina('/fila/adicionar', { session_id: maquinaId, musica_id: m3 })).status, 201);

  // A fila vista pela Ana: as dela marcadas como "minha"; o apelido não entrega o id da sessão (a senha do saldo).
  const fila = (await celular(`/fila/${ana}`)).dados;
  const todos = [fila.agora_tocando, ...fila.fila].filter(Boolean);
  assert.equal(todos.length, 3);
  const daAna = todos.filter((i) => i.minha);
  assert.equal(daAna.length, 2);
  assert.match(daAna[0].quem, /^Convidado [0-9A-F]{4}$/);
  assert.equal(daAna[0].quem, daAna[1].quem, 'o mesmo celular tem sempre o mesmo apelido');
  assert.ok(!JSON.stringify(fila).includes(ana), 'o id da sessão não sai na fila');
  assert.equal(todos.find((i) => !i.minha).quem, 'Pedido no jukebox');
  // Outro celular vê a mesma fila, sem nada marcado como dele.
  const bia = (await outroCelular('/sessoes', {})).dados.id;
  const vistaPelaBia = (await outroCelular(`/fila/${bia}`)).dados;
  assert.equal([vistaPelaBia.agora_tocando, ...vistaPelaBia.fila].filter((i) => i?.minha).length, 0);
});

test('a música escolhida vai junto com o Pix: confirmou, entrou na fila sem o celular pedir de novo', { timeout: 60_000 }, async (t) => {
  const { maquina, celular, outroCelular } = await servidor(t, { CELULAR: '1', VALOR_MIN: '1', FILA_MAX: '2' }, { acervo: true });
  const [m1, m2, m3] = (await celular('/musicas/top-tocadas?limite=3')).dados.top;
  const ana = (await celular('/sessoes', {})).dados.id;
  const dasPessoas = async (chamar, sessao) => {
    const fila = (await chamar(`/fila/${sessao}`)).dados;
    return [fila.agora_tocando, ...fila.fila].filter(Boolean);
  };

  // Música que não existe: recusa antes de gerar qualquer cobrança.
  assert.equal((await celular('/pagamento/iniciar', { valor: 1, session_id: ana, musica_id: 'nao-existe' })).status, 404);
  assert.equal((await celular('/pagamento/iniciar', { valor: 1, session_id: ana, musica_id: 42 })).status, 404);

  // O Pix leva a música. Enquanto não é pago, nada entra na fila.
  const pix = (await celular('/pagamento/iniciar', { valor: 5, session_id: ana, musica_id: m1.id })).dados;
  assert.deepEqual(pix.pedido, { musica_id: m1.id, titulo: m1.titulo, prioridade: false, status: 'esperando', motivo: null });
  assert.equal((await dasPessoas(celular, ana)).length, 0);

  // Pagou: o servidor pede a música sozinho (o celular está no app do banco) e o troco fica no saldo.
  await celular(`/pagamento/mock/confirmar/${pix.id}`, {});
  let fila = await dasPessoas(celular, ana);
  assert.deepEqual(fila.map((i) => [i.musica.id, i.minha]), [[m1.id, true]]);
  assert.equal((await celular(`/sessoes/${ana}`)).dados.saldo, 4);
  assert.equal((await celular(`/pagamento/${pix.id}`)).dados.pedido.status, 'na_fila');

  // Aviso repetido do provedor não credita nem pede de novo.
  await celular(`/pagamento/mock/confirmar/${pix.id}`, {});
  assert.equal((await dasPessoas(celular, ana)).length, 1);
  assert.equal((await celular(`/sessoes/${ana}`)).dados.saldo, 4);

  // Outro celular paga a dele: a fila (de 2, neste teste) enche.
  const bia = (await outroCelular('/sessoes', {})).dados.id;
  const pixDaBia = (await outroCelular('/pagamento/iniciar', { valor: 1, session_id: bia, musica_id: m2.id })).dados;
  await outroCelular(`/pagamento/mock/confirmar/${pixDaBia.id}`, {});
  assert.equal((await dasPessoas(celular, ana)).length, 2);

  // Fila cheia na hora em que o Pix confirma: a música não entra, o crédito fica e o motivo vai para o cliente.
  const semVaga = (await celular('/pagamento/iniciar', { valor: 1, session_id: ana, musica_id: m3.id })).dados;
  await celular(`/pagamento/mock/confirmar/${semVaga.id}`, {});
  const resultado = (await celular(`/pagamento/${semVaga.id}`)).dados;
  assert.equal(resultado.status, 'confirmado');
  assert.equal(resultado.pedido.status, 'falhou');
  assert.match(resultado.pedido.motivo, /fila está cheia/i);
  assert.equal((await celular(`/sessoes/${ana}`)).dados.saldo, 5, 'o crédito pago continua no saldo');
  assert.equal((await dasPessoas(celular, ana)).length, 2);

  // Sem música junto (a máquina, ou quem só quer pôr crédito) nada muda.
  const maquinaId = (await maquina('/quiosque')).dados.sessao.id;
  const daMaquina = (await maquina('/pagamento/iniciar', { valor: 10, session_id: maquinaId })).dados;
  assert.equal(daMaquina.pedido, null);
  await maquina(`/pagamento/mock/confirmar/${daMaquina.id}`, {});
  assert.equal((await maquina(`/sessoes/${maquinaId}`)).dados.saldo, 10);
  assert.equal((await dasPessoas(celular, ana)).length, 2);
});

test('limites de quem vem de fora: sessões por aparelho, telão só neste computador', { timeout: 60_000 }, async (t) => {
  const { base, maquina, celular, outroCelular } = await servidor(t, { CELULAR: '1' });
  // 30 sessões por aparelho a cada 10 minutos; a 31ª espera. Outro aparelho e a própria máquina não são afetados.
  for (let i = 0; i < 30; i++) assert.equal((await celular('/sessoes', {})).status, 201, `sessão ${i + 1}`);
  const recusa = await celular('/sessoes', {});
  assert.equal(recusa.status, 429);
  assert.equal(recusa.dados.codigo, 'LIMITE_SESSOES');
  assert.equal((await outroCelular('/sessoes', {})).status, 201);
  assert.equal((await maquina('/sessoes', {})).status, 201);

  // Celular que se diz telão não vale como telão ligado (o recado pago só é aceito com um telão de verdade).
  const abrir = async (cabecalhos) => {
    const controle = new AbortController();
    const r = await fetch(`${base}/api/eventos?tela=1`, { headers: cabecalhos, signal: controle.signal });
    assert.equal(r.status, 200);
    return controle;
  };
  const telaOnline = async () => {
    await new Promise((r) => setTimeout(r, 700)); // o servidor junta o liga/desliga das telas por meio segundo
    return (await maquina('/config')).dados.recados.telao_online;
  };
  const falso = await abrir({ 'X-Forwarded-For': '203.0.113.9' });
  assert.equal(await telaOnline(), false);
  const telao = await abrir({});
  assert.equal(await telaOnline(), true);
  falso.abort();
  telao.abort();
});

test('ACESSO_REDE=1 continua abrindo tudo, como sempre abriu', { timeout: 30_000 }, async (t) => {
  const { celular } = await servidor(t, { ACESSO_REDE: '1' });
  const quiosque = await celular('/quiosque');
  assert.equal(quiosque.status, 200);
  // E o endereço puro continua abrindo a tela da máquina no aparelho de fora (um tablet na parede, por exemplo).
  assert.equal((await celular('/info')).dados.maquina, true);
  // Com a rede inteira aberta, a tela da máquina pode estar em outro aparelho: o cartão continua valendo de fora.
  assert.equal((await celular('/pagamento/iniciar', { valor: 10, session_id: quiosque.dados.sessao.id, metodo: 'cartao' })).status, 201);
});

test('limite de 30 minutos é por saldo: o celular de um não trava o do outro nem a máquina', { timeout: 30_000 }, (t) => {
  const r = rodar(t, `
    const { db } = await import('./backend/database.js');
    const cfg = await import('./backend/services/configuracoes.js');
    const { iniciar } = await import('./backend/services/pagamentos.js');
    const { criarSessao } = await import('./backend/services/sessoes.js');
    const { sessaoDoQuiosque } = await import('./backend/services/quiosque.js');
    cfg.salvarRegras({ limite_30min: 20 });
    const ana = criarSessao().id;
    const bia = criarSessao().id;
    const pagar = async (sessionId, valor, doCelular = true) => {
      const p = await iniciar({ valor, sessionId, doCelular });
      db.prepare("UPDATE pagamentos SET status = 'confirmado', confirmado_em = ? WHERE id = ?").run(new Date().toISOString(), p.id);
    };
    await pagar(ana, 20);
    let daAna = null;
    try { await iniciar({ valor: 1, sessionId: ana, doCelular: true }); } catch (e) { daAna = [e.codigo, e.message]; }
    await pagar(bia, 10);
    await pagar(sessaoDoQuiosque().id, 20, false);
    let daMaquina = null;
    try { await iniciar({ valor: 1, sessionId: sessaoDoQuiosque().id }); } catch (e) { daMaquina = e.message; }
    console.log(JSON.stringify({ daAna, daMaquina }));
    db.close();
  `, { VALOR_MIN: '1' });
  assert.equal(r.daAna[0], 'LIMITE_PERIODO');
  assert.match(r.daAna[1], /por aparelho/);
  assert.match(r.daMaquina, /nesta máquina/);
});

test('fila de Pix de celular tem teto: com 40 esperando, o próximo aguarda', { timeout: 30_000 }, (t) => {
  const r = rodar(t, `
    const { db } = await import('./backend/database.js');
    const { iniciar } = await import('./backend/services/pagamentos.js');
    const { criarSessao } = await import('./backend/services/sessoes.js');
    for (let i = 0; i < 40; i++) await iniciar({ valor: 1, sessionId: criarSessao().id, doCelular: true });
    let erro = null;
    try { await iniciar({ valor: 1, sessionId: criarSessao().id, doCelular: true }); } catch (e) { erro = e.codigo; }
    // Na máquina o teto não vale: quem está na frente dela sempre consegue pagar.
    const naMaquina = Boolean(await iniciar({ valor: 1, sessionId: criarSessao().id }));
    console.log(JSON.stringify({ erro, naMaquina }));
    db.close();
  `, { VALOR_MIN: '1' });
  assert.deepEqual(r, { erro: 'PIX_CHEIO', naMaquina: true });
});

test('sessões vazias de celular somem depois de um dia; as com saldo, pagamento ou pedido ficam', { timeout: 30_000 }, (t) => {
  const r = rodar(t, `
    const { db, agora } = await import('./backend/database.js');
    const { criarSessao, creditar, limparSessoesVazias, obterSessao, rotulo } = await import('./backend/services/sessoes.js');
    const { sessaoDoQuiosque } = await import('./backend/services/quiosque.js');
    const { iniciar } = await import('./backend/services/pagamentos.js');
    const ontem = new Date(Date.now() - 25 * 60 * 60_000).toISOString();
    const envelhecer = (id) => db.prepare('UPDATE sessoes SET criado_em = ? WHERE id = ?').run(ontem, id);
    const quiosque = sessaoDoQuiosque().id;
    const vazia = criarSessao().id;
    const nova = criarSessao().id;
    const comSaldo = criarSessao().id;
    creditar(comSaldo, 0, 2);
    const comPagamento = criarSessao().id;
    await iniciar({ valor: 1, sessionId: comPagamento, doCelular: true });
    const comRecado = criarSessao().id;
    db.prepare("INSERT INTO recados (id, session_id, texto, creditos, status, criado_em) VALUES ('r1', ?, 'oi', 1, 'pendente', ?)").run(comRecado, agora());
    for (const id of [quiosque, vazia, comSaldo, comPagamento, comRecado]) envelhecer(id);
    limparSessoesVazias();
    const existe = (id) => Boolean(obterSessao(id));
    console.log(JSON.stringify({
      quiosque: existe(quiosque), vazia: existe(vazia), nova: existe(nova), comSaldo: existe(comSaldo),
      comPagamento: existe(comPagamento), comRecado: existe(comRecado),
      internas: db.prepare("SELECT COUNT(*) AS n FROM sessoes WHERE id IN ('sistema', 'casa')").get().n,
      rotulos: [rotulo(quiosque), rotulo('sistema'), rotulo('casa'), rotulo(nova)],
    }));
    db.close();
  `, { VALOR_MIN: '1' });
  assert.deepEqual({ ...r, rotulos: undefined }, {
    quiosque: true, vazia: false, nova: true, comSaldo: true, comPagamento: true, comRecado: true, internas: 2, rotulos: undefined,
  });
  assert.deepEqual(r.rotulos.slice(0, 3), ['Pedido no jukebox', 'Playlist automática', 'Pedido da casa']);
  assert.match(r.rotulos[3], /^Convidado [0-9A-F]{4}$/);
});

test('configuração: valores miúdos com mínimo baixo, QR do WiFi escapado e o endereço do celular', { timeout: 30_000 }, (t) => {
  const ler = (env) => rodar(t, `
    const { config } = await import('./backend/config.js');
    const { precisaDoWifi, textoWifi, urlDoCelular } = await import('./backend/rede.js');
    console.log(JSON.stringify({ celular: config.celular, valores: config.valoresPix, url: urlDoCelular(), wifi: textoWifi(config.wifi), precisaDoWifi: precisaDoWifi() }));
  `, env);
  const padrao = ler({});
  assert.equal(padrao.celular, false);
  assert.deepEqual(padrao.valores, [10, 20, 30, 50], 'a máquina de bar continua com os valores de sempre');
  assert.equal(padrao.wifi, null);
  const adega = ler({ CELULAR: '1', VALOR_MIN: '2', VALOR_MAX: '20', WIFI_NOME: 'Adega; do:Zé', WIFI_SENHA: 'a,b"c', PUBLIC_URL: 'https://musica.exemplo.com.br/' });
  assert.equal(adega.celular, true);
  assert.deepEqual(adega.valores, [2, 5, 10, 20]);
  assert.equal(adega.url, 'https://musica.exemplo.com.br/celular');
  assert.equal(adega.wifi, 'WIFI:T:WPA;S:Adega\\; do\\:Zé;P:a\\,b\\"c;;');
  assert.equal(ler({ WIFI_NOME: 'Aberta' }).wifi, 'WIFI:T:nopass;S:Aberta;;');
  // Com endereço na internet o cliente nem precisa do WiFi; com o IP da rede escrito à mão (ou sem nada), precisa.
  assert.equal(adega.precisaDoWifi, false);
  assert.equal(padrao.precisaDoWifi, true);
  const ipNaMao = ler({ CELULAR: '1', PUBLIC_URL: 'http://192.168.0.10:3000' });
  assert.deepEqual([ipNaMao.url, ipNaMao.precisaDoWifi], ['http://192.168.0.10:3000/celular', true]);
});

test('endereço da rede da casa: IP privado e nome .local; o resto é internet', async () => {
  const { ehEnderecoDaRede } = await import('../backend/rede.js');
  for (const url of ['http://192.168.0.10:3000', 'http://10.0.0.5', 'http://172.16.4.2:3000', 'http://172.31.255.1', 'http://169.254.1.1', 'http://jukebox.local:3000']) {
    assert.equal(ehEnderecoDaRede(url), true, url);
  }
  for (const url of ['https://musica.exemplo.com.br', 'http://172.32.0.1', 'http://8.8.8.8', 'http://192.169.0.1', 'http://localhost:3000', 'nada', '']) {
    assert.equal(ehEnderecoDaRede(url), false, url);
  }
});

test('limite por aparelho: conta por chave e a janela renova', async () => {
  const { criarLimite } = await import('../backend/middleware/limite.js');
  const pode = criarLimite({ janelaMs: 80, maximo: 2 });
  assert.deepEqual([pode('a'), pode('a'), pode('a'), pode('b')], [true, true, false, true]);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(pode('a'), true, 'passou a janela: pode de novo');
});

test('origem do pedido: no WiFi vale o endereço da conexão; pelo túnel deste computador, o que o túnel informa', async () => {
  const { ehLocal, ehRotaDoCliente, origemDe } = await import('../backend/middleware/acesso.js');
  const req = (remoteAddress, headers = {}) => ({ socket: { remoteAddress }, headers });
  assert.equal(ehLocal(req('127.0.0.1')), true);
  assert.equal(ehLocal(req('::ffff:127.0.0.1')), true);
  assert.equal(ehLocal(req('192.168.0.31')), false);
  assert.equal(ehLocal(req('127.0.0.1', { 'x-forwarded-for': '1.2.3.4' })), false, 'túnel não é a tela da máquina');
  // Celular no WiFi inventando cabeçalho não muda de identidade.
  assert.equal(origemDe(req('192.168.0.31', { 'x-forwarded-for': '9.9.9.9', 'cf-connecting-ip': '8.8.8.8' })), '192.168.0.31');
  assert.equal(origemDe(req('127.0.0.1', { 'cf-connecting-ip': '8.8.8.8', 'x-forwarded-for': '9.9.9.9' })), '8.8.8.8');
  // Sem o cabeçalho do Cloudflare vale o último salto, que é o que o proxy deste computador escreveu.
  assert.equal(origemDe(req('127.0.0.1', { 'x-forwarded-for': '6.6.6.6, 7.7.7.7' })), '7.7.7.7');
  assert.equal(ehRotaDoCliente('GET', '/api/cds/abc/musicas'), true);
  assert.equal(ehRotaDoCliente('GET', '/api/cds/abc/musicas/extra'), false);
  assert.equal(ehRotaDoCliente('POST', '/api/categorias'), false);
  assert.equal(ehRotaDoCliente('GET', '/api/admin/stats'), false);
  assert.equal(ehRotaDoCliente('GET', '/api/quiosque'), false);
});
