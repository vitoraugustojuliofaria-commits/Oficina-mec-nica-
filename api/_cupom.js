// api/_cupom.js — regra de desconto dos cupons de assinatura, usada
// pelo servidor (nunca confie no preço vindo do navegador).
//
// Cupom no Firestore, coleção "cupons", id do documento = código:
// { codigo, tipo: "porcentagem" | "real", valor (inteiro), validade
//   (timestamp ou null), limiteUsos (inteiro ou null), usos, ativo,
//   criadoEm, criadoPor,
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

// Desconto em centavos para um preço, já respeitando o piso de R$ 1,00.
function descontoCentavos(cupom, precoCentavos) {
  const preco = Math.round(Number(precoCentavos) || 0);
  const valor = Math.round(Number(cupom && cupom.valor) || 0);
  if (preco <= 0 || valor <= 0) return 0;
  let desconto;
  if (cupom.tipo === "porcentagem") {
    const pct = Math.min(100, valor);
    desconto = Math.round((preco * pct) / 100);
  } else {
    desconto = valor * 100; // tipo "real": valor inteiro em R$
  }
  const maximo = Math.max(0, preco - PRECO_MINIMO_CENTAVOS);
  return Math.min(desconto, maximo);
}

function precoComCupomCentavos(cupom, precoCentavos) {
  const preco = Math.round(Number(precoCentavos) || 0);
  return preco - descontoCentavos(cupom, preco);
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
  const valor = Math.round(Number(cupom.valor) || 0);
  if (valor <= 0 || (cupom.tipo === "porcentagem" && valor > 100)) {
    return { ok: false, motivo: "Este cupom está com desconto inválido. Fale com a oficina." };
  }
  return { ok: true };
}

module.exports = {
  PRECO_MINIMO_CENTAVOS,
  normalizarCodigo,
  codigoValido,
  descontoCentavos,
  precoComCupomCentavos,
  comissaoPctDoCupom,
  comissaoCentavos,
  validarCupom
};
