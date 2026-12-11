# Pagamento automático com InfinitePay — guia de configuração

O app só usa a **InfinitePay** para receber assinaturas: o cliente escolhe o plano, toca em **Pagar com InfinitePay**, paga no Pix ou no cartão e a assinatura é liberada sozinha na conta dele. Não há mais Mercado Pago nem Stripe no app.

## O que você precisa

- Uma conta de lojista na InfinitePay (a sua, que recebe os pagamentos).
- O Checkout Integrado habilitado nessa conta.
- A chave da conta de serviço do Firebase (`FIREBASE_SERVICE_ACCOUNT_JSON`) — a mesma que os pagamentos antigos usavam. Se ainda não colocou na Vercel, siga o passo 3.

## Passo 1 — Habilitar o Checkout Integrado na InfinitePay

1. Entre na **Conta Web** da InfinitePay ([app.infinitepay.io](https://app.infinitepay.io)) ou no **App InfinitePay** com a sua conta. Se ainda não tem conta, o cadastro é gratuito.
2. Vá em **Configurações do Checkout**.
3. Ligue a opção **Habilitar checkout integrado**. Vale na hora, sem pedir liberação.
4. Anote a sua **handle**: é a sua **InfiniteTag sem o "$"** (o nome de usuário no App InfinitePay). Exemplo: se a sua tag é `$oficinadovitor`, a handle é `oficinadovitor`.

## Passo 2 — Criar a chave de API (recomendado, mas opcional)

A chave só é obrigatória para os ajustes por link — no nosso caso, para o link aceitar **um pagamento só** (`single_payment`). Sem ela, o pagamento também funciona (a handle basta para criar o link).

1. Nas **Configurações do Checkout**, crie uma **chave de API** e dê um nome a ela, por exemplo `oficina-mecanica`.
2. Copie a chave na hora: ela começa com `inchk_` e **aparece uma vez só**. Guarde num lugar seguro e **nunca coloque no site nem no chat** — ela vai só nas variáveis de ambiente da Vercel (passo 3).
3. Você pode ter até 5 chaves ativas. Se excluir uma chave, as integrações que usam ela param de funcionar.

## Passo 3 — Colocar as chaves na Vercel e publicar de novo

1. Entre na **Vercel** e abra o projeto **oficina-mecanica**.
2. Vá em **Configurações (Settings) → Variáveis de ambiente (Environment Variables)**.
3. Adicione (ou confira) estas variáveis, marcando **Production**:
   - Nome: `INFINITE_PAY_HANDLE` — Valor: a sua handle do passo 1 (sem "$").
   - Nome: `INFINITE_PAY_API_KEY` — Valor: a chave do passo 2 (começa com `inchk_`). Opcional, mas recomendada.
   - Nome: `FIREBASE_SERVICE_ACCOUNT_JSON` — Valor: o JSON inteiro da chave da conta de serviço do Firebase. Para gerar: Firebase Console → **Configurações do projeto → Contas de serviço → Gerar nova chave privada**. É a mesma chave que os pagamentos antigos usavam; se já está lá, não precisa mexer.
4. Depois de salvar, vá em **Implantações (Deployments)**, abra a última implantação e clique em **Redeploy** (publicar de novo). Sem o redeploy, as variáveis novas não valem.
5. **Apague as variáveis antigas, que não são mais usadas:** `MERCADO_PAGO_ACCESS_TOKEN`, `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET`. Na mesma tela de variáveis de ambiente, toque no `...` de cada uma e em **Excluir**.

## Passo 4 — Webhook: não precisa cadastrar nada

Diferente do Mercado Pago e da Stripe, na InfinitePay o endereço do webhook **não é cadastrado no painel**: ele é enviado em cada link criado, e o app já envia este endereço:

`https://oficina-mecanica-gestao.vercel.app/api/webhook/infinitepay`

Não precisa fazer nada neste passo. Só saiba que o webhook da InfinitePay **não tem assinatura** — por isso o app nunca libera só pelo aviso: ele sempre confirma o pagamento no `payment_check` da InfinitePay antes de liberar a assinatura.

## Passo 5 — Testar com uma conta de teste

A InfinitePay **não tem ambiente de testes** (sandbox). O teste é uma compra real, de valor baixo, que você pode estornar depois.

1. Crie uma conta de teste no app (outro e-mail) ou use a sua conta de teste.
2. Entre no app com ela, vá em **Configurações → Plano e assinatura → Ver planos / Assinar** e escolha o **Mensal — R$ 30**.
3. Toque em **Pagar com InfinitePay — R$ 30** e pague no **Pix** (taxa zero).
4. Depois de pagar, toque em **Continuar** para voltar ao app. A conta deve aparecer como **Premium até 30 dias depois**.
5. Se quiser o valor de volta, estorne a venda no App ou na Conta Web da InfinitePay (**Suas vendas**, com o filtro **Checkout integrado**).

## Quanto a InfinitePay cobra

Sem mensalidade — só por venda, descontado do valor que você recebe. Valores do site oficial da InfinitePay (consultados em novembro de 2026 — confirme no painel, em **Taxas**, porque variam por conta e por plano de recebimento):

| Meio de pagamento | Taxa | O que você recebe |
| --- | --- | --- |
| **Pix** | **0%** | R$ 30,00 / R$ 81,00 / R$ 288,00 (valor integral, na hora) |
| Cartão à vista, receber em 1 dia útil (D+1) | 4,20% | R$ 28,74 / R$ 77,60 / R$ 275,90 |
| Cartão à vista, receber na hora | 5,49% | R$ 28,35 / R$ 76,55 / R$ 272,19 |
| Cartão à vista, sem antecipação | 2,29% a 2,89% | varia por conta |

No cartão parcelado em até 12x a taxa é maior (16,66% em 12x no plano D+1).

**Importante — sem renovação automática:** a API do Checkout Integrado não tem cobrança recorrente. Cada assinatura é um pagamento avulso: quando o prazo acaba, o cliente paga de novo na tela de planos para renovar. O app não cobra nada sozinho no cartão dele.

## Se algo não funcionar

- **Botão "Pagar com InfinitePay" mostra "fale com a oficina"**: a variável `INFINITE_PAY_HANDLE` não está na Vercel, ou a implantação não foi publicada de novo depois de colocar (passo 3).
- **Erro `external_checkout_not_enabled`**: o Checkout Integrado não está ligado na conta da handle (passo 1), ou a handle está com "$" ou com erro de digitação.
- **Erro 403 ao criar o link**: a chave de API e a handle são de contas diferentes. Use as duas da sua própria conta.
- **Pagou, mas a conta não virou Premium**: veja a venda em **Suas vendas**, com o filtro **Checkout integrado**. Se a venda está lá, o pagamento entrou — confira se o `FIREBASE_SERVICE_ACCOUNT_JSON` está na Vercel e se a implantação foi publicada de novo. O app também confirma o pagamento quando o cliente volta ao app depois de pagar.
- **O cliente pagou duas vezes o mesmo link**: sem a chave de API, o link aceita mais de um pagamento. Com a chave configurada, cada link aceita um pagamento só. Se cair um pagamento extra, estorne pelo App ou pela Conta Web.
