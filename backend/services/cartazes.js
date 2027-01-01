import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { agora, db, novoId } from '../database.js';
import { ErroApi } from '../erros.js';
import * as configuracoes from './configuracoes.js';
import { apagarArquivo, EXT_IMAGEM, moverArquivo } from './biblioteca.js';

// Propaganda na TV: combos, doses, eventos, avisos e imagens prontas (patrocinadores), em tela cheia. A imagem é pública (o monitor precisa
// dela); só o que está nesta pasta é servido.
fs.mkdirSync(config.cartazesDir, { recursive: true });

export const cartazesDir = config.cartazesDir;

const FORMATO_DATA = /^\d{4}-\d{2}-\d{2}$/;
const ultimaContagem = new Map(); // id -> instante da última exibição contada

const obterLinha = (id) => db.prepare('SELECT * FROM cartazes WHERE id = ?').get(id);

// Confere os primeiros bytes: o arquivo precisa ser mesmo uma imagem, não só ter o nome de uma.
function ehImagem(caminho) {
  const bytes = Buffer.alloc(12);
  const arquivo = fs.openSync(caminho, 'r');
  try { fs.readSync(arquivo, bytes, 0, 12, 0); } finally { fs.closeSync(arquivo); }
  const jpeg = bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF;
  const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]));
  const webp = bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP';
  return jpeg || png || webp;
}

function validarData(valor, nome) {
  if (valor === undefined || valor === null || valor === '') return null;
  if (!FORMATO_DATA.test(String(valor)) || Number.isNaN(new Date(`${valor}T00:00:00`).getTime())) {
    throw new ErroApi(400, `${nome}: use o formato AAAA-MM-DD.`);
  }
  return String(valor);
}

function validarSegundos(valor) {
  if (valor === undefined || valor === null || valor === '') return 10;
  const segundos = Number(valor);
  if (!Number.isInteger(segundos) || segundos < 5 || segundos > 60) throw new ErroApi(400, 'Tempo na tela: de 5 a 60 segundos.');
  return segundos;
}

const textoCurto = (valor, limite) => String(valor ?? '').replace(/\s+/g, ' ').trim().slice(0, limite);

function validarPeriodo(inicio, fim) {
  if (inicio && fim && fim < inicio) throw new ErroApi(400, 'A data final não pode ser antes da inicial.');
}

const vigente = (c, hoje) => Boolean(c.ativo) && (!c.inicio_em || c.inicio_em <= hoje) && (!c.fim_em || c.fim_em >= hoje);

const TIPOS = ['imagem', 'combo', 'doses', 'evento', 'aviso'];
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const EVENTO_DEPOIS_MS = 6 * 60 * 60_000; // o anúncio do evento sai do ar sozinho 6 h depois de começar
const MAX_ITENS = 8;

const lerItens = (c) => { try { return JSON.parse(c.itens); } catch { return []; } };

// "Happy hour": só dentro do horário (pode atravessar a meia-noite). Evento que já passou sai do ar.
const noAr = (c, data = new Date()) => vigente(c, data.toLocaleDateString('sv-SE'))
  && (!c.hora_inicio || !c.hora_fim || configuracoes.dentroDaJanela(c.hora_inicio, c.hora_fim, data))
  && (!c.evento_em || new Date(c.evento_em).getTime() + EVENTO_DEPOIS_MS > data.getTime());

const paraTela = (c) => ({
  id: c.id, tipo: c.tipo, titulo: c.titulo, imagem: c.imagem ? `/cartazes/${c.imagem}` : null, legenda: c.legenda,
  segundos: c.segundos, preco: c.preco, itens: lerItens(c), evento_em: c.evento_em, maiores_18: Boolean(c.maiores_18),
});

const todos = () => db.prepare('SELECT * FROM cartazes ORDER BY criado_em').all();

export function listar() {
  return todos().map((c) => ({ ...c, ...paraTela(c), url: c.imagem ? `/cartazes/${c.imagem}` : null, no_ar: noAr(c) }));
}

// O que o monitor recebe: só as propagandas que valem agora, e nada se o recurso estiver desligado.
export function publico() {
  const { ativo, intervalo, por_vez: porVez } = configuracoes.lerCartazes();
  return { ativo, intervalo, por_vez: porVez, cartazes: ativo ? todos().filter((c) => noAr(c)).map(paraTela) : [] };
}

export function obterParaTela(id) {
  const c = obterLinha(id);
  if (!c) throw new ErroApi(404, 'Propaganda não encontrada');
  return paraTela(c);
}

// Preço como aparece na TV: "89,9", "R$ 89,90" e 89.9 viram "89,90".
function validarPreco(valor, nome = 'Preço') {
  const texto = String(valor ?? '').replace(/r\$/i, '').trim();
  if (!texto) return null;
  const numero = Number(texto.includes(',') ? texto.replace(/\./g, '').replace(',', '.') : texto);
  if (!Number.isFinite(numero) || numero <= 0 || numero > 99_999) throw new ErroApi(400, `${nome}: informe um valor como 89,90.`);
  return numero.toFixed(2).replace('.', ',');
}

function validarItens(bruto) {
  let lista = bruto ?? [];
  if (typeof lista === 'string') {
    try { lista = JSON.parse(lista || '[]'); } catch { throw new ErroApi(400, 'Lista de itens inválida.'); }
  }
  if (!Array.isArray(lista)) throw new ErroApi(400, 'Lista de itens inválida.');
  const itens = lista.map((i) => ({ nome: textoCurto(i?.nome, 40), preco: validarPreco(i?.preco, `Preço de "${textoCurto(i?.nome, 40)}"`) }))
    .filter((i) => i.nome);
  if (itens.length > MAX_ITENS) throw new ErroApi(400, `Até ${MAX_ITENS} itens por propaganda (mais que isso não dá para ler na TV).`);
  return itens;
}

function validarHora(valor, nome) {
  if (!valor) return null;
  if (!HORA.test(String(valor))) throw new ErroApi(400, `${nome}: use o formato HH:MM.`);
  return String(valor);
}

function validarEvento(valor) {
  if (!valor) return null;
  const texto = String(valor).slice(0, 16);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(texto) || Number.isNaN(new Date(texto).getTime())) throw new ErroApi(400, 'Data do evento inválida.');
  return texto;
}

const verdadeiro = (valor) => valor === true || valor === 1 || valor === '1' || valor === 'true';

// Junta o que veio com o que já existia e confere tudo de uma vez (criar = atualizar a partir do zero).
function montar(entrada, atual = {}) {
  const pegar = (campo, tratar) => (entrada[campo] !== undefined ? tratar(entrada[campo]) : atual[campo] ?? tratar(undefined));
  const c = {
    titulo: pegar('titulo', (v) => textoCurto(v, 80)),
    legenda: pegar('legenda', (v) => textoCurto(v, 120) || null),
    segundos: pegar('segundos', validarSegundos),
    inicio_em: pegar('inicio_em', (v) => validarData(v, 'Data inicial')),
    fim_em: pegar('fim_em', (v) => validarData(v, 'Data final')),
    ativo: pegar('ativo', (v) => (v === undefined || verdadeiro(v) ? 1 : 0)),
    tipo: pegar('tipo', (v) => v || 'imagem'),
    preco: pegar('preco', (v) => validarPreco(v)),
    itens: entrada.itens !== undefined ? JSON.stringify(validarItens(entrada.itens)) : atual.itens ?? '[]',
    evento_em: pegar('evento_em', validarEvento),
    hora_inicio: pegar('hora_inicio', (v) => validarHora(v, 'Mostrar a partir das')),
    hora_fim: pegar('hora_fim', (v) => validarHora(v, 'Mostrar até as')),
    maiores_18: pegar('maiores_18', (v) => (verdadeiro(v) ? 1 : 0)),
  };
  if (!c.titulo) throw new ErroApi(400, 'Dê um título para a propaganda.');
  if (!TIPOS.includes(c.tipo)) throw new ErroApi(400, 'Tipo de propaganda inválido.');
  validarPeriodo(c.inicio_em, c.fim_em);
  if (Boolean(c.hora_inicio) !== Boolean(c.hora_fim)) throw new ErroApi(400, 'Preencha os dois horários ou deixe os dois em branco.');
  if (c.tipo === 'doses' && !lerItens(c).length) throw new ErroApi(400, 'Coloque pelo menos uma dose na lista.');
  if (c.tipo === 'evento' && !c.evento_em) throw new ErroApi(400, 'Informe o dia e a hora do evento.');
  return c;
}

const CAMPOS = ['titulo', 'legenda', 'segundos', 'inicio_em', 'fim_em', 'ativo', 'tipo', 'preco', 'itens', 'evento_em', 'hora_inicio', 'hora_fim', 'maiores_18'];

export function criar({ arquivoTemporario, nomeOriginal, ...entrada }) {
  const c = montar(entrada);
  const id = novoId();
  let nome = '';
  if (arquivoTemporario) {
    const extensao = path.extname(nomeOriginal ?? '').toLowerCase();
    if (!EXT_IMAGEM.has(extensao) || !ehImagem(arquivoTemporario)) throw new ErroApi(400, 'Envie uma imagem JPG, PNG ou WebP.');
    nome = `${id}${extensao}`;
    moverArquivo(arquivoTemporario, path.join(config.cartazesDir, nome));
  } else if (c.tipo === 'imagem') throw new ErroApi(400, 'Escolha a imagem da propaganda.');
  db.prepare(`INSERT INTO cartazes (id, imagem, criado_em, ${CAMPOS.join(', ')}) VALUES (@id, @imagem, @criado_em, ${CAMPOS.map((k) => `@${k}`).join(', ')})`)
    .run({ ...c, id, imagem: nome, criado_em: agora() });
  return obterLinha(id);
}

export function atualizar(id, entrada = {}) {
  const atual = obterLinha(id);
  if (!atual) throw new ErroApi(404, 'Propaganda não encontrada');
  const c = montar(entrada, atual);
  if (c.tipo === 'imagem' && !atual.imagem) throw new ErroApi(400, 'Essa propaganda não tem imagem.');
  db.prepare(`UPDATE cartazes SET ${CAMPOS.map((k) => `${k} = @${k}`).join(', ')} WHERE id = @id`).run({ ...c, id });
  return obterLinha(id);
}

export function remover(id) {
  const cartaz = obterLinha(id);
  if (!cartaz) throw new ErroApi(404, 'Cartaz não encontrado');
  db.prepare('DELETE FROM cartazes WHERE id = ?').run(id);
  const caminho = path.resolve(config.cartazesDir, cartaz.imagem); // sem imagem = a própria pasta: não apaga nada
  if (caminho.startsWith(config.cartazesDir + path.sep)) apagarArquivo(caminho);
}

// O monitor avisa cada vez que mostra um cartaz: serve de prova para quem paga o espaço.
// Ignora repetição em menos de 3 s (aba recarregando, dois monitores no mesmo instante contam como um).
export function registrarExibicao(id) {
  const agoraMs = Date.now();
  if (agoraMs - (ultimaContagem.get(id) ?? 0) < 3000) return false;
  const resultado = db.prepare('UPDATE cartazes SET exibicoes = exibicoes + 1 WHERE id = ?').run(id);
  if (resultado.changes) ultimaContagem.set(id, agoraMs);
  return resultado.changes > 0;
}
