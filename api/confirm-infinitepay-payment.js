// api/confirm-infinitepay-payment.js — confirma um pagamento da
// InfinitePay na volta do cliente ao app.
//
// Quando o cliente paga, a InfinitePay devolve ele para o site com
// ?pagamento=aprovado&order_nsu=...&transaction_nsu=...&slug=... . O
// app chama este endpoint com esses dados; aqui a gente confirma no
// payment_check da InfinitePay e, se paid: true, libera a assinatura.
// É um reforço para o caso de o webhook não ter chegado — a liberação
// nunca confia só nos parâmetros da URL, sempre confirma no servidor
// da InfinitePay.
//
// Segredos só por variável de ambiente (nunca no código):
// INFINITE_PAY_HANDLE, INFINITE_PAY_API_KEY (opcional) e
// FIREBASE_SERVICE_ACCOUNT_JSON.
const { confirmarELiberar } = require("./_infinitepay");

function responder(res, status, corpo) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(corpo));
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return responder(res, 405, { erro: "Use POST." });
  let corpo = req.body;
  if (typeof corpo === "string") { try { corpo = JSON.parse(corpo); } catch (e) { corpo = {}; } }
  corpo = corpo || {};
  const order_nsu = String(corpo.order_nsu || corpo.orderNSU || "");
  const transaction_nsu = String(corpo.transaction_nsu || corpo.transactionNSU || "");
  const slug = String(corpo.slug || corpo.invoice_slug || "");
  if (!order_nsu || !transaction_nsu || !slug) {
    return responder(res, 400, { ok: false, erro: "Faltam dados do pagamento para confirmar." });
  }
  try {
    const resultado = await confirmarELiberar({ order_nsu, transaction_nsu, slug });
    if (!resultado.liberada) return responder(res, 200, { ok: false, motivo: resultado.motivo });
    return responder(res, 200, { ok: true, email: resultado.email, expiraEm: resultado.expiraEm });
  } catch (e) {
    console.error("confirm-infinitepay-payment error", e);
    return responder(res, 502, { ok: false, erro: String(e && e.message ? e.message : e) });
  }
};
