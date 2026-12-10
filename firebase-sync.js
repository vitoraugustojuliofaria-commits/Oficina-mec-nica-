// firebase-sync.js — login (e-mail/senha + Google) e sincronização na nuvem.
//
// Carregado como módulo ES. Só importa o SDK do Firebase (CDN) quando há
// uma configuração válida em window.FIREBASE_CONFIG (firebase-config.js).
// Sem configuração, o app continua só no modo local e nada quebra.
//
// Dados na nuvem: um documento por usuário em users/{uid}/data, com o
// mesmo formato do localStorage ({ clientes, veiculos, ordens, fornecedores, seq }).
// O nome da oficina, as cores e a ordem das abas continuam só neste
// navegador (localStorage "oficina-mecanica-config").

const VERSAO_SDK = "10.12.2";
const BASE_SDK = `https://www.gstatic.com/firebasejs/${VERSAO_SDK}`;

const cfg = (typeof window !== "undefined" && window.FIREBASE_CONFIG) || {};
const configurado = typeof cfg.apiKey === "string" && cfg.apiKey.trim() !== ""
  && typeof cfg.projectId === "string" && cfg.projectId.trim() !== "";

const $ = (s) => document.querySelector(s);
const MSG_NAO_CONFIGURADO = "Login na nuvem ainda não configurado — seus dados continuam salvos só neste navegador";

function mostrarErro(msg) {
  const el = $("#login-erro");
  if (el) el.textContent = msg;
}
function mostrarMsg(msg) {
  const el = $("#login-msg");
  if (el) el.textContent = msg;
}
function traduzirErroAuth(e) {
  const codigo = (e && e.code) || "";
  const mapa = {
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/user-not-found": "Não há conta com esse e-mail.",
    "auth/wrong-password": "Senha incorreta.",
    "auth/email-already-in-use": "Já existe uma conta com esse e-mail. Tente entrar.",
    "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
    "auth/invalid-email": "Digite um e-mail válido.",
    "auth/missing-password": "Digite a senha.",
    "auth/too-many-requests": "Muitas tentativas. Aguarde um pouco e tente de novo.",
    "auth/popup-closed-by-user": "A janela do Google foi fechada antes de terminar.",
    "auth/popup-blocked": "O navegador bloqueou a janela do Google. Tentando de outro jeito…",
    "auth/cancelled-popup-request": "Outra janela de login já estava aberta.",
    "auth/unauthorized-domain": "Este endereço não está autorizado no Firebase. Veja o FIREBASE_SETUP.md (domínios autorizados).",
    "auth/network-request-failed": "Falha de rede. Verifique a internet e tente de novo.",
    "auth/operation-not-allowed": "Este tipo de login não está ativado no Firebase Console. Ative E-mail/senha e Google em Authentication > Sign-in method."
  };
  return mapa[codigo] || (e && e.message ? "Não foi possível entrar: " + e.message : "Não foi possível entrar. Tente de novo.");
}

function dadosVazios(d) {
  return !d || ((!d.clientes || d.clientes.length === 0) && (!d.veiculos || d.veiculos.length === 0) && (!d.ordens || d.ordens.length === 0) && (!d.fornecedores || d.fornecedores.length === 0));
}
function normalizarDados(d) {
  const base = { clientes: [], veiculos: [], ordens: [], fornecedores: [], seq: 1 };
  if (!d || typeof d !== "object") return base;
  return {
    clientes: Array.isArray(d.clientes) ? d.clientes : [],
    veiculos: Array.isArray(d.veiculos) ? d.veiculos : [],
    ordens: Array.isArray(d.ordens) ? d.ordens : [],
    fornecedores: Array.isArray(d.fornecedores) ? d.fornecedores : [],
    seq: Number(d.seq) > 0 ? Number(d.seq) : 1
  };
}

// Estado público usado pelo app.js (save() chama agendarSync).
window.OficinaFirebase = {
  configurado,
  usuario: null,
  agendarSync() {},
  sincronizarAgora() { return Promise.resolve(); }
};

function atualizarTelaConta() {
  const status = $("#conta-status");
  const btnSair = $("#btn-sair");
  const btnIrLogin = $("#btn-ir-login");
  const emailTopo = $("#conta-email");
  if (!configurado) {
    if (status) status.textContent = MSG_NAO_CONFIGURADO;
    if (btnSair) btnSair.classList.add("hidden");
    if (btnIrLogin) btnIrLogin.classList.add("hidden");
    if (emailTopo) emailTopo.classList.add("hidden");
    document.body.classList.remove("precisa-login");
    return;
  }
  const user = window.OficinaFirebase.usuario;
  if (user) {
    if (status) status.textContent = "Você está logado na nuvem. Seus dados ficam salvos na sua conta e aparecem em qualquer aparelho em que você entrar.";
    if (btnSair) btnSair.classList.remove("hidden");
    if (btnIrLogin) btnIrLogin.classList.add("hidden");
    if (emailTopo) { emailTopo.textContent = user.email || ""; emailTopo.classList.remove("hidden"); }
    document.body.classList.remove("precisa-login");
  } else {
    if (status) status.textContent = "Você não está logado. Entre para salvar seus dados na nuvem e usá-los em outro aparelho.";
    if (btnSair) btnSair.classList.add("hidden");
    if (btnIrLogin) btnIrLogin.classList.remove("hidden");
    if (emailTopo) emailTopo.classList.add("hidden");
    document.body.classList.add("precisa-login");
  }
  const tela = $("#tela-login");
  if (tela) tela.classList.toggle("hidden", !!user);
}

function mostrarTelaLogin() {
  if (!configurado) return;
  document.body.classList.add("precisa-login");
  const tela = $("#tela-login");
  if (tela) tela.classList.remove("hidden");
  const email = $("#login-email");
  if (email) email.focus();
}

if (!configurado) {
  // Modo local: nada do Firebase é carregado. Só mostra a mensagem na
  // aba Configurações > Conta e deixa o app funcionando como hoje.
  const status = $("#conta-status");
  if (status) status.textContent = MSG_NAO_CONFIGURADO;
  const btnIrLogin = $("#btn-ir-login");
  if (btnIrLogin) btnIrLogin.addEventListener("click", () => alert(MSG_NAO_CONFIGURADO));
} else {
  (async () => {
    try {
      const { initializeApp } = await import(`${BASE_SDK}/firebase-app.js`);
      const authMod = await import(`${BASE_SDK}/firebase-auth.js`);
      const fsMod = await import(`${BASE_SDK}/firebase-firestore.js`);
      const app = initializeApp(cfg);
      const auth = authMod.getAuth(app);
      const dbFirestore = fsMod.getFirestore(app);
      const provedorGoogle = new authMod.GoogleAuthProvider();

      let timerSync = null;
      let uidAtual = null;

      function docDados(uid) {
        return fsMod.doc(dbFirestore, "users", uid, "data");
      }
      // Fotos do checklist ficam só neste aparelho: um documento do
      // Firestore tem limite de 1 MB, e as fotos estourariam esse limite.
      // Se os dados com fotos forem grandes demais, envia o resto sem
      // as fotos (a ordem continua na nuvem, sem foto).
      function dadosParaNuvem() {
        const dados = normalizarDados(typeof db !== "undefined" ? db : null);
        if (JSON.stringify(dados).length <= 900000) return dados;
        const semFotos = JSON.parse(JSON.stringify(dados));
        semFotos.ordens.forEach((ordem) => {
          if (ordem.checklist && Array.isArray(ordem.checklist.itens)) {
            ordem.checklist.itens.forEach((it) => { it.foto = ""; });
          }
        });
        return semFotos;
      }
      async function enviarParaNuvem() {
        if (!uidAtual) return;
        try {
          await fsMod.setDoc(docDados(uidAtual), { ...dadosParaNuvem(), updatedAt: fsMod.serverTimestamp() });
        } catch (e) {
          // Documento grande demais (ou outra falha de escrita): tenta
          // sem as fotos; se ainda assim falhar, mantém só o local.
          try {
            const dados = normalizarDados(typeof db !== "undefined" ? db : null);
            dados.ordens.forEach((ordem) => {
              if (ordem.checklist && Array.isArray(ordem.checklist.itens)) {
                ordem.checklist.itens.forEach((it) => { it.foto = ""; });
              }
            });
            await fsMod.setDoc(docDados(uidAtual), { ...dados, updatedAt: fsMod.serverTimestamp() });
          } catch (e2) { /* fica só no local, sem quebrar o app */ }
        }
      }
      window.OficinaFirebase.agendarSync = () => {
        if (!uidAtual) return;
        clearTimeout(timerSync);
        timerSync = setTimeout(() => { enviarParaNuvem().catch(() => {}); }, 800);
      };
      window.OficinaFirebase.sincronizarAgora = () => {
        clearTimeout(timerSync);
        return enviarParaNuvem();
      };

      async function carregarDadosDaNuvem(user) {
        uidAtual = user.uid;
        try {
          const snap = await fsMod.getDoc(docDados(user.uid));
          const local = normalizarDados(typeof load === "function" ? load() : null);
          if (snap.exists()) {
            const nuvem = normalizarDados(snap.data());
            if (typeof db !== "undefined") db = nuvem;
            if (typeof save === "function") save(nuvem); // cópia local (cache offline)
            if (typeof renderAll === "function") renderAll();
          } else if (!dadosVazios(local)) {
            if (confirm("Enviar os dados deste navegador para sua conta na nuvem?")) {
              await fsMod.setDoc(docDados(user.uid), { ...local, updatedAt: fsMod.serverTimestamp() });
            } else {
              await fsMod.setDoc(docDados(user.uid), { ...normalizarDados(null), updatedAt: fsMod.serverTimestamp() });
            }
            if (typeof renderAll === "function") renderAll();
          } else {
            await fsMod.setDoc(docDados(user.uid), { ...normalizarDados(null), updatedAt: fsMod.serverTimestamp() });
          }
        } catch (e) {
          mostrarErro("Não foi possível carregar seus dados da nuvem. Usando os dados deste navegador.");
        }
      }

      authMod.onAuthStateChanged(auth, async (user) => {
        window.OficinaFirebase.usuario = user || null;
        if (user) {
          mostrarMsg("");
          mostrarErro("");
          await carregarDadosDaNuvem(user);
        } else {
          uidAtual = null;
          // Volta aos dados locais deste navegador.
          try {
            if (typeof load === "function" && typeof db !== "undefined") db = load();
            if (typeof renderAll === "function") renderAll();
          } catch (e) { /* mantém o que estava na tela */ }
        }
        atualizarTelaConta();
      });

      // Completar login com Google por redirecionamento (quando o popup foi bloqueado).
      try { await authMod.getRedirectResult(auth); } catch (e) { /* sem resultado pendente */ }

      const emailEl = $("#login-email");
      const senhaEl = $("#login-senha");
      function lerCredenciais() {
        const email = (emailEl && emailEl.value || "").trim();
        const senha = (senhaEl && senhaEl.value) || "";
        if (!email || !senha) { mostrarErro("Digite o e-mail e a senha."); return null; }
        return { email, senha };
      }

      async function entrarComEmail() {
        const cred = lerCredenciais();
        if (!cred) return;
        mostrarErro("");
        try { await authMod.signInWithEmailAndPassword(auth, cred.email, cred.senha); }
        catch (e) { mostrarErro(traduzirErroAuth(e)); }
      }
      const btnEntrar = $("#btn-entrar");
      if (btnEntrar) btnEntrar.addEventListener("click", entrarComEmail);

      const btnCriar = $("#btn-criar-conta");
      if (btnCriar) btnCriar.addEventListener("click", async () => {
        const cred = lerCredenciais();
        if (!cred) return;
        mostrarErro("");
        try {
          await authMod.createUserWithEmailAndPassword(auth, cred.email, cred.senha);
          mostrarMsg("Conta criada. Você já está logado.");
        } catch (e) { mostrarErro(traduzirErroAuth(e)); }
      });

      const btnGoogle = $("#btn-google");
      if (btnGoogle) btnGoogle.addEventListener("click", async () => {
        mostrarErro("");
        try {
          await authMod.signInWithPopup(auth, provedorGoogle);
        } catch (e) {
          if (e && (e.code === "auth/popup-blocked" || e.code === "auth/popup-closed-by-user")) {
            try { await authMod.signInWithRedirect(auth, provedorGoogle); }
            catch (e2) { mostrarErro(traduzirErroAuth(e2)); }
          } else {
            mostrarErro(traduzirErroAuth(e));
          }
        }
      });

      const btnEsqueci = $("#btn-esqueci-senha");
      if (btnEsqueci) btnEsqueci.addEventListener("click", async () => {
        const email = (emailEl && emailEl.value || "").trim();
        if (!email) { mostrarErro("Digite seu e-mail no campo acima e toque em “Esqueci minha senha”."); return; }
        mostrarErro("");
        try {
          await authMod.sendPasswordResetEmail(auth, email);
          mostrarMsg("Enviamos um e-mail para redefinir sua senha. Verifique a caixa de entrada.");
        } catch (e) { mostrarErro(traduzirErroAuth(e)); }
      });

      const formLogin = $("#form-login");
      if (formLogin) formLogin.addEventListener("submit", (e) => { e.preventDefault(); entrarComEmail(); });

      const btnSair = $("#btn-sair");
      if (btnSair) btnSair.addEventListener("click", async () => {
        try { await authMod.signOut(auth); } catch (e) { mostrarErro(traduzirErroAuth(e)); }
      });
      const btnIrLogin = $("#btn-ir-login");
      if (btnIrLogin) btnIrLogin.addEventListener("click", mostrarTelaLogin);

      window.OficinaFirebase.mostrarLogin = mostrarTelaLogin;
      atualizarTelaConta();
    } catch (e) {
      // Se o SDK não carregar (sem internet, CDN bloqueado etc.), o app
      // continua no modo local e avisa na tela de login.
      const status = $("#conta-status");
      if (status) status.textContent = "Não foi possível carregar o login na nuvem agora. Seus dados continuam salvos só neste navegador.";
      document.body.classList.remove("precisa-login");
    }
  })();
}
