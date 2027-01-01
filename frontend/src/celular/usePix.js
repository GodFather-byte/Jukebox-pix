import { useCallback, useEffect, useRef, useState } from 'react';
import { api, guardar, ler } from './conexao.js';

const CHAVE = 'ea_pix';

// O Pix aberto deste celular. Mora fora da folha de pagamento: o cliente pode fechá-la, ir ao banco ou recarregar a
// página, e o resultado chega do mesmo jeito (a música quem põe na fila é o servidor).
export function usePix(aoConfirmar) {
  const [atual, setAtual] = useState(null);
  const [erro, setErro] = useState('');
  const confirmar = useRef(aoConfirmar);
  confirmar.current = aoConfirmar;
  const largar = useCallback(() => { guardar(CHAVE, null); setAtual(null); }, []);

  const tratar = useCallback((p) => {
    if (ler(CHAVE) !== p.id) return; // já resolvido por outra consulta
    if (p.status === 'confirmado') { largar(); confirmar.current(p); } else if (p.status === 'falho') { largar(); setErro('Esse Pix venceu ou foi cancelado. Gere outro.'); } else setAtual(p);
  }, [largar]);

  useEffect(() => {
    const conferir = () => {
      const id = ler(CHAVE);
      if (id && document.visibilityState === 'visible') api(`/pix/${id}`).then(tratar).catch((e) => { if (e.status === 404 && ler(CHAVE) === id) largar(); });
    };
    conferir();
    const relogio = setInterval(conferir, 3000);
    document.addEventListener('visibilitychange', conferir);
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', conferir); };
  }, [tratar, largar]);

  const cancelar = useCallback(async () => {
    const id = ler(CHAVE);
    if (!id) return null;
    const p = await api(`/pix/${id}/cancelar`, {});
    if (p.status === 'confirmado') tratar(p); else largar();
    return p.status;
  }, [tratar, largar]);

  const gerar = useCallback(async (valor, pedido) => {
    setErro('');
    const p = await api('/pix', { valor, ...(pedido && { musica_id: pedido.musica.id, prioridade: pedido.prioridade, dedicada_a: pedido.dedicada_a }) });
    guardar(CHAVE, p.id);
    setAtual(p);
  }, []);
  const simular = useCallback(async () => { const id = ler(CHAVE); await api(`/pix/${id}/simular`, {}); tratar(await api(`/pix/${id}`)); }, [tratar]);
  return { atual, erro, gerar, cancelar, simular };
}
