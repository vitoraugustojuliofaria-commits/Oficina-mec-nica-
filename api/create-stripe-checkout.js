// api/create-stripe-checkout.js — cria o pagamento na Stripe (Checkout).
//
// O app chama POST /api/create-stripe-checkout com { plano: "mensal" |
// "trimestral" | "anual", email } e recebe { url } — o link do checkout
// da Stripe para onde o cliente é levado para pagar.
//
// A chave secreta da Stripe vem SOMENTE da variável de ambiente
// STRIPE_SECRET_KEY — nunca coloque a chave dentro do código nem no
// repositório. Sem ela, retorna erro 500 em português e o app mostra a
// mensagem de falar com a oficina (nada quebra).
//
// Sem pacotes npm, como o resto da pasta api/: chamada direta à API da
// Stripe com fetch e autenticação Basic (chave secreta como usuário).
const PLANOS = {
  mensal: { nome: "Mensal", totalCentavos: 3000, duracao: "30 dias" },
  trimestral: { nome: "Trimestral", totalCentavos: 8100, duracao: "90 dias" },
  anual: { nome: "Anual", totalCentavos: 28800, duracao: "1 ano" }
};
const SITE = "https://oficina-mecanica-gestao.vercel.app";

function responder(res, status, corpo) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(corpo));
}

async function criarSessao(chave, planoId, plano, email, incluirPix) {
  const params = new URLSearchParams();
  params.append("mode", "payment");
  params.append("success_url", SITE + "/?pagamento=aprovado");
  params.append("cancel_url", SITE + "/?pagamento=falhou");
  params.append("customer_email", email);
  params.append("line_items[0][quantity]", "1");
  params.append("line_items[0][price_data][currency]", "BRL");
  params.append("line_items[0][price_data][unit_amount]", String(plano.totalCentavos));
  params.append("line_items[0][price_data][product_data][name]", "Oficina Mecânica — Plano " + plano.nome + " (" + plano.duracao + ")");
  params.append("metadata[plano]", planoId);
  params.append("metadata[email]", email);
  // Pix só funciona se a conta Stripe tiver o Pix ativado para BRL.
  // Se a API recusar, a chamada de baixo tenta de novo só com cartão.
  params.append("payment_method_types[0]", "card");
  if (incluirPix) params.append("payment_method_types[1]", "pix");
  const resp = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(chave + ":").toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: params.toString()
  });
  const dados = await resp.json().catch(() => ({}));
  return { resp, dados };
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

  const chave = process.env.STRIPE_SECRET_KEY;
  if (!chave) {
    return responder(res, 500, { erro: "Pagamento pela Stripe ainda não configurado. Fale com a oficina para assinar." });
  }
  try {
    let { resp, dados } = await criarSessao(chave, corpo.plano, plano, email, true);
    if (!resp.ok && dados && dados.error && /pix/i.test(String(dados.error.message || "") + " " + String(dados.error.code || ""))) {
      // Pix não ativado na conta: tenta de novo só com cartão.
      const segunda = await criarSessao(chave, corpo.plano, plano, email, false);
      resp = segunda.resp; dados = segunda.dados;
    }
    if (!resp.ok || !dados.url) {
      console.error("Stripe checkout error", resp.status, JSON.stringify(dados).slice(0, 500));
      return responder(res, 502, { erro: "Não foi possível abrir o pagamento agora. Tente de novo ou fale com a oficina." });
    }
    return responder(res, 200, { url: dados.url });
  } catch (e) {
    console.error("create-stripe-checkout error", e);
    return responder(res, 502, { erro: "Não foi possível abrir o pagamento agora. Tente de novo ou fale com a oficina." });
  }
};
