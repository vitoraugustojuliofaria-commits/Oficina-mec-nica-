// api/webhook/infinitepay.js — recebe o aviso de pagamento da
// InfinitePay e libera a assinatura automaticamente.
//
// ATENÇÃO: o webhook da InfinitePay NÃO tem assinatura — qualquer um
// poderia mandar um aviso falso. Por isso este endpoint NUNCA libera
// só pelo aviso: ele sempre confirma no payment_check da InfinitePay
// (handle + order_nsu + transaction_nsu + slug) e só libera quando a
// resposta trouxer paid: true. O plano e o e-mail vêm do order_nsu,
// que foi gravado na criação do link.
//
// Segredos só por variável de ambiente (nunca no código):
// INFINITE_PAY_HANDLE, INFINITE_PAY_API_KEY (opcional) e
// FIREBASE_SERVICE_ACCOUNT_JSON.
const { confirmarELiberar } = require("../_infinitepay");

function responder(res, status, corpo) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(corpo));
}

// O corpo pode vir em snake_case ou camelCase, direto ou dentro de
// data/payload — lê todos os formatos.
function extrairCampos(corpo) {
  const c = corpo && typeof corpo === "object" ? corpo : {};
  const aninhado = (c.data && typeof c.data === "object") ? c.data : ((c.payload && typeof c.payload === "object") ? c.payload : {});
  const pegar = (...chaves) => {
    for (const k of chaves) {
      if (c[k] != null && c[k] !== "") return String(c[k]);
      if (aninhado[k] != null && aninhado[k] !== "") return String(aninhado[k]);
    }
    return "";
  };
  return {
    order_nsu: pegar("order_nsu", "orderNSU", "orderNsu"),
    transaction_nsu: pegar("transaction_nsu", "transactionNSU", "transactionNsu"),
    slug: pegar("slug", "invoice_slug", "invoiceSlug")
  };
}

module.exports = async (req, res) => {
  try {
    if (req.method !== "POST") return responder(res, 200, { ok: true });
    let corpo = req.body;
    if (typeof corpo === "string") { try { corpo = JSON.parse(corpo); } catch (e) { corpo = {}; } }
    const { order_nsu, transaction_nsu, slug } = extrairCampos(corpo);
    if (!order_nsu) return responder(res, 200, { ok: true });
    // Sem transaction_nsu e slug não dá para confirmar no
    // payment_check — não libera nada e responde 200 para não gerar
    // reenvios sem fim.
    if (!transaction_nsu || !slug) return responder(res, 200, { ok: true, motivo: "Sem dados para confirmar o pagamento." });

    const resultado = await confirmarELiberar({ order_nsu, transaction_nsu, slug });
    if (!resultado.liberada) return responder(res, 200, { ok: true, motivo: resultado.motivo });
    return responder(res, 200, { ok: true, email: resultado.email, expiraEm: resultado.expiraEm });
  } catch (e) {
    // Erro de servidor (ex.: Firestore sem chave): devolve 500 para a
    // InfinitePay reenviar o aviso depois.
    console.error("webhook infinitepay error", e);
    return responder(res, 500, { ok: false, erro: String(e && e.message ? e.message : e) });
  }
};
