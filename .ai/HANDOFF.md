# Handoff
Atualizado por: Claude Code em 2026-12-10 (branch `pedido-pelo-celular`, criada da `main` em 5f71a3d)

## Objetivo atual
Duas frentes do dono:
1. **Adega com TV (nova):** o cliente pede e paga pelo celular, a TV mostra a fila e o QR code. Feito nesta branch,
   aguardando o dono ver e testar na adega antes de entrar na `main`.
2. **Piloto na boate / máquinas da JukeLinux:** continua como estava (itens no fim).

## Feito nesta sessão: pedido pelo celular (opcional, `CELULAR=1`, desligado de fábrica)
- **Portão de rede** em `backend/middleware/acesso.js` (era um trecho no `server.js`): este computador passa em tudo;
  com `CELULAR=1`, de fora passam só as rotas do cliente (lista `ROTAS_DO_CLIENTE`); `ACESSO_REDE=1` abre tudo como
  antes. Túnel/proxy conecta pelo 127.0.0.1 mas traz cabeçalho de encaminhamento: conta como de fora. `req.deFora`
  fica disponível para as rotas; `origemDe(req)` dá o endereço para os limites por aparelho.
- **App do celular** em `frontend/src/celular/` (rota `/celular`), recuperado do histórico (commit `cf7fc3c`, antes de
  a máquina virar a única tela) e adaptado: sessão por aparelho guardada no `localStorage` (`jukebox_sessao`),
  botão **+ PEDIR**, e sem saldo vai direto ao Pix copia e cola com o valor da música.
- **A música vai junto com o Pix** (`musica_id` em `POST /api/pagamento/iniciar`, colunas `musica_id`,
  `musica_prioridade`, `pedido_status`, `pedido_motivo` em `pagamentos`): ao confirmar, `confirmar` em
  `services/pagamentos.js` credita e depois chama `pedirMusicaDoPagamento`, que põe a música na fila sem depender do
  celular (com o app do banco aberto o navegador fica parado). Se não puder entrar, o crédito fica e o motivo vai
  em `pagamento.pedido`. Nada disso pode desfazer a confirmação. O `pendente.js` do aparelho guarda a escolha só entre
  o "+ PEDIR" e o "PAGAR" (ou quando o saldo chega por outro caminho, e aí é `PedidoPendente` em `Celular.jsx`).
- **Aviso de pedido novo no telão** (`anuncios` em `pages/Telao.jsx`): 8 s por pedido, só com o celular ligado.
- **Cartazes (promoções) com o celular ligado**: ocupam só a coluna da direita (`tela-cartaz-lado`), para o QR code
  não sumir, e o aviso de pedido novo passa por cima. Sem o celular continuam em tela cheia. O recurso em si já
  existia (painel → Divulgação); o dono quer usá-lo para as promoções da adega.
- **Só Pix pelo celular**: `routes/pagamento.js` recusa cartão de fora (`SO_PIX`) e exige a sessão do aparelho.
  Limite de 30 min passou a ser por sessão (para a máquina dá no mesmo: ela tem uma sessão só).
- **Limites**: 30 sessões e 20 Pix por aparelho a cada 10 min, 40 Pix de celular pendentes, 400 conexões SSE
  (`middleware/limite.js`, `routes/sessoes.js`, `routes/pagamento.js`, `services/pagamentos.js`, `events.js`).
  Sessões vazias criadas há mais de um dia são apagadas (`limparSessoesVazias`).
- **Telão** (`pages/Telao.jsx`): com o celular ligado mostra o QR do app (`/api/info` → `celular.qr`) e, com
  `WIFI_NOME`/`WIFI_SENHA`, o QR do WiFi (só para o telão deste computador; o celular nunca recebe a senha).
  Na fila o cliente aparece como "Convidado XXXX" (`rotulo` em `services/sessoes.js`); a máquina, "Pedido no jukebox".
- **`/`**: neste computador abre a máquina; de fora abre `/celular` (`Entrada` em `App.jsx`, campo `maquina` do
  `/api/info`). Com `ACESSO_REDE=1` o endereço puro continua abrindo a máquina de fora.
- **Valores**: com `VALOR_MIN` abaixo de 10 os botões são mínimo, 2, 5, 10, 20 e máximo (`config.valoresPix`).
- **Desktop**: seção "3. Pedido pelo celular" na tela de configuração (`CELULAR`, `TELA_INICIAL`, `VALOR_MIN`,
  `WIFI_NOME`, `WIFI_SENHA`, `PUBLIC_URL`). `HOST` acompanha a opção (`0.0.0.0` ligado). `TELA_INICIAL=telao` abre a
  janela principal no telão, na TV se houver segundo monitor (`lugarDaJanela` em `main.cjs`). No modo teste a rede
  alcança só as rotas do cliente (`ACESSO_REDE` é ignorado) e nunca há endereço público.
- Guia do dono: `docs/PEDIDO-PELO-CELULAR.md`. Rede e túnel: `docs/HOSPEDAGEM.md`.

## Decisões do dono e combinados
- Base é o Jukebox Pix (não o `jukelinux-nova`). Música a **R$ 1**; ele falou em R$ 0,50, que se faz com o bônus de
  recarga (`R$ 1 → +1`), sem mexer no código. Créditos continuam inteiros.
- O dono cola o Access Token do Mercado Pago e o token do túnel ele mesmo: segredo não vai para conversa nem commit.
- Não quer estilo Spotify nem cópia da máquina da foto de referência.
- **Não juntar esta branch na `main` sem o dono ver.**

## Verificado
- `npm test`: 60 testes (os 44 de antes + `tests/celular.test.js` + 2 novos em `tests/desktop.test.js`).
- Navegador de verdade (Chrome, tela de celular) contra o servidor em modo teste, chegando pelo IP da rede sem HTTPS:
  QR → busca → + PEDIR → Pix → copiar código → pagamento simulado → música na fila; fila atualiza sozinha; de fora
  `/api/quiosque`, `/api/admin/*` e `/cartazes` dão 403. Também com a página do celular fechada na hora do
  pagamento: a música entra, a TV avisa e ao voltar a página não pede de novo. Telão conferido em 1280x720 a 3840x2160.
- **Não testado**: celular de cliente no WiFi de uma casa, Pix real vindo do celular, som nas caixas, túnel da
  Cloudflare, instalador do Windows e o telão abrindo sozinho na TV de segundo monitor. O `desktop/smoke.mjs` do CI
  sobe o aplicativo com `CELULAR=1` e `TELA_INICIAL=telao`, mas num monitor só.

## Próximos passos
1. Dono instalar o pacote do CI desta branch (Actions → Desktop → Artifacts) no computador da adega, em
   **Só experimentar** com o pedido pelo celular ligado, e fazer o caminho com o celular dele.
2. Passar para **Atender clientes** e fazer um Pix real de R$ 1.
3. Dono decide: computador que fica na TV (o do caixa com a TV de segundo monitor, ou um só para isso), WiFi ou
   endereço na internet, preço. Depois disso, juntar na `main` e gerar versão (`v*` no `package.json` + tag).
4. Ideias que ficaram de fora: imprimir o QR para as mesas; consulta dos Pix pendentes menos frequente para Pix antigo
   (hoje cada pendente é consultado a cada 5 s até vencer).

## Pendências
- Nenhuma para o Codex.

## Continua valendo (piloto na boate e máquinas da JukeLinux)
- Créditos não vencem (`SESSAO_TTL_MIN=0`). Playlist automática, palhinha, sorteio de crédito, limite de R$/30 min,
  "tocar a seguir", alerta de crédito e modo aparelho já estão na `main`.
- Migração de ~30 máquinas de um parceiro (JukeLinux): acervo no lugar (`ACERVO_EXTERNO_DIR`), perfil de teclado
  `jukelinux`, busca pelo nome, menu do operador. Guia: `docs/GUIA-INSTALACAO.md`. Falta: instalador por pendrive,
  tocar clipes de vídeo, importar o histórico de `tocados.txt`, fechamento com % do ponto.
- Próxima etapa aprovada antes desta: central na nuvem + app do parceiro, licença por máquina, pacotes de músicas e
  atualização à distância (repositório separado).

## Arquivos e decisões importantes
- Pix e cartões: `backend/services/pagamentos.js`, `backend/services/gateways/`. Nunca creditar sem confirmação.
- Quem alcança o quê: `backend/middleware/acesso.js`. Rota nova nasce local.
- `npm run desktop:rebuild` troca o SQLite para o Electron: rode `npm ci` antes dos testes Node.

## Como rodar e testar
`npm test`. Em modo teste com o celular: `npm run build`, `npm run seed`,
`CELULAR=1 VALOR_MIN=1 PAYMENT_PROVIDER=mock PLAYER=sim npm start`, e abra `http://<IP-da-rede>:3000/celular`
(ou `/telao` neste computador).
