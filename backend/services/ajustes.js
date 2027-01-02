import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import dotenv from 'dotenv';
import { ErroApi } from '../erros.js';

// Configurações do arquivo .env que o dono muda pelo painel. Valem quando o programa reinicia.
// Ficam de fora, de propósito, as que podem cortar o próprio acesso (portas, endereços, túnel, modo teste):
// essas só na tela de configuração do computador. Segredos entram, mas nunca são devolvidos.
const { atualizarEnv, readSettings } = createRequire(import.meta.url)('../../desktop/settings.cjs');

const arquivo = () => process.env.DOTENV_CONFIG_PATH || path.resolve('.env');
const lerArquivo = () => { try { return fs.readFileSync(arquivo(), 'utf8'); } catch { return ''; } };

const inteiro = (min, max, nome) => (valor) => {
  const n = Number(valor);
  if (String(valor ?? '').trim() === '' || !Number.isInteger(n) || n < min || n > max) throw new ErroApi(400, `${nome}: use um número inteiro de ${min} a ${max}.`);
  return String(n);
};
const simples = (max, nome) => (valor) => {
  const texto = String(valor ?? '').trim();
  if (texto.length > max || /[\r\n]/.test(texto)) throw new ErroApi(400, `${nome}: texto inválido ou comprido demais.`);
  return texto;
};
const formato = (regra, mensagem) => (valor) => {
  const texto = String(valor ?? '').trim();
  if (texto && !regra.test(texto)) throw new ErroApi(400, mensagem);
  return texto;
};
const pasta = (valor) => {
  const texto = simples(300, 'Pasta do backup')(valor);
  if (texto && (!path.isAbsolute(texto) || !fs.existsSync(texto))) {
    throw new ErroApi(400, 'Pasta da cópia do backup: não existe no computador da jukebox. Use o caminho completo.');
  }
  return texto;
};

const CAMPOS = {
  nome_local: ['NOME_LOCAL', simples(40, 'Nome do local')],
  divisao: ['DIVISAO_USUARIO', inteiro(0, 100, 'Sua parte (%)')],
  valor_min: ['VALOR_MIN', inteiro(1, 500, 'Pix mínimo')],
  valor_max: ['VALOR_MAX', inteiro(1, 500, 'Pix máximo')],
  cortesia_max: ['CREDITOS_DONO_MAX', inteiro(1, 500, 'Cortesia por dia')],
  tela_inicial: ['TELA_INICIAL', (v) => (v === 'tv' ? 'tv' : 'maquina')],
  iniciar_com_sistema: ['INICIAR_COM_SISTEMA', (v) => (v === true ? '1' : '0')],
  backup_copia: ['BACKUP_COPIA_DIR', pasta],
  email_conta: ['EMAIL_CONTA', formato(/^[^@\s,;<>"]{1,64}@[^@\s,;<>"]{1,190}\.[A-Za-z]{2,24}$/, 'E-mail que envia: digite o endereço completo.')],
  telegram_chat: ['TELEGRAM_CHAT_ID', formato(/^-?\d{3,20}$/, 'Conversa do Telegram: só números.')],
};
const SEGREDOS = {
  telegram_token: ['TELEGRAM_BOT_TOKEN', formato(/^\d{5,}:[\w-]{20,}$/, 'Token do Telegram inválido. Copie inteiro do BotFather.')],
  senha: ['ADMIN_PASSWORD', (valor) => {
    const senha = String(valor ?? '');
    if (senha.length < 12 || senha.length > 200 || /[\r\n]/.test(senha)) throw new ErroApi(400, 'A senha do painel precisa ter pelo menos 12 caracteres.');
    return senha;
  }],
  email_senha: ['EMAIL_SENHA', (valor) => {
    const senha = String(valor ?? '').replace(/\s+/g, '');
    if (!/^[A-Za-z]{16}$/.test(senha) && !/^xkeysib-[\w-]{20,}$/.test(senha)) {
      throw new ErroApi(400, 'Use a senha de app do Gmail (16 letras; não é a senha normal) ou a chave da Brevo (começa com xkeysib-).');
    }
    return senha;
  }],
  mercadopago_token: ['MERCADOPAGO_ACCESS_TOKEN', formato(/^APP_USR-[\w-]{20,}$/, 'Use o Access Token de produção do Mercado Pago (começa com APP_USR-).')],
};
// Estes, de fora, pedem um código novo do autenticador.
const DELICADOS = ['senha', 'mercadopago_token', 'telegram_token', 'telegram_chat', 'email_conta', 'email_senha'];
const enviado = (entrada, campo) => entrada[campo] !== undefined && !(campo in SEGREDOS && entrada[campo] === '');

// `emUso`: o que vale agora para quem nunca mexeu no arquivo.
export function ler(emUso = {}) {
  const valores = dotenv.parse(lerArquivo());
  const resposta = {};
  for (const [campo, [chave]] of Object.entries(CAMPOS)) resposta[campo] = valores[chave] || String(emUso[campo] ?? '');
  resposta.iniciar_com_sistema = valores.INICIAR_COM_SISTEMA === '1';
  resposta.tela_inicial = valores.TELA_INICIAL === 'tv' ? 'tv' : 'maquina';
  for (const [campo, [chave]] of Object.entries(SEGREDOS)) resposta[`tem_${campo}`] = Boolean(valores[chave]?.trim());
  return resposta;
}

// Campo que mudou de verdade: reenviar o formulário igual não pede código.
export function temDelicado(entrada = {}) {
  const valores = dotenv.parse(lerArquivo());
  return DELICADOS.some((campo) => enviado(entrada, campo)
    && (campo in SEGREDOS || String(entrada[campo] ?? '').trim() !== (valores[CAMPOS[campo][0]] ?? '')));
}

export function preparar(entrada = {}) {
  const valores = {};
  for (const [campo, [chave, tratar]] of Object.entries({ ...CAMPOS, ...SEGREDOS })) {
    if (enviado(entrada, campo)) valores[chave] = tratar(entrada[campo]);
  }
  return valores;
}

export function gravar(valores, emUso = {}) {
  if (!Object.keys(valores).length) return;
  const destino = arquivo();
  const anterior = lerArquivo();
  const atual = { ...dotenv.parse(anterior), ...valores };
  if (Number(atual.VALOR_MIN || emUso.valor_min) > Number(atual.VALOR_MAX || emUso.valor_max)) {
    throw new ErroApi(400, 'O Pix mínimo não pode ser maior que o máximo.');
  }
  const escrever = (texto) => {
    const novo = `${destino}.novo`; // troca de uma vez: queda de luz no meio não deixa o arquivo pela metade
    fs.writeFileSync(novo, texto, { mode: 0o600 });
    fs.renameSync(novo, destino);
  };
  let texto;
  try { texto = atualizarEnv(anterior, valores); } catch (e) { throw new ErroApi(400, e.message); }
  escrever(texto);
  // No aplicativo instalado, confere como ele vai ler na abertura. Não passou: volta tudo.
  if (!atual.DESKTOP_MODE) return;
  try {
    readSettings(path.dirname(destino), {});
  } catch (e) {
    escrever(anterior);
    throw new ErroApi(400, e.message);
  }
}

// A conta nova precisa existir antes de o dinheiro dos clientes ir para ela.
export async function conferirMercadoPago(token) {
  let resposta;
  try {
    resposta = await fetch('https://api.mercadopago.com/users/me', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new ErroApi(502, 'Sem resposta do Mercado Pago. Nada foi mudado.');
  }
  if (!resposta.ok) throw new ErroApi(400, 'O Mercado Pago recusou este token. Nada foi mudado.');
  const conta = await resposta.json().catch(() => ({}));
  return conta.nickname || conta.first_name || 'sem nome';
}
