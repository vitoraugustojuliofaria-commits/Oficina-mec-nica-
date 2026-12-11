// api/webhook/stripe.js — recebe a notificação de pagamento da Stripe
// e libera a assinatura automaticamente.
//
// Como funciona: a Stripe avisa "checkout.session.completed"; aqui a
// gente confere a assinatura do aviso (HMAC-SHA256, esquema v1 da
// Stripe, com o corpo cru da requisição) para ter certeza de que o
// aviso veio mesmo da Stripe — não confia só no aviso. Se o pagamento
// foi pago, descobre o plano pelo valor total em centavos
// (3000 → 30 dias, 8100 → 90 dias, 28800 → 365 dias) e grava o
// documento assinaturas/<e-mail> no Firestore. A conta do cliente vira
// Premium na hora, sem ninguém precisar liberar na mão.
//
// Segredos só por variável de ambiente (nunca no código):
// STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET e
// FIREBASE_SERVICE_ACCOUNT_JSON.
const crypto = require("crypto");
const { escreverAssinatura } = require("../_firestore");

const DIAS_POR_CENTAVOS = [
  { centavos: 28800, dias: 365 },
  { centavos: 8100, dias: 90 },
  { centavos: 3000, dias: 30 }
];
const DIAS_POR_PLANO = { mensal: 30, trimestral: 90, anual: 365 };

function responder(res, status, corpo) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(corpo));
}

// Lê o corpo cru da requisição (a assinatura da Stripe é calculada
// sobre ele; se o corpo já vier decodificado, a assinatura não bate).
async function lerCorpoCru(req) {
  if (typeof req.body === "string") return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString("utf8");
  if (req.body && typeof req.body === "object") return JSON.stringify(req.body);
  const partes = [];
  for await (const parte of req) partes.push(parte);
  return Buffer.concat(partes).toString("utf8");
}

function verificarAssinatura(corpoCru, cabecalho, segredo) {
  if (!cabecalho || !segredo) return false;
  const partes = {};
  for (const item of cabecalho.split(",")) {
    const [chave, valor] = item.split("=");
    if (chave && valor) (partes[chave] = partes[chave] || []).push(valor);
  }
  const tempo = Number(partes.t && partes.t[0]);
  if (!tempo || Math.abs(Date.now() / 1000 - tempo) > 300) return false;
  const esperado = crypto.createHmac("sha256", segredo).update(tempo + "." + corpoCru).digest("hex");
  const esperadoBuf = Buffer.from(esperado, "utf8");
  return (partes.v1 || []).some((assinatura) => {
    const buf = Buffer.from(assinatura, "utf8");
    return buf.length === esperadoBuf.length && crypto.timingSafeEqual(buf, esperadoBuf);
  });
}

module.exports = async (req, res) => {
  try {
    if (req.method !== "POST") return responder(res, 405, { erro: "Use POST." });
    const segredo = process.env.STRIPE_WEBHOOK_SECRET;
    if (!segredo) return responder(res, 500, { ok: false, erro: "STRIPE_WEBHOOK_SECRET não configurada." });

    const corpoCru = await lerCorpoCru(req);
    if (!verificarAssinatura(corpoCru, req.headers["stripe-signature"] || req.headers["Stripe-Signature"] || "", segredo)) {
      console.error("webhook stripe: assinatura inválida");
      return responder(res, 400, { ok: false, erro: "Assinatura inválida." });
    }
    let evento;
    try { evento = JSON.parse(corpoCru); } catch (e) { return responder(res, 400, { ok: false, erro: "Corpo inválido." }); }

    // Só interessa pagamento concluído. O resto só confirma o recebimento.
    if (evento.type !== "checkout.session.completed" && evento.type !== "payment_intent.succeeded") {
      return responder(res, 200, { ok: true });
    }
    const obj = (evento.data && evento.data.object) || {};
    const pago = obj.payment_status === "paid" || obj.status === "succeeded";
    if (!pago) return responder(res, 200, { ok: true, status: obj.payment_status || obj.status });

    const centavos = Number(obj.amount_total || obj.amount || 0);
    let dias = null;
    const porValor = DIAS_POR_CENTAVOS.find((p) => p.centavos === centavos);
    if (porValor) dias = porValor.dias;
    const planoMeta = obj.metadata && obj.metadata.plano;
    if (!dias && planoMeta && DIAS_POR_PLANO[planoMeta]) dias = DIAS_POR_PLANO[planoMeta];
    if (!dias) {
      console.error("webhook stripe: valor sem plano", centavos, obj.id);
      return responder(res, 200, { ok: false, erro: "Valor sem plano correspondente." });
    }
    let email = "";
    if (obj.metadata && obj.metadata.email) email = String(obj.metadata.email).trim().toLowerCase();
    if (!email && obj.customer_details && obj.customer_details.email) email = String(obj.customer_details.email).trim().toLowerCase();
    if (!email && obj.receipt_email) email = String(obj.receipt_email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.error("webhook stripe: e-mail inválido", obj.id);
      return responder(res, 200, { ok: false, erro: "E-mail do cliente inválido." });
    }
    const resultado = await escreverAssinatura(email, dias, "stripe");
    return responder(res, 200, { ok: true, email: resultado.email, expiraEm: resultado.expiraEm });
  } catch (e) {
    console.error("webhook stripe error", e);
    return responder(res, 500, { ok: false, erro: String(e && e.message ? e.message : e) });
  }
};
