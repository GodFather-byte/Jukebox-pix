// Envia uma lista de arquivos, um por pedido e dois ao mesmo tempo. Queda de internet tenta de novo; recusa do servidor não.
const ESPERAS_MS = [1000, 4000, 10_000];

export async function enviarVarios(itens, enviarUm, aoAvancar = () => {}) {
  const resultados = new Array(itens.length);
  let proximo = 0;
  let feitos = 0;
  let falhou = false;

  async function tentar(item) {
    for (let vez = 0; ; vez++) {
      try {
        return await enviarUm(item);
      } catch (erro) {
        const passageiro = !erro.status || erro.status >= 502;
        if (!passageiro || vez >= ESPERAS_MS.length) throw erro;
        await new Promise((r) => setTimeout(r, ESPERAS_MS[vez]));
      }
    }
  }

  async function trabalhar() {
    while (proximo < itens.length && !falhou) {
      const i = proximo++;
      try {
        resultados[i] = await tentar(itens[i]);
      } catch (erro) {
        falhou = true;
        throw erro;
      }
      feitos += 1;
      aoAvancar(feitos);
    }
  }
  await Promise.all([trabalhar(), trabalhar()]);
  return resultados;
}
