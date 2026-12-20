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
const crypto = require("crypto");
const { escreverAssinatura, registrarUsoCupom } = require("./_firestore");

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
// não traz o e-mail) conseguir liberar a assinatura certa.
// Sem cupom, formato antigo: OM-<plano>-<e-mail em base64url>-<aleatório>
// Com cupom, formato (separador ".", porque base64url pode ter "-"):
// OM3.<plano>.<e-mail b64url>.<cupom b64url>.<preço em centavos>.<comissão %>.<assinatura>.<aleatório>
// (OM2, sem a comissão, ainda é aceito na decodificação — pedidos
// criados antes desta versão.) A comissão assinada é a da hora da
// compra: editar o cupom depois não muda venda já feita.
// A assinatura é HMAC com segredo do servidor (a conta de serviço do
// Firebase ou a chave da InfinitePay): sem ela, ninguém consegue forjar
// um pedido com preço descontado — o valor cobrado tem que bater com o
// preço assinado aqui.
function b64url(texto) {
  return Buffer.from(String(texto), "utf8").toString("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function deB64url(texto) {
  return Buffer.from(String(texto).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}
function segredoPedido() {
  return String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.INFINITE_PAY_API_KEY || "");
}
function assinarPedido(planoId, email, cupom, precoCentavos, comissaoPct) {
  const segredo = segredoPedido();
  if (!segredo) return "";
  const partes = [planoId, String(email).toLowerCase(), cupom || "", String(precoCentavos)];
  if (comissaoPct != null) partes.push(String(comissaoPct));
  return crypto.createHmac("sha256", segredo)
    .update(partes.join("|"))
    .digest("hex").slice(0, 24);
}
function codificarPedido(planoId, email, cupom, precoCentavos, comissaoPct) {
  const aleatorio = Math.random().toString(36).slice(2, 8);
  const emailLimpo = String(email).trim().toLowerCase();
  if (!cupom) return "OM-" + planoId + "-" + b64url(emailLimpo) + "-" + aleatorio;
  const preco = Math.round(Number(precoCentavos) || 0);
  const pct = Math.max(0, Math.min(100, Math.round(Number(comissaoPct) || 0)));
  const assinatura = assinarPedido(planoId, emailLimpo, cupom, preco, pct);
  if (!assinatura) throw new Error("Pagamento com cupom ainda não configurado no servidor. Fale com a oficina.");
  return ["OM3", planoId, b64url(emailLimpo), b64url(cupom), String(preco), String(pct), assinatura, aleatorio].join(".");
}

function decodificarPedido(orderNsu) {
  try {
    const texto = String(orderNsu || "");
    if (texto.startsWith("OM3.") || texto.startsWith("OM2.")) {
      const partes = texto.split(".");
      const novo = partes[0] === "OM3";
      if (partes.length !== (novo ? 8 : 7)) return null;
      const planoId = partes[1];
      if (!PLANOS[planoId]) return null;
      const email = deB64url(partes[2]).toLowerCase();
      const cupom = deB64url(partes[3]).toUpperCase();
      const precoCentavos = Number(partes[4]);
      const comissaoPct = novo ? Number(partes[5]) : null;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
      if (!/^[A-Z0-9]{3,20}$/.test(cupom)) return null;
      if (!Number.isInteger(precoCentavos) || precoCentavos <= 0) return null;
      if (novo && (!Number.isInteger(comissaoPct) || comissaoPct < 0 || comissaoPct > 100)) return null;
      const esperada = assinarPedido(planoId, email, cupom, precoCentavos, comissaoPct);
      if (!esperada || esperada !== partes[novo ? 6 : 5]) return null;
      return { planoId, email, plano: PLANOS[planoId], cupom, precoCentavos, comissaoPct };
    }
    const partes = texto.split("-");
    if (partes.length < 4 || partes[0] !== "OM") return null;
    const planoId = partes[1];
    if (!PLANOS[planoId]) return null;
    const email = deB64url(partes[2]);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
    return { planoId, email: email.toLowerCase(), plano: PLANOS[planoId], cupom: null, precoCentavos: PLANOS[planoId].totalCentavos };
  } catch (e) { return null; }
}

// Cria o link de checkout na InfinitePay. Devolve { url, order_nsu }.
// opcoes.cupom / opcoes.precoCentavos: preço já calculado e validado
// no servidor (api/create-infinitepay-checkout.js) — nunca vem do navegador.
async function criarLink(planoId, email, opcoes) {
  const handle = lerHandle();
  const plano = PLANOS[planoId];
  const cupom = opcoes && opcoes.cupom ? String(opcoes.cupom) : null;
  const precoCentavos = cupom ? Math.round(Number(opcoes.precoCentavos) || 0) : plano.totalCentavos;
  if (cupom && precoCentavos <= 0) throw new Error("Preço com cupom inválido.");
  const orderNsu = codificarPedido(planoId, email, cupom, precoCentavos, opcoes && opcoes.comissaoPct);
  const descricao = "Oficina Mecânica — Plano " + plano.nome + " (" + plano.duracao + ")" +
    (cupom ? " com cupom " + cupom : "");
  const corpo = {
    handle,
    items: [{ description: descricao, price: precoCentavos, quantity: 1 }],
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
  // Com cupom, o valor esperado é o preço descontado assinado no
  // order_nsu na criação do link; os dias liberados são sempre os do
  // plano, mesmo pagando menos com cupom.
  const precoEsperado = pedido.precoCentavos != null ? pedido.precoCentavos : pedido.plano.totalCentavos;
  if (dados.amount != null && Number(dados.amount) !== precoEsperado) {
    console.error("InfinitePay: valor diferente do esperado", dados.amount, precoEsperado, order_nsu);
    return { liberada: false, motivo: "Valor do pagamento diferente do plano." };
  }
  const resultado = await escreverAssinatura(pedido.email, pedido.plano.dias, "infinitepay");
  // Conta o uso do cupom uma única vez por pedido. Se falhar, a
  // assinatura já liberada não é desfeita — só registra no log.
  if (pedido.cupom) {
    try {
      await registrarUsoCupom(pedido.cupom, order_nsu, pedido.email, {
        valorPagoCentavos: precoEsperado,
        planoId: pedido.planoId,
        dias: pedido.plano.dias,
        comissaoPct: pedido.comissaoPct
      });
    } catch (e) {
      console.error("InfinitePay: falha ao registrar uso do cupom", pedido.cupom, order_nsu, e);
    }
  }
  return { liberada: true, email: resultado.email, expiraEm: resultado.expiraEm, cupom: pedido.cupom || null };
}

module.exports = { PLANOS, SITE, criarLink, consultarPagamento, confirmarELiberar, decodificarPedido, codificarPedido };
