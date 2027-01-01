import { db, normalizar } from '../database.js';
import { lerPrecoLancamento } from './configuracoes.js';

// Música ou CD ocultos pelo dono nunca aparecem pro cliente (nem tocam na playlist automática).
export const VISIVEL = 'm.oculta = 0 AND c.oculto = 0';

// Preço em créditos que o cliente paga: o da música, ou o preço de lançamento se o CD ainda está em LANÇAMENTOS
// e este for maior. É a mesma conta no que a tela mostra e no que a fila cobra.
export const precoEfetivo = (musica, precoLancamento = lerPrecoLancamento()) =>
  musica.cd_status === 'novo' ? Math.max(musica.creditos, precoLancamento) : musica.creditos;

const comPreco = (musicas) => {
  const lancamento = lerPrecoLancamento();
  const ajustar = (m) => (m ? { ...m, creditos_base: m.creditos, creditos: precoEfetivo(m, lancamento) } : m);
  return Array.isArray(musicas) ? musicas.map(ajustar) : ajustar(musicas);
};

const MUSICA_SELECT = `
  SELECT m.id, m.titulo, m.duracao, m.creditos, m.vezes_tocada, m.cd_id, m.oculta, c.oculto AS cd_oculto,
         c.status AS cd_status, c.titulo AS cd, COALESCE(m.capa, c.capa) AS capa,
         a.id AS artista_id, a.nome AS artista,
         cat.id AS categoria_id, cat.nome AS categoria, cat.icone, cat.cor
    FROM musicas m
    JOIN cds c ON c.id = m.cd_id
    JOIN artistas a ON a.id = c.artista_id
    JOIN categorias cat ON cat.id = c.categoria_id
`;

const CD_SELECT = `
  SELECT c.id, c.titulo, c.ano, c.capa, c.status, c.data_lancamento,
         a.id AS artista_id, a.nome AS artista,
         cat.id AS categoria_id, cat.nome AS categoria, cat.icone, cat.cor,
         (SELECT COUNT(*) FROM musicas m WHERE m.cd_id = c.id AND m.oculta = 0) AS total_musicas
    FROM cds c
    JOIN artistas a ON a.id = c.artista_id
    JOIN categorias cat ON cat.id = c.categoria_id
`;

const DIA_MS = 24 * 60 * 60 * 1000;

function comContagem(cd) {
  if (cd.status === 'novo') {
    cd.dias_restantes = Math.max(0, Math.ceil((Date.parse(cd.data_lancamento) - Date.now()) / DIA_MS));
  }
  return cd;
}

// CDs 'novo' só aparecem em LANÇAMENTOS; ao virar 'lancado' passam a aparecer nas categorias.
export function listarCategorias() {
  return db.prepare(`
    SELECT cat.id, cat.nome, cat.icone, cat.cor,
           (SELECT COUNT(DISTINCT c.artista_id) FROM cds c
             WHERE c.categoria_id = cat.id AND c.status = 'lancado' AND c.oculto = 0) AS total_artistas
      FROM categorias cat
     WHERE total_artistas > 0
     ORDER BY cat.nome
  `).all();
}

export function obterCategoria(id) {
  return db.prepare('SELECT id, nome, icone, cor FROM categorias WHERE id = ?').get(id);
}

export function artistasDaCategoria(categoriaId) {
  return db.prepare(`
    SELECT a.id, a.nome, a.foto,
           (SELECT c.capa FROM cds c WHERE c.artista_id = a.id AND c.oculto = 0 AND c.capa IS NOT NULL ORDER BY c.ano DESC LIMIT 1) AS capa,
           (SELECT COUNT(*) FROM cds c
             WHERE c.artista_id = a.id AND c.categoria_id = @categoria AND c.status = 'lancado' AND c.oculto = 0) AS total_cds
      FROM artistas a
     WHERE total_cds > 0
     ORDER BY a.nome
  `).all({ categoria: categoriaId });
}

export function obterArtista(id) {
  return db.prepare(`
    SELECT a.id, a.nome, a.foto, a.categoria_id, cat.nome AS categoria, cat.icone, cat.cor
      FROM artistas a JOIN categorias cat ON cat.id = a.categoria_id
     WHERE a.id = ?
  `).get(id);
}

// Artista com a capa de um CD dele, para as listas do celular.
export function resumoDoArtista(id) {
  return db.prepare(`
    SELECT a.id, a.nome, cat.icone, cat.cor,
           (SELECT c.capa FROM cds c WHERE c.artista_id = a.id AND c.oculto = 0 AND c.capa IS NOT NULL ORDER BY c.ano DESC LIMIT 1) AS capa
      FROM artistas a JOIN categorias cat ON cat.id = a.categoria_id WHERE a.id = ?
  `).get(id);
}

export function cdsDoArtista(artistaId) {
  return db.prepare(`${CD_SELECT} WHERE c.artista_id = ? AND c.status = 'lancado' AND c.oculto = 0 ORDER BY c.ano DESC, c.titulo`)
    .all(artistaId).map(comContagem);
}

// Todos os CDs que o cliente pode escolher, na ordem da máquina (ritmo, artista, ano, título). O número do CD na
// tela é a posição nesta lista. Lançamentos entram também (na máquina não há aba separada).
export function todosOsCds() {
  return db.prepare(`${CD_SELECT} WHERE c.oculto = 0 ORDER BY cat.nome, a.nome, c.ano, c.titulo`).all()
    .filter((cd) => cd.total_musicas > 0).map(comContagem);
}

export function obterCd(id) {
  const cd = db.prepare(`${CD_SELECT} WHERE c.id = ? AND c.oculto = 0`).get(id);
  return cd ? comContagem(cd) : null;
}

export function lancamentos() {
  return db.prepare(`${CD_SELECT} WHERE c.status = 'novo' AND c.oculto = 0 ORDER BY c.data_lancamento`).all().map(comContagem);
}

export function musicasDoCd(cdId) {
  return comPreco(db.prepare(`${MUSICA_SELECT} WHERE m.cd_id = ? AND m.oculta = 0 ORDER BY m.rowid`).all(cdId));
}

// Todas as músicas do artista de uma vez (no celular ninguém quer abrir CD por CD).
export function musicasDoArtista(artistaId) {
  return comPreco(db.prepare(`${MUSICA_SELECT} WHERE a.id = ? AND ${VISIVEL} ORDER BY m.vezes_tocada DESC, m.titulo LIMIT 300`).all(artistaId));
}

export function obterMusica(id) {
  return comPreco(db.prepare(`${MUSICA_SELECT} WHERE m.id = ?`).get(id));
}

// Músicas que esta sessão pediu por último (sem repetir), pra pedir de novo com um toque.
export function pedidosRecentes(sessionId, limite = 6) {
  const ids = db.prepare(`
    SELECT musica_id FROM fila WHERE session_id = ? AND status <> 'erro'
     GROUP BY musica_id ORDER BY MAX(criado_em) DESC LIMIT ?
  `).all(sessionId, limite).map((linha) => linha.musica_id);
  return ids.map((id) => obterMusica(id)).filter((m) => m && !m.oculta && !m.cd_oculto);
}

export function topTocadas(limite = 5) {
  return comPreco(db.prepare(`${MUSICA_SELECT} WHERE m.vezes_tocada > 0 AND ${VISIVEL} ORDER BY m.vezes_tocada DESC, m.titulo LIMIT ?`)
    .all(limite));
}

// As mais tocadas de um ritmo (as nunca tocadas vêm depois, sorteadas, para a lista nunca ficar vazia).
export function topDaCategoria(categoriaId, limite = 30) {
  return comPreco(db.prepare(`${MUSICA_SELECT} WHERE cat.id = ? AND ${VISIVEL} ORDER BY m.vezes_tocada DESC, RANDOM() LIMIT ?`)
    .all(categoriaId, limite));
}

// Sorteia entre as mais tocadas; sem histórico ainda, sorteia do acervo todo.
export function sugestoes(quantidade = 4) {
  return comPreco(db.prepare(`
    SELECT * FROM (${MUSICA_SELECT} WHERE ${VISIVEL} ORDER BY m.vezes_tocada DESC, RANDOM() LIMIT 20)
     ORDER BY RANDOM() LIMIT ?
  `).all(quantidade));
}

const escaparLike = (texto) => texto.replace(/[\\%_]/g, '\\$&');

// Cada palavra da busca precisa aparecer em algum de: música, artista, CD ou categoria.
// A ordem privilegia o título certo (e o artista certo) antes de "quem tocou mais":
// uma música pouco tocada com o nome exato aparece na frente de um hit que só menciona a palavra.
// `incluirOcultas` é só do admin (pra achar e reexibir o que ele escondeu).
export function buscar(termo, categoriaId, { incluirOcultas = false } = {}) {
  const palavras = normalizar(termo).split(/\s+/).filter(Boolean).slice(0, 6);
  if (!palavras.length || palavras.join('').length < 2) return [];

  const frase = palavras.join(' ');
  const fraseLike = escaparLike(frase);
  const likes = palavras.map((p) => `%${escaparLike(p)}%`);
  const pontosNoTitulo = palavras.map(() => `(CASE WHEN norm(m.titulo) LIKE ? ESCAPE '\\' THEN 18 ELSE 0 END)`).join(' + ');
  const pontosNoArtista = palavras.map(() => `(CASE WHEN norm(a.nome) LIKE ? ESCAPE '\\' THEN 8 ELSE 0 END)`).join(' + ');
  // "artista + música" (ex.: "chitaozinho evidencias"): o título igual a uma das palavras
  // e o artista igual à outra sobem juntos, mesmo que a frase inteira não esteja no título.
  const tituloIgualPalavra = palavras.map(() => `(CASE WHEN norm(m.titulo) = ? THEN 110 ELSE 0 END)`).join(' + ');
  const artistaIgualPalavra = palavras.map(() => `(CASE WHEN norm(a.nome) = ? THEN 70 ELSE 0 END)`).join(' + ');
  const relevancia = `
    (CASE WHEN norm(m.titulo) = ? THEN 140 ELSE 0 END)
    + (CASE WHEN norm(m.titulo) LIKE ? ESCAPE '\\' THEN 80 ELSE 0 END)
    + (CASE WHEN norm(m.titulo) LIKE ? ESCAPE '\\' THEN 50 ELSE 0 END)
    + (CASE WHEN norm(a.nome) = ? THEN 60 ELSE 0 END)
    + (CASE WHEN norm(a.nome) LIKE ? ESCAPE '\\' THEN 24 ELSE 0 END)
    + (CASE WHEN norm(c.titulo) = ? THEN 16 ELSE 0 END)
    + ${pontosNoTitulo}
    + ${pontosNoArtista}
    + ${tituloIgualPalavra}
    + ${artistaIgualPalavra}
    + MIN(m.vezes_tocada, 12)
  `;

  const condicoes = palavras.map(
    () => `norm(m.titulo || ' ' || a.nome || ' ' || c.titulo || ' ' || cat.nome) LIKE ? ESCAPE '\\'`,
  );
  const parametros = [...likes];
  if (categoriaId) {
    condicoes.push('cat.id = ?');
    parametros.push(categoriaId);
  }
  if (!incluirOcultas) condicoes.push(VISIVEL);

  return comPreco(db.prepare(`
    ${MUSICA_SELECT}
     WHERE ${condicoes.join(' AND ')}
     ORDER BY ${relevancia} DESC, m.vezes_tocada DESC, m.titulo
     LIMIT 60
  `).all(
    ...parametros,
    frase,
    `${fraseLike}%`,
    `%${fraseLike}%`,
    frase,
    `%${fraseLike}%`,
    frase,
    ...likes,
    ...likes,
    ...palavras,
    ...palavras,
  ));
}

// Favoritas do celular: devolve só o que ainda está visível, na ordem pedida.
export function porIds(ids, maximo = 30) {
  const unicos = [];
  for (const id of ids) {
    if (typeof id !== 'string') continue;
    const limpo = id.trim();
    if (!limpo || limpo.length > 80 || unicos.includes(limpo)) continue;
    unicos.push(limpo);
    if (unicos.length >= maximo) break;
  }
  if (!unicos.length) return [];

  const linhas = comPreco(db.prepare(`
    ${MUSICA_SELECT} WHERE m.id IN (${unicos.map(() => '?').join(',')}) AND ${VISIVEL}
  `).all(...unicos));
  const porId = new Map(linhas.map((m) => [m.id, m]));
  return unicos.map((id) => porId.get(id)).filter(Boolean);
}
