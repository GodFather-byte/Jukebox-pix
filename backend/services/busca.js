import { db, normalizar } from '../database.js';
import * as catalogo from './catalogo.js';

// Pesquisa do celular, feita para responder a cada letra. O acervo fica num índice na memória (com 30 mil músicas, a
// busca no banco levaria tempo demais por letra) e perdoa erro de digitação: "evidensias" acha "Evidências".

const IDADE_MINIMA_MS = 20_000; // música nova ou escondida no painel aparece na busca em até 20 s
const limpar = (texto) => normalizar(texto).replace(/[^a-z0-9]+/g, ' ').trim();

let indice = null;
function obterIndice() {
  const mudancas = db.prepare('SELECT total_changes() AS n').get().n;
  if (indice && (indice.mudancas === mudancas || Date.now() - indice.em < IDADE_MINIMA_MS)) return indice;
  const musicas = db.prepare(`
    SELECT m.id, m.titulo, m.vezes_tocada, c.id AS cd_id, c.titulo AS cd, a.id AS artista_id, a.nome AS artista, cat.id AS genero_id, cat.nome AS genero
      FROM musicas m JOIN cds c ON c.id = m.cd_id JOIN artistas a ON a.id = c.artista_id JOIN categorias cat ON cat.id = c.categoria_id
     WHERE ${catalogo.VISIVEL}
  `).all().map((m) => {
    const [titulo, artista, cd, genero] = [limpar(m.titulo), limpar(m.artista), limpar(m.cd), limpar(m.genero)];
    // O espaço na frente permite achar "começo de palavra" com um includes simples.
    return { ...m, titulo, artista, cd, genero, tudo: ` ${titulo} ${artista} ${cd} ${genero}` };
  });
  const palavras = new Set();
  for (const m of musicas) for (const p of m.tudo.split(' ')) if (p.length >= 3) palavras.add(p);
  indice = { musicas, palavras: [...palavras], mudancas, em: Date.now() };
  return indice;
}

// Distância de edição (troca de letras vizinhas conta 1), desistindo assim que passa do máximo.
// Compara com o COMEÇO da palavra, porque quem digita ainda não terminou.
function distanciaDoComeco(digitado, palavra, maximo) {
  const alvo = palavra.slice(0, digitado.length + maximo);
  let antes = null;
  let linha = Array.from({ length: alvo.length + 1 }, (_, i) => i);
  for (let i = 1; i <= digitado.length; i++) {
    const nova = [i];
    let menor = i;
    for (let j = 1; j <= alvo.length; j++) {
      const troca = digitado[i - 1] === alvo[j - 1] ? 0 : 1;
      let v = Math.min(linha[j] + 1, nova[j - 1] + 1, linha[j - 1] + troca);
      if (antes && i > 1 && j > 1 && digitado[i - 1] === alvo[j - 2] && digitado[i - 2] === alvo[j - 1]) v = Math.min(v, antes[j - 2] + 1);
      nova.push(v);
      if (v < menor) menor = v;
    }
    if (menor > maximo) return Infinity;
    antes = linha;
    linha = nova;
  }
  return Math.min(...linha);
}

// A palavra do acervo mais parecida com a digitada; ela mesma se já existir; null se nada chega perto.
function corrigir(digitado, palavras) {
  if (palavras.some((p) => p.startsWith(digitado))) return digitado;
  if (digitado.length < 4) return null;
  const maximo = digitado.length >= 7 ? 2 : 1;
  let melhor = null;
  let menor = maximo + 1;
  for (const p of palavras) {
    if (Math.abs(p.length - digitado.length) > 8) continue;
    const d = distanciaDoComeco(digitado, p, maximo) + Math.abs(p.length - digitado.length) / 100;
    if (d < menor) { menor = d; melhor = p; }
  }
  return melhor;
}

function pontuar(m, termos, frase) {
  let pontos = Math.min(m.vezes_tocada, 20);
  if (m.titulo === frase) pontos += 200;
  else if (m.titulo.startsWith(frase)) pontos += 110;
  else if (` ${m.titulo}`.includes(` ${frase}`)) pontos += 70;
  if (m.artista === frase) pontos += 90;
  else if (m.artista.startsWith(frase)) pontos += 50;
  for (const t of termos) {
    if (` ${m.titulo}`.includes(` ${t}`)) pontos += 30;
    if (` ${m.artista}`.includes(` ${t}`)) pontos += 22;
    if (` ${m.cd}`.includes(` ${t}`)) pontos += 4;
  }
  return pontos;
}

function procurar(musicas, termos) {
  const frase = termos.join(' ');
  // Uma ou duas letras: só começo de palavra, no título ou no artista (senão qualquer coisa serviria).
  const curto = frase.length < 3;
  const serve = curto
    ? (m) => ` ${m.titulo} ${m.artista}`.includes(` ${frase}`)
    : (m) => termos.every((t) => (t.length < 3 ? m.tudo.includes(` ${t}`) : m.tudo.includes(t)));
  return musicas.filter(serve).map((m) => ({ m, pontos: pontuar(m, termos, frase) }))
    .sort((a, b) => b.pontos - a.pontos || a.m.titulo.localeCompare(b.m.titulo));
}

const VAZIO = { resultados: [], artistas: [], cds: [], generos: [], corrigido: null };

export function aoDigitar(texto) {
  let termos = limpar(texto).split(' ').filter(Boolean).slice(0, 8);
  if (!termos.length) return VAZIO;
  const { musicas, palavras } = obterIndice();

  let achados = procurar(musicas, termos);
  let corrigido = null;
  if (!achados.length) {
    const novos = termos.map((t) => corrigir(t, palavras));
    if (novos.every(Boolean) && novos.join(' ') !== termos.join(' ')) {
      termos = novos;
      achados = procurar(musicas, termos);
      if (achados.length) corrigido = termos.join(' ');
    }
  }

  // Artistas, CDs e ritmos cujo NOME bate com o que foi digitado, na ordem em que as músicas deles apareceram.
  const juntar = (chave, campo, maximo) => {
    const ids = new Set();
    for (const { m } of achados) {
      if (ids.size >= maximo) break;
      if (termos.every((t) => ` ${m[campo]}`.includes(` ${t}`))) ids.add(m[chave]);
    }
    return [...ids];
  };
  return {
    // porIds confere de novo no banco: música escondida agora há pouco não aparece.
    resultados: catalogo.porIds(achados.slice(0, 40).map(({ m }) => m.id), 40),
    artistas: juntar('artista_id', 'artista', 6).map((id) => catalogo.resumoDoArtista(id)).filter(Boolean),
    cds: juntar('cd_id', 'cd', 6).map((id) => catalogo.obterCd(id)).filter(Boolean),
    generos: juntar('genero_id', 'genero', 2).map((id) => catalogo.obterCategoria(id)).filter(Boolean),
    corrigido,
  };
}
