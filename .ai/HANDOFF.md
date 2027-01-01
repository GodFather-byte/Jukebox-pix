# Handoff
Atualizado por: Claude Code em 2027-01-01 (branch `claude/zen-newton-mnrrep`)

## Objetivo atual
Transformar o Jukebox Pix na **E&A Superações Music**: TV LG 75" por HDMI num PC, cliente pede e paga pelo celular
no 4G, propaganda a cada 5 min. Local: E&A Superações Adega e Tabacaria 2.

## Feito nesta sessão
- Celular: `backend/cliente.js` (porta separada, `/api/cliente/*`, sessão em `X-Sessao`, consulta a cada 4 s porque o
  túnel rápido não aceita SSE) e `frontend/src/celular/`. Sessões com `origem = 'celular'`.
- Túnel: `backend/services/acesso.js` liga o cloudflared, lê o endereço, confere e religa. QR some da TV se cair.
- TV nova (`Telao.jsx`): QR, fila, ranking "DJs da noite", reações, recado. Propagandas: `cartazes.js` com tipos.
- Música junto com o Pix: `pagamentos.iniciar({ pedido })` confere as regras antes de cobrar (`fila.conferir`) e
  `confirmar` credita e põe na fila na mesma transação. Se não puder entrar, o crédito fica e o motivo volta no Pix.
- Celular, TV e painel redesenhados. Busca a cada letra em `services/busca.js` (~10 ms com 30 mil músicas).
- O PR 18 (`pedido-pelo-celular`, de dezembro) faz o mesmo por outro caminho: não juntar os dois.
- Limite de R$/30 min agora é por sessão. Ajustes de fábrica com celular ligado: `aplicarPerfilTv` (só na 1ª vez e
  sem trocar o que o dono já escolheu).
- Desktop: `TELA_INICIAL=tv|maquina`, campos do túnel na configuração, cloudflared no instalador, nome e ícone novos.
  A pasta de dados segue "Jukebox Pix" (trocar perderia os dados de quem já usa).

## Não testado
- Túnel real da Cloudflare (só com um cloudflared simulado), Pix real, TV real e instalador em Windows.

## Migração das máquinas de um parceiro (JukeLinux)
- O dono vai trocar o sistema de ~30 jukeboxes de um parceiro (dono da JukeLinux) pelo Jukebox-pix, num SSD novo
  (o HD antigo fica guardado intacto). O acervo deles é MP3 comum em `~/musicas/ARTISTA - CD/NN - faixa.mp3`.
- Importador aceita esse formato: pasta única "Artista - CD" (`separarArtista` em `backend/services/importacao.js`).
  Pastas só com clipes (.mpg/.mp4, ~15% do que toca lá) aparecem como ignoradas: vídeo ainda não é suportado.
- Modo "usar as músicas onde estão": `ACERVO_EXTERNO_DIR` (campo na tela de configuração do desktop) aponta para a
  pasta de músicas do HD antigo; painel → Importar → "Acervo de outra jukebox" cadastra os CDs com caminho absoluto
  (`criarCd({ manterNoLugar })`), só a capa é copiada. O player aceita arquivos dessa pasta (`resolverArquivo`) e
  apagar o CD nunca apaga arquivo fora de `musicasDir`. A importação normal (pasta `_importar`) continua MOVENDO.
- SO recomendado nas máquinas: Linux Mint 22 XFCE no SSD (o Linux da JukeLinux é de 2013, não roda o Electron).
- Perfil de teclado JukeLinux (`TECLADO_PERFIL=jukelinux`, `NOTEIRO=teclado`): a placa deles manda cada pulso de
  crédito como tecla U e os botões como teclas (tabela em `docs/NOTEIRO.md`, vinda do `interfaceteclado.txt` da máquina).
  Tela: `frontend/src/maquina/teclas.js` (`definirTeclado`, `ehTeclaDeCredito`); captura em `Maquina.jsx` manda
  `POST /api/quiosque/pulso`, que agrupa como os pulsos da serial (`pulsoDeTeclado` em `backend/services/noteiro.js`).
  A máquina analisada não tem touchscreen: tudo pelos botões (Menu / abre a tela de créditos).
- Busca pelo nome na máquina (`frontend/src/maquina/Busca.jsx`, antigo `Internet.jsx`): ritmo fixo "BUSCAR" e
  tecla F3; procura no acervo (`GET /api/musicas/buscar`) e a última linha leva a mesma busca ao YouTube se ligado.
- Menu do operador (botão Menu da JukeLinux = `/` numérico; F10 no padrão): `frontend/src/maquina/Menu.jsx`,
  `backend/services/relogio.js` (`GET /api/quiosque/relogio`, `POST /api/quiosque/relogio/fechar`). Relógio sobre o
  dinheiro que entrou (pagamentos confirmados), % do ponto = `DIVISAO_USUARIO`; fechar zera só o parcial
  (chaves `relogio_zerado_em`, `relogio_ultimo`). Teclado da busca tem tecla 🌐 INTERNET quando o YouTube está ligado.
- Falta para o piloto nessas máquinas: modo aparelho + instalador por pendrive, tocar clipes (vão para a TV),
  importar histórico de `tocados.txt`, fechamento com % do ponto (eles usam 50%).

- Limite por compra de Pix/cartão: R$ 10 a R$ 50 por padrão (`VALOR_MIN`, `VALOR_MAX` em `backend/config.js`);
  os botões de valor da tela (`config.valoresPix`) saem dessa faixa. Noteiro sem limite.
- Melhorias na máquina: palhinha (`automatico_trecho_seg`, mpv `--length`/vlc `--stop-time`), sorteio de crédito
  (`sorteio_a_cada` em Regras; `fila.adicionar` devolve `premio`), limite R$/30 min (`limite_30min`, só pagamentos
  confirmados), "tocar a seguir" na máquina (`Escolha.jsx`, quando a prioridade está ligada), alerta `credito`
  (`CREDITO_ALERTA_10MIN`, não bloqueia) e modo aparelho no desktop (servidor caído reabre o app; tela travada recarrega).
- Guia de instalação para o dono: `docs/GUIA-INSTALACAO.md` (do SSD vazio ao teste final).
- Próxima etapa aprovada: central na nuvem + app PWA (parceiro e pontos, relatório a cada 6 h), licença por máquina,
  pacotes de músicas e atualização à distância. Repositório separado.

## Próximos passos
1. Dono testar o instalador do CI em "Só experimentar" com endereço provisório e um celular no 4G.
2. Dono levar o DNS do domínio para a Cloudflare e criar `musica.` (passos em `docs/TV-E-CELULAR.md`). O domínio já
   serve o PDV dele: não mexer nos registros existentes.
3. Passar para "Atender clientes" e fazer um Pix real de R$ 5.

## Como rodar e testar
`npm test`. Com celular local: `npm run build`, `npm run seed`,
`PAYMENT_PROVIDER=mock PLAYER=sim CELULAR_ACESSO=local npm start` → TV em `:3000/telao`, celular em `:3001`.
`npm run desktop:rebuild` troca o SQLite para o Electron: rode `npm ci` antes dos testes Node.
