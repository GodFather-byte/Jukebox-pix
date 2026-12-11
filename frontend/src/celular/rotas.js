// O app do cliente mora em /celular: é o endereço que o QR do telão abre.
export const BASE = '/celular';
export const rota = (caminho = '/') => (caminho === '/' ? BASE : `${BASE}${caminho}`);
