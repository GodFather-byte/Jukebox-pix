// O painel aberto pela internet é esta mesma página, marcada pelo servidor (backend/painel.js).
export const REMOTO = document.getElementById('raiz')?.dataset.remoto === '1';

// Aparelho de confiança: depois do primeiro código, este navegador só pede a senha.
const CHAVE = 'jukebox_aparelho';
export const aparelho = {
  ler: () => { try { return localStorage.getItem(CHAVE); } catch { return null; } },
  gravar: (valor) => { try { localStorage.setItem(CHAVE, valor); } catch { /* sem storage: pede o código toda vez */ } },
};
