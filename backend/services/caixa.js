import { config } from '../config.js';
import { db } from '../database.js';
import { ErroApi } from '../erros.js';
import * as configuracoes from './configuracoes.js';
import * as email from './email.js';
import { gerarPdf } from './pdf.js';
import { montar } from './relatorioCaixa.js';
import { fecharParcialAte } from './relogio.js';

// Fechamento do caixa de 12 em 12 horas, igual ao do PDV da casa: o dia em dois períodos (de fábrica, às 8h e às 20h).
// - Um período começa exatamente onde o anterior terminou: nada fica de fora e nada conta duas vezes.
// - Quem fecha é a hora marcada, não o envio. Computador desligado na hora fecha quando ligar, com o mesmo corte.
// - O e-mail sai depois e, sem internet, fica na fila até conseguir (por até 3 dias).
const HORA_MS = 60 * 60_000;
const DESISTIR_MS = 72 * HORA_MS;
const POR_VEZ = 60; // computador que ficou semanas desligado fecha aos poucos
const EMAIL_VALIDO = /^[^@\s,;<>"]{1,64}@[^@\s,;<>"]{1,190}\.[A-Za-z]{2,24}$/;

// ---------- Horários ----------

export function ultimoFim(hora, agora = new Date()) {
  const fim = new Date(agora);
  fim.setMinutes(0, 0, 0);
  while (fim.getHours() % 12 !== hora) fim.setHours(fim.getHours() - 1);
  return fim;
}

export function proximoFim(hora, inicio) {
  const fim = new Date(inicio);
  do fim.setHours(fim.getHours() + 1, 0, 0, 0); while (fim.getHours() % 12 !== hora);
  return fim;
}

// ---------- Ajustes ----------

const CHAVE = 'fechamento_email';
const CHAVE_ATE = 'fechamento_email_ate'; // até onde o caixa já foi fechado (ISO)

export function lerAjustes() {
  let a = {};
  try { a = JSON.parse(configuracoes.lerConfig(CHAVE) || '{}'); } catch { /* volta ao padrão */ }
  return { ativo: Boolean(a.ativo), hora: Number.isInteger(a.hora) ? a.hora : 8, emails: Array.isArray(a.emails) ? a.emails : [] };
}

export function prepararAjustes(entrada = {}) {
  const novo = lerAjustes();
  if (entrada.ativo !== undefined) novo.ativo = Boolean(entrada.ativo);
  if (entrada.hora !== undefined) {
    novo.hora = Number(entrada.hora);
    if (!Number.isInteger(novo.hora) || novo.hora < 0 || novo.hora > 11) throw new ErroApi(400, 'Escolha um dos horários da lista.');
  }
  if (entrada.emails !== undefined) {
    const lista = String(entrada.emails).split(/[,;\s]+/).filter(Boolean).map((e) => e.toLowerCase());
    const ruim = lista.find((e) => !EMAIL_VALIDO.test(e));
    if (ruim) throw new ErroApi(400, `E-mail inválido: ${ruim.slice(0, 60)}`);
    novo.emails = [...new Set(lista)];
    if (novo.emails.length > 3) throw new ErroApi(400, 'Use no máximo 3 e-mails.');
  }
  if (novo.ativo && !novo.emails.length) throw new ErroApi(400, 'Digite o e-mail que vai receber o fechamento.');
  return novo;
}

export function salvarAjustes(novo, agora = new Date()) {
  const ligou = novo.ativo && !lerAjustes().ativo;
  db.transaction(() => {
    configuracoes.gravarConfig(CHAVE, JSON.stringify(novo));
    if (ligou) { // o primeiro fechamento já pega o período em andamento; os de antes de ligar não saem
      const inicio = ultimoFim(novo.hora, agora).toISOString();
      const ja = configuracoes.lerConfig(CHAVE_ATE) || '';
      configuracoes.gravarConfig(CHAVE_ATE, ja > inicio && ja <= agora.toISOString() ? ja : inicio);
    }
  })();
  return lerAjustes();
}

// ---------- Fechar ----------

export function fecharPendentes(agora = new Date()) {
  const { ativo, hora } = lerAjustes();
  if (!ativo) return 0;
  let inicio = new Date(configuracoes.lerConfig(CHAVE_ATE) || NaN);
  // Sem marca, ou marca no futuro (o relógio do Windows estava adiantado e foi acertado): recomeça do período atual.
  if (Number.isNaN(inicio.getTime()) || inicio > agora) {
    inicio = ultimoFim(hora, agora);
    configuracoes.gravarConfig(CHAVE_ATE, inicio.toISOString());
  }
  let fechados = 0;
  for (let fim = proximoFim(hora, inicio); fim <= agora && fechados < POR_VEZ; fim = proximoFim(hora, inicio)) {
    const [de, ate] = [inicio.toISOString(), fim.toISOString()];
    const { resumo } = montar(inicio, fim);
    const movimento = resumo.pagamentos || resumo.tocadas || resumo.recados || resumo.vales;
    const velho = agora - fim > 12 * HORA_MS; // computador desligado há dias: período vazio não vira e-mail
    db.transaction(() => {
      db.prepare('INSERT INTO fechamentos (inicio_em, fim_em, recebido, pagamentos, tocadas, status, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(de, ate, resumo.arrecadado, resumo.pagamentos, resumo.tocadas, velho && !movimento ? 'sem_movimento' : 'pendente', agora.toISOString());
      fecharParcialAte(ate);
      configuracoes.gravarConfig(CHAVE_ATE, ate);
    })();
    inicio = fim;
    fechados++;
  }
  return fechados;
}

// ---------- Enviar ----------

const doBanco = (id) => {
  const linha = db.prepare('SELECT * FROM fechamentos WHERE id = ?').get(id);
  if (!linha) throw new ErroApi(404, 'Fechamento não encontrado');
  return linha;
};

function prepararEmail(inicio, fim, opcoes) {
  const r = montar(inicio, fim, opcoes);
  return { ...r, anexos: [{ nome: r.nomePdf, dados: gerarPdf(r.linhas, { rodape: r.rodape, titulo: r.assunto }) }] };
}

async function mandar(inicio, fim, opcoes) {
  const { emails } = lerAjustes();
  if (!emails.length) return { ok: false, motivo: 'falta o e-mail que recebe' };
  const { assunto, texto, html, anexos } = prepararEmail(inicio, fim, opcoes);
  const falhas = [];
  for (const para of emails) { // um endereço ruim não segura os outros
    const r = await email.enviar({ para, assunto, texto, html, anexos });
    if (!r.ok) falhas.push(r.motivo);
  }
  if (falhas.length === emails.length) return { ok: false, motivo: falhas[0] };
  return { ok: true, motivo: falhas.length ? `${falhas.length} endereço(s) não receberam: ${falhas[0]}` : '' };
}

async function mandarFechamento(linha, agora = new Date()) {
  const r = await mandar(new Date(linha.inicio_em), new Date(linha.fim_em));
  if (r.ok) {
    db.prepare("UPDATE fechamentos SET status = 'enviado', enviado_em = ?, erro = ? WHERE id = ?").run(agora.toISOString(), r.motivo || null, linha.id);
  } else if (linha.status === 'pendente') {
    const espera = Math.min(5 * 2 ** linha.tentativas, 60) * 60_000; // 5, 10, 20, 40 e depois 60 min
    const desistir = agora - new Date(linha.criado_em) > DESISTIR_MS;
    db.prepare('UPDATE fechamentos SET status = ?, tentativas = tentativas + 1, tentar_em = ?, erro = ? WHERE id = ?')
      .run(desistir ? 'falhou' : 'pendente', new Date(agora.getTime() + espera).toISOString(), r.motivo, linha.id);
    console.error(`[caixa] o e-mail do fechamento não saiu: ${r.motivo}`);
  }
  return r;
}

// Chamado a cada minuto. Um envio por vez, do mais antigo para o mais novo.
let ocupado = false;
export async function verificar(agora = new Date()) {
  if (ocupado) return;
  ocupado = true;
  try {
    fecharPendentes(agora);
    if (!lerAjustes().ativo || !email.configurado()) return; // esperam na fila até o dono preencher a conta
    const fila = db.prepare("SELECT * FROM fechamentos WHERE status = 'pendente' AND (tentar_em IS NULL OR tentar_em <= ?) ORDER BY fim_em LIMIT 10").all(agora.toISOString());
    for (const linha of fila) if (!(await mandarFechamento(linha, agora)).ok) break;
  } finally {
    ocupado = false;
  }
}

// ---------- Painel ----------

export function situacao(agora = new Date()) {
  const ajustes = lerAjustes();
  return {
    ajustes,
    conta: { configurada: email.configurado(), remetente: config.email.conta },
    proximo: ajustes.ativo ? proximoFim(ajustes.hora, agora).toISOString() : null,
    fechamentos: db.prepare('SELECT * FROM fechamentos ORDER BY fim_em DESC, id DESC LIMIT 60').all(),
  };
}

// Mostra como o e-mail chega, com o que entrou até agora. Não fecha nada.
export const enviarPrevia = (agora = new Date()) => mandar(ultimoFim(lerAjustes().hora, agora), agora, { previa: true });
export const reenviar = async (id) => mandarFechamento(doBanco(id));
export function pdf(id) {
  const linha = doBanco(id);
  return prepararEmail(new Date(linha.inicio_em), new Date(linha.fim_em)).anexos[0];
}
