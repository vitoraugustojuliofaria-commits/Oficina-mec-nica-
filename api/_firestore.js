// api/_firestore.js — ajuda para escrever na coleção "assinaturas" do
// Firestore a partir das funções da Vercel, SEM depender de pacotes npm.
// Usa só o Node (crypto + fetch): assina um JWT com a chave da conta de
// serviço, troca por um token de acesso do Google e grava o documento
// pela API REST do Firestore.
//
// A chave da conta de serviço vem SOMENTE da variável de ambiente
// FIREBASE_SERVICE_ACCOUNT_JSON (o JSON inteiro, como texto) — nunca
// coloque a chave dentro do código nem no repositório.
const crypto = require("crypto");

function base64url(buf) {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function lerContaServico() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON não configurada.");
  const conta = JSON.parse(raw);
  if (!conta.client_email || !conta.private_key || !conta.project_id) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON inválida: faltam client_email, private_key ou project_id.");
  }
  return conta;
}

let tokenCache = null; // { token, expiraEmMs, clientEmail }
async function obterTokenAcesso(conta) {
  if (tokenCache && tokenCache.clientEmail === conta.client_email && tokenCache.expiraEmMs > Date.now() + 60000) {
    return tokenCache.token;
  }
  const agora = Math.floor(Date.now() / 1000);
  const cabecalho = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const corpo = base64url(JSON.stringify({
    iss: conta.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    exp: agora + 3600,
    iat: agora
  }));
  const entrada = cabecalho + "." + corpo;
  const assinatura = crypto.sign("RSA-SHA256", Buffer.from(entrada), conta.private_key);
  const jwt = entrada + "." + base64url(assinatura);
  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt })
  });
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok || !dados.access_token) throw new Error("Não foi possível obter o token do Google: " + (dados.error_description || dados.error || resp.status));
  tokenCache = { token: dados.access_token, expiraEmMs: Date.now() + 3600 * 1000, clientEmail: conta.client_email };
  return dados.access_token;
}

// Grava (cria ou substitui) o documento assinaturas/<email> com o plano
// Premium até a data de expiração. dias = 30, 90 ou 365.
// liberadoPor registra quem liberou: "infinitepay" ou "admin".
async function escreverAssinatura(email, dias, liberadoPor) {
  const origem = liberadoPor || "infinitepay";
  const conta = lerContaServico();
  const token = await obterTokenAcesso(conta);
  const emailNormalizado = String(email || "").trim().toLowerCase();
  const expira = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
  const docId = encodeURIComponent(emailNormalizado);
  const url = "https://firestore.googleapis.com/v1/projects/" + conta.project_id +
    "/databases/(default)/documents/assinaturas/" + docId +
    "?updateMask.fieldPaths=email&updateMask.fieldPaths=plano&updateMask.fieldPaths=expiraEm" +
    "&updateMask.fieldPaths=liberadoPor&updateMask.fieldPaths=criadoEm";
  const resp = await fetch(url, {
    method: "PATCH",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: {
        email: { stringValue: emailNormalizado },
        plano: { stringValue: "premium" },
        expiraEm: { timestampValue: expira.toISOString() },
        liberadoPor: { stringValue: origem },
        criadoEm: { timestampValue: new Date().toISOString() }
      }
    })
  });
  if (!resp.ok) {
    const texto = await resp.text().catch(() => "");
    throw new Error("Falha ao gravar a assinatura no Firestore (" + resp.status + "): " + texto.slice(0, 300));
  }
  return { email: emailNormalizado, expiraEm: expira.toISOString() };
}

// ---------- Cupons (coleção "cupons", id = código) ----------

function baseDocumentos(conta) {
  return "https://firestore.googleapis.com/v1/projects/" + conta.project_id +
    "/databases/(default)/documents";
}
function nomeDocumento(conta, caminho) {
  return "projects/" + conta.project_id + "/databases/(default)/documents/" + caminho;
}
function valorCampo(campo) {
  if (!campo || typeof campo !== "object") return null;
  if ("stringValue" in campo) return campo.stringValue;
  if ("integerValue" in campo) return Number(campo.integerValue);
  if ("doubleValue" in campo) return Number(campo.doubleValue);
  if ("booleanValue" in campo) return !!campo.booleanValue;
  if ("timestampValue" in campo) return campo.timestampValue;
  if ("nullValue" in campo) return null;
  return null;
}
function cupomDoDocumento(codigo, dados) {
  const f = (dados && dados.fields) || {};
  return {
    codigo: valorCampo(f.codigo) || codigo,
    tipo: valorCampo(f.tipo) || "porcentagem",
    valor: Number(valorCampo(f.valor) || 0),
    // Desconto diferente por plano (% inteiro ou null = modo único).
    descontoMensal: valorCampo(f.descontoMensal) == null ? null : Number(valorCampo(f.descontoMensal)),
    descontoTrimestral: valorCampo(f.descontoTrimestral) == null ? null : Number(valorCampo(f.descontoTrimestral)),
    descontoAnual: valorCampo(f.descontoAnual) == null ? null : Number(valorCampo(f.descontoAnual)),
    validade: valorCampo(f.validade),
    limiteUsos: valorCampo(f.limiteUsos),
    usos: Number(valorCampo(f.usos) || 0),
    ativo: valorCampo(f.ativo) !== false,
    afiliadoNome: String(valorCampo(f.afiliadoNome) || ""),
    comissaoPct: Math.max(0, Math.min(100, Math.round(Number(valorCampo(f.comissaoPct)) || 0))),
    vendasCentavos: Number(valorCampo(f.vendasCentavos) || 0),
    comissaoCentavos: Number(valorCampo(f.comissaoCentavos) || 0),
    comissaoPagaCentavos: Number(valorCampo(f.comissaoPagaCentavos) || 0)
  };
}

// Lê um cupom pelo código. Devolve null se não existir. Precisa da
// conta de serviço (FIREBASE_SERVICE_ACCOUNT_JSON) — sem ela, lança erro.
async function lerCupom(codigo) {
  const conta = lerContaServico();
  const token = await obterTokenAcesso(conta);
  const url = baseDocumentos(conta) + "/cupons/" + encodeURIComponent(codigo);
  const resp = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  if (resp.status === 404) return null;
  const dados = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error("Falha ao ler o cupom no Firestore (" + resp.status + ").");
  return cupomDoDocumento(codigo, dados);
}

// Conta um uso do cupom, uma única vez por pedido (order_nsu): grava
// cupons/<código>/usos/<order_nsu> com os dados da venda (valor pago,
// plano, dias, comissão de quem divulga, e-mail, data) e incrementa
// "usos" + totais de venda/comissão no documento do cupom, tudo na
// mesma transação. Se o webhook e a confirmação chamarem os dois, o
// segundo encontra o registro e não conta de novo. Devolve true se
// contou agora, false se já tinha contado ou se o cupom não existe.
// venda = { valorPagoCentavos, planoId, dias, comissaoPct } — a
// comissão % vem assinada no pedido (valor da hora da compra); sem
// ela, usa a % atual do cupom.
async function registrarUsoCupom(codigo, orderNsu, email, venda) {
  const conta = lerContaServico();
  const token = await obterTokenAcesso(conta);
  const cab = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  const base = baseDocumentos(conta);

  const respInicio = await fetch(base + ":beginTransaction", {
    method: "POST", headers: cab, body: JSON.stringify({ options: { readWrite: {} } })
  });
  const dadosInicio = await respInicio.json().catch(() => ({}));
  if (!respInicio.ok || !dadosInicio.transaction) {
    throw new Error("Falha ao iniciar transação no Firestore (" + respInicio.status + ").");
  }
  const transacao = dadosInicio.transaction;
  const qTransacao = "?transaction=" + encodeURIComponent(transacao);

  async function cancelar() {
    await fetch(base + ":rollback", {
      method: "POST", headers: cab, body: JSON.stringify({ transaction: transacao })
    }).catch(() => {});
  }

  try {
    const respCupom = await fetch(base + "/cupons/" + encodeURIComponent(codigo) + qTransacao, { headers: cab });
    if (respCupom.status === 404) { await cancelar(); return false; }
    const dadosCupom = await respCupom.json().catch(() => ({}));
    if (!respCupom.ok) throw new Error("Falha ao ler o cupom na transação (" + respCupom.status + ").");
    const cupom = cupomDoDocumento(codigo, dadosCupom);

    const caminhoUso = "cupons/" + codigo + "/usos/" + orderNsu;
    const respUso = await fetch(base + "/" + caminhoUso.split("/").map(encodeURIComponent).join("/") + qTransacao, { headers: cab });
    if (respUso.ok) { await cancelar(); return false; } // já contou este pedido
    if (respUso.status !== 404) throw new Error("Falha ao conferir uso do cupom (" + respUso.status + ").");

    const v = venda || {};
    const valorPagoCentavos = Math.max(0, Math.round(Number(v.valorPagoCentavos) || 0));
    const comissaoPct = v.comissaoPct == null
      ? cupom.comissaoPct
      : Math.max(0, Math.min(100, Math.round(Number(v.comissaoPct) || 0)));
    const comissao = Math.round(valorPagoCentavos * comissaoPct / 100);
    const respCommit = await fetch(base + ":commit", {
      method: "POST",
      headers: cab,
      body: JSON.stringify({
        transaction: transacao,
        writes: [
          {
            update: {
              name: nomeDocumento(conta, "cupons/" + codigo),
              fields: {
                usos: { integerValue: String(cupom.usos + 1) },
                vendasCentavos: { integerValue: String(cupom.vendasCentavos + valorPagoCentavos) },
                comissaoCentavos: { integerValue: String(cupom.comissaoCentavos + comissao) }
              }
            },
            updateMask: { fieldPaths: ["usos", "vendasCentavos", "comissaoCentavos"] }
          },
          {
            update: {
              name: nomeDocumento(conta, caminhoUso),
              fields: {
                orderNsu: { stringValue: String(orderNsu) },
                email: { stringValue: String(email || "").toLowerCase() },
                usadoEm: { timestampValue: new Date().toISOString() },
                valorPagoCentavos: { integerValue: String(valorPagoCentavos) },
                planoId: { stringValue: String(v.planoId || "") },
                dias: { integerValue: String(Math.round(Number(v.dias) || 0)) },
                afiliadoNome: { stringValue: String(cupom.afiliadoNome || "") },
                comissaoPct: { integerValue: String(comissaoPct) },
                comissaoCentavos: { integerValue: String(comissao) }
              }
            },
            currentDocument: { exists: false }
          }
        ]
      })
    });
    if (!respCommit.ok) {
      const texto = await respCommit.text().catch(() => "");
      throw new Error("Falha ao registrar uso do cupom (" + respCommit.status + "): " + texto.slice(0, 300));
    }
    return true;
  } catch (e) {
    await cancelar();
    throw e;
  }
}

module.exports = { escreverAssinatura, lerCupom, registrarUsoCupom };
