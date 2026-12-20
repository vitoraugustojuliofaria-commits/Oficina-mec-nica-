// api/_cupom.js — regra de desconto dos cupons de assinatura, usada
// pelo servidor (nunca confie no preço vindo do navegador).
//
// Cupom no Firestore, coleção "cupons", id do documento = código:
// { codigo, tipo: "porcentagem" | "real", valor (inteiro), validade
//   (timestamp ou null), limiteUsos (inteiro ou null), usos, ativo,
//   criadoEm, criadoPor,
//   descontoMensal/descontoTrimestral/descontoAnual (opcionais, %
//   inteiro 0–100 por plano; se algum estiver preenchido, o desconto
//   é diferente por plano e tipo/valor são ignorados no cálculo),
//   afiliadoNome (opcional), comissaoPct (opcional, % inteiro sobre o
//   valor final pago), vendasCentavos, comissaoCentavos,
//   comissaoPagaCentavos (totais acumulados pelo servidor) }
//
// Preço final mínimo: R$ 1,00 (100 centavos). Um cupom de 100% ou de
// valor maior que o plano não zera a cobrança — o cliente paga R$ 1,00,
// porque a InfinitePay precisa de um valor para cobrar e liberar.

const PRECO_MINIMO_CENTAVOS = 100; // R$ 1,00

function normalizarCodigo(codigo) {
  return String(codigo || "").trim().toUpperCase().replace(/\s+/g, "");
}

function codigoValido(codigo) {
  return /^[A-Z0-9]{3,20}$/.test(normalizarCodigo(codigo));
}

// Desconto diferente por plano: descontoMensal/Trimestral/Anual em %
// inteiro (0–100). Cupom antigo, sem esses campos, usa tipo/valor
// igual para todos os planos.
const CAMPO_DESCONTO_PLANO = {
  mensal: "descontoMensal",
  trimestral: "descontoTrimestral",
  anual: "descontoAnual"
};
function pctPlano(cupom, planoId) {
  const campo = CAMPO_DESCONTO_PLANO[planoId];
  if (!campo || !cupom || cupom[campo] == null) return null;
  const pct = Math.round(Number(cupom[campo]));
  return isNaN(pct) ? null : Math.max(0, Math.min(100, pct));
}
function cupomPorPlano(cupom) {
  return Object.keys(CAMPO_DESCONTO_PLANO).some((id) => pctPlano(cupom, id) != null);
}

// Desconto em centavos para um preço, já respeitando o piso de R$ 1,00.
// Com planoId e cupom por plano, usa a % daquele plano (pode ser 0).
function descontoCentavos(cupom, precoCentavos, planoId) {
  const preco = Math.round(Number(precoCentavos) || 0);
  if (preco <= 0) return 0;
  const pctDoPlano = pctPlano(cupom, planoId);
  let desconto;
  if (pctDoPlano != null) {
    desconto = Math.round((preco * pctDoPlano) / 100);
  } else {
    const valor = Math.round(Number(cupom && cupom.valor) || 0);
    if (valor <= 0) return 0;
    if (cupom.tipo === "porcentagem") {
      desconto = Math.round((preco * Math.min(100, valor)) / 100);
    } else {
      desconto = valor * 100; // tipo "real": valor inteiro em R$
    }
  }
  const maximo = Math.max(0, preco - PRECO_MINIMO_CENTAVOS);
  return Math.min(desconto, maximo);
}

function precoComCupomCentavos(cupom, precoCentavos, planoId) {
  const preco = Math.round(Number(precoCentavos) || 0);
  return preco - descontoCentavos(cupom, preco, planoId);
}

// Comissão de quem divulga (afiliado): % inteiro sobre o valor final
// pago pelo cliente (já com desconto), em centavos. Cupom sem
// comissaoPct (cupom comum ou antigo) tem comissão zero.
function comissaoPctDoCupom(cupom) {
  const pct = Math.round(Number(cupom && cupom.comissaoPct) || 0);
  return Math.max(0, Math.min(100, pct));
}
function comissaoCentavos(comissaoPct, precoFinalCentavos) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(comissaoPct) || 0)));
  const preco = Math.round(Number(precoFinalCentavos) || 0);
  if (pct <= 0 || preco <= 0) return 0;
  return Math.round(preco * pct / 100);
}

// Valida se o cupom pode ser usado agora. Devolve { ok: true } ou
// { ok: false, motivo } com mensagem em português para o cliente.
function validarCupom(cupom, agora) {
  const quando = agora ? new Date(agora) : new Date();
  if (!cupom) return { ok: false, motivo: "Cupom não encontrado. Confira o código e tente de novo." };
  if (!cupom.ativo) return { ok: false, motivo: "Este cupom não está ativo." };
  if (cupom.validade) {
    const validade = new Date(cupom.validade);
    if (!isNaN(validade) && validade < quando) return { ok: false, motivo: "Este cupom já venceu." };
  }
  if (cupom.limiteUsos != null && Number(cupom.usos || 0) >= Number(cupom.limiteUsos)) {
    return { ok: false, motivo: "Este cupom já atingiu o limite de usos." };
  }
  if (cupomPorPlano(cupom)) {
    const pcts = Object.keys(CAMPO_DESCONTO_PLANO).map((id) => pctPlano(cupom, id));
    if (pcts.some((p) => p == null) || !pcts.some((p) => p > 0)) {
      return { ok: false, motivo: "Este cupom está com desconto inválido. Fale com a oficina." };
    }
  } else {
    const valor = Math.round(Number(cupom.valor) || 0);
    if (valor <= 0 || (cupom.tipo === "porcentagem" && valor > 100)) {
      return { ok: false, motivo: "Este cupom está com desconto inválido. Fale com a oficina." };
    }
  }
  return { ok: true };
}

module.exports = {
  PRECO_MINIMO_CENTAVOS,
  normalizarCodigo,
  codigoValido,
  descontoCentavos,
  precoComCupomCentavos,
  cupomPorPlano,
  pctPlano,
  comissaoPctDoCupom,
  comissaoCentavos,
  validarCupom
};
