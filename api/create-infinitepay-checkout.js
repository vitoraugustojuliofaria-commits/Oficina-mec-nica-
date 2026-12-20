// api/create-infinitepay-checkout.js — cria o pagamento na InfinitePay
// (Checkout Integrado).
//
// O app chama POST /api/create-infinitepay-checkout com { plano:
// "mensal" | "trimestral" | "anual", email, cupom? } e recebe
// { url, order_nsu } (com cupom válido, também cupom/precoCentavos/
// descontoCentavos calculados no servidor)
// — o link do checkout da InfinitePay para onde o cliente é levado
// para pagar (Pix com taxa zero ou cartão em até 12x).
//
// A handle da InfinitePay vem SOMENTE da variável de ambiente
// INFINITE_PAY_HANDLE (a InfiniteTag, sem "$"); a chave de API, se
// houver, vem de INFINITE_PAY_API_KEY — nunca coloque nenhuma das duas
// dentro do código nem no repositório. Sem a handle, retorna erro 500
// em português e o app mostra a mensagem de falar com a oficina.
const { PLANOS, criarLink } = require("./_infinitepay");
const { normalizarCodigo, codigoValido, validarCupom, precoComCupomCentavos, descontoCentavos, comissaoPctDoCupom } = require("./_cupom");
const { lerCupom } = require("./_firestore");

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
  // Cupom (opcional): o código vem do navegador, mas quem valida e
  // calcula o preço final é o servidor, lendo o cupom no Firestore.
  // Cupom inválido não gera cobrança — devolve o motivo em português
  // e o cliente pode comprar sem cupom.
  const codigoCupom = normalizarCodigo(corpo.cupom);
  let opcoes = null;
  if (codigoCupom) {
    if (!codigoValido(codigoCupom)) {
      return responder(res, 400, { erro: "Cupom inválido. Confira o código ou compre sem cupom." });
    }
    let cupom;
    try {
      cupom = await lerCupom(codigoCupom);
    } catch (e) {
      console.error("create-infinitepay-checkout cupom error", e);
      return responder(res, 503, { erro: "Não foi possível validar o cupom agora. Tente de novo ou compre sem cupom." });
    }
    const validacao = validarCupom(cupom);
    if (!validacao.ok) return responder(res, 400, { erro: validacao.motivo });
    opcoes = {
      cupom: codigoCupom,
      precoCentavos: precoComCupomCentavos(cupom, plano.totalCentavos, corpo.plano),
      descontoCentavos: descontoCentavos(cupom, plano.totalCentavos, corpo.plano),
      comissaoPct: comissaoPctDoCupom(cupom)
    };
  }
  try {
    const { url, order_nsu } = await criarLink(corpo.plano, email, opcoes);
    const resposta = { url, order_nsu };
    if (opcoes) {
      resposta.cupom = opcoes.cupom;
      resposta.precoCentavos = opcoes.precoCentavos;
      resposta.descontoCentavos = opcoes.descontoCentavos;
    }
    return responder(res, 200, resposta);
  } catch (e) {
    console.error("create-infinitepay-checkout error", e);
    return responder(res, 502, { erro: (e && e.message) || "Não foi possível abrir o pagamento agora. Tente de novo ou fale com a oficina." });
  }
};
