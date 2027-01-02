import { randomUUID } from 'node:crypto';
import { ErroApi } from '../erros.js';

// Pedidos ao aplicativo instalado (desktop/main.cjs), que é quem controla as janelas e o próprio programa.
const TEMPO_MS = 8000;
const esperando = new Map();
export const disponivel = () => Boolean(process.parentPort);

process.parentPort?.on('message', ({ data }) => {
  if (data?.type !== 'computador') return;
  const pedido = esperando.get(data.id);
  if (!pedido) return;
  esperando.delete(data.id);
  clearTimeout(pedido.limite);
  if (data.erro) pedido.falhar(new ErroApi(409, data.erro));
  else pedido.resolver(data);
});

function pedir(acao) {
  if (!disponivel()) throw new ErroApi(501, 'Isto só funciona com o aplicativo instalado.');
  return new Promise((resolver, falhar) => {
    const id = randomUUID();
    const limite = setTimeout(() => {
      esperando.delete(id);
      falhar(new ErroApi(504, 'O aplicativo não respondeu.'));
    }, TEMPO_MS);
    esperando.set(id, { resolver, falhar, limite });
    process.parentPort.postMessage({ type: 'computador', id, acao });
  });
}

export const reiniciar = async () => pedir('reiniciar');
export const abrirTv = async () => pedir('abrir-tv');
export const fotoDaTv = async () => Buffer.from((await pedir('foto-tv')).imagem);
