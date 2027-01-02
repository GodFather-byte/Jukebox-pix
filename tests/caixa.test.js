import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Caixa fechado de 12 em 12 horas, com o relatório por e-mail. Os servidores de e-mail são de mentira.
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function rodar(t, codigo, extras = {}) {
  const dados = path.join(raiz, 'tests', `.caixa-${randomUUID()}`);
  fs.mkdirSync(dados, { recursive: true });
  t.after(() => fs.rmSync(dados, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  const filho = spawn(process.execPath, ['--input-type=module', '-e', `
    const caixa = await import('./backend/services/caixa.js');
    const { db } = await import('./backend/database.js');
    const { sessaoDoQuiosque } = await import('./backend/services/quiosque.js');
    const sessao = sessaoDoQuiosque().id;
    let n = 0;
    const pagar = (valor, em, metodo = 'pix') => db.prepare("INSERT INTO pagamentos (id, session_id, valor, creditos, provedor, status, metodo, criado_em, expira_em, confirmado_em) VALUES (?, ?, ?, ?, 'mercadopago', 'confirmado', ?, ?, ?, ?)")
      .run('p' + ++n, sessao, valor, valor, metodo, em.toISOString(), em.toISOString(), em.toISOString());
    const as = (dia, h, m = 0, s = 0) => new Date(2027, 0, dia, h, m, s);
    const ligar = (quando, extra = {}) => caixa.salvarAjustes(caixa.prepararAjustes({ ativo: true, emails: 'dono@exemplo.com', ...extra }), quando);
    const lista = () => db.prepare('SELECT * FROM fechamentos ORDER BY id').all();
    ${codigo}
    process.exit(0);
  `], {
    cwd: raiz,
    env: {
      ...process.env, DOTENV_CONFIG_PATH: path.join(dados, 'nada'), DOTENV_CONFIG_QUIET: 'true', NODE_ENV: 'test', TZ: 'America/Sao_Paulo',
      PLAYER: 'sim', PAYMENT_PROVIDER: 'mock', PUBLIC_URL: '', ADMIN_PASSWORD: 'senha-de-teste-123', JUKEBOX_DATA_DIR: dados,
      NOME_LOCAL: 'Casa de Teste', DIVISAO_USUARIO: '100', EMAIL_CONTA: '', EMAIL_SENHA: '', ...extras,
    },
  });
  let [saida, erro] = ['', ''];
  filho.stdout.on('data', (d) => { saida += d; });
  filho.stderr.on('data', (d) => { erro += d; });
  const status = await new Promise((r) => filho.on('close', r));
  assert.equal(status, 0, erro);
  return JSON.parse(saida.trim().split('\n').at(-1));
}

test('caixa: fecha às 8h e às 20h sem perder nem contar duas vezes', { timeout: 30_000 }, async (t) => {
  const r = await rodar(t, `
    const { lerRelogio } = await import('./backend/services/relogio.js');
    pagar(7, as(10, 7, 59, 59));   // antes do período em que ligou
    ligar(as(10, 15));
    pagar(5, as(10, 8));
    pagar(10, as(10, 19, 59, 59), 'nota');
    pagar(20, as(10, 20));          // já é do período seguinte
    const cedo = caixa.fecharPendentes(as(10, 19, 59));
    const naHora = caixa.fecharPendentes(as(10, 20, 0, 30));
    const deNovo = caixa.fecharPendentes(as(10, 20, 5));
    const ultimo = lerRelogio().ultimo_fechamento;
    const noturno = caixa.fecharPendentes(as(11, 8, 1));
    console.log(JSON.stringify({ cedo, naHora, deNovo, ultimo, noturno, lista: lista() }));
  `);
  assert.deepEqual([r.cedo, r.naHora, r.deNovo, r.noturno], [0, 1, 0, 1]);
  assert.deepEqual(r.lista.map((f) => f.recebido), [15, 20]);
  assert.equal(r.lista[0].inicio_em, '2027-01-10T11:00:00.000Z');
  assert.equal(r.lista[0].fim_em, '2027-01-10T23:00:00.000Z');
  assert.equal(r.lista[1].inicio_em, r.lista[0].fim_em, 'um período começa onde o outro terminou');
  assert.equal(r.ultimo.entrou, 22, 'o caixa da máquina é cortado na mesma hora');
});

test('caixa: computador desligado, troca de horário e relógio errado não perdem dinheiro', { timeout: 30_000 }, async (t) => {
  const r = await rodar(t, `
    ligar(as(10, 9));
    pagar(5, as(10, 12));
    pagar(6, as(12, 23));
    caixa.fecharPendentes(as(13, 15));      // desligado por três dias
    const desligado = lista();
    ligar(as(13, 15), { hora: 6 });          // passa a fechar às 6h e 18h
    pagar(9, as(13, 17));
    caixa.fecharPendentes(as(13, 18));
    const trocou = lista().at(-1);
    caixa.fecharPendentes(as(14, 18));
    const antes = lista().length;
    const voltou = caixa.fecharPendentes(as(14, 10)); // relógio estava adiantado e foi acertado
    const depois = caixa.fecharPendentes(as(14, 18));
    const erros = [{ ativo: true, emails: '' }, { emails: 'sem-arroba' }, { hora: 12 }, { emails: 'a@b.com b@b.com c@b.com d@b.com' }]
      .map((e) => { try { caixa.prepararAjustes(e); return null; } catch (x) { return x.status; } });
    console.log(JSON.stringify({ desligado, trocou, antes, voltou, depois, erros }));
  `);
  assert.deepEqual(r.desligado.map((f) => [f.recebido, f.status]), [
    [5, 'pendente'], [0, 'sem_movimento'], [0, 'sem_movimento'], [0, 'sem_movimento'], [0, 'sem_movimento'], [6, 'pendente'],
  ]);
  assert.equal(r.trocou.recebido, 9);
  assert.equal(r.trocou.inicio_em, r.desligado.at(-1).fim_em, 'a troca de horário emenda no último fechamento');
  assert.deepEqual([r.voltou, r.depois], [0, 1]);
  assert.deepEqual(r.erros, [400, 400, 400, 400]);
});

test('caixa: sem internet o e-mail espera na fila; depois sai uma vez só, com o PDF (Brevo)', { timeout: 30_000 }, async (t) => {
  const r = await rodar(t, `
    const http = await import('node:http');
    const { config } = await import('./backend/config.js');
    const recebidos = [];
    let fora = true;
    const servidor = http.createServer((req, res) => {
      let corpo = ''; req.on('data', (d) => { corpo += d; }).on('end', () => {
        if (fora) { res.writeHead(500).end('{"message":"fora do ar"}'); return; }
        recebidos.push({ ...JSON.parse(corpo), chave: req.headers['api-key'] }); res.writeHead(201).end('{}');
      });
    });
    await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
    config.email.brevoApi = 'http://127.0.0.1:' + servidor.address().port;
    ligar(as(10, 9));
    pagar(5, as(10, 12)); pagar(20, as(10, 13), 'cartao'); pagar(25, as(3, 13));
    await caixa.verificar(as(10, 20));
    const falhou = lista()[0];
    fora = false;
    await caixa.verificar(as(10, 20, 2));
    const cedo = recebidos.length;
    await caixa.verificar(as(10, 20, 6));
    await caixa.verificar(as(10, 20, 30));
    const previa = await caixa.enviarPrevia(as(10, 21));
    console.log(JSON.stringify({ falhou, cedo, previa, recebidos, final: lista() }));
  `, { EMAIL_CONTA: 'casa@exemplo.com', EMAIL_SENHA: `xkeysib-${'a'.repeat(30)}` });
  assert.equal(r.falhou.status, 'pendente');
  assert.match(r.falhou.erro, /fora do ar/);
  assert.equal(r.cedo, 0, 'espera 5 minutos antes de tentar de novo');
  assert.equal(r.recebidos.length, 2, 'um do fechamento e um da prévia');
  assert.equal(r.final.length, 1, 'a prévia não fecha o caixa');
  assert.equal(r.final[0].status, 'enviado');
  const [email, previa] = r.recebidos;
  assert.deepEqual(email.to, [{ email: 'dono@exemplo.com' }]);
  assert.match(email.subject, /^\[TESTE\] Casa de Teste: caixa fechado .*10\/01 08:00 a 10\/01 20:00.*R\$\s25,00 em 2 pagamentos/);
  assert.match(email.textContent, /Pix: R\$ 5,00/);
  assert.match(email.textContent, /uma semana antes: R\$ 25,00 em 1 pagamento \(0%\)/);
  assert.equal(email.attachment[0].name, 'caixa-2027-01-10-08h-a-2027-01-10-20h.pdf');
  assert.match(Buffer.from(email.attachment[0].content, 'base64').toString('latin1'), /^%PDF-1\.4[\s\S]*%%EOF\n$/);
  assert.match(previa.subject, /prévia/);
});

test('caixa: envio pelo Gmail e senha recusada com mensagem clara', { timeout: 30_000 }, async (t) => {
  const r = await rodar(t, `
    const net = await import('node:net');
    const { config } = await import('./backend/config.js');
    const { enviar } = await import('./backend/services/email.js');
    const cartas = [];
    let aceita = true;
    const servidor = net.createServer((s) => {
      let dados = null, resto = '';
      s.on('error', () => {});
      s.write('220 teste\\r\\n');
      s.on('data', (d) => {
        resto += d;
        for (let i; (i = resto.indexOf('\\r\\n')) >= 0;) {
          const linha = resto.slice(0, i); resto = resto.slice(i + 2);
          if (dados !== null) { if (linha === '.') { cartas.push(dados); dados = null; s.write('250 ok\\r\\n'); } else dados += linha + '\\n'; continue; }
          if (/^EHLO/i.test(linha)) s.write('250-teste\\r\\n250 AUTH PLAIN\\r\\n');
          else if (/^AUTH/i.test(linha)) s.write(aceita ? '235 ok\\r\\n' : '535 nao\\r\\n');
          else if (/^DATA/i.test(linha)) { dados = ''; s.write('354 manda\\r\\n'); }
          else if (/^QUIT/i.test(linha)) s.end('221 tchau\\r\\n');
          else s.write('250 ok\\r\\n');
        }
      });
    });
    await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
    config.email.servidor = { host: '127.0.0.1', port: servidor.address().port, secure: false, ignoreTLS: true };
    const carta = { para: 'dono@exemplo.com', assunto: 'Oi', texto: 'corpo', html: '<p>corpo</p>', anexos: [{ nome: 'a.pdf', dados: Buffer.from('%PDF') }] };
    const ok = await enviar(carta);
    aceita = false;
    const recusada = await enviar(carta);
    servidor.close();
    config.email.servidor.port = 1;
    const semRede = await enviar(carta);
    console.log(JSON.stringify({ ok, recusada, semRede, senha: config.email.senha, cartas }));
  `, { EMAIL_CONTA: 'casa@exemplo.com', EMAIL_SENHA: 'abcd efgh ijkl mnop' });
  assert.equal(r.senha, 'abcdefghijklmnop', 'os espaços que o Gmail mostra não contam');
  assert.equal(r.ok.ok, true);
  assert.equal(r.cartas.length, 1);
  assert.match(r.cartas[0], /To: dono@exemplo\.com/);
  assert.match(r.cartas[0], /filename=a\.pdf/);
  assert.match(r.recusada.motivo, /senha de app/);
  assert.match(r.semRede.motivo, /internet/);
});
