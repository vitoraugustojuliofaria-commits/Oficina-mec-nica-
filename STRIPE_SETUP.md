# Pagamento automático com Stripe — guia de configuração

O app já tem o pagamento pela Stripe pronto no código, junto com o
Mercado Pago: o cliente escolhe o plano, toca em **Pagar com Stripe**,
paga com cartão (e Pix, se estiver ativado na sua conta Stripe) e a
assinatura é liberada sozinha na conta dele, sem você precisar liberar
na mão.

**Mas ele só funciona depois que você fizer os passos abaixo.**
Enquanto as chaves não estiverem configuradas, o botão “Pagar com
Stripe” mostra a mensagem de falar com a oficina — o app não quebra,
só não libera automaticamente. O botão do Mercado Pago continua
funcionando do jeito que já estava.

## O que você precisa ter

- Uma conta na Stripe (a sua, que recebe os pagamentos).
- Acesso ao projeto `oficina-mecanica` na Vercel.
- A chave da conta de serviço do Firebase já configurada na Vercel
  (`FIREBASE_SERVICE_ACCOUNT_JSON`) — a mesma que o Mercado Pago usa.
  Se ainda não fez isso, siga o guia `MERCADO_PAGO_SETUP.md`, Passo 2 e 3.

## Passo 1 — Ativar a conta e pegar a chave secreta

1. Entre em [stripe.com/br](https://stripe.com/br) com a sua conta
   (crie uma, se ainda não tiver) e complete a ativação pedida por
   eles (dados da empresa/oficina e conta bancária para receber).
2. Vá em **Desenvolvedores (Developers) → Chaves de API (API keys)**.
3. Copie a **Chave secreta (Secret key)** de **produção** — a que
   começa com `sk_live_`.
   **Não use a chave de teste** (começa com `sk_test_`): com ela,
   nenhum pagamento de verdade entra.
4. Guarde essa chave com cuidado: quem tem ela consegue criar
   cobranças na sua conta. **Nunca cole ela no chat, no GitHub ou no
   código.**

## Passo 2 — Colocar a chave secreta na Vercel e publicar de novo

1. Abra a [Vercel](https://vercel.com) e entre no projeto
   **oficina-mecanica**.
2. Vá em **Configurações (Settings) → Variáveis de ambiente
   (Environment Variables)**.
3. Adicione a variável:
   - Nome: `STRIPE_SECRET_KEY`
   - Valor: a chave secreta do Passo 1.
   - Ambiente: marque **Production**.
4. Depois de salvar, vá em **Implantações (Deployments)**, abra o
   menu `…` da última implantação e clique em **Redeploy** (publicar
   de novo). Sem esse passo, a variável não entra no ar.

## Passo 3 — Registrar o endereço do webhook na Stripe

É o endereço que a Stripe avisa quando um pagamento é aprovado:

`https://oficina-mecanica-gestao.vercel.app/api/webhook/stripe`

1. Na Stripe, vá em **Desenvolvedores (Developers) → Webhooks**.
2. Clique em **Adicionar endpoint (Add endpoint)**.
3. Cole o endereço acima.
4. Em eventos, escolha **checkout.session.completed** (e, se quiser,
   **payment_intent.succeeded** também — o app aceita os dois).
5. Salve. Na tela do webhook criado, clique em **Revelar** no
   **Segredo de assinatura (Signing secret)** — ele começa com
   `whsec_`. Copie esse segredo.

## Passo 4 — Colocar o segredo do webhook na Vercel e publicar de novo

1. Na Vercel, no mesmo lugar do Passo 2, adicione a variável:
   - Nome: `STRIPE_WEBHOOK_SECRET`
   - Valor: o segredo `whsec_...` do Passo 3.
   - Ambiente: marque **Production**.
2. Faça **Redeploy** de novo (Implantações → `…` → Redeploy).

Sem o webhook, o pagamento é recebido mas a assinatura **não é
liberada sozinha** — aí você precisaria liberar na mão, no painel de
Assinaturas.

## Como testar (depois dos passos acima)

1. Crie uma conta de teste no app (outro e-mail que não o seu).
2. Entre com ela, vá em **Configurações → Plano e assinatura → Ver
   planos / Assinar** e escolha o **Mensal (R$ 30)** com o botão
   **Pagar com Stripe**.
3. Pague com um cartão de verdade (é um pagamento real — o valor é
   R$ 30 e a taxa da Stripe é descontada dele).
4. Depois de aprovado, o app volta sozinho e o plano da conta de
   teste deve aparecer como **Premium até** a data de 30 dias depois.
5. Se não aparecer em 1 minuto, confira na Vercel em **Logs** das
   funções `api/create-stripe-checkout` e `api/webhook/stripe` o que
   aconteceu, e confira se o webhook está registrado (Passo 3).

## Quanto a Stripe cobra

A Stripe não tem mensalidade — só por venda, descontado do valor que
você recebe. No Brasil, as taxas são **mais altas que o Pix do
Mercado Pago (0,99%)**: o Pix da Stripe fica por volta de **1,19%** e
o cartão de crédito fica por volta de **4,99%** (cartão internacional
e parcelamento custam mais). **A taxa exata da sua conta precisa ser
confirmada no painel da Stripe** (em **Custos / Preços** ou na página
de preços da Stripe), porque ela varia por conta e por tipo de cartão.

Exemplo com as taxas aproximadas acima, no plano Mensal de R$ 30:
- Cartão nacional à vista (~4,99%): você recebe cerca de **R$ 28,50**.
- Pix (~1,19%): você recebe cerca de **R$ 29,64**.

## Se algo der errado

- **Botão “Pagar com Stripe” mostra “fale com a oficina”**: a chave
  `STRIPE_SECRET_KEY` não está na Vercel, ou a implantação não foi
  refeita (Passo 2.4).
- **Pagou mas a conta não liberou**: o webhook não está registrado
  (Passo 3), o segredo `STRIPE_WEBHOOK_SECRET` não está na Vercel
  (Passo 4) ou a chave do Firebase não está na Vercel. Enquanto
  isso, libere na mão em **Configurações → Assinaturas**.
- **Erro de permissão no banco de dados**: publique as regras do
  `firestore.rules` no Firebase Console (Banco de dados do Firestore →
  Regras → Publicar), como já foi feito antes.
