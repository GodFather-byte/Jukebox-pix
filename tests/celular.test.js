import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Celular do cliente (porta separada), TV, propagandas e túnel.
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SENHA = 'senha-de-teste-123';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
// No Windows o banco fica preso até o servidor sair: quem sobe um servidor apaga a pasta só depois de pará-lo.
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

async function subir(t, extras = {}) {
  const [porta, portaCelular] = [await portaLivre(), await portaLivre()];
  const dados = novaPasta();
  const env = {
    ...process.env, DOTENV_CONFIG_PATH: path.join(raiz, 'tests', '.env-inexistente'), DOTENV_CONFIG_QUIET: 'true', NODE_ENV: 'test',
    PLAYER: 'sim', PAYMENT_PROVIDER: 'mock', PUBLIC_URL: '', ADMIN_PASSWORD: SENHA, JUKEBOX_DATA_DIR: dados, HOST: '127.0.0.1',
    PORT: String(porta), CELULAR_PORTA: String(portaCelular), CELULAR_ACESSO: 'local', ...extras.env,
  };
  assert.equal(spawnSync(process.execPath, ['backend/seed.js'], { cwd: raiz, env }).status, 0);
  const filho = spawn(process.execPath, ['backend/server.js'], { cwd: raiz, env, stdio: 'ignore' });
  const saiu = once(filho, 'exit');
  const parar = async (sinal = 'SIGKILL') => { if (filho.exitCode === null && filho.signalCode === null) filho.kill(sinal); await saiu; };
  t.after(async () => { await parar(); apagar(dados); });
  const pedir = (base) => async (rota, { corpo, metodo = corpo ? 'POST' : 'GET', sessao, token, cabecalhos } = {}) => {
    const r = await fetch(`${base}${rota}`, {
      method: metodo, signal: AbortSignal.timeout(10_000), body: corpo && JSON.stringify(corpo),
      headers: { ...(corpo && { 'Content-Type': 'application/json' }), ...(sessao && { 'X-Sessao': sessao }), ...(token && { Authorization: `Bearer ${token}` }), ...cabecalhos },
    });
    return { status: r.status, dados: await r.json().catch(() => null) };
  };
  const casa = pedir(`http://127.0.0.1:${porta}`);
  const cel = pedir(`http://127.0.0.1:${portaCelular}`);
  for (let i = 0; i < 150; i++) {
    try { if ((await casa('/healthz')).status === 200 && (!celularLigado(env) || (await cel('/healthz')).status === 200)) break; } catch { /* subindo */ }
    await esperar(100);
  }
  const novoCliente = async () => {
    const { sessao } = (await cel('/api/cliente/sessao', { metodo: 'POST' })).dados;
    return (rota, opcoes = {}) => cel(`/api/cliente${rota}`, { sessao, ...opcoes });
  };
  const entrar = async () => (await casa('/api/admin/login', { corpo: { senha: SENHA } })).dados.token;
  return { casa, cel, novoCliente, entrar, parar, porta, portaCelular, dados };
}
const celularLigado = (env) => env.CELULAR_ACESSO !== 'desligado';
const pagar = async (cliente, valor) => {
  const { dados: pix } = await cliente('/pix', { corpo: { valor } });
  assert.equal((await cliente(`/pix/${pix.id}/simular`, { metodo: 'POST' })).status, 200);
  return pix;
};

test('a porta do celular só tem as funções do cliente: painel, caixa e máquina não existem nela', { timeout: 40_000 }, async (t) => {
  const { casa, cel, novoCliente } = await subir(t);
  for (const rota of ['/api/admin/login', '/api/admin/saude', '/api/quiosque', '/api/quiosque/pulso', '/api/eventos', '/api/pagamento/iniciar', '/api/fila', '/api/telao', '/api/sessoes', '/api/config']) {
    assert.equal((await cel(rota)).status, 404, rota);
    assert.equal((await cel(rota, { corpo: {} })).status, 404, `POST ${rota}`);
  }
  // Sem sessão de celular nada funciona, e a sessão da máquina (que tem o dinheiro das notas) não serve aqui.
  assert.equal((await cel('/api/cliente/estado')).status, 401);
  const maquina = (await casa('/api/quiosque')).dados.sessao.id;
  assert.equal((await cel('/api/cliente/estado', { sessao: maquina })).status, 401);
  // A porta principal continua recusando quem vem por túnel.
  assert.equal((await casa('/api/cliente/sessao', { metodo: 'POST', cabecalhos: { 'CF-Connecting-IP': '1.2.3.4' } })).status, 403);
  assert.equal((await (await novoCliente())('/estado')).status, 200);
});

test('cada cliente paga, pede e tem saldo próprio; ninguém mexe no Pix do outro', { timeout: 40_000 }, async (t) => {
  const { casa, novoCliente } = await subir(t);
  const [ana, beto] = [await novoCliente(), await novoCliente()];
  assert.equal((await ana('/pix', { corpo: { valor: 4 } })).status, 400, 'mínimo de R$ 5');
  const pix = (await ana('/pix', { corpo: { valor: 5 } })).dados;
  assert.ok(pix.qr_code && pix.qr_imagem);
  assert.equal(pix.session_id, undefined, 'a sessão vale como senha: não volta na resposta');
  for (const [rota, metodo] of [['', 'GET'], ['/cancelar', 'POST'], ['/simular', 'POST']]) {
    assert.equal((await beto(`/pix/${pix.id}${rota}`, { metodo })).status, 404);
  }
  const musicas = (await ana('/inicio')).dados.top;
  assert.equal((await ana('/pedir', { corpo: { musica_id: musicas[0].id } })).status, 402, 'sem pagar não toca');
  await ana(`/pix/${pix.id}/simular`, { metodo: 'POST' });
  assert.equal((await ana('/estado')).dados.saldo, 5);
  assert.equal((await beto('/estado')).dados.saldo, 0);

  assert.equal((await ana('/apelido', { metodo: 'PUT', corpo: { apelido: 'Ana' } })).dados.apelido, 'Ana');
  for (const ruim of ['p0rra', 'zap 11999998888', 'site.com', '<b>oi</b>', 'x'.repeat(21)]) {
    assert.ok((await ana('/apelido', { metodo: 'PUT', corpo: { apelido: ruim } })).status >= 400, ruim);
  }
  for (const m of musicas.slice(0, 2)) assert.equal((await ana('/pedir', { corpo: { musica_id: m.id, dedicada_a: 'Beto' } })).status, 201);
  assert.equal((await ana('/pedir', { corpo: { musica_id: musicas[2].id, prioridade: true } })).dados.saldo, 0, 'furar fila: 1 + 2');
  await esperar(500);
  const fila = (await casa('/api/fila')).dados;
  assert.deepEqual([fila.agora_tocando.quem, fila.agora_tocando.dedicada_a], ['Ana', 'Beto']);
  assert.deepEqual(fila.fila.map((f) => f.musica.id), [musicas[2].id, musicas[1].id], 'quem furou vem antes');
  assert.equal(JSON.stringify(fila).includes('session'), false);
  assert.equal((await beto('/estado')).dados.fila[0].minha, false);
});

test('a música escolhida entra na fila sozinha quando o Pix confirma, uma vez só', { timeout: 40_000 }, async (t) => {
  const { casa, novoCliente, entrar } = await subir(t);
  const [ana, beto] = [await novoCliente(), await novoCliente()];
  const [m1, m2, m3] = (await ana('/inicio')).dados.top;
  const pix = (corpo) => ({ corpo: { valor: 5, ...corpo } });

  const pagando = (await ana('/pix', pix({ musica_id: m1.id, prioridade: true, dedicada_a: 'Bia' }))).dados;
  assert.deepEqual([pagando.pedido.status, pagando.pedido.titulo], ['esperando', m1.titulo]);
  assert.equal((await casa('/api/fila')).dados.agora_tocando, null, 'sem pagar não entra');

  // O cliente não volta à página: quem confirma é o provedor (aqui, o simulador, duas vezes).
  await ana(`/pix/${pagando.id}/simular`, { metodo: 'POST' });
  await ana(`/pix/${pagando.id}/simular`, { metodo: 'POST' });
  await esperar(300);
  const depois = (await ana('/estado')).dados;
  assert.deepEqual([depois.agora_tocando.musica.id, depois.agora_tocando.dedicada_a, depois.total_aguardando], [m1.id, 'Bia', 0]);
  assert.equal(depois.saldo, 2, 'pagou 5, gastou 1 + 2 de furar a fila, uma vez só');
  assert.equal((await ana(`/pix/${pagando.id}`)).dados.pedido.status, 'na_fila');

  // O que já se sabe que não pode entrar nem gera cobrança.
  assert.equal((await beto('/pix', pix({ musica_id: m1.id }))).status, 409, 'repetida');
  assert.equal((await beto('/pix', pix({ musica_id: 'nao-existe' }))).status, 404);
  assert.ok((await beto('/pix', pix({ musica_id: m2.id, dedicada_a: 'site.com' }))).status >= 400);

  // Dois clientes pagam pela mesma música: o segundo não toca repetido nem perde o dinheiro.
  const [pa, pb] = [(await ana('/pix', pix({ musica_id: m2.id }))).dados, (await beto('/pix', pix({ musica_id: m2.id }))).dados];
  await ana(`/pix/${pa.id}/simular`, { metodo: 'POST' });
  await beto(`/pix/${pb.id}/simular`, { metodo: 'POST' });
  const falhou = (await beto(`/pix/${pb.id}`)).dados;
  assert.deepEqual([falhou.status, falhou.pedido.status], ['confirmado', 'falhou']);
  assert.match(falhou.pedido.motivo, /já está na fila/);
  assert.equal((await beto('/estado')).dados.saldo, 5, 'o crédito fica guardado');
  assert.equal((await beto('/pedir', { corpo: { musica_id: m3.id } })).status, 201);
  const painel = (await casa('/api/admin/stats', { token: await entrar() })).dados;
  assert.deepEqual([painel.hoje_pagamentos, painel.periodos.hoje.arrecadado, painel.ontem.arrecadado], [3, 15, 0], 'o painel conta cada Pix uma vez');
});

test('pesquisa enquanto digita: uma letra já acha, e erro de digitação é perdoado', { timeout: 40_000 }, async (t) => {
  const { casa, novoCliente, entrar } = await subir(t);
  const ana = await novoCliente();
  const buscar = async (q) => (await ana(`/buscar?q=${encodeURIComponent(q)}`)).dados;
  assert.deepEqual((await buscar('  ')).resultados, []);
  const umaLetra = (await buscar('n')).resultados;
  assert.ok(umaLetra.length > 0 && umaLetra.every((m) => / n/i.test(` ${m.titulo} ${m.artista}`)));

  const neon = await buscar('mc neo');
  assert.equal(neon.artistas[0].nome, 'MC Neon');
  assert.ok(neon.resultados.every((m) => m.artista === 'MC Neon'));
  assert.equal(neon.corrigido, null);
  assert.equal((await buscar('SERTAN')).generos[0].nome, 'Sertanejo');
  assert.ok((await buscar('coracao')).resultados.some((m) => m.titulo.includes('Coração')), 'sem acento');

  const errado = await buscar('madurgada'); // letras trocadas
  assert.equal(errado.corrigido, 'madrugada');
  assert.ok(errado.resultados[0].titulo.includes('Madrugada'));
  assert.deepEqual((await buscar('xyzxyzxyz')).resultados, []);

  // Música escondida no painel some na hora, mesmo com o índice ainda na memória.
  const alvo = neon.resultados[0];
  assert.equal((await casa(`/api/admin/musicas/${alvo.id}/oculta`, { metodo: 'PUT', token: await entrar(), corpo: { oculta: true } })).status, 200);
  assert.equal((await buscar('mc neo')).resultados.some((m) => m.id === alvo.id), false);
  assert.deepEqual((await ana(`/curtidas?ids=${alvo.id},${neon.resultados[1].id}`)).dados.musicas.map((m) => m.id), [neon.resultados[1].id]);
});

test('limite de R$/30 min vale por celular, sem travar os outros clientes', { timeout: 40_000 }, async (t) => {
  const { novoCliente } = await subir(t);
  const [ana, beto] = [await novoCliente(), await novoCliente()];
  await pagar(ana, 50);
  await pagar(ana, 50);
  const barrado = await ana('/pix', { corpo: { valor: 5 } });
  assert.ok(barrado.status >= 400 && /30 minutos/.test(barrado.dados.erro));
  assert.equal((await beto('/pix', { corpo: { valor: 5 } })).status, 201);
});

test('propagandas: combo, doses e evento, com preço, horário e "mostrar agora"', { timeout: 40_000 }, async (t) => {
  const { casa, novoCliente, entrar, porta } = await subir(t);
  const token = await entrar();
  const criar = (corpo) => casa('/api/admin/cartazes', { token, corpo });
  assert.equal((await casa('/api/admin/cartazes', { corpo: { titulo: 'x' } })).status, 401);
  for (const ruim of [
    { tipo: 'imagem', titulo: 'Sem imagem' }, { tipo: 'combo', titulo: '' }, { tipo: 'doses', titulo: 'Doses' }, { tipo: 'evento', titulo: 'Sem data' },
    { tipo: 'combo', titulo: 'C', preco: 'barato' }, { tipo: 'combo', titulo: 'C', hora_inicio: '18:00' }, { tipo: 'outro', titulo: 'C' },
  ]) assert.equal((await criar(ruim)).status, 400, JSON.stringify(ruim));

  const combo = (await criar({ tipo: 'combo', titulo: 'Vodka + 4 energéticos', preco: 'R$ 1.089,9', maiores_18: true })).dados;
  await criar({ tipo: 'doses', titulo: 'Doses', itens: JSON.stringify([{ nome: 'Whisky', preco: '15' }, { nome: '', preco: '' }]) });
  await criar({ tipo: 'evento', titulo: 'Já passou', evento_em: '2020-01-01T20:00' });
  await criar({ tipo: 'evento', titulo: 'Pagode', evento_em: '2099-01-01T20:00' });
  const tv = (await casa('/api/cartazes')).dados;
  assert.deepEqual([tv.ativo, tv.intervalo], [true, 300], 'de fábrica: a cada 5 minutos');
  assert.deepEqual(tv.cartazes.map((c) => c.titulo), ['Vodka + 4 energéticos', 'Doses', 'Pagode']);
  assert.equal(tv.cartazes[0].preco, '1089,90');
  assert.deepEqual(tv.cartazes[1].itens, [{ nome: 'Whisky', preco: '15,00' }]);
  assert.equal((await (await novoCliente())('/ofertas')).dados.ofertas.length, 3);

  // Horário que não inclui agora (da próxima hora até a seguinte) tira do ar; o resto do anúncio fica como estava.
  const hora = (mais) => `${String((new Date().getHours() + mais) % 24).padStart(2, '0')}:00`;
  const editar = (corpo) => casa(`/api/admin/cartazes/${combo.id}`, { token, metodo: 'PUT', corpo });
  assert.equal((await editar({ hora_inicio: hora(2), hora_fim: hora(3) })).status, 200);
  assert.equal((await casa('/api/cartazes')).dados.cartazes.length, 2);
  const noPainel = (await casa('/api/admin/cartazes', { token })).dados.cartazes.find((c) => c.id === combo.id);
  assert.deepEqual([noPainel.no_ar, noPainel.preco, noPainel.maiores_18], [false, '1089,90', true]);

  // Uma TV conectada recebe o "mostrar agora" na hora.
  const fio = new AbortController();
  const leitor = (await fetch(`http://127.0.0.1:${porta}/api/eventos?tela=1`, { signal: fio.signal })).body.getReader();
  assert.deepEqual((await casa(`/api/admin/cartazes/${combo.id}/mostrar`, { token, metodo: 'POST' })).dados, { sucesso: true, telas: 1 });
  let recebido = '';
  while (!recebido.includes('event: anuncio')) recebido += new TextDecoder().decode((await leitor.read()).value);
  fio.abort();
  assert.equal((await casa(`/api/admin/cartazes/${combo.id}`, { token, metodo: 'DELETE' })).status, 200);
});

test('TV: QR, ranking de quem tem nome, e os nomes somem quando o dono desliga', { timeout: 40_000 }, async (t) => {
  const { casa, novoCliente, entrar, portaCelular } = await subir(t);
  const ana = await novoCliente();
  await pagar(ana, 5);
  await ana('/apelido', { metodo: 'PUT', corpo: { apelido: 'Ana' } });
  const [m] = (await ana('/inicio')).dados.top;
  await ana('/pedir', { corpo: { musica_id: m.id } });
  await esperar(500);
  const tv = (await casa('/api/telao')).dados;
  assert.equal(tv.acesso.url, `http://localhost:${portaCelular}`);
  assert.match(tv.acesso.qr, /^data:image\/png;base64,/);
  assert.equal(tv.valor_min, 5);
  assert.deepEqual(tv.ranking, [{ nome: 'Ana', musicas: 1 }]);
  const token = await entrar();
  await casa('/api/admin/celular', { token, metodo: 'PUT', corpo: { nomes_na_tv: false } });
  assert.deepEqual((await casa('/api/telao')).dados.ranking, []);
  assert.equal((await casa('/api/fila')).dados.agora_tocando.quem, 'Pedido pelo celular');
});

test('celular desligado: nada de porta extra nem mudança de regras para quem só usa a máquina', { timeout: 40_000 }, async (t) => {
  const { casa, cel } = await subir(t, { env: { CELULAR_ACESSO: 'desligado' } });
  await assert.rejects(cel('/healthz'));
  const tv = (await casa('/api/telao')).dados;
  assert.deepEqual([tv.acesso.ativo, tv.acesso.qr, tv.prioridade.ativa, tv.valor_min], [false, null, false, 10]);
});

// O falso imita a saída do cloudflared. É um script com #!: não roda direto no Windows.
test('túnel: o QR só aparece com conexão, volta depois de cair e o token não vai na linha de comando', { timeout: 60_000, skip: process.platform === 'win32' }, async (t) => {
  const pasta = novaPasta();
  t.after(() => apagar(pasta));
  const falso = path.join(pasta, 'cloudflared');
  const registro = path.join(pasta, 'registro.txt');
  fs.writeFileSync(path.join(pasta, 'package.json'), '{"type":"commonjs"}');
  fs.writeFileSync(falso, `#!${process.execPath}
const fs = require('node:fs');
fs.appendFileSync(${JSON.stringify(registro)}, JSON.stringify({ pid: process.pid, args: process.argv.slice(2), token: process.env.TUNNEL_TOKEN ?? null }) + '\\n');
console.error('INF Requesting new quick Tunnel on trycloudflare.com... https://api.trycloudflare.com');
console.error('INF |  https://musica-de-teste-' + process.pid + '.trycloudflare.com  |');
setTimeout(() => console.error('INF Registered tunnel connection connIndex=0'), 300);
setInterval(() => {}, 1000);
`, { mode: 0o755 });
  const linhas = () => (fs.existsSync(registro) ? fs.readFileSync(registro, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const ate = async (condicao) => { for (let i = 0; i < 120; i++) { if (await condicao()) return; await esperar(100); } assert.fail('demorou demais'); };

  const rapido = await subir(t, { env: { CELULAR_ACESSO: 'rapido', CLOUDFLARED_PATH: falso } });
  const acesso = async () => (await rapido.casa('/api/telao')).dados.acesso;
  await ate(async () => (await acesso()).online);
  const [primeiro] = linhas();
  assert.equal((await acesso()).url, `https://musica-de-teste-${primeiro.pid}.trycloudflare.com`);
  assert.equal(primeiro.args.at(-1), `http://127.0.0.1:${rapido.portaCelular}`, 'o túnel aponta só para a porta do cliente');
  process.kill(primeiro.pid, 'SIGKILL');
  await ate(async () => (await acesso()).qr === null);
  await ate(async () => linhas().length === 2 && (await acesso()).online);
  const segundo = linhas()[1];
  assert.equal((await acesso()).url, `https://musica-de-teste-${segundo.pid}.trycloudflare.com`);
  await rapido.parar('SIGTERM');
  await ate(() => { try { process.kill(segundo.pid, 0); return false; } catch { return true; } });

  fs.rmSync(registro);
  const fixo = await subir(t, { env: { CELULAR_ACESSO: 'fixo', CLOUDFLARED_PATH: falso, CELULAR_URL: 'https://musica.exemplo.com.br/', CLOUDFLARED_TOKEN: 'segredo-do-tunel' } });
  await ate(async () => (await fixo.casa('/api/telao')).dados.acesso.url === 'https://musica.exemplo.com.br');
  assert.equal(linhas()[0].token, 'segredo-do-tunel');
  assert.equal(JSON.stringify(linhas()[0].args).includes('segredo'), false);
  await fixo.parar('SIGTERM');
});
