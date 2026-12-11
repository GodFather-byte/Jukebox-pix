// Quem pode chegar em cada rota.
// O jukebox nasceu atendendo só a própria tela. Com o pedido pelo celular (CELULAR=1) os aparelhos dos clientes
// alcançam as rotas do cliente, e só elas: a sessão da máquina, o menu do operador, os cartazes e o painel
// continuam atendendo só este computador. ACESSO_REDE=1 (escolha do dono) abre tudo, como sempre abriu.
const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const ENCAMINHADO = ['x-forwarded-for', 'forwarded', 'cf-connecting-ip', 'x-real-ip'];

// Túnel ou proxy (cloudflared, Nginx) conectam pelo 127.0.0.1, mas trazem o cabeçalho de encaminhamento: não contam como local.
export const ehLocal = (req) => LOCAL.has(req.socket.remoteAddress) && !ENCAMINHADO.some((h) => req.headers[h]);

// O que o celular do cliente usa. Tudo o que não está aqui responde 403 para quem vem de fora.
const ROTAS_DO_CLIENTE = [
  ['GET', /^\/api\/(info|config|eventos)$/],
  ['GET', /^\/api\/(categorias|artistas|cds|musicas)(\/[^/]+){0,2}$/],
  ['POST', /^\/api\/sessoes$/],
  ['GET', /^\/api\/sessoes\/[^/]+(\/pedidos)?$/],
  ['GET', /^\/api\/fila(\/[^/]+)?$/],
  ['POST', /^\/api\/fila\/adicionar$/],
  ['POST', /^\/api\/pagamento\/iniciar$/],
  ['GET', /^\/api\/pagamento\/[^/]+$/],
  ['POST', /^\/api\/pagamento\/[^/]+\/cancelar$/],
  ['POST', /^\/api\/pagamento\/mock\/confirmar\/[^/]+$/], // a própria rota só existe no modo de teste
  ['POST', /^\/api\/sugestoes$/],
  ['GET', /^\/api\/recados\/(atual|sessao\/[^/]+)$/],
  ['POST', /^\/api\/recados$/],
  ['POST', /^\/api\/vales\/resgatar$/],
  ['GET', /^\/api\/youtube\/(buscar|pedidos\/[^/]+)$/],
  ['POST', /^\/api\/youtube\/comprar$/],
];

export const ehRotaDoCliente = (metodo, caminho) => ROTAS_DO_CLIENTE.some(([m, rota]) => m === metodo && rota.test(caminho));

// De onde veio o pedido, para os limites por aparelho. Quem conecta direto (WiFi) vale pelo endereço da conexão:
// cabeçalho que ele mesmo escreve não conta. Só o túnel/proxy deste computador (127.0.0.1) é ouvido sobre o IP de fora.
export function origemDe(req) {
  const direto = req.socket.remoteAddress ?? 'desconhecido';
  if (!LOCAL.has(direto)) return direto;
  const cloudflare = String(req.headers['cf-connecting-ip'] ?? '').trim();
  if (cloudflare) return cloudflare.slice(0, 64);
  const encaminhado = String(req.headers['x-forwarded-for'] ?? '').split(',').map((p) => p.trim()).filter(Boolean).at(-1);
  return (encaminhado || String(req.headers['x-real-ip'] ?? '').trim() || direto).slice(0, 64);
}

export function portao({ acessoRede, celular }) {
  return (req, res, next) => {
    req.deFora = !ehLocal(req);
    if (!req.deFora || acessoRede) return next();
    // O aviso do Mercado Pago só diz "consulte o pagamento X"; o healthz é para a hospedagem e o túnel.
    if (req.path === '/api/pagamento/webhook' || req.path === '/healthz') return next();
    if (celular) {
      // O Express casa rota sem ligar para maiúsculas: "/API/quiosque" não pode passar por "página".
      const caminho = req.path.toLowerCase();
      if (caminho === '/api' || caminho.startsWith('/api/')) {
        if (ehRotaDoCliente(req.method, req.path)) return next();
        return res.status(403).json({ erro: 'Isso só funciona na tela do jukebox.' });
      }
      // As páginas, as capas e os arquivos do app. Os cartazes são do telão, que roda neste computador.
      if ((req.method === 'GET' || req.method === 'HEAD') && !caminho.startsWith('/cartazes')) return next();
    }
    res.status(403).type('text/plain; charset=utf-8').send('Este jukebox atende só na tela dele.');
  };
}
