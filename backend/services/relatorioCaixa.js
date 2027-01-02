import { config } from '../config.js';
import { db } from '../database.js';
import { COLUNAS } from './pdf.js';
import { resumoPeriodo } from './relatorio.js';

// Texto do fechamento de 12 horas: assunto, corpo curto do e-mail e as linhas do PDF completo.
const HORA_MS = 60 * 60_000;
const LIMITE = 600; // linhas de detalhe no PDF
const METODOS = { pix: 'Pix', cartao: 'Cartão', nota: 'Notas' };

const reais = (n) => `R$ ${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const d2 = (n) => String(n).padStart(2, '0');
const dia = (q) => `${d2(q.getDate())}/${d2(q.getMonth() + 1)}`;
const hora = (q) => `${d2(q.getHours())}:${d2(q.getMinutes())}`;
const extenso = (q) => `${q.toLocaleDateString('pt-BR', { weekday: 'long' })}, ${dia(q)}/${q.getFullYear()}`;
const quando = (iso) => { const q = new Date(iso); return `${dia(q)} ${hora(q)}`; };
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const pct = (parte, total) => (total ? `${Math.round((parte * 100) / total)}%` : '-');
const nomeMetodo = (m) => METODOS[m] ?? m;
const limpo = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const esq = (texto, n) => { const s = [...limpo(texto)]; return (s.length > n ? [...s.slice(0, n - 1), '…'] : s).join('').padEnd(n); };
const dir = (texto, n) => String(texto).padStart(n);

function quebrar(texto, recuo = '  ') {
  const linhas = [];
  let atual = '';
  for (const palavra of texto.split(' ')) {
    if (atual && atual.length + 1 + palavra.length > COLUNAS) { linhas.push(atual); atual = recuo + palavra; } else atual = atual ? `${atual} ${palavra}` : palavra;
  }
  return [...linhas, atual];
}

const buscar = (de, ate) => ({
  pagamentos: db.prepare(`
    SELECT p.valor, p.creditos, p.metodo, p.provedor, p.confirmado_em, s.origem, s.apelido
      FROM pagamentos p LEFT JOIN sessoes s ON s.id = p.session_id
     WHERE p.status = 'confirmado' AND p.confirmado_em >= ? AND p.confirmado_em < ? ORDER BY p.confirmado_em
  `).all(de, ate),
  tocadas: db.prepare(`
    SELECT h.tocado_em, h.creditos, h.cortesia, COALESCE(m.titulo, 'Música apagada do acervo') AS titulo, COALESCE(a.nome, '') AS artista
      FROM historico_reproducao h LEFT JOIN musicas m ON m.id = h.musica_id
      LEFT JOIN cds c ON c.id = m.cd_id LEFT JOIN artistas a ON a.id = c.artista_id
     WHERE h.tocado_em >= ? AND h.tocado_em < ? ORDER BY h.tocado_em
  `).all(de, ate),
  recados: db.prepare("SELECT texto, creditos, exibido_em FROM recados WHERE status IN ('exibindo', 'exibido') AND exibido_em >= ? AND exibido_em < ? ORDER BY exibido_em").all(de, ate),
  erros: db.prepare("SELECT COUNT(*) AS n FROM fila WHERE status = 'erro' AND criado_em >= ? AND criado_em < ?").get(de, ate).n,
  recadosEsperando: db.prepare("SELECT COUNT(*) AS n FROM recados WHERE status = 'pendente'").get().n,
});

function contar(lista, chaveDe, valorDe = () => 0) {
  const mapa = new Map();
  for (const item of lista) {
    const nome = chaveDe(item);
    const atual = mapa.get(nome) ?? { nome, vezes: 0, valor: 0 };
    atual.vezes++;
    atual.valor += valorDe(item);
    mapa.set(nome, atual);
  }
  return [...mapa.values()].sort((a, b) => b.valor - a.valor || b.vezes - a.vezes || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function montar(inicio, fim, { previa = false, agora = new Date() } = {}) {
  const [de, ate] = [inicio.toISOString(), fim.toISOString()];
  const resumo = resumoPeriodo(de, ate);
  const { pagamentos, tocadas, recados, erros, recadosEsperando } = buscar(de, ate);
  const teste = pagamentos.some((p) => p.provedor === 'mock') || config.pagamento.provedor === 'mock';
  const dividido = config.divisaoUsuario < 100;
  const local = config.nomeLocal;
  const periodo = `Das ${hora(inicio)} de ${extenso(inicio)}, às ${hora(fim)} de ${extenso(fim)}`;
  const formas = contar(pagamentos, (p) => nomeMetodo(p.metodo), (p) => p.valor);
  const origens = contar(pagamentos, (p) => (p.origem === 'celular' ? 'Celular do cliente' : 'Tela da máquina'), (p) => p.valor);
  const ranking = contar(tocadas, (t) => `${limpo(t.titulo)}\n${limpo(t.artista)}`);

  const semanaAntes = (q) => { const s = new Date(q); s.setDate(s.getDate() - 7); return s.toISOString(); };
  const antes = resumoPeriodo(semanaAntes(inicio), semanaAntes(fim));
  const variacao = antes.arrecadado ? Math.round(((resumo.arrecadado - antes.arrecadado) * 100) / antes.arrecadado) : 0;
  const comparacao = antes.pagamentos
    ? `Mesmo horário uma semana antes: ${reais(antes.arrecadado)} em ${plural(antes.pagamentos, 'pagamento', 'pagamentos')} (${variacao > 0 ? '+' : ''}${variacao}%).`
    : '';

  const horas = [];
  for (let h = inicio.getTime(); h < fim.getTime(); h += HORA_MS) {
    const [a, b] = [new Date(h).toISOString(), new Date(h + HORA_MS).toISOString()];
    const noBloco = pagamentos.filter((p) => p.confirmado_em >= a && p.confirmado_em < b);
    const q = new Date(h);
    horas.push({
      rotulo: `${dia(q)} ${d2(q.getHours())}h`, pagamentos: noBloco.length, valor: noBloco.reduce((s, p) => s + p.valor, 0),
      tocadas: tocadas.filter((t) => t.tocado_em >= a && t.tocado_em < b).length,
    });
  }

  const atencao = [];
  if (teste) atencao.push('MODO DE TESTE: os pagamentos são de mentira. Nenhum dinheiro entrou.');
  if (previa) atencao.push('Esta é uma prévia: o caixa continua aberto e só fecha na hora marcada.');
  if (erros) atencao.push(`${plural(erros, 'música não tocou', 'músicas não tocaram')} por defeito no arquivo ou no som.`);
  if (recadosEsperando) atencao.push(`${plural(recadosEsperando, 'recado espera', 'recados esperam')} a sua aprovação no painel, aba Recados.`);
  if (!resumo.pagamentos) atencao.push('Nenhum pagamento no período. Se a casa abriu, confira se o QR da TV está abrindo no celular.');

  // ---------- PDF ----------
  const linhas = [];
  const add = (texto = '', estilo = '') => linhas.push([estilo, texto]);
  const frase = (texto, estilo = '', recuo) => quebrar(texto, recuo).forEach((l) => add(l, estilo));
  const par = (a, va, b, vb) => add(`${esq(a, 24)}${dir(va, 20)}      ${esq(b, 24)}${dir(vb, 20)}`);

  add(local, 'titulo');
  add(previa ? 'PRÉVIA DO CAIXA DA JUKEBOX' : 'FECHAMENTO DO CAIXA DA JUKEBOX', 'negrito');
  frase(periodo, 'subtitulo');
  add(`Relatório gerado em ${dia(agora)}/${agora.getFullYear()} ${hora(agora)}.`, 'cinza');
  add();
  add('1. RESUMO', 'secao');
  par('Recebido', reais(resumo.arrecadado), 'Pagamentos', resumo.pagamentos);
  par('Valor médio', resumo.pagamentos ? reais(resumo.ticket_medio) : '-', 'Músicas tocadas', resumo.tocadas);
  par('Usado pelos clientes', reais(resumo.bruto), 'Recados no telão', resumo.recados);
  par('Créditos de cortesia', resumo.cortesia, 'Vales resgatados', resumo.vales);
  if (dividido) par(`Sua parte (${config.divisaoUsuario}%)`, reais(resumo.usuario), `Parte da casa (${100 - config.divisaoUsuario}%)`, reais(resumo.boate));
  if (comparacao) frase(comparacao);
  frase(`"Recebido" é o que os clientes pagaram, antes da taxa de quem processa o pagamento. "Usado" é a parte paga das músicas que tocaram e dos recados que foram ao ar${dividido ? ': a divisão é feita sobre ele' : ''}.`, 'cinza', '');
  add();

  const tabela = (titulo, nome, lista) => {
    add(titulo, 'secao');
    if (lista.length) {
      add(`${esq(nome, 40)}${dir('Pagamentos', 12)}${dir('Valor', 18)}${dir('Parte', 10)}`, 'cabecalho');
      for (const f of lista) add(`${esq(f.nome, 40)}${dir(f.vezes, 12)}${dir(reais(f.valor), 18)}${dir(pct(f.valor, resumo.arrecadado), 10)}`);
      add(`${esq('Total recebido', 40)}${dir(resumo.pagamentos, 12)}${dir(reais(resumo.arrecadado), 18)}${dir('100%', 10)}`, 'negrito');
    } else add('Nenhum pagamento.');
    add();
  };
  tabela('2. FORMAS DE PAGAMENTO', 'Forma', formas);
  tabela('3. DE ONDE VEIO', 'Onde o cliente pagou', origens);

  add('4. HORA A HORA', 'secao');
  const maior = Math.max(0, ...horas.map((h) => h.valor));
  add(`${esq('Hora', 12)}${dir('Pagamentos', 12)}${dir('Valor', 16)}${dir('Músicas', 10)}`, 'cabecalho');
  for (const h of horas) {
    const barra = h.valor ? '#'.repeat(Math.max(1, Math.round((h.valor * 40) / maior))) : '';
    add(`${esq(h.rotulo, 12)}${dir(h.pagamentos, 12)}${dir(reais(h.valor), 16)}${dir(h.tocadas, 10)}   ${barra}`, h.pagamentos || h.tocadas ? '' : 'cinza');
  }
  add();

  add(`5. MÚSICAS MAIS TOCADAS (${ranking.length})`, 'secao');
  if (ranking.length) add(`${dir('#', 3)}  ${esq('Música', 46)}${esq('Artista', 34)}${dir('Vezes', 8)}`, 'cabecalho');
  else add('Nenhuma música pedida por cliente.');
  ranking.slice(0, 100).forEach((m, i) => {
    const [titulo, artista] = m.nome.split('\n');
    add(`${dir(i + 1, 3)}  ${esq(titulo, 45)} ${esq(artista, 33)} ${dir(m.vezes, 8)}`);
  });
  if (ranking.length > 100) add(`     e mais ${ranking.length - 100}.`, 'cinza');
  add();

  const sobrou = (lista) => { if (lista.length > LIMITE) add(`E mais ${lista.length - LIMITE} que não couberam neste PDF.`, 'negrito'); };
  add(`6. PAGAMENTO POR PAGAMENTO (${pagamentos.length})`, 'secao');
  if (pagamentos.length) add(`${esq('Hora', 14)}${esq('Forma', 10)}${esq('Onde', 10)}${esq('Cliente', 30)}${dir('Créditos', 10)}${dir('Valor', 18)}`, 'cabecalho');
  else add('Nenhum pagamento.');
  for (const p of pagamentos.slice(0, LIMITE)) {
    add(`${esq(quando(p.confirmado_em), 14)}${esq(nomeMetodo(p.metodo), 10)}${esq(p.origem === 'celular' ? 'Celular' : 'Máquina', 10)}${esq(p.apelido || '-', 29)} ${dir(p.creditos, 10)}${dir(reais(p.valor), 18)}`);
  }
  sobrou(pagamentos);
  add();

  add(`7. MÚSICA POR MÚSICA (${tocadas.length})`, 'secao');
  if (tocadas.length) add(`${esq('Hora', 14)}${esq('Música', 40)}${esq('Artista', 27)}${dir('Pago', 6)}${dir('Grátis', 8)}`, 'cabecalho');
  else add('Nenhuma música pedida por cliente.');
  for (const t of tocadas.slice(0, LIMITE)) add(`${esq(quando(t.tocado_em), 14)}${esq(t.titulo, 39)} ${esq(t.artista, 26)} ${dir(t.creditos, 6)}${dir(t.cortesia, 8)}`);
  sobrou(tocadas);
  add();

  add(`8. RECADOS NO TELÃO (${recados.length})`, 'secao');
  for (const r of recados.slice(0, 100)) frase(`${quando(r.exibido_em)}  ${plural(r.creditos, 'crédito', 'créditos')}: ${limpo(r.texto)}`, '', ' '.repeat(13));
  if (!recados.length) add('Nenhum recado.');
  add();
  if (atencao.length) {
    add('PONTOS DE ATENÇÃO', 'secao');
    atencao.forEach((a) => frase(`- ${a}`));
    add();
  }
  const assinatura = 'Relatório automático da jukebox. Para mudar o horário ou parar de receber: painel do dono, aba Relatório.';
  frase(assinatura, 'cinza', '');

  // ---------- E-mail ----------
  const marca = `${dia(inicio)} ${hora(inicio)} a ${dia(fim)} ${hora(fim)}`;
  const corpo = [
    resumo.pagamentos
      ? `Recebeu ${reais(resumo.arrecadado)} em ${plural(resumo.pagamentos, 'pagamento', 'pagamentos')}. Valor médio ${reais(resumo.ticket_medio)}.`
      : 'Nenhum pagamento neste período.',
    `${plural(resumo.tocadas, 'música tocada', 'músicas tocadas')}${resumo.recados ? ` e ${plural(resumo.recados, 'recado', 'recados')} no telão` : ''}.`,
  ];
  if (dividido) corpo.push(`Sua parte (${config.divisaoUsuario}%): ${reais(resumo.usuario)}. Parte da casa: ${reais(resumo.boate)}.`);
  if (comparacao) corpo.push(comparacao);
  if (formas.length) {
    corpo.push('', 'COMO FOI PAGO', ...formas.map((f) => `- ${f.nome}: ${reais(f.valor)} em ${plural(f.vezes, 'pagamento', 'pagamentos')} (${pct(f.valor, resumo.arrecadado)})`));
    corpo.push('', 'HORA A HORA', ...horas.filter((h) => h.pagamentos).map((h) => `${h.rotulo}: ${plural(h.pagamentos, 'pagamento', 'pagamentos')}, ${reais(h.valor)}`));
  }
  if (ranking.length) corpo.push('', 'MAIS TOCADAS', ...ranking.slice(0, 5).map((m, i) => `${i + 1}. ${m.nome.replace('\n', ' — ')} (${m.vezes}x)`));
  if (atencao.length) corpo.push('', 'PONTOS DE ATENÇÃO', ...atencao.map((a) => `- ${a}`));
  corpo.push('', 'O relatório completo está no PDF anexo: pagamento por pagamento, música por música, hora a hora e recados.', '', assinatura);

  const noArquivo = (q) => `${q.getFullYear()}-${d2(q.getMonth() + 1)}-${d2(q.getDate())}-${d2(q.getHours())}h`;
  return {
    resumo,
    linhas,
    assunto: `${teste ? '[TESTE] ' : ''}${local}: ${previa ? 'prévia do caixa' : 'caixa fechado'} da jukebox (${marca}) — ${reais(resumo.arrecadado)} em ${plural(resumo.pagamentos, 'pagamento', 'pagamentos')}`,
    texto: [local, periodo, '', ...corpo].join('\n'),
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111;line-height:1.45"><p><b>${esc(local)}</b><br>${esc(periodo)}</p><div style="white-space:pre-wrap">${esc(corpo.join('\n'))}</div></div>`,
    rodape: `${local.slice(0, 40)} · caixa de ${marca}`,
    nomePdf: `caixa-${noArquivo(inicio)}-a-${noArquivo(fim)}.pdf`,
  };
}
