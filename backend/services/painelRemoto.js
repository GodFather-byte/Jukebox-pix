import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { db } from '../database.js';
import { ErroApi } from '../erros.js';
import { iguais, senhaConfere } from '../middleware/auth.js';

// Entrada do dono pela internet (backend/painel.js): senha + código de 6 números do aplicativo autenticador (TOTP).
// O autenticador é ligado uma vez, na frente do computador da jukebox. A chave dele é calculada a partir do
// segredo do painel, que fica fora do banco: o banco, que vai nos backups, guarda só um número de série que sozinho
// não serve para nada.
const PASSO_S = 30;
const TOKEN_MS = 12 * 60 * 60_000;
const APARELHO_MS = 90 * 24 * 60 * 60_000; // aparelho de confiança: não pede o código de novo
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const CHAVE_DB = 'painel_remoto';

const ler = () => {
  const linha = db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(CHAVE_DB);
  try { return JSON.parse(linha.valor); } catch { return { serie: null, ativado: false, passo: 0 }; }
};
const gravar = (estado) => db.prepare(`
  INSERT INTO configuracoes (chave, valor) VALUES (?, ?)
  ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor
`).run(CHAVE_DB, JSON.stringify(estado));

const hmac = (texto) => crypto.createHmac('sha256', config.admin.segredo).update(texto).digest();
const chaveDoAutenticador = (serie) => hmac(`autenticador:${serie}`).subarray(0, 20);

export function base32(bytes) {
  let bits = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  return bits.match(/.{1,5}/g).map((g) => BASE32[Number.parseInt(g.padEnd(5, '0'), 2)]).join('');
}

export function codigoDoPasso(chave, passo) {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(passo));
  const h = crypto.createHmac('sha1', chave).update(contador).digest();
  const inicio = h[19] & 15;
  return String((h.readUInt32BE(inicio) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

// Aceita o código atual e os vizinhos (relógio um pouco errado). Cada código vale uma vez só.
function usarCodigo(digitado) {
  const estado = ler();
  const codigo = String(digitado ?? '').replace(/\s/g, '');
  if (!estado.serie || !/^\d{6}$/.test(codigo)) return false;
  const chave = chaveDoAutenticador(estado.serie);
  const agora = Math.floor(Date.now() / 1000 / PASSO_S);
  for (const passo of [agora, agora - 1, agora + 1]) {
    if (passo > estado.passo && iguais(codigo, codigoDoPasso(chave, passo))) {
      gravar({ ...estado, passo });
      return true;
    }
  }
  return false;
}

export const ligado = () => Boolean(config.painel.url);
export const situacao = () => ({ configurado: ligado(), url: config.painel.url || null, ativado: ler().ativado });

// ---------- Ligar o autenticador (só no computador da jukebox) ----------

export async function parear() {
  if (!ligado()) throw new ErroApi(400, 'Preencha primeiro o endereço do seu painel em Configurações, neste computador.');
  const estado = { serie: crypto.randomUUID(), ativado: false, passo: 0 }; // derruba tudo que entrava com a série antiga
  gravar(estado);
  const chave = base32(chaveDoAutenticador(estado.serie));
  const emissor = encodeURIComponent('E&A Superações Music');
  const endereco = `otpauth://totp/${emissor}:${encodeURIComponent('Painel do dono')}?secret=${chave}&issuer=${emissor}`;
  return { chave, qr: await QRCode.toDataURL(endereco, { margin: 2, width: 480 }) };
}

export function confirmar(codigo) {
  if (!usarCodigo(codigo)) throw new ErroApi(400, 'Código errado. Confira o aplicativo e a hora do celular e deste computador.');
  gravar({ ...ler(), ativado: true });
}

// Celular perdido ou senha vazada: ninguém mais entra de fora até ligar o autenticador de novo no computador.
export const desligar = () => gravar({ serie: null, ativado: false, passo: 0 });

// ---------- Entrar ----------

// A assinatura leva a série e a senha: trocar qualquer uma derruba todos os aparelhos.
const assinar = (tipo, expira) => hmac(`${tipo}:${ler().serie}:${config.admin.senha}:${expira}`).toString('hex');
const criar = (tipo, duracao) => {
  const expira = Date.now() + duracao;
  return `${expira}.${assinar(tipo, expira)}`;
};
function valido(tipo, token) {
  const [expira, assinatura] = String(token ?? '').split('.');
  return ler().ativado && Boolean(assinatura) && Number(expira) > Date.now() && iguais(assinatura, assinar(tipo, expira));
}
export const tokenValido = (token) => valido('painel', token);
const aparelhoValido = (token) => valido('aparelho', token);

// Erros seguidos, somando todos os endereços: depois disso só entra aparelho já conhecido.
const ERROS_MAX = 30;
const JANELA_MS = 15 * 60_000;
let erros = { total: 0, ate: 0 };
function errou() {
  if (erros.ate < Date.now()) erros = { total: 0, ate: Date.now() + JANELA_MS };
  erros.total += 1;
}
function recusarSeBloqueado() {
  if (erros.ate > Date.now() && erros.total >= ERROS_MAX) throw new ErroApi(429, 'Muitas tentativas erradas. Espere 15 minutos.');
}

export function entrar({ senha, codigo, aparelho } = {}) {
  if (!ler().ativado) throw new ErroApi(403, 'O acesso de casa ainda não foi ligado. No computador da jukebox: painel → Computador → Acesso de casa.', 'SEM_AUTENTICADOR');
  const conhecido = aparelhoValido(aparelho);
  if (!conhecido) {
    recusarSeBloqueado();
    if (!codigo) throw new ErroApi(401, 'Digite também o código do aplicativo autenticador.', 'PRECISA_CODIGO');
  }
  // O erro é um só: ninguém descobre que acertou a senha sem ter o código.
  const senhaCerta = senhaConfere(senha);
  if (!senhaCerta || !(conhecido || usarCodigo(codigo))) {
    errou();
    throw new ErroApi(401, conhecido ? 'Senha incorreta' : 'Senha ou código incorretos. Cada código vale uma vez: se já usou este, espere o próximo.');
  }
  return { token: criar('painel', TOKEN_MS), aparelho: conhecido ? aparelho : criar('aparelho', APARELHO_MS), novo: !conhecido };
}

// Mudança delicada feita de fora (senha, conta que recebe o dinheiro) pede um código novo, mesmo com o painel aberto.
export function exigirCodigo(codigo) {
  recusarSeBloqueado();
  if (usarCodigo(codigo)) return;
  if (codigo) errou();
  throw new ErroApi(403, 'Digite um código novo do aplicativo autenticador para confirmar esta mudança.', 'PRECISA_CODIGO');
}
