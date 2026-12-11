// api/_infinitepay.js — ajuda compartilhada da integração com a
// InfinitePay (Checkout Integrado), SEM pacotes npm (só fetch).
//
// Documentação oficial: https://www.infinitepay.io/checkout-documentacao
// e https://www.infinitepay.io/blog/integracao-infinitepay
//
// Como funciona:
// - Criar o pagamento: POST https://api.checkout.infinitepay.io/links
//   com handle (a InfiniteTag, sem "$"), items em centavos, order_nsu,
//   redirect_url e webhook_url. A resposta traz a URL do checkout.
// - Confirmar: POST https://api.checkout.infinitepay.io/payment_check
//   com handle, order_nsu, transaction_nsu e slug. Só libera quando a
//   resposta trouxer paid: true.
// - O webhook da InfinitePay NÃO tem assinatura: nunca confie só no
//   aviso — todo aviso passa pelo payment_check antes de liberar.
//
// Segredos só por variável de ambiente (nunca no código):
// INFINITE_PAY_HANDLE (obrigatória — a InfiniteTag, sem "$") e
// INFINITE_PAY_API_KEY (opcional — começa com inchk_; sem ela, o link
// é criado só com a handle; com ela, o link vira pagamento único).
const { escreverAssinatura } = require("./_firestore");

const API_BASE = "https://api.checkout.infinitepay.io";
const SITE = "https://oficina-mecanica-gestao.vercel.app";

const PLANOS = {
  mensal: { nome: "Mensal", totalCentavos: 3000, dias: 30, duracao: "30 dias" },
  trimestral: { nome: "Trimestral", totalCentavos: 8100, dias: 90, duracao: "90 dias" },
  anual: { nome: "Anual", totalCentavos: 28800, dias: 365, duracao: "1 ano" }
};

function lerHandle() {
  const handle = String(process.env.INFINITE_PAY_HANDLE || "").trim();
  if (!handle) throw new Error("INFINITE_PAY_HANDLE não configurada.");
  return handle;
}

function cabecalhos() {
  const h = { "Content-Type": "application/json" };
  const chave = String(process.env.INFINITE_PAY_API_KEY || "").trim();
  if (chave) h["X-Api-Key"] = chave;
  return h;
}

// order_nsu carrega o plano e o e-mail da conta, para o webhook (que
// não traz o e-mail) conseguir liberar a assinatura certa. Formato:
// OM-<plano>-<e-mail em base64url>-<aleatório>
function codificarPedido(planoId, email) {
  const b64 = Buffer.from(String(email).trim().toLowerCase(), "utf8")
    .toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const aleatorio = Math.random().toString(36).slice(2, 8);
  return "OM-" + planoId + "-" + b64 + "-" + aleatorio;
}

function decodificarPedido(orderNsu) {
  try {
    const partes = String(orderNsu || "").split("-");
    if (partes.length < 4 || partes[0] !== "OM") return null;
    const planoId = partes[1];
    if (!PLANOS[planoId]) return null;
    const email = Buffer.from(partes[2].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
    return { planoId, email: email.toLowerCase(), plano: PLANOS[planoId] };
  } catch (e) { return null; }
}

// Cria o link de checkout na InfinitePay. Devolve { url, order_nsu }.
async function criarLink(planoId, email) {
  const handle = lerHandle();
  const plano = PLANOS[planoId];
  const orderNsu = codificarPedido(planoId, email);
  const corpo = {
    handle,
    items: [{ description: "Oficina Mecânica — Plano " + plano.nome + " (" + plano.duracao + ")", price: plano.totalCentavos, quantity: 1 }],
    order_nsu: orderNsu,
    redirect_url: SITE + "/?pagamento=aprovado",
    webhook_url: SITE + "/api/webhook/infinitepay",
    customer: { email: String(email).trim().toLowerCase() }
  };
  // Pagamento único por link: exige a chave de API. Sem chave, o link
  // aceita mais de um pagamento, mas cada criação usa um order_nsu
  // novo, então cada link é de um pedido só na prática.
  if (process.env.INFINITE_PAY_API_KEY) corpo.options = { single_payment: true };
  const resp = await fetch(API_BASE + "/links", {
    method: "POST",
    headers: cabecalhos(),
    body: JSON.stringify(corpo)
  });
  const dados = await resp.json().catch(() => ({}));
  const url = dados.url || dados.link || dados.checkout_url || dados.payment_url || dados.href || "";
  if (!resp.ok || !url) {
    console.error("InfinitePay links error", resp.status, JSON.stringify(dados).slice(0, 500));
    throw new Error("Não foi possível abrir o pagamento agora. Tente de novo ou fale com a oficina.");
  }
  return { url, order_nsu: orderNsu };
}

// Pergunta à InfinitePay se o pagamento foi aprovado. Só vale paid: true.
async function consultarPagamento({ order_nsu, transaction_nsu, slug }) {
  const handle = lerHandle();
  const resp = await fetch(API_BASE + "/payment_check", {
    method: "POST",
    headers: cabecalhos(),
    body: JSON.stringify({ handle, order_nsu, transaction_nsu, slug })
  });
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    console.error("InfinitePay payment_check error", resp.status, JSON.stringify(dados).slice(0, 500));
    throw new Error("Não foi possível confirmar o pagamento agora.");
  }
  return dados;
}

// Confirma o pagamento pelo payment_check e, se aprovado, libera a
// assinatura. Devolve { liberada: true/false, email, expiraEm, motivo }.
// Usado pelo webhook e pela confirmação na volta do cliente ao app.
async function confirmarELiberar({ order_nsu, transaction_nsu, slug }) {
  const pedido = decodificarPedido(order_nsu);
  if (!pedido) return { liberada: false, motivo: "Pedido (order_nsu) inválido." };
  if (!transaction_nsu || !slug) return { liberada: false, motivo: "Faltam dados do pagamento para confirmar." };
  const dados = await consultarPagamento({ order_nsu, transaction_nsu, slug });
  if (!dados || dados.paid !== true) return { liberada: false, motivo: "Pagamento não confirmado." };
  // amount é o valor original da cobrança, em centavos. paid_amount pode
  // ser maior (parcelamento com taxas repassadas) — não exige igualdade.
  if (dados.amount != null && Number(dados.amount) !== pedido.plano.totalCentavos) {
    console.error("InfinitePay: valor diferente do plano", dados.amount, pedido.plano.totalCentavos, order_nsu);
    return { liberada: false, motivo: "Valor do pagamento diferente do plano." };
  }
  const resultado = await escreverAssinatura(pedido.email, pedido.plano.dias, "infinitepay");
  return { liberada: true, email: resultado.email, expiraEm: resultado.expiraEm };
}

module.exports = { PLANOS, SITE, criarLink, consultarPagamento, confirmarELiberar, decodificarPedido, codificarPedido };
