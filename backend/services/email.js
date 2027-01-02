import nodemailer from 'nodemailer';
import { config } from '../config.js';

// E-mail para o dono. Duas contas servem, e a senha diz qual é: a chave da Brevo (a mesma do PDV, começa com
// "xkeysib-") ou uma senha de app do Gmail. Conta e senha ficam no .env e nunca saem do servidor.
const TEMPO_MAXIMO_MS = 30_000;
const SEM_REDE = ['ENOTFOUND', 'EDNS', 'ECONNREFUSED', 'ECONNRESET', 'ECONNECTION', 'ESOCKET', 'ETIMEDOUT', 'EAI_AGAIN'];

const usaBrevo = () => config.email.senha.startsWith('xkeysib-');
export const configurado = () => Boolean(config.email.conta && config.email.senha);

async function pelaBrevo({ para, assunto, texto, html, anexos }) {
  const resposta = await fetch(config.email.brevoApi, {
    method: 'POST',
    headers: { 'api-key': config.email.senha, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: config.email.conta, name: config.nomeLocal },
      to: [{ email: para }],
      subject: assunto,
      textContent: texto,
      htmlContent: html,
      attachment: anexos.map((a) => ({ name: a.nome, content: a.dados.toString('base64') })),
    }),
    signal: AbortSignal.timeout(TEMPO_MAXIMO_MS),
  });
  if (resposta.ok) return;
  const { message } = await resposta.json().catch(() => ({}));
  throw new Error(`a Brevo recusou: ${message || `HTTP ${resposta.status}`}`);
}

async function peloGmail({ para, assunto, texto, html, anexos }) {
  const transporte = nodemailer.createTransport({
    ...config.email.servidor,
    auth: { user: config.email.conta, pass: config.email.senha },
    connectionTimeout: TEMPO_MAXIMO_MS, greetingTimeout: TEMPO_MAXIMO_MS, socketTimeout: TEMPO_MAXIMO_MS,
  });
  try {
    await transporte.sendMail({
      from: { name: config.nomeLocal, address: config.email.conta },
      to: para, subject: assunto, text: texto, html,
      attachments: anexos.map((a) => ({ filename: a.nome, content: a.dados })),
    });
  } catch (erro) {
    if (erro.code === 'EAUTH') throw new Error('o Gmail recusou a conta ou a senha de app');
    throw erro;
  } finally {
    transporte.close();
  }
}

// Nunca lança: devolve { ok, motivo }, como o Telegram.
export async function enviar(mensagem) {
  if (!configurado()) return { ok: false, motivo: 'falta a conta que envia (aba Computador)' };
  try {
    await (usaBrevo() ? pelaBrevo(mensagem) : peloGmail(mensagem));
    return { ok: true };
  } catch (erro) {
    const semRede = SEM_REDE.includes(erro.code ?? erro.cause?.code) || erro.name === 'TimeoutError';
    return { ok: false, motivo: semRede ? 'sem resposta do serviço de e-mail (internet?)' : String(erro.message).slice(0, 200) };
  }
}
