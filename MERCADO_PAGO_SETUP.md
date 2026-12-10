# Pagamento automático com Mercado Pago — guia de configuração

O app já tem o pagamento automático pronto no código: o cliente escolhe o
plano, paga no Mercado Pago e a assinatura é liberada sozinha na conta
dele, sem você precisar liberar na mão.

**Mas ele só funciona depois que você fizer os 3 passos abaixo.**
Enquanto as chaves não estiverem configuradas, o botão “Assinar” mostra
a mensagem de falar com a oficina — o app não quebra, só não libera
automaticamente.

## O que você precisa ter

- Uma conta no Mercado Pago (a sua, que recebe os pagamentos).
- Acesso ao projeto no Firebase Console.
- Acesso ao projeto `oficina-mecanica` na Vercel.

## Passo 1 — Pegar o token do Mercado Pago

1. Entre em [mercadopago.com.br](https://www.mercadopago.com.br) com a sua conta.
2. Vá em **Seu negócio → Configurações → Credenciais** (ou **Desenvolvedores
   → Credenciais**).
3. Copie o **Access Token** de **produção** (começa com `APP_USR-`).
   Não use o token de teste: com ele, nenhum pagamento de verdade entra.
4. Guarde esse token com cuidado: quem tem ele consegue criar pagamentos
   na sua conta. **Nunca cole ele no chat, no GitHub ou no código.**

## Passo 2 — Criar a chave da conta de serviço do Firebase

Ela é o que deixa o servidor escrever a assinatura no banco de dados
quando o pagamento é aprovado.

1. Abra o [Firebase Console](https://console.firebase.google.com) e entre
   no projeto da oficina.
2. Clique na engrenagem **Configurações do projeto** (canto superior
   esquerdo) → aba **Contas de serviço**.
3. Clique em **Gerar nova chave privada** → **Gerar chave**. Vai baixar
   um arquivo `.json`.
4. Abra esse arquivo num editor de texto e copie **o conteúdo inteiro**
   (tudo, do `{` ao `}`).
5. **Nunca envie esse arquivo para o GitHub nem cole no chat.** Ele dá
   acesso total ao banco de dados.

## Passo 3 — Colocar as duas chaves na Vercel e publicar de novo

1. Abra a [Vercel](https://vercel.com) e entre no projeto
   **oficina-mecanica**.
2. Vá em **Configurações (Settings) → Variáveis de ambiente
   (Environment Variables)**.
3. Adicione a primeira variável:
   - Nome: `MERCADO_PAGO_ACCESS_TOKEN`
   - Valor: o Access Token do Passo 1.
   - Ambiente: marque **Production** (e Preview, se quiser testar).
4. Adicione a segunda variável:
   - Nome: `FIREBASE_SERVICE_ACCOUNT_JSON`
   - Valor: o conteúdo inteiro do arquivo `.json` do Passo 2 (tudo numa
     linha só também vale).
   - Ambiente: marque **Production**.
5. Depois de salvar as duas, vá em **Implantações (Deployments)**, abra
   o menu `…` da última implantação e clique em **Redeploy** (publicar
   de novo). Sem esse passo, as variáveis não entram no ar.

## Passo 4 — Registrar o endereço do webhook no Mercado Pago

É o endereço que o Mercado Pago avisa quando um pagamento é aprovado:

`https://oficina-mecanica-gestao.vercel.app/api/webhook/mercadopago`

1. No Mercado Pago, vá em **Desenvolvedores → Webhooks** (ou **Seu
   negócio → Configurações → Notificações / Webhooks**).
2. Clique em **Criar webhook** (ou **Adicionar URL**).
3. Cole o endereço acima.
4. Marque o evento de **pagamento** (`payment`).
5. Salve.

Sem o webhook, o pagamento é recebido mas a assinatura **não é liberada
sozinha** — aí você precisaria liberar na mão, no painel de Assinaturas.

## Como testar (depois dos passos acima)

1. Crie uma conta de teste no app (outro e-mail que não o seu).
2. Entre com ela, vá em **Configurações → Plano e assinatura → Ver
   planos / Assinar** e escolha o **Mensal (R$ 30)**.
3. Pague com Pix (taxa de 0,99% — você recebe R$ 29,70).
4. Depois de aprovado, o app volta sozinho e o plano da conta de teste
   deve aparecer como **Premium até** a data de 30 dias depois.
5. Se não aparecer em 1 minuto, confira na Vercel em **Logs** das
   funções `api/create-preference` e `api/webhook/mercadopago` o que
   aconteceu, e confira se o webhook está registrado (Passo 4).

## Quanto o Mercado Pago cobra

Sem mensalidade — só por venda, descontado do valor que você recebe:

- **Pix: 0,99%** (dinheiro na hora)
  - Mensal R$ 30 → você recebe R$ 29,70
  - Trimestral R$ 81 → você recebe R$ 80,20
  - Anual R$ 288 → você recebe R$ 285,15
- **Cartão à vista: 4,98%** na hora, 4,48% em 14 dias ou 2,95% em 30 dias.
- **Boleto: R$ 3,99.**

As taxas podem mudar; a que vale é a que aparece na sua conta do
Mercado Pago em **Seu negócio → Custos**.

## Se algo der errado

- **Botão Assinar mostra “fale com a oficina”**: o token do Mercado
  Pago não está na Vercel, ou a implantação não foi refeita (Passo 3.5).
- **Pagou mas a conta não liberou**: o webhook não está registrado
  (Passo 4) ou a chave do Firebase não está na Vercel (Passo 2/3).
  Enquanto isso, libere na mão em **Configurações → Assinaturas**.
- **Erro de permissão no banco de dados**: publique as regras do
  `firestore.rules` no Firebase Console (Banco de dados do Firestore →
  Regras → Publicar), como já foi feito antes.
