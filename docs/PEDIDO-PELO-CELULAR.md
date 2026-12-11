# Pedido pelo celular (TV + QR code)

Para a casa que tem uma **TV no salão** e não tem (ou não quer só) a máquina de botões: a TV mostra o que está
tocando, a fila e um **QR code**. O cliente aponta a câmera, escolhe a música e paga o **Pix no celular dele**.
A música entra na fila e toca nas caixas da casa.

Vem **desligado de fábrica**. Quem não ligar continua com o jukebox atendendo só na tela da máquina, como sempre.

## Como fica para o cliente

1. Aponta a câmera do celular para o QR code da TV (não instala nada: abre no navegador).
2. Procura a música (busca, ritmos, mais tocadas) e toca em **+ PEDIR**.
3. Sem saldo, o Pix já abre com o valor da música: **Copiar código** e paga no aplicativo do banco.
4. Assim que o Pix cai, a música entra na fila sozinha e a TV mostra um aviso de **pedido novo**. O cliente não
   precisa voltar ao navegador: a música vai junto com o Pix e quem a põe na fila é o computador da casa.
5. Com saldo sobrando, o próximo pedido entra direto, sem Pix.

Se na hora em que o Pix cai a música não puder entrar (fila cheia, música repetida há pouco, regra da casa), o
crédito fica no saldo do aparelho e a página explica o motivo quando o cliente voltar a ela.

Cada celular tem o **seu saldo**, guardado no próprio aparelho: fecha o navegador, volta outro dia, o crédito está lá.
Na fila e na TV o cliente aparece com um apelido ("Convidado 4F2A"); ninguém vê nome nem telefone.

## O que precisa

- Um computador (Windows ou Linux) **ligado na TV** por HDMI e **nas caixas de som**, com o Jukebox Pix instalado.
  Ele fica ligado enquanto a casa estiver aberta: é dele que o som sai.
- **Internet** nesse computador (o Pix depende dela).
- Conta **Mercado Pago** com chave Pix e o Access Token (o dono cola o token na tela de configuração; ele não vai
  para conversa, e-mail nem foto).
- **WiFi para os clientes** na mesma rede do computador, ou um endereço na internet
  ([mais abaixo](#cliente-no-4g-sem-entrar-no-wifi)).

## Ligar

1. No aplicativo: **Alt** (mostra o menu) → **Jukebox Pix → Configurações…**
2. Seção **3. Pedido pelo celular (TV e QR code)**: marque **Os clientes escolhem e pagam pelo celular**.
3. Preencha:

| Campo | O que pôr |
|---|---|
| **Tela que abre neste computador** | **Telão** se o computador só serve à TV. **Tela do jukebox** se ele também é a máquina de botões ou toque. |
| **Menor valor de uma compra** | `1` para o cliente pagar uma música por vez. |
| **WiFi da casa** (opcional) | Nome e senha da rede dos clientes. A TV passa a mostrar também um QR que conecta o celular no WiFi. |
| **Endereço na internet** (opcional) | Deixe em branco para começar. Veja [Cliente no 4G](#cliente-no-4g-sem-entrar-no-wifi). |

4. **Salvar e reiniciar**.
5. **Windows, na primeira vez:** o Firewall pergunta se o Jukebox Pix pode se comunicar na rede. Marque as duas
   caixas (redes privadas e públicas) e clique em **Permitir acesso**. Sem isso nenhum celular entra.

Com **TV ligada como segundo monitor** e a opção **Telão**, o aplicativo abre na TV e deixa o monitor principal
livre (para o caixa, por exemplo). Com um monitor só, abre nele. **F11** alterna a tela cheia.

No menu **Jukebox Pix** há **Ver o app do celular**: abre, numa janela do tamanho de um celular, o que o cliente vê.

## Testar antes de cobrar

Na seção **1. Como vai usar**, escolha **Só experimentar** e deixe o pedido pelo celular ligado. Os créditos são
grátis (o Pix é simulado e tem um botão "Simular pagamento") e não há som. Dá para fazer o caminho inteiro com o seu
próprio celular: QR, escolha, Pix, fila. Atenção: enquanto estiver assim, **quem estiver no WiFi também pede de
graça**. Volte para **Atender clientes** antes de abrir a casa.

Depois, já em **Atender clientes**, faça um Pix de verdade de R$ 1 com o seu celular e confira que a música tocou
nas caixas e que o valor chegou na conta Mercado Pago.

## Preço

Cada música custa **1 crédito = R$ 1,00**. O valor não tem centavos.

**Para a música sair a R$ 0,50**, use o bônus de recarga: painel → **⚙ Regras → Bônus de recarga**, com as faixas
`R$ 1 → +1`, `R$ 2 → +2`, `R$ 5 → +5`, `R$ 10 → +10`, `R$ 20 → +20` e `R$ 50 → +50` (o bônus não pode passar do
valor pago e cabem 6 faixas). O cliente paga R$ 1 e leva 2 músicas. Vale a maior faixa que o valor alcança: quem
digitar R$ 3 leva o bônus da faixa de R$ 2. No relatório, as músicas do bônus aparecem como **cortesia**; o dinheiro
que entrou de verdade está em **Pix recebido**.

O limite de gasto por saldo (padrão R$ 100 a cada 30 minutos, em **Regras**) vale para cada celular em separado.

## Promoções na TV

As promoções da casa passam na TV enquanto a música toca. São os **cartazes** do painel:

1. **Jukebox Pix → Painel administrativo** → aba **Divulgação** → **Cartazes no monitor**.
2. Para cada promoção: um nome, a imagem (JPG, PNG ou WebP, até 6 MB), uma legenda se quiser, quantos segundos fica
   na tela (5 a 60) e o período em que vale. Passou a data final, ela sai sozinha.
3. Ligue **Mostrar cartazes no monitor** e escolha de quantos em quantos segundos passa um (20 a 900).

Com o pedido pelo celular ligado, o cartaz ocupa o lado direito da TV: **o QR code continua à vista** e o aviso de
pedido novo passa por cima. Nesse espaço cabe melhor uma arte quase quadrada (1200 × 1080, por exemplo); arte deitada
também entra, com faixas pretas em cima e embaixo. É só imagem: vídeo não passa. O painel conta quantas vezes cada
cartaz apareceu.

## O que continua só na máquina

- **Cartão** (maquininha) e **dinheiro** (noteiro): pelo celular é só Pix.
- O saldo da máquina, o **menu do operador** e o **painel administrativo**: só abrem neste computador.

De fora deste computador o servidor atende apenas o que o app do cliente usa (acervo, fila, o saldo do próprio
aparelho e o Pix). A lista está em `backend/middleware/acesso.js`.

## Limites contra abuso

| O quê | Limite |
|---|---|
| Saldos novos por aparelho | 30 a cada 10 minutos |
| Pix gerados por aparelho | 20 a cada 10 minutos |
| Pix de celular esperando pagamento ao mesmo tempo | 40 |
| Celulares com o app aberto ao mesmo tempo | 400 |

Pix não pago vence sozinho (15 minutos) e não dá crédito. Crédito só entra com a confirmação do Mercado Pago.

## Cliente no 4G, sem entrar no WiFi

Sem nada preenchido em **Endereço na internet**, o QR leva ao endereço do computador na rede da casa, e o cliente
precisa estar no WiFi. Para funcionar também pelo 4G, o computador precisa de um endereço público com **https**, e o
jeito de fazer isso sem abrir porta no roteador é um túnel:

1. Um domínio seu com o DNS na Cloudflare (conta gratuita).
2. No painel da Cloudflare: **Networking → Tunnels → Create Tunnel**. Depois, na rota do túnel, um endereço público
   (ex.: `musica.seudominio.com.br`) apontando para `http://localhost:3000` (a porta do Jukebox Pix).
3. No computador do jukebox: instale o `cloudflared` como serviço com o comando que o painel mostra (ele leva o token
   do túnel; quem tem o token roda o túnel, então **cole você mesmo e não mande para ninguém**). Como serviço, o
   túnel sobe sozinho quando o computador liga.
4. Em **Configurações → Endereço na internet**: `https://musica.seudominio.com.br`. O QR da TV passa a levar para lá.

Guia oficial: <https://developers.cloudflare.com/tunnel/setup/>.

O túnel rápido (`cloudflared tunnel --url ...`, endereço `trycloudflare.com`) serve só para um teste: o endereço muda
a cada vez e a atualização em tempo real não passa por ele (o app do cliente fica consultando a cada 15 segundos).

Pela internet continuam valendo as mesmas regras: de fora só passam as rotas do cliente. O painel não abre por lá.

## Problemas comuns

- **O celular não abre o endereço do QR.** Confira, nesta ordem: o celular está no **mesmo WiFi** do computador (não
  no 4G); o **Firewall do Windows** deixou o Jukebox Pix passar (Painel de Controle → Firewall do Windows Defender →
  *Permitir um aplicativo ou recurso* → marque **Jukebox Pix** nas duas colunas); o roteador não está com
  **isolamento de clientes** ("rede de convidados" costuma isolar: os celulares navegam, mas não enxergam o
  computador).
- **O QR mostra um endereço que não é o da rede dos clientes** (computador com cabo e WiFi ao mesmo tempo): escreva
  o endereço certo em **Endereço na internet**, por exemplo `http://192.168.0.10:3000`.
- **O endereço mudou de um dia para o outro.** O roteador pode trocar o IP do computador. O QR da TV se atualiza
  sozinho em até 5 minutos. Se for imprimir o QR para as mesas, reserve o IP do computador no roteador (ou use o
  endereço na internet, que não muda).
- **A TV virou a saída de som.** Ao ligar o HDMI, o Windows pode passar o som para a TV. Escolha as caixas em
  *Configurações → Sistema → Som*.
- **"Isso só funciona na tela do jukebox".** O celular tentou algo que é só da máquina (cartão, por exemplo).
- **O QR code não aparece na TV.** O pedido pelo celular está desligado nas Configurações, ou a TV está mostrando a
  tela do jukebox em vez do telão (menu **Jukebox Pix → Abrir telão**).

## O que ainda não foi testado de verdade

Foi testado no computador de desenvolvimento, com navegador de verdade e pagamento simulado. **Não** foi testado:
celular de cliente no WiFi de uma casa, Pix real do Mercado Pago vindo do celular, o som saindo nas caixas, o túnel
da Cloudflare e o instalador do Windows com essa novidade (incluindo abrir o telão sozinho na TV de segundo
monitor). Faça o roteiro de [Testar antes de cobrar](#testar-antes-de-cobrar) antes da primeira noite.

Tocar música em ambiente comercial tem cobrança de direitos autorais (ECAD) e, para o que vem do YouTube, os termos
do serviço (veja "Limitações conhecidas" no README). Isso é responsabilidade da casa.
