// A música que o cliente escolheu sem ter crédito: fica guardada no aparelho enquanto ele paga o Pix
// e entra na fila sozinha quando o saldo chega (ver PedidoPendente em Celular.jsx).
const CHAVE = 'jukebox_pendente';
const VALIDADE_MS = 30 * 60_000; // passou disso, o cliente já mudou de ideia: não pede sozinho

export function lembrarPedido(musica, { prioridade = false, custo = 1 } = {}) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({
      id: musica.id, titulo: musica.titulo, artista: musica.artista ?? '', prioridade, custo, em: Date.now(),
    }));
  } catch { /* aba anônima: o cliente pede de novo depois de pagar */ }
  window.dispatchEvent(new Event('jukebox:pendente'));
}

export function pedidoPendente() {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    if (!p || typeof p.id !== 'string' || typeof p.titulo !== 'string') return null;
    if (!Number.isFinite(p.em) || Date.now() - p.em > VALIDADE_MS) return null;
    return { ...p, custo: Number.isInteger(p.custo) && p.custo > 0 ? p.custo : 1, prioridade: Boolean(p.prioridade) };
  } catch {
    return null;
  }
}

export function esquecerPedido() {
  try { localStorage.removeItem(CHAVE); } catch { /* sem storage */ }
  window.dispatchEvent(new Event('jukebox:pendente'));
}
