// Limite simples por chave (o aparelho de quem pede) numa janela de tempo, guardado na memória.
// Serve para o que vem de fora da máquina: ninguém cria sessões ou cobranças sem parar.
export function criarLimite({ janelaMs, maximo }) {
  const contagem = new Map();
  setInterval(() => {
    const agora = Date.now();
    for (const [chave, valor] of contagem) if (valor.ate <= agora) contagem.delete(chave);
  }, janelaMs).unref();

  // true = pode; false = passou do limite nesta janela.
  return (chave) => {
    const agora = Date.now();
    const atual = contagem.get(chave);
    if (!atual || atual.ate <= agora) {
      contagem.set(chave, { total: 1, ate: agora + janelaMs });
      return true;
    }
    atual.total += 1;
    return atual.total <= maximo;
  };
}
