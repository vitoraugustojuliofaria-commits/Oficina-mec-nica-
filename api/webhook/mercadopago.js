// api/webhook/mercadopago.js — recebe a notificação de pagamento do
// Mercado Pago e libera a assinatura automaticamente.
//
// Como funciona: o Mercado Pago avisa "pagamento <id>"; aqui a gente
// busca esse pagamento na API do Mercado Pago (com o token) para
// confirmar que ele foi aprovado — não confia só no aviso. Se aprovado,
// descobre o plano pelo valor pago (R$ 30 → 30 dias, R$ 81 → 90 dias,
// R$ 288 → 365 dias) e grava o documento assinaturas/<e-mail> no
// Firestore. A conta do cliente vira Premium na hora, sem ninguém
// precisar liberar na mão.
//
// Segredos só por variável de ambiente (nunca no código):
// MERCADO_PAGO_ACCESS_TOKEN e FIREBASE_SERVICE_ACCOUNT_JSON.
const { escreverAssinatura } = require("../_firestore");

const DIAS_POR_VALOR = [
  { valor: 288, dias: 365 },
  { valor: 81, dias: 90 },
  { valor: 30, dias: 30 }
];

function responder(res, status, corpo) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(corpo));
}

module.exports = async (req, res) => {
  // O Mercado Pago pode mandar GET de teste ou POST com a notificação.
  // Responde 200 sempre que não houver nada para processar, para ele
  // não ficar tentando de novo sem parar.
  try {
    const consulta = req.query || {};
    let idPagamento = consulta.id || consulta["data.id"] || null;
    let tipo = consulta.topic || consulta.type || null;
    if (req.method === "POST" && req.body) {
      const corpo = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      if (corpo && corpo.data && corpo.data.id) idPagamento = String(corpo.data.id);
      if (corpo && corpo.type) tipo = corpo.type;
    }
    if (!idPagamento || (tipo && tipo !== "payment" && tipo !== "payment.created" && tipo !== "payment.updated")) {
      return responder(res, 200, { ok: true });
    }
    const token = process.env.MERCADO_PAGO_ACCESS_TOKEN;
    if (!token) return responder(res, 200, { ok: false, erro: "MERCADO_PAGO_ACCESS_TOKEN não configurada." });

    const resp = await fetch("https://api.mercadopago.com/v1/payments/" + encodeURIComponent(idPagamento), {
      headers: { Authorization: "Bearer " + token }
    });
    const pagamento = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      console.error("webhook: pagamento não encontrado", resp.status, idPagamento);
      return responder(res, 200, { ok: false, erro: "Pagamento não encontrado." });
    }
    if (pagamento.status !== "approved") {
      // Ainda não foi aprovado (pendente, recusado etc.): não libera nada.
      return responder(res, 200, { ok: true, status: pagamento.status });
    }
    const valor = Number(pagamento.transaction_amount);
    const plano = DIAS_POR_VALOR.find((p) => Math.abs(p.valor - valor) < 0.01);
    if (!plano) {
      console.error("webhook: valor sem plano", valor, idPagamento);
      return responder(res, 200, { ok: false, erro: "Valor sem plano correspondente." });
    }
    // O e-mail vem de preferência da referência externa (e-mail|plano),
    // que foi gravada na criação do pagamento; senão, usa o e-mail do pagador.
    let email = "";
    const ref = String(pagamento.external_reference || "");
    if (ref.includes("|")) email = ref.split("|")[0].trim().toLowerCase();
    if (!email && pagamento.payer && pagamento.payer.email) email = String(pagamento.payer.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.error("webhook: e-mail inválido", idPagamento);
      return responder(res, 200, { ok: false, erro: "E-mail do pagador inválido." });
    }
    const resultado = await escreverAssinatura(email, plano.dias);
    return responder(res, 200, { ok: true, email: resultado.email, expiraEm: resultado.expiraEm });
  } catch (e) {
    console.error("webhook error", e);
    return responder(res, 200, { ok: false, erro: String(e && e.message ? e.message : e) });
  }
};
