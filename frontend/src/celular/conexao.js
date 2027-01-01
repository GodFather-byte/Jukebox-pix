import { useCallback, useEffect, useRef, useState } from 'react';

const CHAVE = 'ea_sessao';
const memoria = {};
export const guardar = (k, v) => { memoria[k] = v; try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* aba anônima */ } };
export const ler = (k) => { try { return localStorage.getItem(k) ?? memoria[k] ?? null; } catch { return memoria[k] ?? null; } };

async function pedir(caminho, metodo, corpo) {
  let resposta;
  try {
    resposta = await fetch(`/api/cliente${caminho}`, {
      method: metodo,
      headers: { ...(corpo && { 'Content-Type': 'application/json' }), ...(ler(CHAVE) && { 'X-Sessao': ler(CHAVE) }) },
      body: corpo && JSON.stringify(corpo),
    });
  } catch {
    throw Object.assign(new Error('Sem internet no momento. Tente de novo.'), { status: 0 });
  }
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok || !dados) throw Object.assign(new Error(dados?.erro || 'A jukebox não respondeu. Tente de novo em instantes.'), { status: resposta.status, codigo: dados?.codigo });
  return dados;
}

// Cria a sessão na primeira visita. Duas telas pedindo ao mesmo tempo esperam a mesma criação.
let criando = null;
const novaSessao = () => (criando ??= pedir('/sessao', 'POST').then(({ sessao }) => guardar(CHAVE, sessao)).finally(() => { criando = null; }));

export async function api(caminho, corpo, metodo = corpo ? 'POST' : 'GET') {
  if (!ler(CHAVE)) await novaSessao();
  try {
    return await pedir(caminho, metodo, corpo);
  } catch (e) {
    if (e.codigo !== 'SEM_SESSAO') throw e;
    guardar(CHAVE, null);
    await novaSessao();
    return pedir(caminho, metodo, corpo);
  }
}

// Saldo, fila e regras: pergunta de novo a cada 4 s com a página aberta (e na hora, ao voltar do app do banco).
export function useEstado() {
  const [estado, setEstado] = useState(null);
  const [caiu, setCaiu] = useState(false);
  const atualizar = useCallback(() => api('/estado').then((d) => { setEstado(d); setCaiu(false); }).catch(() => setCaiu(true)), []);
  useEffect(() => {
    atualizar();
    const id = setInterval(() => { if (document.visibilityState === 'visible') atualizar(); }, 4000);
    const voltou = () => { if (document.visibilityState === 'visible') atualizar(); };
    document.addEventListener('visibilitychange', voltou);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', voltou); };
  }, [atualizar]);
  return { estado, caiu, atualizar };
}

export function useBusca(caminho) {
  const [s, setS] = useState({ dados: null, erro: null });
  useEffect(() => {
    let ativo = true;
    setS({ dados: null, erro: null });
    if (caminho) api(caminho).then((dados) => ativo && setS({ dados, erro: null })).catch((erro) => ativo && setS({ dados: null, erro: erro.message }));
    return () => { ativo = false; };
  }, [caminho]);
  return s;
}

export function useAtraso(valor, ms) {
  const [v, setV] = useState(valor);
  const id = useRef(null);
  useEffect(() => { id.current = setTimeout(() => setV(valor), ms); return () => clearTimeout(id.current); }, [valor, ms]);
  return v;
}
