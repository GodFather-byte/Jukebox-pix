import zlib from 'node:zlib';

// PDF A4 do relatório que vai anexo no e-mail, no mesmo desenho do PDF do PDV da casa: tudo em Courier, então as
// colunas alinham por contagem de letras. Recebe pares [estilo, texto]:
//   titulo, subtitulo, secao, cabecalho (repetido se a seção passar de folha), negrito, cinza ou '' (normal).
export const COLUNAS = 95;
const LINHAS_POR_PAGINA = 67;
const [ESQUERDA, DIREITA, TOPO, PASSO] = [40, 555, 800, 11];
const FONTES = { '': ['F1', 9], negrito: ['F2', 9], cinza: ['F1', 9], cabecalho: ['F2', 9], secao: ['F2', 10], subtitulo: ['F1', 10], titulo: ['F2', 14] };

// Letras fora do Latin-1 que o PDF aceita (WinAnsi). O que não existe vira "?".
const WINANSI = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };
const literal = (texto) => [...String(texto).normalize('NFC')].map((c) => {
  const n = c.codePointAt(0);
  if (n < 32 || n === 127) return ' ';
  if (n < 127 || (n >= 160 && n <= 255)) return '\\()'.includes(c) ? `\\${c}` : c;
  return WINANSI[c] ? String.fromCharCode(WINANSI[c]) : '?';
}).join('');

const altura = (estilo) => (estilo === 'titulo' ? 2 : 1);

function paginar(linhas) {
  const paginas = [[]];
  let ocupadas = 0;
  let secao = null;
  let cabecalho = null;
  const novaFolha = () => {
    paginas.push([]);
    if (secao) paginas.at(-1).push(['negrito', `${secao} (continuação)`]);
    if (secao && cabecalho) paginas.at(-1).push(['cabecalho', cabecalho]);
    ocupadas = paginas.at(-1).length;
  };
  for (const [estilo, texto] of linhas) {
    if (estilo === 'secao') {
      secao = null;
      cabecalho = null;
      if (ocupadas + 4 > LINHAS_POR_PAGINA) novaFolha(); // seção nunca começa no pé da folha
      secao = texto;
    } else if (ocupadas + altura(estilo) > LINHAS_POR_PAGINA) novaFolha();
    if (estilo === 'cabecalho') cabecalho = texto;
    paginas.at(-1).push([estilo, texto]);
    ocupadas += altura(estilo);
  }
  return paginas;
}

function desenhar(pagina, rodape, numero, total) {
  const comandos = [];
  const escrever = (fonte, tamanho, cor, x, y, texto) => comandos.push(`${cor} g BT /${fonte} ${tamanho} Tf 1 0 0 1 ${x} ${y} Tm (${literal(texto)}) Tj ET`);
  const regua = (y) => comandos.push(`0.55 G 0.5 w ${ESQUERDA} ${y} m ${DIREITA} ${y} l S`);
  let y = TOPO;
  for (const [estilo, texto] of pagina) {
    const [fonte, tamanho] = FONTES[estilo] ?? FONTES[''];
    if (estilo === 'titulo') y -= 5;
    if (texto.trim()) escrever(fonte, tamanho, estilo === 'cinza' ? 0.38 : 0, ESQUERDA, y, [...texto].slice(0, estilo === 'titulo' ? 61 : COLUNAS).join(''));
    if (estilo === 'secao') regua(y - 3);
    y -= PASSO + (estilo === 'titulo' ? 6 : 0);
  }
  regua(46);
  const folha = `Página ${numero} de ${total}`;
  escrever('F1', 8, 0.38, ESQUERDA, 34, rodape.slice(0, 80));
  escrever('F1', 8, 0.38, (DIREITA - folha.length * 4.8).toFixed(1), 34, folha);
  return Buffer.from(comandos.join('\n'), 'latin1');
}

export function gerarPdf(linhas, { rodape = '', titulo = 'Relatório' } = {}) {
  const paginas = paginar(linhas);
  const primeira = 6 + paginas.length; // 1 catálogo, 2 lista de folhas, 3 e 4 fontes, 5 dados, conteúdos e folhas
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${primeira + i} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Title <FEFF${Buffer.from(titulo, 'utf16le').swap16().toString('hex')}> >>`,
    ...paginas.map((p, i) => {
      const fluxo = zlib.deflateSync(desenhar(p, rodape, i + 1, paginas.length));
      return Buffer.concat([Buffer.from(`<< /Length ${fluxo.length} /Filter /FlateDecode >>\nstream\n`), fluxo, Buffer.from('\nendstream')]);
    }),
    ...paginas.map((_, i) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${6 + i} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`),
  ];
  const pecas = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  let posicao = pecas[0].length;
  const posicoes = objetos.map((corpo, i) => {
    const inicio = posicao;
    const peca = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.from(corpo), Buffer.from('\nendobj\n')]);
    pecas.push(peca);
    posicao += peca.length;
    return inicio;
  });
  pecas.push(Buffer.from(`xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${posicoes.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`
    + `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${posicao}\n%%EOF\n`));
  return Buffer.concat(pecas);
}
