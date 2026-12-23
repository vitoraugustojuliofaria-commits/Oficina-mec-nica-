// firebase-sync.js — login (e-mail/senha + Google) e sincronização na nuvem.
//
// Carregado como módulo ES. Só importa o SDK do Firebase (CDN) quando há
// uma configuração válida em window.FIREBASE_CONFIG (firebase-config.js).
// Sem configuração, o app continua só no modo local e nada quebra.
//
// Dados na nuvem: um documento por usuário em users/{uid}/data, com o
// mesmo formato do localStorage ({ clientes, veiculos, ordens, fornecedores, estetica, esteticaOrdens, financeiro, seq, seqEstetica }).
// O nome da oficina, as cores e a ordem das abas continuam só neste
// navegador (localStorage "oficina-mecanica-config").

const VERSAO_SDK = "10.12.2";
const BASE_SDK = `https://www.gstatic.com/firebasejs/${VERSAO_SDK}`;

const cfg = (typeof window !== "undefined" && window.FIREBASE_CONFIG) || {};
const configurado = typeof cfg.apiKey === "string" && cfg.apiKey.trim() !== ""
  && typeof cfg.projectId === "string" && cfg.projectId.trim() !== "";

const $ = (s) => document.querySelector(s);
const MSG_NAO_CONFIGURADO = "Login na nuvem ainda não configurado — seus dados continuam salvos só neste navegador";

// ---------- Planos e assinaturas ----------
// Dois planos: "Gratuito" (teste de 14 dias a partir da criação da conta)
// e "Premium" (liberado pelo administrador). Assinaturas ficam no
// Firestore, coleção "assinaturas", um documento por e-mail (id = e-mail
// em minúsculas): { email, plano: "premium", expiraEm, liberadoPor, criadoEm }.
// expiraEm null = vitalício. Sem login (modo local), não há bloqueio.
const ADMIN_EMAIL = "vitoraugustojuliofaria@gmail.com";
const PLANO_CACHE_KEY = "oficina-mecanica-plano";
const DIAS_TESTE = 14;
const MSG_TESTE_ACABOU = "Seu período de teste acabou. Fale com a oficina para liberar sua assinatura.";

function estadoPlanoLocal() {
  return { plano: "local", somenteLeitura: false, isAdmin: false, email: "", expiraEm: null, testeAte: null, assinaturaCriadoEm: null, origem: "local", carregado: false };
}
function lerPlanoCache() {
  try {
    const raw = localStorage.getItem(PLANO_CACHE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    if (!c || typeof c !== "object" || typeof c.email !== "string") return null;
    return c;
  } catch (e) { return null; }
}
function salvarPlanoCache(estado) {
  try { localStorage.setItem(PLANO_CACHE_KEY, JSON.stringify(estado)); } catch (e) { /* sem espaço: segue sem cache */ }
}
// Estado público do plano, lido pelo app.js. "plano-atualizado" avisa
// o app.js para redesenhar o selo do plano e o painel do administrador.
window.OficinaAssinatura = {
  ADMIN_EMAIL,
  MSG_TESTE_ACABOU,
  estado: estadoPlanoLocal(),
  lerCache: lerPlanoCache,
  liberar() { return Promise.reject(new Error("Login na nuvem não configurado.")); },
  revogar() { return Promise.reject(new Error("Login na nuvem não configurado.")); },
  listar() { return Promise.reject(new Error("Login na nuvem não configurado.")); },
  recarregar() { return Promise.resolve(window.OficinaAssinatura.estado); }
};
// Cupons de desconto da assinatura (coleção "cupons", id = código em
// maiúsculas). Só o administrador cria/lista/ativa/exclui; qualquer
// conta logada pode ler um cupom pelo código para aplicar nos planos
// (regras em firestore.rules). Sem login na nuvem, nada disso funciona
// e o app mostra a mensagem em português.
window.OficinaCupons = {
  criar() { return Promise.reject(new Error("Login na nuvem não configurado.")); },
  atualizar() { return Promise.reject(new Error("Login na nuvem não configurado.")); },
  listar() { return Promise.reject(new Error("Login na nuvem não configurado.")); },
  alternarAtivo() { return Promise.reject(new Error("Login na nuvem não configurado.")); },
  excluir() { return Promise.reject(new Error("Login na nuvem não configurado.")); },
  buscar() { return Promise.reject(new Error("Login na nuvem não configurado.")); },
  marcarComissaoPaga() { return Promise.reject(new Error("Login na nuvem não configurado.")); }
};
function definirPlano(estado, salvar = true) {
  window.OficinaAssinatura.estado = estado;
  if (salvar) salvarPlanoCache(estado);
  window.dispatchEvent(new CustomEvent("plano-atualizado", { detail: estado }));
}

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
  return !d || ((!d.clientes || d.clientes.length === 0) && (!d.veiculos || d.veiculos.length === 0) && (!d.ordens || d.ordens.length === 0) && (!d.fornecedores || d.fornecedores.length === 0) && (!d.estetica || d.estetica.length === 0) && (!d.esteticaOrdens || d.esteticaOrdens.length === 0) && (!d.financeiro || d.financeiro.length === 0));
}
function normalizarDados(d) {
  const base = { clientes: [], veiculos: [], ordens: [], fornecedores: [], estetica: [], esteticaOrdens: [], financeiro: [], seq: 1, seqEstetica: 1 };
  if (!d || typeof d !== "object") return base;
  return {
    clientes: Array.isArray(d.clientes) ? d.clientes : [],
    veiculos: Array.isArray(d.veiculos) ? d.veiculos : [],
    ordens: Array.isArray(d.ordens) ? d.ordens : [],
    fornecedores: Array.isArray(d.fornecedores) ? d.fornecedores : [],
    estetica: Array.isArray(d.estetica) ? d.estetica : [],
    esteticaOrdens: Array.isArray(d.esteticaOrdens) ? d.esteticaOrdens : [],
    financeiro: Array.isArray(d.financeiro) ? d.financeiro : [],
    seq: Number(d.seq) > 0 ? Number(d.seq) : 1,
    seqEstetica: Number(d.seqEstetica) > 0 ? Number(d.seqEstetica) : 1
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

      // Lê a assinatura da conta logada e decide o plano. O administrador
      // é sempre Premium, sem prazo. Sem documento, vale o teste de 14
      // dias contado da criação da conta (auth metadata.creationTime).
      // Offline (ou com as regras ainda não publicadas), usa o último
      // plano conhecido em cache; sem cache, cai no teste da criação.
      async function carregarAssinatura(user) {
        const email = String(user.email || "").trim().toLowerCase();
        const agora = new Date();
        const criadoEm = user.metadata && user.metadata.creationTime
          ? new Date(user.metadata.creationTime) : null;
        const testeAte = criadoEm ? new Date(criadoEm.getTime() + DIAS_TESTE * 24 * 60 * 60 * 1000) : null;
        const testeAteISO = testeAte && !isNaN(testeAte) ? testeAte.toISOString() : null;
        const base = { email, isAdmin: email === ADMIN_EMAIL, carregado: true, origem: "nuvem" };
        if (email === ADMIN_EMAIL) {
          definirPlano({ ...base, plano: "premium", somenteLeitura: false, expiraEm: null, testeAte: null, assinaturaCriadoEm: null });
          return;
        }
        try {
          const snap = await fsMod.getDoc(fsMod.doc(dbFirestore, "assinaturas", email));
          if (snap.exists()) {
            const d = snap.data() || {};
            if (d.plano === "premium") {
              const expira = d.expiraEm && typeof d.expiraEm.toDate === "function"
                ? d.expiraEm.toDate() : (d.expiraEm ? new Date(d.expiraEm) : null);
              const expiraISO = expira && !isNaN(expira) ? expira.toISOString() : null;
              // Data em que a assinatura foi liberada: junto com expiraEm
              // define a duração do plano (30, 90 ou 365 dias) — usada
              // para decidir quem vê os gráficos.
              const criado = d.criadoEm && typeof d.criadoEm.toDate === "function"
                ? d.criadoEm.toDate() : (d.criadoEm ? new Date(d.criadoEm) : null);
              const assinaturaCriadoEm = criado && !isNaN(criado) ? criado.toISOString() : null;
              if (!expiraISO || new Date(expiraISO) > agora) {
                definirPlano({ ...base, plano: "premium", somenteLeitura: false, expiraEm: expiraISO, testeAte: null, assinaturaCriadoEm });
                return;
              }
              // Assinatura vencida: somente leitura (o teste já passou há muito).
              definirPlano({ ...base, plano: "gratuito", somenteLeitura: true, expiraEm: expiraISO, testeAte: testeAteISO, assinaturaCriadoEm });
              return;
            }
          }
        } catch (e) {
          const cache = lerPlanoCache();
          if (cache && cache.email === email) {
            definirPlano({ ...cache, carregado: true, origem: "cache" });
            return;
          }
        }
        const emTeste = testeAte ? testeAte > agora : true;
        definirPlano({ ...base, plano: "gratuito", somenteLeitura: !emTeste, expiraEm: null, testeAte: testeAteISO, assinaturaCriadoEm: null });
      }

      // Funções do administrador (as regras do Firestore só deixam o
      // admin escrever/apagar em "assinaturas" — ver firestore.rules).
      window.OficinaAssinatura.liberar = async (emailConta, prazoDias) => {
        const email = String(emailConta || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Digite um e-mail válido.");
        const admin = window.OficinaFirebase.usuario;
        const expiraEm = prazoDias
          ? fsMod.Timestamp.fromDate(new Date(Date.now() + prazoDias * 24 * 60 * 60 * 1000)) : null;
        await fsMod.setDoc(fsMod.doc(dbFirestore, "assinaturas", email), {
          email,
          plano: "premium",
          expiraEm,
          liberadoPor: (admin && admin.email) || ADMIN_EMAIL,
          criadoEm: fsMod.serverTimestamp()
        });
        return { email, expiraEm: expiraEm ? expiraEm.toDate().toISOString() : null };
      };
      // Revogar = apagar o documento: a conta volta ao teste (ou ao
      // somente leitura, se o teste já passou).
      window.OficinaAssinatura.revogar = async (emailConta) => {
        const email = String(emailConta || "").trim().toLowerCase();
        await fsMod.deleteDoc(fsMod.doc(dbFirestore, "assinaturas", email));
      };
      window.OficinaAssinatura.listar = async () => {
        const snap = await fsMod.getDocs(fsMod.collection(dbFirestore, "assinaturas"));
        const lista = [];
        snap.forEach((d) => {
          const v = d.data() || {};
          const ex = v.expiraEm && typeof v.expiraEm.toDate === "function"
            ? v.expiraEm.toDate() : (v.expiraEm ? new Date(v.expiraEm) : null);
          lista.push({
            email: v.email || d.id,
            plano: v.plano || "premium",
            expiraEm: ex && !isNaN(ex) ? ex.toISOString() : null,
            liberadoPor: v.liberadoPor || ""
          });
        });
        lista.sort((a, b) => (a.email || "").localeCompare(b.email || ""));
        return lista;
      };
      // Cupons: mesma proteção das assinaturas (só o admin escreve).
      function cupomDoDoc(d) {
        const v = (d && typeof d.data === "function" ? d.data() : d) || {};
        const validade = v.validade && typeof v.validade.toDate === "function"
          ? v.validade.toDate() : (v.validade ? new Date(v.validade) : null);
        const pagaEm = v.comissaoPagaEm && typeof v.comissaoPagaEm.toDate === "function"
          ? v.comissaoPagaEm.toDate() : (v.comissaoPagaEm ? new Date(v.comissaoPagaEm) : null);
        return {
          codigo: v.codigo || (d && d.id) || "",
          tipo: v.tipo === "real" ? "real" : "porcentagem",
          valor: Number(v.valor) || 0,
          // Desconto diferente por plano (% inteiro 0–100). null nos
          // três = desconto único (tipo/valor), como nos cupons antigos.
          descontoMensal: v.descontoMensal == null ? null : Math.max(0, Math.min(100, Math.round(Number(v.descontoMensal) || 0))),
          descontoTrimestral: v.descontoTrimestral == null ? null : Math.max(0, Math.min(100, Math.round(Number(v.descontoTrimestral) || 0))),
          descontoAnual: v.descontoAnual == null ? null : Math.max(0, Math.min(100, Math.round(Number(v.descontoAnual) || 0))),
          validade: validade && !isNaN(validade) ? validade.toISOString() : null,
          limiteUsos: v.limiteUsos == null ? null : Number(v.limiteUsos),
          usos: Number(v.usos) || 0,
          ativo: v.ativo !== false,
          // Afiliado (opcional): quem divulga e a comissão dele, em %
          // sobre o valor final pago pelo cliente. Cupom antigo sem
          // esses campos continua funcionando como cupom comum.
          afiliadoNome: String(v.afiliadoNome || ""),
          comissaoPct: Math.max(0, Math.min(100, Math.round(Number(v.comissaoPct) || 0))),
          // Totais acumulados pelo servidor a cada venda confirmada.
          vendasCentavos: Number(v.vendasCentavos) || 0,
          comissaoCentavos: Number(v.comissaoCentavos) || 0,
          comissaoPagaCentavos: Number(v.comissaoPagaCentavos) || 0,
          comissaoPagaEm: pagaEm && !isNaN(pagaEm) ? pagaEm.toISOString() : null
        };
      }
      window.OficinaCupons.buscar = async (codigo) => {
        const snap = await fsMod.getDoc(fsMod.doc(dbFirestore, "cupons", codigo));
        return snap.exists() ? cupomDoDoc(snap) : null;
      };
      function camposDescontoPlano(dados) {
        const pct = (x) => x == null ? null : Math.max(0, Math.min(100, Math.round(Number(x) || 0)));
        return {
          descontoMensal: pct(dados.descontoMensal),
          descontoTrimestral: pct(dados.descontoTrimestral),
          descontoAnual: pct(dados.descontoAnual)
        };
      }
      window.OficinaCupons.criar = async (dados) => {
        const existente = await window.OficinaCupons.buscar(dados.codigo);
        if (existente) throw new Error("Já existe um cupom com o código " + dados.codigo + ". Escolha outro código ou exclua o antigo.");
        const admin = window.OficinaFirebase.usuario;
        await fsMod.setDoc(fsMod.doc(dbFirestore, "cupons", dados.codigo), {
          codigo: dados.codigo,
          tipo: dados.tipo,
          valor: dados.valor,
          ...camposDescontoPlano(dados),
          validade: dados.validade ? fsMod.Timestamp.fromDate(new Date(dados.validade)) : null,
          limiteUsos: dados.limiteUsos == null ? null : dados.limiteUsos,
          usos: 0,
          ativo: true,
          afiliadoNome: String(dados.afiliadoNome || ""),
          comissaoPct: Math.max(0, Math.min(100, Math.round(Number(dados.comissaoPct) || 0))),
          vendasCentavos: 0,
          comissaoCentavos: 0,
          comissaoPagaCentavos: 0,
          criadoEm: fsMod.serverTimestamp(),
          criadoPor: (admin && admin.email) || ADMIN_EMAIL
        });
        return dados.codigo;
      };
      // Editar cupom existente (ex.: pôr a comissão no cupom já criado).
      // O código não muda; usos e totais de venda/comissão ficam intactos.
      window.OficinaCupons.atualizar = async (codigo, dados) => {
        await fsMod.updateDoc(fsMod.doc(dbFirestore, "cupons", codigo), {
          tipo: dados.tipo,
          valor: dados.valor,
          ...camposDescontoPlano(dados),
          validade: dados.validade ? fsMod.Timestamp.fromDate(new Date(dados.validade)) : null,
          limiteUsos: dados.limiteUsos == null ? null : dados.limiteUsos,
          afiliadoNome: String(dados.afiliadoNome || ""),
          comissaoPct: Math.max(0, Math.min(100, Math.round(Number(dados.comissaoPct) || 0)))
        });
        return codigo;
      };
      // Marca a comissão acumulada como paga: guarda quanto já foi pago
      // no total e a data, sem apagar vendas nem histórico. O "a pagar"
      // volta a zero porque passa a ser comissão total − já paga.
      window.OficinaCupons.marcarComissaoPaga = async (codigo) => {
        const atual = await window.OficinaCupons.buscar(codigo);
        if (!atual) throw new Error("Cupom não encontrado.");
        const aPagar = Math.max(0, atual.comissaoCentavos - atual.comissaoPagaCentavos);
        const campos = {
          comissaoPagaCentavos: atual.comissaoCentavos,
          comissaoPagaEm: fsMod.serverTimestamp()
        };
        if (aPagar > 0 && typeof fsMod.arrayUnion === "function") {
          campos.pagamentosComissao = fsMod.arrayUnion({
            valorCentavos: aPagar,
            pagoEm: new Date().toISOString()
          });
        }
        await fsMod.updateDoc(fsMod.doc(dbFirestore, "cupons", codigo), campos);
        return { aPagarCentavos: aPagar };
      };
      window.OficinaCupons.listar = async () => {
        const snap = await fsMod.getDocs(fsMod.collection(dbFirestore, "cupons"));
        const lista = [];
        snap.forEach((d) => lista.push(cupomDoDoc(d)));
        lista.sort((a, b) => a.codigo.localeCompare(b.codigo));
        return lista;
      };
      window.OficinaCupons.alternarAtivo = async (codigo, ativo) => {
        await fsMod.updateDoc(fsMod.doc(dbFirestore, "cupons", codigo), { ativo: !!ativo });
      };
      window.OficinaCupons.excluir = async (codigo) => {
        await fsMod.deleteDoc(fsMod.doc(dbFirestore, "cupons", codigo));
      };
      window.OficinaAssinatura.recarregar = async () => {
        const u = window.OficinaFirebase.usuario;
        if (u) await carregarAssinatura(u);
        return window.OficinaAssinatura.estado;
      };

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
          await carregarAssinatura(user);
        } else {
          uidAtual = null;
          // Sem login: modo local, sem bloqueio — e sem apagar o plano em
          // cache da última conta (ele vale de novo no próximo login).
          definirPlano(estadoPlanoLocal(), false);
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

      async function aplicarLembrar() {
        const lembrar = !$("#login-lembrar") || $("#login-lembrar").checked;
        try { await authMod.setPersistence(auth, lembrar ? authMod.browserLocalPersistence : authMod.browserSessionPersistence); } catch (e) {}
      }
      async function entrarComEmail() {
        const cred = lerCredenciais();
        if (!cred) return;
        mostrarErro("");
        try { await aplicarLembrar(); await authMod.signInWithEmailAndPassword(auth, cred.email, cred.senha); }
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
          await aplicarLembrar(); await authMod.createUserWithEmailAndPassword(auth, cred.email, cred.senha);
          mostrarMsg("Conta criada. Você já está logado.");
        } catch (e) { mostrarErro(traduzirErroAuth(e)); }
      });

      const btnGoogle = $("#btn-google");
      if (btnGoogle) btnGoogle.addEventListener("click", async () => {
        mostrarErro("");
        try {
          await aplicarLembrar(); await authMod.signInWithPopup(auth, provedorGoogle);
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
