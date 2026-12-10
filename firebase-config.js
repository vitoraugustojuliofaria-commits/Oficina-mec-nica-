// firebase-config.js — configuração do Firebase (login + nuvem).
//
// COMO PREENCHER (depois de criar o projeto no Firebase Console):
// 1. Abra https://console.firebase.google.com e entre no seu projeto.
// 2. Em "Configurações do projeto" (engrenagem) > "Seus apps" > app da Web,
//    copie o objeto firebaseConfig.
// 3. Cole os valores abaixo, dentro das aspas, no lugar dos campos vazios.
// 4. Suba o arquivo para o GitHub (ele vai junto com o app).
//
// ATENÇÃO: essas chaves identificam o projeto, mas NÃO são segredo de
// servidor — a segurança de verdade fica nas regras do Firestore
// (arquivo firestore.rules). Mesmo assim, não compartilhe o arquivo
// fora do seu repositório.
// Enquanto os campos estiverem vazios, o app continua funcionando
// só neste navegador (modo local), sem login na nuvem.
window.FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};
