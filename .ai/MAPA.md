# Mapa do E&A Superações Music

## Pastas
- `backend/`: servidor Node (Express 5 + SQLite via better-sqlite3). Entrada: `backend/server.js`.
  - `config.js`: tudo que vem do `.env`. `database.js`: esquema e `garantirColuna`.
  - `cliente.js`: **servidor do celular** (porta PORT+1, vai para a internet) e rotas `/api/cliente/*`.
  - `painel.js`: **painel do dono pela internet** (porta PORT+2). Entrada em `services/painelRemoto.js`; configurações em
    `services/ajustes.js`; pedidos ao Electron em `services/computador.js`.
  - `services/caixa.js`: caixa fechado de 12 em 12 h. Texto em `relatorioCaixa.js`, PDF em `pdf.js`, envio em `email.js`.
  - `player.js` + `audio.js`: toca com mpv/VLC (ou simulado, `PLAYER=sim`).
  - `routes/`: API em `/api/*`. `quiosque.js` (sessão única da máquina), `cds.js` (`GET /api/cds` = acervo na
    ordem da máquina), `fila.js`, `pagamento.js`, `youtube.js` (busca/compra da internet), `admin.js` (painel).
  - `services/`: regras. `pagamentos.js` (Pix, cartão, nota), `gateways/` (mock, mercadopago = Pix,
    point = maquininha), `noteiro.js` (placa serial), `quiosque.js`, `catalogo.js`, `fila.js`,
    `busca.js` (pesquisa do celular, índice na memória), `acesso.js` (túnel cloudflared, endereço e QR), `cartazes.js` (propagandas da TV),
    `sobdemanda.js` + `youtube.js` (download do YouTube com capa, via yt-dlp), `relatorio.js`.
  - `crons/`: lançamentos, backup, manutenção (consulta pagamentos pendentes a cada 5 s), vigia.
- `frontend/`: React + Vite, duas páginas: `index.html` (`src/main.jsx` → `App.jsx`) e `celular.html` (`src/celular/`).
  - `celular/`: página do cliente. `Celular.jsx` (montagem), `Musicas.jsx` (início, busca, páginas), `Pagar.jsx` +
    `usePix.js` (pedido e Pix), `Agora.jsx` (player e fila), `conexao.js` (API, sessão, histórico do navegador).
  - `components/Arte.jsx` (capa, com arte própria se faltar) e `Icone.jsx`: usados no celular, na TV e no painel.
  - `pages/AdminPanel.jsx` + `painel.css`: painel do dono (menu lateral e tocador); abas em `pages/admin/`.
  - `components/Anuncio.jsx`: desenho das propagandas (TV, celular e prévia do painel).
  - `maquina/`: **tela do cliente** (rota `/` e `/tela`). `Maquina.jsx` (carrossel, faixas, botões),
    `Pagamento.jsx` (colocar créditos), `Internet.jsx` (busca no YouTube com teclado na tela),
    `teclas.js` (botões físicos → teclas), `maquina.css`.
  - `pages/AdminPanel.jsx` + `pages/admin/`: painel do dono (`/admin`). `pages/Telao.jsx` + `telao.css`: TV (`/telao`).
  - `context/Sessao.jsx`: sessão da máquina, fila e eventos em tempo real (SSE `/api/eventos`).
- `desktop/`: aplicativo Electron. `main.cjs` (janela, menu, sobe o backend), `settings.cjs` (`.env`),
  `configurar.*` + `configuracao.cjs` (tela de configuração), `ferramentas.cjs` (mpv/ffmpeg/yt-dlp/cloudflared do instalador),
  `smoke.mjs` (teste do pacote no CI).
- `scripts/baixar-ferramentas.mjs`: baixa mpv/ffmpeg/yt-dlp para o instalador (roda no CI).
- `tests/`: `node --test`. `quiosque.test.js` (máquina, pagamentos, noteiro), `celular.test.js` (celular, TV,
  propagandas, túnel), `painel-remoto.test.js` (painel de casa), `caixa.test.js` (fechamento por e-mail), `desktop.test.js`, `backend.test.js`.
- `docs/`: `TV-E-CELULAR.md` (TV, domínio, propaganda), `NOTEIRO.md` (placa e Arduino), `HOSPEDAGEM.md`, `NOVAS-FUNCIONALIDADES.md` (guia antigo do painel).
- `.github/workflows/desktop.yml`: CI que testa e gera os instaladores (Windows .exe, Linux AppImage/.deb).

## Dados (pasta do usuário no desktop, raiz do repo em desenvolvimento)
`.env`, `database/jukebox.db`, `musicas/` (acervo, `SobDemanda/` = baixadas da internet, `capas/`), `backups/`.
