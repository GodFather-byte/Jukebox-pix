import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Painel do dono pela internet: porta separada, senha + código do autenticador, e o que se resolve de casa.
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SENHA = 'senha-de-teste-123';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function portaLivre() {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

// O que o aplicativo autenticador faz (RFC 6238), escrito à parte para conferir o do servidor.
function codigo(chaveBase32, desvio = 0) {
  const bits = [...chaveBase32].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const chave = Buffer.from(bits.match(/.{8}/g).map((b) => Number.parseInt(b, 2)));
  const passo = Buffer.alloc(8);
  passo.writeUInt32BE(Math.floor(Date.now() / 30_000) + desvio, 4);
  const h = createHmac('sha1', chave).update(passo).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}

async function subir(t, { ligado = true } = {}) {
  const [porta, portaCelular, portaPainel] = [await portaLivre(), await portaLivre(), await portaLivre()];
  const dados = path.join(raiz, 'tests', `.painel-${randomUUID()}`);
  fs.mkdirSync(dados, { recursive: true });
  const ajustes = path.join(dados, 'ajustes.txt'); // faz o papel do arquivo de configuração
  const env = {
    ...process.env, DOTENV_CONFIG_PATH: ajustes, DOTENV_CONFIG_QUIET: 'true', NODE_ENV: 'test',
    PLAYER: 'sim', PAYMENT_PROVIDER: 'mock', PUBLIC_URL: '', ADMIN_PASSWORD: SENHA, JUKEBOX_DATA_DIR: dados, HOST: '127.0.0.1',
    PORT: String(porta), CELULAR_PORTA: String(portaCelular), CELULAR_ACESSO: 'local', PAINEL_PORTA: String(portaPainel),
    PAINEL_URL: ligado ? 'https://painel.exemplo.com.br' : '',
  };
  assert.equal(spawnSync(process.execPath, ['backend/seed.js'], { cwd: raiz, env }).status, 0);
  const filho = spawn(process.execPath, ['backend/server.js'], { cwd: raiz, env, stdio: 'ignore' });
  const saiu = once(filho, 'exit');
  t.after(async () => {
    filho.kill('SIGKILL');
    await saiu;
    fs.rmSync(dados, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });
  const pedir = (base) => async (rota, { corpo, metodo = corpo ? 'POST' : 'GET', token, ip } = {}) => {
    const formulario = corpo instanceof FormData;
    const r = await fetch(`${base}${rota}`, {
      method: metodo, signal: AbortSignal.timeout(10_000), body: formulario ? corpo : corpo && JSON.stringify(corpo),
      headers: { ...(corpo && !formulario && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }), ...(ip && { 'CF-Connecting-IP': ip }) },
    });
    const texto = await r.text();
    let json = null;
    try { json = JSON.parse(texto); } catch { /* página */ }
    return { status: r.status, dados: json, texto, cabecalhos: r.headers };
  };
  const casa = pedir(`http://127.0.0.1:${porta}`);
  const fora = pedir(`http://127.0.0.1:${portaPainel}`);
  for (let i = 0; i < 150; i++) {
    try { if ((await casa('/healthz')).status === 200 && (!ligado || (await fora('/healthz')).status === 200)) break; } catch { /* subindo */ }
    await esperar(100);
  }
  const local = (await casa('/api/admin/login', { corpo: { senha: SENHA } })).dados.token;
  const ligar = async () => {
    while (Date.now() % 30_000 > 28_000) await esperar(200); // o código anterior não pode vencer no meio da conferência
    const { chave } = (await casa('/api/admin/acesso-de-casa/parear', { metodo: 'POST', token: local })).dados;
    assert.equal((await casa('/api/admin/acesso-de-casa/confirmar', { token: local, corpo: { codigo: codigo(chave, -1) } })).status, 200);
    return chave;
  };
  return { casa, fora, local, ligar, dados, ajustes, celular: pedir(`http://127.0.0.1:${portaCelular}`) };
}

test('painel de casa: só entra com senha e código, e só depois de ligado no computador', { timeout: 60_000 }, async (t) => {
  const { casa, fora, local, ligar, celular } = await subir(t);
  const entrar = (corpo, ip = '1.1.1.1') => fora('/api/admin/login', { corpo, ip });

  assert.equal((await entrar({ senha: SENHA, codigo: '123456' })).status, 403, 'autenticador ainda não ligado');
  const chave = await ligar();
  assert.equal((await entrar({ senha: SENHA })).dados.codigo, 'PRECISA_CODIGO', 'só a senha não basta');
  const errado = codigo(chave) === '000000' ? '111111' : '000000';
  const semCodigo = await entrar({ senha: SENHA, codigo: errado });
  const semSenha = await entrar({ senha: 'outra-senha-qualquer', codigo: codigo(chave) });
  assert.deepEqual([semCodigo.status, semSenha.status], [401, 401]);
  assert.equal(semCodigo.dados.erro, semSenha.dados.erro, 'o erro não conta qual dos dois estava certo');

  const usado = codigo(chave);
  const { token, aparelho } = (await entrar({ senha: SENHA, codigo: usado })).dados;
  assert.ok(token && aparelho);
  assert.equal((await entrar({ senha: SENHA, codigo: usado }, '2.2.2.2')).status, 401, 'cada código vale uma vez');
  assert.equal((await entrar({ senha: SENHA, aparelho }, '2.2.2.2')).status, 200, 'aparelho conhecido só pede a senha');
  assert.equal((await entrar({ senha: 'errada', aparelho }, '2.2.2.2')).status, 401);

  // Uma entrada não serve na outra, e quem está de fora não liga outro autenticador.
  assert.equal((await fora('/api/admin/stats', { token: local })).status, 401);
  assert.equal((await casa('/api/admin/stats', { token })).status, 401);
  assert.equal((await fora('/api/admin/stats', { token: aparelho })).status, 401);
  assert.equal((await fora('/api/admin/stats', { token })).status, 200);
  assert.equal((await fora('/api/admin/acesso-de-casa/parear', { metodo: 'POST', token })).status, 403);
  assert.equal((await celular('/api/admin/login', { corpo: { senha: SENHA } })).status, 404, 'a porta dos clientes continua sem painel');

  // "Perdi o celular": derruba tudo na hora.
  assert.equal((await fora('/api/admin/acesso-de-casa', { metodo: 'DELETE', token })).status, 200);
  assert.equal((await fora('/api/admin/stats', { token })).status, 401);
  assert.equal((await entrar({ senha: SENHA, aparelho }, '3.3.3.3')).status, 403);
});

test('painel de casa: tentativas têm limite por endereço e no total', { timeout: 60_000 }, async (t) => {
  const { fora, ligar } = await subir(t);
  const chave = await ligar();
  const { aparelho } = (await fora('/api/admin/login', { corpo: { senha: SENHA, codigo: codigo(chave) }, ip: '9.9.9.9' })).dados;
  const errar = (ip) => fora('/api/admin/login', { corpo: { senha: 'chute', codigo: '12345x' }, ip });
  for (let i = 0; i < 6; i++) assert.equal((await errar('5.5.5.5')).status, 401);
  assert.equal((await errar('5.5.5.5')).status, 429);
  for (let i = 0; i < 24; i++) await errar(`6.6.6.${i}`);
  assert.equal((await errar('7.7.7.7')).status, 429, 'trocar de endereço não ajuda');
  assert.equal((await fora('/api/admin/login', { corpo: { senha: SENHA, aparelho }, ip: '8.8.8.8' })).status, 200, 'o dono não fica trancado para fora');
});

test('painel de casa: só tem o painel; máquina, caixa e créditos não existem nele', { timeout: 60_000 }, async (t) => {
  const { fora, ligar } = await subir(t);
  const chave = await ligar();
  const { token } = (await fora('/api/admin/login', { corpo: { senha: SENHA, codigo: codigo(chave) } })).dados;
  for (const rota of ['/api/quiosque', '/api/quiosque/pulso', '/api/quiosque/nota-teste', '/api/pagamento/iniciar', '/api/fila', '/api/sessoes', '/api/cliente/sessao', '/api/eventos', '/api/telao']) {
    assert.equal((await fora(rota)).status, 401, rota);
    assert.equal((await fora(rota, { token })).status, 404, rota);
    assert.equal((await fora(rota, { token, corpo: {} })).status, 404, `POST ${rota}`);
  }
  assert.equal((await fora('/api/info', { token })).status, 200);
  const { cabecalhos } = await fora('/healthz'); // existe mesmo sem a tela compilada
  assert.equal(cabecalhos.get('x-frame-options'), 'DENY');
  assert.match(cabecalhos.get('content-security-policy'), /frame-ancestors 'none'/);
  const pagina = await fora('/');
  if (fs.existsSync(path.join(raiz, 'frontend', 'dist', 'index.html'))) assert.match(pagina.texto, /data-remoto="1"/);

  // Propaganda de casa: cria, e a TV recebe.
  const nova = await fora('/api/admin/cartazes', { token, corpo: { tipo: 'aviso', titulo: 'Feita de casa' } });
  assert.equal(nova.status, 201, nova.texto);
  assert.equal((await fora(`/api/admin/cartazes/${nova.dados.id}/mostrar`, { metodo: 'POST', token })).status, 200);
});

test('configurações de casa: segredo não volta, mudança delicada pede código novo e o arquivo fica inteiro', { timeout: 60_000 }, async (t) => {
  const { casa, fora, local, ligar, ajustes } = await subir(t);
  const chave = await ligar();
  const { token } = (await fora('/api/admin/login', { corpo: { senha: SENHA, codigo: codigo(chave) } })).dados;
  const mudar = (corpo) => fora('/api/admin/computador/ajustes', { metodo: 'PUT', token, corpo });
  fs.writeFileSync(ajustes, '# minha anotação\nOUTRA=fica\n');

  assert.equal((await mudar({ nome_local: 'Adega #2', divisao: '100', valor_min: '5', valor_max: '40' })).status, 200);
  const texto = fs.readFileSync(ajustes, 'utf8');
  assert.match(texto, /# minha anotação\nOUTRA=fica/);
  assert.match(texto, /NOME_LOCAL='Adega #2'/);
  assert.match(texto, /DIVISAO_USUARIO=100/);

  assert.equal((await mudar({ valor_min: '50' })).status, 400, 'mínimo acima do máximo já salvo');
  assert.equal((await mudar({ nome_local: 'a\nADMIN_PASSWORD=x' })).status, 400);
  assert.equal((await mudar({ senha: 'curta' })).status, 400);
  assert.equal((await mudar({ mercadopago_token: 'TEST-123' })).status, 400);
  assert.equal((await mudar({ backup_copia: path.join(raiz, 'nao-existe') })).status, 400);
  const semCodigo = await mudar({ senha: 'uma-senha-bem-nova' });
  assert.deepEqual([semCodigo.status, semCodigo.dados.codigo], [403, 'PRECISA_CODIGO']);
  assert.equal((await mudar({ mercadopago_token: `APP_USR-${'1'.repeat(30)}` })).status, 403, 'a conta que recebe não muda sem código');
  assert.equal(fs.readFileSync(ajustes, 'utf8'), texto, 'nada recusado chegou ao arquivo');

  assert.equal((await mudar({ senha: 'uma-senha-bem-nova', codigo: codigo(chave, 1) })).status, 200);
  assert.match(fs.readFileSync(ajustes, 'utf8'), /uma-senha-bem-nova/);
  const lido = await fora('/api/admin/computador', { token });
  assert.equal(lido.texto.includes('uma-senha-bem-nova'), false);
  assert.equal(lido.dados.ajustes.tem_senha, true);
  assert.equal(lido.dados.acesso.de_fora, true);
  // No próprio computador não pede código; reiniciar e foto da TV só com o aplicativo instalado.
  assert.equal((await casa('/api/admin/computador/ajustes', { metodo: 'PUT', token: local, corpo: { telegram_chat: '12345' } })).status, 200);
  assert.equal((await fora('/api/admin/computador/reiniciar', { metodo: 'POST', token })).status, 501);
});

test('músicas de casa: arquivo por arquivo, e a pasta enviada não escapa da importação', { timeout: 60_000 }, async (t) => {
  const { fora, ligar, dados } = await subir(t);
  const chave = await ligar();
  const { token } = (await fora('/api/admin/login', { corpo: { senha: SENHA, codigo: codigo(chave) } })).dados;
  const form = (campos, nome) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(campos)) f.append(k, v);
    if (nome) f.append('arquivo', new Blob(['musica de mentira']), nome);
    return f;
  };
  const { id } = (await fora('/api/admin/envios', { token, corpo: form({}, 'Minha Música.mp3') })).dados;
  const [categoria] = (await fora('/api/admin/cadastros', { token })).dados.categorias;
  const cd = { titulo: 'CD de casa', categoria_id: categoria.id, artista_nome: 'Banda de Casa' };
  const criado = await fora('/api/admin/cds/adicionar', { token, corpo: form({ ...cd, enviados: JSON.stringify([{ id, nome: 'Minha Música.mp3' }]) }) });
  assert.equal(criado.status, 201, criado.texto);
  assert.equal(criado.dados.total_musicas, 1);
  for (const ruim of ['../../database/jukebox.db', '../capas/x.mp3', randomUUID(), `${randomUUID()}.mp3`]) {
    assert.equal((await fora('/api/admin/cds/adicionar', { token, corpo: form({ ...cd, enviados: JSON.stringify([{ id: ruim }]) }) })).status, 400, ruim);
  }

  const mandar = (caminho, nome = path.posix.basename(caminho)) => fora('/api/admin/importacao/arquivo', { token, corpo: form({ caminho }, nome) });
  const importar = path.join(dados, 'musicas', '_importar');
  assert.equal((await mandar('Banda - Ao Vivo/01 - Oi.mp3')).status, 201);
  assert.equal((await mandar('../../../Fora/CD/01.mp3')).status, 201);
  assert.ok(fs.existsSync(path.join(importar, 'Fora', 'CD', '01.mp3')), 'os ".." somem e o arquivo fica dentro da pasta');
  assert.equal((await mandar('01.mp3')).status, 400);
  assert.equal((await mandar('Banda/CD/virus.exe')).status, 400);
  assert.equal((await mandar('Banda/CD/virus.exe', 'x.mp3')).status, 400);
  assert.equal((await mandar('Banda/CD/senhas.txt')).status, 400);
  const { cds } = (await fora('/api/admin/importacao', { token })).dados;
  assert.deepEqual(cds.map((c) => c.chave).sort(), ['Banda - Ao Vivo', 'Fora/CD']);
  assert.deepEqual(fs.readdirSync(path.join(dados, 'musicas', '_upload')), [], 'não sobra nada na pasta temporária');
});

test('sem endereço do painel, a terceira porta não abre', { timeout: 60_000 }, async (t) => {
  const { casa, fora, local } = await subir(t, { ligado: false });
  await assert.rejects(fora('/healthz'));
  assert.equal((await casa('/api/admin/acesso-de-casa/parear', { metodo: 'POST', token: local })).status, 400);
});

test('painel de casa: trocar o e-mail que recebe o caixa pede código novo', { timeout: 60_000 }, async (t) => {
  const { fora, celular, ligar } = await subir(t);
  const chave = await ligar();
  const { token } = (await fora('/api/admin/login', { corpo: { senha: SENHA, codigo: codigo(chave) } })).dados;
  const salvar = (corpo) => fora('/api/admin/fechamentos/ajustes', { metodo: 'PUT', token, corpo });
  assert.equal((await salvar({ ativo: true, emails: 'dono@exemplo.com' })).dados.codigo, 'PRECISA_CODIGO');
  const salvo = await salvar({ ativo: true, emails: 'dono@exemplo.com', codigo: codigo(chave, 1) });
  assert.equal(salvo.status, 200);
  assert.deepEqual(salvo.dados.ajustes.emails, ['dono@exemplo.com']);
  assert.equal((await salvar({ hora: 6, emails: 'dono@exemplo.com' })).status, 200, 'mudar só o horário não pede');
  const ajustes = (corpo) => fora('/api/admin/computador/ajustes', { metodo: 'PUT', token, corpo });
  assert.equal((await ajustes({ email_senha: 'minha-senha-normal' })).status, 400);
  assert.equal((await ajustes({ email_senha: 'abcd efgh ijkl mnop' })).dados.codigo, 'PRECISA_CODIGO');
  assert.equal((await fora('/api/admin/fechamentos')).status, 401);
  assert.equal((await celular('/api/admin/fechamentos')).status, 404);
});
