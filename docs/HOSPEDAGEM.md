# Rede e internet: quem alcança o jukebox

A jukebox toca o áudio **onde o player (mpv/VLC) roda**, então o servidor fica no computador da casa. O que muda é
quem consegue falar com ele:

| Configuração | Quem alcança | Para quê |
|---|---|---|
| De fábrica | Só este computador. De fora entra apenas o aviso (webhook) do Mercado Pago. | Jukebox de bar: tudo na tela da máquina. |
| `CELULAR=1` | Os celulares dos clientes, **só nas rotas do cliente** (acervo, fila, o saldo do próprio aparelho e o Pix). Tela da máquina, menu do operador, cartazes e painel continuam só neste computador. | Pedido pelo celular com QR na TV: [PEDIDO-PELO-CELULAR.md](PEDIDO-PELO-CELULAR.md). |
| `ACESSO_REDE=1` | A rede inteira, em tudo (inclusive a tela da máquina e o saldo dela). Por sua conta. | Abrir o painel no celular do dono, numa rede em que você confia. |

Quem chega por túnel ou proxy (cloudflared, Nginx) conecta pelo `127.0.0.1`, mas traz o cabeçalho de encaminhamento:
não conta como "este computador". As regras estão em `backend/middleware/acesso.js`.

No aplicativo desktop, `HOST` acompanha a opção **Pedido pelo celular** da tela de configuração (`0.0.0.0` ligado,
`127.0.0.1` desligado). Em **Só experimentar** os créditos são grátis: nunca vai para a internet e `ACESSO_REDE` não vale.

## 1. Computador da casa + túnel (cliente pedindo pelo 4G)

O servidor continua no computador da casa (o som sai nas caixas) e ganha um endereço com HTTPS por um túnel, sem abrir
porta no roteador. Use um **túnel com nome** (Cloudflare Tunnel) instalado como serviço: o endereço não muda e ele
sobe sozinho quando o computador liga. Passo a passo em [PEDIDO-PELO-CELULAR.md](PEDIDO-PELO-CELULAR.md#cliente-no-4g-sem-entrar-no-wifi).

No `.env` (ou na tela de configuração, campo **Endereço na internet**):

```
CELULAR=1
PUBLIC_URL=https://musica.seudominio.com.br
```

- O QR do telão passa a levar para esse endereço.
- Os limites por aparelho usam o endereço que o túnel informa (`CF-Connecting-IP` ou o último salto do
  `X-Forwarded-For`), mesmo sem `TRUST_PROXY`.
- Webhook do Mercado Pago é opcional (o computador consulta os Pix em aberto a cada 5 s). Se quiser:
  `WEBHOOK_PUBLIC_URL=https://musica.seudominio.com.br` e `MERCADOPAGO_WEBHOOK_SECRET`.
- O túnel rápido (`cloudflared tunnel --url http://localhost:3000`) serve só para teste: o endereço muda a cada vez e
  não passa a atualização em tempo real (SSE).

## 2. Servidor na nuvem (Docker)
```bash
cp .env.example .env   # defina ADMIN_PASSWORD, PAYMENT_PROVIDER, PUBLIC_URL
docker compose up -d --build
```
- Dados persistem em `database/`, `musicas/` e `backups/`.
- Atrás de HTTPS (Nginx, Caddy, Render, Railway), mantenha `TRUST_PROXY=true`.
- Verificação de saúde: `GET /healthz`.
- Em produção o servidor exige player; a imagem já traz `mpv`. Para apenas demonstrar online sem som, use `NODE_ENV=development`, `PLAYER=sim` e `PAYMENT_PROVIDER=mock`, **nunca** com pagamento real.
- Um servidor na nuvem não tem caixas de som da casa: use-o para demonstração, e o cenário 1 para tocar de verdade.

## Checklist de segurança
- Troque `ADMIN_PASSWORD` e defina `ADMIN_SECRET`.
- Use `PAYMENT_PROVIDER=mercadopago` e, com webhook, `MERCADOPAGO_WEBHOOK_SECRET`.
- Na internet, sempre HTTPS: o endereço carrega a chave do saldo de cada celular.
- Prefira `CELULAR=1` a `ACESSO_REDE=1`: o primeiro abre só o que o cliente usa.
- O token do túnel e o Access Token do Mercado Pago ficam só no computador da casa. Não vão para conversa nem foto.
