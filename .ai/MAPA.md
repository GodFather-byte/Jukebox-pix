# Mapa do Jukebox Pix

## Pastas
- `backend/`: servidor Node (Express 5 + SQLite via better-sqlite3). Entrada: `backend/server.js`.
  - `config.js`: tudo que vem do `.env`. `database.js`: esquema e `garantirColuna`.
  - `middleware/acesso.js`: **quem alcança cada rota** (este computador, celular do cliente com `CELULAR=1`, rede
    inteira com `ACESSO_REDE=1`), lista das rotas do cliente e `origemDe` (endereço para os limites por aparelho).
    `middleware/limite.js`: limite por janela, em memória. `middleware/auth.js`: token do painel.
  - `rede.js`: IP na rede, endereço e QR do app do celular, texto do QR do WiFi.
  - `player.js` + `audio.js`: toca com mpv/VLC (ou simulado, `PLAYER=sim`).
  - `routes/`: API em `/api/*`. `quiosque.js` (sessão única da máquina), `cds.js` (`GET /api/cds` = acervo na
    ordem da máquina), `fila.js`, `pagamento.js`, `youtube.js` (busca/compra da internet), `admin.js` (painel).
  - `services/`: regras. `pagamentos.js` (Pix, cartão, nota), `gateways/` (mock, mercadopago = Pix,
    point = maquininha), `noteiro.js` (placa serial), `quiosque.js`, `catalogo.js`, `fila.js`,
    `sobdemanda.js` + `youtube.js` (download do YouTube com capa, via yt-dlp), `relatorio.js`.
  - `crons/`: lançamentos, backup, manutenção (consulta pagamentos pendentes a cada 5 s), vigia.
- `frontend/`: React + Vite. Entrada: `frontend/src/main.jsx` → `App.jsx`.
  - `maquina/`: **tela do cliente** (rota `/` e `/tela`). `Maquina.jsx` (carrossel, faixas, botões),
    `Pagamento.jsx` (colocar créditos), `Busca.jsx` (busca pelo nome e no YouTube, teclado na tela), `Menu.jsx` (operador),
    `teclas.js` (botões físicos → teclas), `maquina.css`.
  - `celular/`: **app do cliente no celular** (rota `/celular`, só com `CELULAR=1`). `Celular.jsx` (rotas e o pedido
    que espera o Pix), `Inicio.jsx`, `Busca.jsx`, `MusicaItem.jsx` (botão + PEDIR), `Pagar.jsx` + `CodigoPix.jsx`
    (Pix copia e cola), `pendente.js` (música escolhida sem saldo), `rotas.js` (prefixo `/celular`), `celular.css`.
  - `pages/AdminPanel.jsx` + `pages/admin/`: painel do dono (`/admin`). `pages/Telao.jsx`: TV ou 2º monitor
    (`/telao`), com o QR do app do celular e o do WiFi.
  - `App.jsx`: `/` abre a máquina neste computador e manda quem vem de fora para `/celular`.
  - `context/Sessao.jsx`: sessão (a da máquina, ou a do aparelho no celular, guardada no navegador), fila e eventos
    em tempo real (SSE `/api/eventos`).
- `desktop/`: aplicativo Electron. `main.cjs` (janela, menu, sobe o backend; `TELA_INICIAL=telao` abre no telão,
  na TV se houver 2º monitor), `settings.cjs` (`.env`; `HOST` acompanha o pedido pelo celular),
  `configurar.*` + `configuracao.cjs` (tela de configuração), `ferramentas.cjs` (mpv/ffmpeg/yt-dlp do instalador),
  `smoke.mjs` (teste do pacote no CI).
- `scripts/baixar-ferramentas.mjs`: baixa mpv/ffmpeg/yt-dlp para o instalador (roda no CI).
- `tests/`: `node --test`. `quiosque.test.js` (máquina, pagamentos, noteiro), `celular.test.js` (pedido pelo
  celular: o que passa de fora, saldo por aparelho, limites), `desktop.test.js`, `backend.test.js`.
- `docs/`: `PEDIDO-PELO-CELULAR.md` (guia do dono: TV + QR), `HOSPEDAGEM.md` (rede, túnel, Docker),
  `GUIA-INSTALACAO.md`, `NOTEIRO.md` (placa e Arduino), `NOVAS-FUNCIONALIDADES.md` (guia antigo do painel).
- `.github/workflows/desktop.yml`: CI que testa e gera os instaladores (Windows .exe, Linux AppImage/.deb).

## Dados (pasta do usuário no desktop, raiz do repo em desenvolvimento)
`.env`, `database/jukebox.db`, `musicas/` (acervo, `SobDemanda/` = baixadas da internet, `capas/`), `backups/`.
