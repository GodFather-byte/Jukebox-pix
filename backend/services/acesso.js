import { spawn } from 'node:child_process';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { emitirTodos } from '../events.js';
import { encerrarArvore, opcoesSubprocesso } from '../subprocessos.js';

// Como o celular do cliente (no 4G dele) chega até este computador sem abrir porta no roteador: o cloudflared sai daqui
// para a Cloudflare e recebe as visitas por esse caminho. Ele aponta só para a porta do cliente (backend/cliente.js).
//   rapido: endereço grátis que muda a cada abertura (a Cloudflare oferece para teste, sem garantia)
//   fixo:   túnel da conta Cloudflare do dono, com domínio próprio (o QR pode ser impresso)
const cfg = config.celular;
const ESPERA_MAX_MS = 60_000;
const CONFERIR_A_CADA_MS = 60_000;
const FALHAS_PARA_REINICIAR = 3;
const ENDERECO_RAPIDO = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/;

let proc = null;
let url = null;
let online = false;
let erro = null;
let tentativas = 0;
let falhas = 0;
let reprovado = false; // conectou, mas o endereço não abria: só volta para a TV depois de conferir
let encerrando = false;
let religar = null;
let conferencia = null;
let primeira = null;

export const usaTunel = () => cfg.modo === 'rapido' || cfg.modo === 'fixo';
export const ativo = () => cfg.modo !== 'desligado';

// Endereço que vai no QR (null = ainda não há). `ipLocal` vem de rede.js.
export function urlDoCelular(ipLocal) {
  if (cfg.modo === 'rapido') return url;
  if (cfg.modo === 'fixo') return cfg.url;
  if (cfg.modo === 'rede') return `http://${ipLocal()}:${cfg.porta}`;
  if (cfg.modo === 'local') return `http://localhost:${cfg.porta}`;
  return null;
}

function mudar(novo) {
  const antes = `${url}|${online}|${erro}`;
  if ('url' in novo) url = novo.url;
  if ('online' in novo) online = novo.online;
  if ('erro' in novo) erro = novo.erro;
  if (antes !== `${url}|${online}|${erro}`) emitirTodos('acesso');
}

// Lê uma linha do registro do cloudflared. Separada para o teste.
export function lerLinha(linha) {
  const achado = cfg.modo === 'rapido' ? linha.match(ENDERECO_RAPIDO)?.[0] : null;
  if (achado) mudar({ url: achado });
  if (/Registered tunnel connection/i.test(linha)) {
    tentativas = 0;
    if (!reprovado) mudar({ online: true, erro: null });
    clearTimeout(primeira);
    primeira = setTimeout(conferir, 5000);
    primeira.unref?.();
  }
  if (/Provided Tunnel token is not valid|Unauthorized/i.test(linha)) mudar({ erro: 'A Cloudflare recusou o token do túnel. Copie o token de novo no painel dela.' });
}

function abrirTunel() {
  if (encerrando || proc) return;
  const args = cfg.modo === 'fixo'
    ? ['tunnel', '--no-autoupdate', 'run']
    : ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${cfg.porta}`];
  // O token vai pelo ambiente: na linha de comando ficaria visível na lista de processos.
  const env = { ...process.env, ...(cfg.modo === 'fixo' && { TUNNEL_TOKEN: cfg.token }) };
  const filho = spawn(cfg.cloudflared, args, { stdio: ['ignore', 'pipe', 'pipe'], env, ...opcoesSubprocesso });
  proc = filho;
  let resto = '';
  const ler = (pedaco) => {
    const linhas = (resto + pedaco).split('\n');
    resto = linhas.pop().slice(-4000);
    linhas.forEach(lerLinha);
  };
  for (const saida of [filho.stdout, filho.stderr]) { saida.setEncoding('utf8'); saida.on('data', ler); }

  let acabou = false;
  const fim = (motivo) => {
    if (acabou) return;
    acabou = true;
    proc = null;
    if (encerrando) return;
    mudar({ online: false, url: null, ...(motivo && { erro: motivo }) });
    const espera = Math.min(ESPERA_MAX_MS, 2000 * 2 ** tentativas);
    tentativas += 1;
    religar = setTimeout(abrirTunel, espera);
  };
  filho.once('error', (e) => fim(e.code === 'ENOENT'
    ? 'O programa cloudflared não foi encontrado neste computador.'
    : 'Não foi possível abrir o acesso pela internet.'));
  filho.once('exit', () => fim(erro ? null : 'O acesso pela internet caiu. Tentando de novo…'));
}

// Abre a própria página pelo endereço público: é o único jeito de saber se o cliente consegue mesmo entrar.
async function conferir() {
  const endereco = urlDoCelular();
  if (!proc || !endereco) return;
  let ok = false;
  try {
    ok = (await fetch(`${endereco}/healthz`, { signal: AbortSignal.timeout(15_000) })).ok;
  } catch { /* fora do ar */ }
  if (ok) {
    falhas = 0;
    reprovado = false;
    mudar({ online: true, erro: null });
    return;
  }
  falhas += 1;
  if (falhas < FALHAS_PARA_REINICIAR) return;
  falhas = 0;
  reprovado = true;
  mudar({ online: false, erro: 'Os celulares não estão conseguindo entrar. Confira a internet deste computador.' });
  encerrarArvore(proc);
}

export function iniciarAcesso() {
  if (!ativo()) return;
  if (!usaTunel()) { online = true; return; }
  abrirTunel();
  conferencia = setInterval(conferir, CONFERIR_A_CADA_MS);
  conferencia.unref?.();
}

export function encerrarAcesso() {
  encerrando = true;
  clearTimeout(religar);
  clearInterval(conferencia);
  clearTimeout(primeira);
  encerrarArvore(proc);
  proc = null;
}

// O QR é gerado uma vez por endereço.
let qrPronto = { url: null, imagem: null };
async function qrDe(endereco) {
  if (!endereco) return null;
  if (qrPronto.url !== endereco) {
    qrPronto = { url: endereco, imagem: await QRCode.toDataURL(endereco, { margin: 2, width: 900, errorCorrectionLevel: 'M' }) };
  }
  return qrPronto.imagem;
}

export async function situacao() {
  const { ipLocal } = await import('../rede.js'); // rede.js usa este arquivo: import na hora evita o ciclo
  const endereco = ativo() ? urlDoCelular(ipLocal) : null;
  // Fora do ar a TV não mostra o QR: o cliente só ia escanear e dar erro.
  const pronto = Boolean(endereco) && online;
  return { ativo: ativo(), online: pronto, url: pronto ? endereco : null, qr: pronto ? await qrDe(endereco) : null };
}

export async function paraPainel() {
  return { ...(await situacao()), modo: cfg.modo, endereco_fixo: cfg.modo === 'fixo', erro };
}
