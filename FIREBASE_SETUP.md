# Oficina Mecânica — Login na nuvem (Firebase)

Para cada pessoa ter os dados dela, sem interferir nos dados de ninguém,
o app usa login do Firebase (e-mail/senha **e** Google) e salva os dados
no Firestore, um documento por usuário. Sem isso, o app continua
funcionando só neste navegador (modo local).

**Você só precisa fazer isto uma vez.** Depois, cada pessoa cria a
própria conta dentro do app (botão “Criar conta” ou “Entrar com Google”)
e os dados dela ficam separados automaticamente.

## 1. Criar o projeto no Firebase

1. Abra https://console.firebase.google.com e entre com a sua conta Google.
2. Clique em **Adicionar projeto** (ou **Criar projeto**).
3. Nome do projeto: `oficina-mecanica` (pode ser qualquer nome).
4. Desmarque o Google Analytics se não quiser (não é obrigatório) e
   clique em **Criar projeto**. Aguarde criar e clique em **Continuar**.

## 2. Ativar o login (Authentication)

1. No menu do projeto, clique em **Authentication** (em “Criar” / “Build”).
2. Clique na aba **Sign-in method** (Método de login).
3. Ative **E-mail/senha** (Email/Password): clique nele, ligue a chave
   **Ativar** e clique em **Salvar**.
4. Ative **Google**: clique nele, ligue a chave **Ativar**, escolha o
   e-mail de suporte do projeto e clique em **Salvar**.

> Os dois precisam estar ativados: o app oferece “Entrar” / “Criar conta”
> com e-mail e senha **e** “Entrar com Google”.

## 3. Criar o banco de dados (Firestore)

1. No menu, clique em **Firestore Database**.
2. Clique em **Criar banco de dados**.
3. Escolha **Iniciar no modo de produção** e clique em **Avançar**.
4. Escolha a localização, por exemplo `southamerica-east1 (São Paulo)`,
   e clique em **Ativar**. Aguarde criar.

## 4. Criar o app da Web e copiar a configuração

1. Na página inicial do projeto, clique no ícone **</>** (Web) em
   “Comece adicionando o Firebase ao seu app”.
2. Apelido do app: `oficina-mecanica-web`. **Não** marque a opção de
   hospedagem do Firebase (o site já está na Vercel).
3. Clique em **Registrar app**.
4. Copie o objeto `firebaseConfig` que aparece na tela. Ele é parecido
   com isto (os valores serão os do seu projeto):
   ```js
   const firebaseConfig = {
     apiKey: "AIza...",
     authDomain: "oficina-mecanica.firebaseapp.com",
     projectId: "oficina-mecanica",
     storageBucket: "oficina-mecanica.appspot.com",
     messagingSenderId: "123456789",
     appId: "1:123456789:web:abc..."
   };
   ```

## 5. Colar a configuração no app

1. Abra o arquivo `firebase-config.js` (na raiz do repositório).
2. Cole os valores copiados no passo 4 dentro de `window.FIREBASE_CONFIG`,
   no lugar dos campos vazios (`""`).
3. Salve o arquivo e suba para o GitHub (commit na `main`). A Vercel
   publica sozinha e o login passa a funcionar.

## 6. Colocar as regras de segurança do Firestore

1. No Firebase Console, vá em **Firestore Database** > aba **Regras**.
2. Apague o conteúdo e cole exatamente o conteúdo do arquivo
   `firestore.rules` deste repositório:
   - Só quem está logado lê/escreve os próprios dados (`users/{uid}/**`).
   - Ninguém vê os dados de outra pessoa.
3. Clique em **Publicar**.

## 7. Liberar o endereço do site (domínios autorizados)

O login com Google só funciona em endereços autorizados. O Firebase já
autoriza os domínios `*.firebaseapp.com` e `localhost` por padrão.

1. Vá em **Authentication** > **Settings** > **Domínios autorizados**.
2. Clique em **Adicionar domínio** e adicione:
   - `oficina-mecanica-gestao.vercel.app`
   - `oficina-mecanica-vitor-791c.vercel.app`
3. Se aparecer o erro `auth/unauthorized-domain` ao entrar com Google,
   é este passo que falta.

## Pronto — como usar

- Abra o app. Se a configuração estiver certa, aparece a tela de login.
- **Criar conta:** digite e-mail e senha e toque em “Criar conta”.
- **Entrar com Google:** toque em “Entrar com Google” e escolha a conta.
- **Esqueci minha senha:** digite o e-mail e toque em “Esqueci minha
  senha” — o Firebase envia o e-mail de redefinição.
- **Sair:** botão “Sair” no topo do app.
- Na primeira vez que entrar, se já havia dados neste navegador e a conta
  na nuvem estiver vazia, o app pergunta se quer enviar esses dados para
  a conta na nuvem.
- Sem login, ou sem a configuração colada, o app continua no modo local
  e mostra: “Login na nuvem ainda não configurado — seus dados continuam
  salvos só neste navegador”.

## Custo

O plano gratuito do Firebase (Spark) é suficiente para começar: inclui
login, 1 GiB de dados no Firestore, 50 mil leituras e 20 mil escritas
por dia. Só seria preciso pagar se o uso crescer muito além disso.

## Assinaturas — planos Gratuito e Premium

Conta nova tem **14 dias de teste** com acesso completo, contados da
criação da conta. Depois do teste, sem assinatura a conta fica **só
para ver os dados** (não cria ordem, cliente, veículo nem fornecedor e
não muda nada) — nada é apagado. O selo do plano aparece no topo do app
e em **Configurações > Plano e assinatura**.

### Publicar as regras novas (obrigatório — faça isto primeiro)

O arquivo `firestore.rules` no GitHub **não vale sozinho**: as regras só
valem depois de publicadas no Firebase Console. Sem isso, o painel de
assinaturas dá erro de permissão.

1. Abra https://console.firebase.google.com e entre no projeto.
2. Vá em **Firestore Database > Regras** (aba “Regras”).
3. Apague o conteúdo e cole o arquivo `firestore.rules` do repositório
   (ele já inclui as regras das assinaturas).
4. Clique em **Publicar** e aguarde confirmar.

### Liberar uma assinatura (só o administrador)

Só a conta `vitoraugustojuliofaria@gmail.com` vê o painel — e ela é
sempre Premium, sem prazo.

1. Entre no app com a conta do administrador.
2. Vá em **Configurações > Assinaturas**.
3. Digite o **e-mail da conta** (o mesmo e-mail do login dela).
4. Escolha o **prazo**: 30 dias, 90 dias, 1 ano ou Sem prazo (vitalício).
5. Toque em **Liberar assinatura**. A conta aparece na lista abaixo
   como **Ativa** (ou **Expirada**, quando o prazo passar).
6. Para revogar, toque em **Remover** ao lado da conta — ela volta ao
   teste (ou ao somente leitura, se o teste já passou).

Sem login (modo local), não há bloqueio de plano.
