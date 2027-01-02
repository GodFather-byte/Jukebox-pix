# TV de 75" e pedido pelo celular

O computador toca as músicas e manda imagem e som para a TV por HDMI. A TV mostra o QR code, a fila e as
propagandas. O cliente escaneia, escolhe, paga no Pix e a música entra na fila.

## 1. Ligar na TV LG

1. Ligue o computador na TV com um cabo HDMI. Não precisa instalar nada na TV.
2. Na TV, escolha a entrada HDMI com o controle.
3. No computador: Configurações → Som → saída = a TV LG (ou a caixa de som, se ela estiver ligada no computador).
4. Desligue a suspensão do computador. Na TV, desligue a economia de energia e o desligamento automático.
   Imagem parada por muitas horas pode marcar telas OLED; em LED/NanoCell/QNED o risco é baixo.
5. Recomendado: computador ligado na internet por cabo de rede.

## 2. Instalar

Instale o aplicativo e, na tela de configuração:

- **Só experimentar** no primeiro teste (nada é cobrado). Depois, **Atender clientes** com o Access Token do Mercado Pago.
- **O que aparece ao abrir:** TV.
- **Como o celular do cliente entra:** comece com "Internet, endereço provisório"; depois passe para "endereço próprio".

Com um monitor e a TV, a TV abre na TV e o painel no monitor. Só com a TV: `Ctrl+Shift+A` abre o painel e
`Ctrl+Shift+T` abre a TV.

## 3. O cliente usa o próprio 4G

O programa `cloudflared` (vem no instalador) leva o celular do cliente até o computador. Não precisa dar o Wi-Fi nem
mexer no roteador. O QR só aparece na TV quando o acesso está funcionando.

| Opção | Para quê |
|---|---|
| Endereço provisório | Testar hoje. Sem conta. O endereço muda a cada abertura e a Cloudflare não garante o serviço. |
| Endereço próprio | Trabalhar. O QR nunca muda e pode ser impresso para as mesas. |
| Wi-Fi da casa | Reserva, se a internet do computador não permitir túnel. |

### Usar um domínio que já tem outro site (ex.: o do PDV)

Dá para usar um "pedaço" do domínio, como `musica.seudominio.com.br`, e o site atual continua onde está.

1. Crie uma conta grátis na Cloudflare e adicione o domínio (plano Free).
2. **Antes de trocar qualquer coisa**, compare a lista de registros que a Cloudflare achou com a do provedor atual do
   DNS. Todos precisam estar lá: o endereço do site (`A` da raiz e `CNAME` do `www`) e os de e-mail (`MX` e `TXT`), se
   houver. Deixe os registros do site atual como **somente DNS** (nuvem cinza). Se o domínio usa DNSSEC com registro DS,
   ele precisa sair na troca; senão o domínio inteiro para de abrir.
3. No Registro.br, troque os servidores DNS do domínio pelos dois que a Cloudflare mostrar. Faça fora do horário de
   movimento e confira se o site antigo continua abrindo. Para desfazer, volte os servidores DNS antigos.
4. Na Cloudflare: **Networking → Tunnels → Create a tunnel**. Dê um nome e crie.
5. Copie o comando de instalação que aparece. **Não execute:** cole o comando inteiro em "Token do túnel" na tela de
   configuração do aplicativo. Trate esse texto como uma senha.
6. No túnel: **Routes → Add route → Published application**. Subdomínio `musica`, o seu domínio, e Service URL
   `http://localhost:3001`. Confira o número na tela de configuração: é a porta do servidor mais 1.
7. No aplicativo, escolha "Internet, endereço próprio", preencha `musica.seudominio.com.br` e salve.
8. Teste com um celular **fora do Wi-Fi**. Painel → **QR e TV** mostra a situação e imprime o QR das mesas.

Nunca aponte o túnel para a porta 3000. (Mesmo assim ela recusa quem vem por túnel.)

### O que o cliente vê no celular

- **Início:** em alta na casa, curtidas, ritmos, lançamentos e pedir de novo.
- **Buscar:** mostra músicas, artistas, CDs e ritmos a cada letra, e perdoa erro de digitação.
- **Pagar:** a música escolhida vai junto com o Pix e **entra na fila sozinha** quando ele é confirmado, mesmo com a
  página fechada. Se ela não puder entrar (fila cheia, alguém pediu a mesma antes), o crédito fica guardado e ele é avisado.
- **Fila e player:** o lugar na fila, o tempo estimado e as reações que sobem na TV.

## 4. Resolver tudo de casa, pelo PC ou celular

O painel do dono abre num endereço só seu, como `painel.seudominio.com.br`, com senha **e** um código do celular.

1. No mesmo túnel da Cloudflare, crie outra rota: subdomínio `painel`, Service URL `http://localhost:3002`.
2. No computador da jukebox: Configurações → "Endereço do seu painel" → `painel.seudominio.com.br` → salvar.
3. Ainda nele: painel → **Computador** → Acesso de casa → **Ligar agora**. Instale o Google Authenticator no celular,
   escaneie o QR e digite o código.
4. De casa, abra o endereço, digite a senha e o código. Nesse aparelho, depois, só a senha (por 90 dias).

De casa funciona o painel inteiro: propaganda, recados, fila, volume, preços, vales, relatórios, backup e músicas
(um CD ou uma pasta inteira). Na aba **Computador** dá para ver a foto da TV, reabrir a TV, reiniciar a jukebox e mudar
nome, valores do Pix, senha, conta do Mercado Pago e Telegram.

Só no computador da jukebox: instalar versão nova, endereços, token do túnel, porta e modo de teste. Se o computador
estiver desligado ou sem internet, o painel de casa também não abre.

Perdeu o celular? Num aparelho que já entra: **Computador → Perdi o celular**. Depois ligue o código de novo na adega.

## 5. Caixa fechado de 12 em 12 horas, no e-mail

O caixa fecha sozinho duas vezes por dia (de fábrica às 8h e às 20h) e o relatório chega por e-mail: o resumo no corpo
e o PDF completo anexo, como no PDV.

1. Painel → **Computador** → Senhas e contas: preencha o e-mail que envia e a senha dele. Salve e reinicie. Serve um destes:
   - **Gmail:** uma *senha de app* de 16 letras, criada em myaccount.google.com/apppasswords (a conta precisa da
     verificação em duas etapas). A senha normal não funciona.
   - **Brevo:** a chave de API (`xkeysib-...`) e o mesmo remetente que o PDV usa.
2. Painel → **Relatório** → Caixa fechado de 12 em 12 horas: ligue, escolha os horários, digite quem recebe e salve.
3. Clique em **Receber uma prévia agora** para conferir. A prévia não fecha o caixa.

Computador desligado na hora: fecha quando ligar, com o mesmo corte. Sem internet: o e-mail fica na fila por até 3 dias.
Cada fechamento continua na lista do painel, com o PDF para baixar e o botão de reenviar.

## 6. Propaganda

Painel → **Propaganda**. Modelos: combo, preço de doses, evento, aviso e imagem pronta. De fábrica entra uma a cada
5 minutos, em rodízio, e o QR continua na tela. Cada uma pode ter datas, horário ("só das 18:00 às 20:00") e aviso de
+18. O evento sai do ar sozinho 6 horas depois de começar. "Mostrar agora" põe na TV na hora. As ofertas também
aparecem no celular.

Propaganda de cigarro, narguilé, essência e outros produtos de fumo é proibida no Brasil (Lei 9.294/96). O painel
avisa se o texto falar disso.

## 7. O que vem ligado de fábrica com o celular

| Ajuste | Valor | Onde muda |
|---|---|---|
| Música | R$ 1 | Cadastro do CD |
| Pix | de R$ 5 a R$ 50 | Computador → Configurações |
| Bônus | R$ 10 = +1, R$ 20 = +3, R$ 50 = +10 músicas | Regras |
| Furar a fila | + R$ 2 (R$ 3 no total) | Regras |
| Recado na TV | R$ 5, só aparece depois que a casa aprova | Recados |
| Limite por celular | R$ 100 a cada 30 min | Regras |
| Mesma música | não repete em 30 min | Regras |
| Sua parte no faturamento | 50% | Computador → Configurações (100 se a casa é sua) |
| Nome, dedicatória e "DJs da noite" na TV | ligado, com filtro de palavrão | QR e TV |

O saldo fica guardado no navegador do celular do cliente. Se ele apagar os dados do navegador ou usar aba anônima,
perde o acesso ao saldo: nesse caso dê a cortesia ou um vale pelo painel.

## 8. Teste antes de abrir

1. No 4G, escaneie o QR da TV. 2. Escolha uma música e pague um Pix de R$ 5 de verdade. 3. Não volte à página: a música tem de entrar sozinha. Confira o som.
4. Peça outra com "furar a fila". 5. Mostre uma propaganda. 6. Desligue e ligue o computador: a TV deve voltar sozinha.

Sem internet, a fila continua tocando, mas ninguém consegue pedir nem pagar pelo celular.
