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

// Pesquisa enquanto digita: espera um instante, guarda o que já buscou e mantém o resultado anterior na tela até o
// novo chegar (nada pisca). Resposta atrasada de um texto antigo é descartada.
const jaBuscado = new Map();
export function usePesquisa(texto) {
  const termo = texto.trim().replace(/\s+/g, ' ').toLowerCase();
  const [s, setS] = useState({ termo: '', dados: null, erro: null });
  useEffect(() => {
    if (!termo) { setS({ termo: '', dados: null, erro: null }); return undefined; }
    if (jaBuscado.has(termo)) { setS({ termo, dados: jaBuscado.get(termo), erro: null }); return undefined; }
    let ativo = true;
    const id = setTimeout(() => {
      api(`/buscar?q=${encodeURIComponent(termo)}`).then((dados) => {
        if (jaBuscado.size > 60) jaBuscado.clear();
        jaBuscado.set(termo, dados);
        setTimeout(() => jaBuscado.delete(termo), 60_000);
        if (ativo) setS({ termo, dados, erro: null });
      }).catch((erro) => ativo && setS((a) => ({ ...a, termo, erro: erro.message })));
    }, 120);
    return () => { ativo = false; clearTimeout(id); };
  }, [termo]);
  return { ...s, atual: s.termo === termo };
}

// Listas pequenas guardadas no aparelho: curtidas e últimas pesquisas.
export function useLista(chave, maximo) {
  const [lista, setLista] = useState(() => { try { const l = JSON.parse(ler(chave)); return Array.isArray(l) ? l : []; } catch { return []; } });
  const gravar = (nova) => { const l = nova.slice(0, maximo); setLista(l); guardar(chave, JSON.stringify(l)); };
  return {
    lista,
    tem: (v) => lista.includes(v),
    porNaFrente: (v) => gravar([v, ...lista.filter((x) => x !== v)]),
    tirar: (v) => gravar(lista.filter((x) => x !== v)),
    limpar: () => gravar([]),
  };
}

// Onde o cliente está, no histórico do navegador: o botão "voltar" do celular fecha a folha ou volta a página em vez de
// sair do site. Folhas (pedido, Pix, player) só reabrem com "voltar" quando é do Pix para o pedido.
export function useVista(primeira) {
  const [vista, setVista] = useState(primeira);
  const atual = useRef(vista);
  const por = useCallback((v) => { atual.current = v; setVista(v); }, []);
  useEffect(() => {
    window.history.replaceState(atual.current, '');
    const voltou = (e) => {
      const alvo = e.state ?? primeira;
      por(atual.current.folha === 'pix' && alvo.folha === 'pedido' ? alvo : { ...alvo, folha: null });
    };
    window.addEventListener('popstate', voltou);
    return () => window.removeEventListener('popstate', voltou);
  }, [por]);
  const ir = useCallback((muda) => { const v = { ...atual.current, ...muda }; window.history.pushState(v, ''); por(v); }, [por]);
  const trocar = useCallback((muda) => { const v = { ...atual.current, ...muda }; window.history.replaceState(v, ''); por(v); }, [por]);
  const voltar = useCallback(() => window.history.back(), []);
  return { vista, ir, trocar, voltar };
}
