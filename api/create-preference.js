// api/create-preference.js — cria o pagamento no Mercado Pago (Checkout Pro).
//
// O app chama POST /api/create-preference com { plano: "mensal" |
// "trimestral" | "anual", email } e recebe { init_point } — o link do
// checkout do Mercado Pago para onde o cliente é levado para pagar.
//
// O token de acesso do Mercado Pago vem SOMENTE da variável de ambiente
// MERCADO_PAGO_ACCESS_TOKEN — nunca coloque o token dentro do código
// nem no repositório. Sem ele, retorna erro 500 em português e o app
// mostra a mensagem de falar com a oficina (nada quebra).
const PLANOS = {
  mensal: { nome: "Mensal", total: 30, duracao: "30 dias" },
  trimestral: { nome: "Trimestral", total: 81, duracao: "90 dias" },
  anual: { nome: "Anual", total: 288, duracao: "1 ano" }
};
const SITE = "https://oficina-mecanica-gestao.vercel.app";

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

  const token = process.env.MERCADO_PAGO_ACCESS_TOKEN;
  if (!token) {
    return responder(res, 500, { erro: "Pagamento automático ainda não configurado. Fale com a oficina para assinar." });
  }
  try {
    const resp = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{
          title: "Oficina Mecânica — Plano " + plano.nome + " (" + plano.duracao + ")",
          quantity: 1,
          unit_price: plano.total,
          currency_id: "BRL"
        }],
        payer: { email },
        external_reference: email + "|" + corpo.plano,
        notification_url: SITE + "/api/webhook/mercadopago",
        back_urls: {
          success: SITE + "/?pagamento=aprovado",
          failure: SITE + "/?pagamento=falhou",
          pending: SITE + "/?pagamento=pendente"
        },
        auto_return: "approved"
      })
    });
    const dados = await resp.json().catch(() => ({}));
    if (!resp.ok || !dados.init_point) {
      console.error("Mercado Pago preference error", resp.status, JSON.stringify(dados).slice(0, 500));
      return responder(res, 502, { erro: "Não foi possível abrir o pagamento agora. Tente de novo ou fale com a oficina." });
    }
    return responder(res, 200, { init_point: dados.init_point });
  } catch (e) {
    console.error("create-preference error", e);
    return responder(res, 502, { erro: "Não foi possível abrir o pagamento agora. Tente de novo ou fale com a oficina." });
  }
};
