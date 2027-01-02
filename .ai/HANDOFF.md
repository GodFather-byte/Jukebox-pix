# Handoff
Atualizado por: Claude Code em 2027-01-02 (branch `claude/zen-newton-mnrrep`, versão 1.3.0, PR 20)

## Objetivo atual
**E&A Superações Music** em produção na adega (TV LG 75" por HDMI num PC, cliente pede e paga pelo celular no 4G) e
o dono resolvendo tudo de casa, pelo PC ou celular. Local: E&A Superações Adega e Tabacaria 2.

## Feito nesta sessão: painel do dono pela internet
- `backend/painel.js`: terceira porta (PORT+2, só 127.0.0.1), outro aplicativo, só existe com `PAINEL_URL`. Só tem o
  painel (`/api/admin/*`); máquina, caixa e Pix de teste não existem nela. Sem SSE: a tela consulta a cada 6 s.
- `services/painelRemoto.js`: senha + TOTP. A chave sai do `ADMIN_SECRET` + série no banco (`painel_remoto`); cada
  código vale uma vez; aparelho confiável por 90 dias; trocar a senha ou "Perdi o celular" derruba todos. Ligar o
  autenticador só no painel local. Limite: 6/min por IP e 30 erros/15 min no total (aparelho conhecido passa).
- Aba **Computador**: foto da TV, abrir a TV, reiniciar (`services/computador.js` ↔ `atenderPainel` em
  `desktop/main.cjs`), acesso de casa e configurações (`services/ajustes.js`, lista fechada de chaves do `.env`).
  Senha, Mercado Pago e Telegram mudados de fora pedem código novo. Portas, endereços, túnel e modo teste ficam de fora.
- Envio de música de casa: um arquivo por pedido (limite de 100 MB da Cloudflare). `POST /admin/envios` + `enviados`
  em `/cds/adicionar`; pasta inteira em `/admin/importacao/arquivo`. Tela: `frontend/src/envio.js`.
- Conferido: testes, 20 abas no navegador (PC e celular) e aplicativo Electron real no Linux (foto, abrir TV, reiniciar).

## Caixa de 12 em 12 horas por e-mail (pedido do dono: igual ao PDV dele, `backend/relatorio_horario.py` no PDV-CASA-2.0)
- `services/caixa.js`: tabela `fechamentos`; a marca `fechamento_email_ate` emenda um período no outro. Também corta o
  parcial do relógio da máquina. Fila de envio com novas tentativas por até 3 dias. Desligado de fábrica.
- Envio por senha de app do Gmail ou chave da Brevo (`EMAIL_CONTA`, `EMAIL_SENHA`; a chave diz qual é). Não testado
  com conta real. O fechamento diário do Telegram continua igual, à parte.

## Cloudflare (conta do dono; domínio passou para a Cloudflare em 02/01/2027, PDV no ar)
- O domínio também serve o PDV dele (`@` e `www`, somente DNS): não mexer nesses registros.
- Túnel `ea-superacoes-music`: `musica.` → `localhost:3001`, `painel.` → `localhost:3002`, resto 404.
- O token do túnel vai só no PC da adega: em dois PCs ao mesmo tempo os clientes se dividiriam entre eles.

## Não testado
- Túnel real, Pix real, TV e som reais, instalador em Windows. Atualizar o programa à distância ainda não existe.

## Próximos passos
1. Dono testar no PC de casa ("Só experimentar", endereço provisório). Depois instalar na adega com endereço próprio.
2. Na adega: preencher o endereço do painel, ligar o autenticador na aba Computador e entrar pelo 4G.
3. "Atender clientes" e um Pix real de R$ 5. Preencher a conta de e-mail e pedir a prévia do caixa.
4. O PR 18 (dezembro) ficou redundante: não juntar. Ideias sem resposta: pedir bebida, happy hour, aniversário.

## Projeto paralelo: máquinas de um parceiro (JukeLinux, ~30)
- Importador aceita "Artista - CD" e o modo "usar onde estão" (`ACERVO_EXTERNO_DIR`, `criarCd({ manterNoLugar })`).
  Linux Mint 22 XFCE num SSD novo; o HD antigo fica intacto. Clipes (.mpg/.mp4) ainda não tocam.
- Teclado JukeLinux (`TECLADO_PERFIL=jukelinux`, `NOTEIRO=teclado`, tabela em `docs/NOTEIRO.md`), busca na máquina
  (`maquina/Busca.jsx`, F3) e menu do operador (`maquina/Menu.jsx`, `services/relogio.js`, F10 ou `/`).
- Falta: modo aparelho por pendrive, clipes, histórico de `tocados.txt`, fechamento com % do ponto.
- Etapa aprovada: central na nuvem + PWA (PR 15 em rascunho). Guia do dono: `docs/GUIA-INSTALACAO.md`.

## Como rodar e testar
`npm test`. Painel de casa local: `npm run build`, `npm run seed`, `PAYMENT_PROVIDER=mock PLAYER=sim
CELULAR_ACESSO=local PAINEL_URL=https://x.exemplo.com npm start` → painel local em `:3000/admin`, de casa em `:3002`.
`npm run desktop:rebuild` troca o SQLite para o Electron: rode `npm ci` antes dos testes Node.
