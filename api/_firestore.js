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

async function obterTokenAcesso(conta) {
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
  return dados.access_token;
}

// Grava (cria ou substitui) o documento assinaturas/<email> com o plano
// Premium até a data de expiração. dias = 30, 90 ou 365.
// liberadoPor registra quem liberou: "mercadopago", "stripe" ou "admin".
async function escreverAssinatura(email, dias, liberadoPor) {
  const origem = liberadoPor || "mercadopago";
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

module.exports = { escreverAssinatura };
