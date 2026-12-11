// api/create-infinitepay-checkout.js — cria o pagamento na InfinitePay
// (Checkout Integrado).
//
// O app chama POST /api/create-infinitepay-checkout com { plano:
// "mensal" | "trimestral" | "anual", email } e recebe { url, order_nsu }
// — o link do checkout da InfinitePay para onde o cliente é levado
// para pagar (Pix com taxa zero ou cartão em até 12x).
//
// A handle da InfinitePay vem SOMENTE da variável de ambiente
// INFINITE_PAY_HANDLE (a InfiniteTag, sem "$"); a chave de API, se
// houver, vem de INFINITE_PAY_API_KEY — nunca coloque nenhuma das duas
// dentro do código nem no repositório. Sem a handle, retorna erro 500
// em português e o app mostra a mensagem de falar com a oficina.
const { PLANOS, criarLink } = require("./_infinitepay");

function responder(res, status, corpo) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(corpo));
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return responder(res, 405, { erro: "Use POST." });
  let corpo = req.body;
  if (typeof corpo === "string") { try { corpo = JSON.parse(corpo); } catch (e) { corpo = {}; } }
  corpo = corpo || {};
  const plano = PLANOS[corpo.plano];
  const email = String(corpo.email || "").trim().toLowerCase();
  if (!plano) return responder(res, 400, { erro: "Plano inválido. Escolha Mensal, Trimestral ou Anual." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return responder(res, 400, { erro: "E-mail inválido." });

  if (!String(process.env.INFINITE_PAY_HANDLE || "").trim()) {
    return responder(res, 500, { erro: "Pagamento automático ainda não configurado. Fale com a oficina para assinar." });
  }
  try {
    const { url, order_nsu } = await criarLink(corpo.plano, email);
    return responder(res, 200, { url, order_nsu });
  } catch (e) {
    console.error("create-infinitepay-checkout error", e);
    return responder(res, 502, { erro: (e && e.message) || "Não foi possível abrir o pagamento agora. Tente de novo ou fale com a oficina." });
  }
};
