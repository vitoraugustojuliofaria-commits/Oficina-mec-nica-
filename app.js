// Oficina Mecânica — app estático, dados salvos em localStorage.
// Começa vazio.
const KEY = "oficina-mecanica-v1";
const STATUS = {
  "aguardando": "Aguardando",
  "em-servico": "Em serviço",
  "aguardando-peca": "Aguardando peça",
  "pronto": "Pronto",
  "entregue": "Entregue",
  "cancelado": "Cancelado"
};

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* dados corrompidos: recomeça vazio */ }
  return { clientes: [], veiculos: [], ordens: [], seq: 1 };
}
function save(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
  // Se alguém está logado na nuvem, envia a mudança para o Firestore
  // (com atraso curto, para não mandar uma vez a cada tecla).
  try { if (window.OficinaFirebase) window.OficinaFirebase.agendarSync(); } catch (e) { /* modo local */ }
}

// ---------- Nome da oficina (por usuário/navegador) ----------
// Chave separada dos dados: "Limpar dados" não apaga o nome da oficina.
// O manifesto PWA continua "Oficina Mecânica" — só o nome na interface muda.
const CONFIG_KEY = "oficina-mecanica-config";
const NOME_PADRAO = "Oficina Mecânica";
const CORES_PADRAO = { principal: "#f97316", grafite: "#2b2b2e", fundo: "#f2f2f3" };
const ORDEM_ABAS_PADRAO = ["painel", "ordens", "veiculos", "clientes", "configuracoes"];
const ROTULOS_ABAS = {
  painel: "Painel",
  ordens: "Ordens de serviço",
  veiculos: "Veículos",
  clientes: "Clientes",
  configuracoes: "Configurações"
};
const PRESETS_CORES = {
  original: { principal: "#f97316", grafite: "#2b2b2e", fundo: "#f2f2f3" },
  azul: { principal: "#2563eb", grafite: "#1e293b", fundo: "#eef2f7" },
  verde: { principal: "#15803d", grafite: "#1f2937", fundo: "#eef7f0" },
  vinho: { principal: "#9f1239", grafite: "#2a2a2e", fundo: "#faf1f2" }
};
function corValida(v) { return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()); }
function normalizarCores(cores) {
  const c = (cores && typeof cores === "object") ? cores : {};
  return {
    principal: corValida(c.principal) ? c.principal.toLowerCase() : CORES_PADRAO.principal,
    grafite: corValida(c.grafite) ? c.grafite.toLowerCase() : CORES_PADRAO.grafite,
    fundo: corValida(c.fundo) ? c.fundo.toLowerCase() : CORES_PADRAO.fundo
  };
}
function normalizarOrdemAbas(ordem) {
  const lista = Array.isArray(ordem) ? ordem : [];
  const valida = lista.filter((id) => ORDEM_ABAS_PADRAO.includes(id));
  const semRepetir = [...new Set(valida)];
  // Aba nova (ou que faltava na lista salva) volta no fim, na ordem padrão.
  ORDEM_ABAS_PADRAO.forEach((id) => { if (!semRepetir.includes(id)) semRepetir.push(id); });
  return semRepetir;
}
function loadConfig() {
  let base = { nomeOficina: NOME_PADRAO, cores: { ...CORES_PADRAO }, ordemAbas: [...ORDEM_ABAS_PADRAO] };
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      if (c && typeof c === "object") {
        if (typeof c.nomeOficina === "string" && c.nomeOficina.trim()) {
          base.nomeOficina = c.nomeOficina.trim().slice(0, 60);
        }
        base.cores = normalizarCores(c.cores);
        base.ordemAbas = normalizarOrdemAbas(c.ordemAbas);
      }
    }
  } catch (e) { /* config corrompida: volta ao padrão */ }
  return base;
}
function saveConfig(cfg) { localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg)); }
let config = loadConfig();
// Mistura uma cor hex com branco (amt > 0) ou preto (amt < 0); amt entre -1 e 1.
function misturarCor(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  const canal = (c) => Math.round((t - c) * p + c).toString(16).padStart(2, "0");
  return "#" + canal(r) + canal(g) + canal(b);
}
function aplicarCores() {
  const cores = config.cores || CORES_PADRAO;
  const root = document.documentElement.style;
  root.setProperty("--laranja", cores.principal);
  root.setProperty("--laranja-escuro", misturarCor(cores.principal, -0.14));
  root.setProperty("--grafite", cores.grafite);
  root.setProperty("--grafite-2", misturarCor(cores.grafite, 0.12));
  root.setProperty("--grafite-3", misturarCor(cores.grafite, 0.26));
  root.setProperty("--fundo", cores.fundo);
  const meta = document.getElementById("meta-theme-color");
  if (meta) meta.setAttribute("content", cores.grafite);
}
function aplicarNomeOficina() {
  const nome = (config.nomeOficina || NOME_PADRAO).trim() || NOME_PADRAO;
  const h1 = document.getElementById("nome-oficina");
  if (h1) h1.textContent = nome;
  document.title = nome + " — Gestão";
}
function aplicarOrdemAbas() {
  const nav = document.querySelector(".tabs");
  if (!nav) return;
  const ordem = normalizarOrdemAbas(config.ordemAbas);
  config.ordemAbas = ordem;
  const botoes = {};
  nav.querySelectorAll(".tab").forEach((b) => { botoes[b.dataset.tab] = b; });
  ordem.forEach((id) => { if (botoes[id]) nav.appendChild(botoes[id]); });
}
function aplicarConfig() { aplicarNomeOficina(); aplicarCores(); aplicarOrdemAbas(); }
aplicarConfig();
let db = load();
let ordemAberta = null;

const $ = (s) => document.querySelector(s);
const brl = (v) => (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function clienteNome(id) { const c = db.clientes.find((x) => x.id === id); return c ? c.nome : "—"; }
function veiculoDe(id) { return db.veiculos.find((x) => x.id === id); }
function veiculoLabel(v) {
  if (!v) return "—";
  return `${esc(v.marca)} ${esc(v.modelo)} — ${esc(v.placa)}`;
}
function totais(os) {
  const pecas = os.itens.filter((i) => i.tipo === "peca").reduce((s, i) => s + i.qtd * i.preco, 0);
  const mao = os.itens.filter((i) => i.tipo === "servico").reduce((s, i) => s + i.qtd * i.preco, 0);
  const subtotal = pecas + mao;
  const descontoValor = Math.round(Number(os.desconto) || 0);
  const descontoTipo = os.descontoTipo === "porcentagem" ? "porcentagem" : "real";
  const desconto = Math.round(descontoTipo === "porcentagem"
    ? Math.min(subtotal, subtotal * Math.max(0, Math.min(100, descontoValor)) / 100)
    : Math.max(0, descontoValor));
  return { pecas, mao, subtotal, desconto, descontoTipo, descontoValor, total: Math.max(0, subtotal - desconto) };
}

// ---------- Tabs ----------
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $("#tab-" + btn.dataset.tab).classList.add("active");
  });
});
function irPara(tab) { document.querySelector(`.tab[data-tab="${tab}"]`).click(); }

// ---------- Painel ----------
function renderPainel() {
  const ativas = db.ordens.filter((o) => ["aguardando", "em-servico", "aguardando-peca"].includes(o.status));
  const aguardandoPeca = db.ordens.filter((o) => o.status === "aguardando-peca").length;
  const prontos = db.ordens.filter((o) => o.status === "pronto").length;
  const agora = new Date();
  const fat = db.ordens
    .filter((o) => o.status === "entregue" && o.entregueEm && new Date(o.entregueEm).getMonth() === agora.getMonth() && new Date(o.entregueEm).getFullYear() === agora.getFullYear())
    .reduce((s, o) => s + totais(o).total, 0);
  $("#stat-oficina").textContent = ativas.length;
  $("#stat-peca").textContent = aguardandoPeca;
  $("#stat-prontos").textContent = prontos;
  $("#stat-faturamento").textContent = brl(fat);
  const lista = $("#patio-list");
  if (!ativas.length) {
    lista.innerHTML = '<div class="empty">Nenhum veículo no pátio. Abra uma ordem de serviço para começar.</div>';
    return;
  }
  lista.innerHTML = ativas.map((o) => {
    const v = veiculoDe(o.veiculoId);
    return `<div class="card"><div class="item-head"><strong>OS #${o.numero} — ${veiculoLabel(v)}</strong><span class="badge ${o.status}">${STATUS[o.status]}</span></div>
      <p class="muted">${esc(clienteNome(v ? v.clienteId : ""))} · ${esc(o.problema)}</p>
      <p class="muted">Previsão: ${o.previsao || "—"} · Km entrada: ${o.kmEntrada || "—"}</p></div>`;
  }).join("");
}

// ---------- Clientes ----------
function renderClientes() {
  const lista = $("#clientes-list");
  if (!db.clientes.length) {
    lista.innerHTML = '<div class="empty">Nenhum cliente cadastrado ainda.</div>';
    return;
  }
  lista.innerHTML = db.clientes.map((c) => {
    const vs = db.veiculos.filter((v) => v.clienteId === c.id);
    return `<div class="card"><div class="item-head"><strong>${esc(c.nome)}</strong><span>${esc(c.telefone || "")}</span></div>
      <p class="muted">${esc(c.email || "")}</p>
      <p>Veículos: ${vs.length ? vs.map((v) => veiculoLabel(v)).join(" · ") : "nenhum"}</p>
      <button class="btn btn-ghost btn-small" data-excluir-cliente="${c.id}" type="button">Excluir</button></div>`;
  }).join("");
  lista.querySelectorAll("[data-excluir-cliente]").forEach((b) => b.addEventListener("click", () => {
    if (!confirm("Excluir este cliente e seus veículos e ordens?")) return;
    const id = b.dataset.excluirCliente;
    const vids = db.veiculos.filter((v) => v.clienteId === id).map((v) => v.id);
    db.clientes = db.clientes.filter((c) => c.id !== id);
    db.veiculos = db.veiculos.filter((v) => v.clienteId !== id);
    db.ordens = db.ordens.filter((o) => !vids.includes(o.veiculoId));
    save(db); renderAll();
  }));
}

// ---------- Veículos ----------
function preencherSelects() {
  $("#v-cliente").innerHTML = db.clientes.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join("");
  $("#os-veiculo").innerHTML = db.veiculos.map((v) => `<option value="${v.id}">${veiculoLabel(v)} (${esc(clienteNome(v.clienteId))})</option>`).join("");
}
function renderVeiculos() {
  const lista = $("#veiculos-list");
  if (!db.veiculos.length) {
    lista.innerHTML = '<div class="empty">Nenhum veículo cadastrado ainda. Cadastre um cliente primeiro.</div>';
    return;
  }
  lista.innerHTML = db.veiculos.map((v) => `<div class="card"><div class="item-head"><strong>${veiculoLabel(v)}</strong><span class="muted">${esc(v.ano || "")} · ${esc(v.cor || "")}</span></div>
    <p class="muted">Cliente: ${esc(clienteNome(v.clienteId))} · Km: ${v.km || "—"}</p>
    <button class="btn btn-ghost btn-small" data-excluir-veiculo="${v.id}" type="button">Excluir</button></div>`).join("");
  lista.querySelectorAll("[data-excluir-veiculo]").forEach((b) => b.addEventListener("click", () => {
    if (!confirm("Excluir este veículo e suas ordens?")) return;
    const id = b.dataset.excluirVeiculo;
    db.veiculos = db.veiculos.filter((v) => v.id !== id);
    db.ordens = db.ordens.filter((o) => o.veiculoId !== id);
    save(db); renderAll();
  }));
}

// ---------- Ordens ----------
function renderOrdens() {
  const lista = $("#ordens-list");
  const ordens = [...db.ordens].sort((a, b) => b.numero - a.numero);
  if (!ordens.length) {
    lista.innerHTML = '<div class="empty">Nenhuma ordem de serviço ainda.</div>';
  } else {
    lista.innerHTML = ordens.map((o) => {
      const v = veiculoDe(o.veiculoId);
      const t = totais(o);
      return `<div class="card"><div class="item-head"><strong>OS #${o.numero} — ${veiculoLabel(v)}</strong><span class="badge ${o.status}">${STATUS[o.status]}</span></div>
        <p>${esc(o.problema)}</p>
        <p class="muted">Total do orçamento: <strong>${brl(t.total)}</strong> · Previsão: ${o.previsao || "—"}</p>
        <div class="form-actions">
          <button class="btn btn-primary btn-small" data-abrir-os="${o.id}" type="button">Abrir / orçamento</button>
          <button class="btn btn-ghost btn-small" data-excluir-os="${o.id}" type="button">Excluir</button>
        </div></div>`;
    }).join("");
    lista.querySelectorAll("[data-abrir-os]").forEach((b) => b.addEventListener("click", () => { ordemAberta = b.dataset.abrirOs; renderDetalhe(); }));
    lista.querySelectorAll("[data-excluir-os]").forEach((b) => b.addEventListener("click", () => {
      if (!confirm("Excluir esta ordem de serviço?")) return;
      db.ordens = db.ordens.filter((o) => o.id !== b.dataset.excluirOs);
      if (ordemAberta === b.dataset.excluirOs) ordemAberta = null;
      save(db); renderAll();
    }));
  }
  renderDetalhe();
}

function renderDetalhe() {
  const el = $("#ordem-detalhe");
  const o = db.ordens.find((x) => x.id === ordemAberta);
  if (!o) { el.innerHTML = ""; return; }
  const v = veiculoDe(o.veiculoId);
  const t = totais(o);
  el.innerHTML = `<div class="card">
    <div class="item-head"><h3>OS #${o.numero} — ${veiculoLabel(v)}</h3>
    <select id="det-status">${Object.entries(STATUS).map(([k, label]) => `<option value="${k}" ${o.status === k ? "selected" : ""}>${label}</option>`).join("")}</select></div>
    <p>${esc(o.problema)}</p>
    <p class="muted">Cliente: ${esc(clienteNome(v ? v.clienteId : ""))} · Km entrada: ${o.kmEntrada || "—"} · Previsão: ${o.previsao || "—"}</p>
    <h4>Itens do orçamento</h4>
    ${o.itens.length ? `<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd.</th><th>Preço un.</th><th>Subtotal</th><th></th></tr></thead><tbody>
      ${o.itens.map((it) => `<tr><td>${it.tipo === "peca" ? "Peça" : "Serviço"}</td><td>${esc(it.descricao)}</td><td>${it.qtd}</td><td>${brl(it.preco)}</td><td>${brl(it.qtd * it.preco)}</td><td><button class="btn btn-ghost btn-small" data-remover-item="${it.id}" type="button">Remover</button></td></tr>`).join("")}
    </tbody></table>` : '<p class="muted">Nenhum item ainda. Adicione peças e serviços abaixo.</p>'}
    <form id="form-item" class="form" style="margin-top:12px">
      <div class="row">
        <label>Tipo <select id="it-tipo"><option value="peca">Peça</option><option value="servico">Serviço / mão de obra</option></select></label>
        <label>Descrição <input id="it-desc" required placeholder="Ex.: Pastilha de freio"></label>
        <label>Qtd. <input id="it-qtd" type="number" min="1" step="1" value="1" required></label>
        <label>Preço unitário (R$) <input id="it-preco" type="number" min="0" step="0.01" required placeholder="150.00"></label>
      </div>
      <button class="btn btn-primary" type="submit">Adicionar item</button>
    </form>
    <div class="row" style="margin-top:12px">
      <label>Desconto (<span id="det-desconto-unidade">${t.descontoTipo === "porcentagem" ? "%" : "R$"}</span>) <input id="det-desconto" type="number" min="0" step="1" ${t.descontoTipo === "porcentagem" ? 'max="100"' : ""} value="${o.desconto || 0}"></label>
      <label>Tipo de desconto <select id="det-desconto-tipo"><option value="real" ${t.descontoTipo !== "porcentagem" ? "selected" : ""}>R$ (valor fixo)</option><option value="porcentagem" ${t.descontoTipo === "porcentagem" ? "selected" : ""}>% (porcentagem)</option></select></label>
      <label>Observações <input id="det-obs" value="${esc(o.obs || "")}"></label>
    </div>
    <div class="totais">
      <div><span>Peças</span><span>${brl(t.pecas)}</span></div>
      <div><span>Mão de obra</span><span>${brl(t.mao)}</span></div>
      <div><span>Subtotal</span><span>${brl(t.subtotal)}</span></div>
      <div><span>Desconto${t.descontoTipo === "porcentagem" ? ` (${t.descontoValor}%)` : ""}</span><span>− ${brl(t.desconto)}</span></div>
      <div class="total"><span>Total</span><span>${brl(t.total)}</span></div>
    </div>
    <div class="form-actions" style="margin-top:12px">
      <button class="btn btn-primary" id="btn-salvar-detalhe" type="button">Salvar alterações</button>
      <button class="btn btn-ghost" id="btn-fechar-detalhe" type="button">Fechar</button>
    </div>
  </div>`;
  $("#det-status").addEventListener("change", (e) => {
    o.status = e.target.value;
    if (o.status === "entregue" && !o.entregueEm) o.entregueEm = new Date().toISOString();
    if (o.status !== "entregue") o.entregueEm = null;
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
  });
  $("#form-item").addEventListener("submit", (e) => {
    e.preventDefault();
    o.itens.push({ id: uid(), tipo: $("#it-tipo").value, descricao: $("#it-desc").value.trim(), qtd: Number($("#it-qtd").value), preco: Number($("#it-preco").value) });
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
  });
  el.querySelectorAll("[data-remover-item]").forEach((b) => b.addEventListener("click", () => {
    o.itens = o.itens.filter((it) => it.id !== b.dataset.removerItem);
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
  }));
  $("#det-desconto-tipo").addEventListener("change", (e) => {
    const pct = e.target.value === "porcentagem";
    $("#det-desconto-unidade").textContent = pct ? "%" : "R$";
    const input = $("#det-desconto");
    input.step = "1";
    if (pct) { input.max = "100"; if (Number(input.value) > 100) input.value = "100"; }
    else input.removeAttribute("max");
  });
  function salvarDetalhe() {
    o.descontoTipo = $("#det-desconto-tipo").value === "porcentagem" ? "porcentagem" : "real";
    const d = Math.round(Number($("#det-desconto").value) || 0);
    o.desconto = o.descontoTipo === "porcentagem" ? Math.max(0, Math.min(100, d)) : Math.max(0, d);
    o.obs = $("#det-obs").value.trim();
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
    const btn = document.getElementById("btn-salvar-detalhe");
    if (btn) {
      btn.textContent = "Salvo ✓";
      setTimeout(() => { const b = document.getElementById("btn-salvar-detalhe"); if (b) b.textContent = "Salvar alterações"; }, 1200);
    }
  }
  $("#btn-salvar-detalhe").addEventListener("click", salvarDetalhe);
  ["#det-desconto", "#det-desconto-tipo", "#det-obs"].forEach((sel) => {
    const campo = $(sel);
    if (campo) campo.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); salvarDetalhe(); } });
  });
  $("#btn-fechar-detalhe").addEventListener("click", () => { ordemAberta = null; renderDetalhe(); });
}

// ---------- Formulários ----------
function toggleForm(id, show) { $(id).classList.toggle("hidden", !show); }
$("#btn-novo-cliente").addEventListener("click", () => toggleForm("#form-cliente", true));
$("#btn-cancelar-cliente").addEventListener("click", () => toggleForm("#form-cliente", false));
$("#btn-novo-veiculo").addEventListener("click", () => {
  if (!db.clientes.length) { alert("Cadastre um cliente primeiro."); irPara("clientes"); return; }
  toggleForm("#form-veiculo", true);
});
$("#btn-cancelar-veiculo").addEventListener("click", () => toggleForm("#form-veiculo", false));
$("#btn-nova-os").addEventListener("click", () => {
  if (!db.veiculos.length) { alert("Cadastre um veículo primeiro."); irPara("veiculos"); return; }
  toggleForm("#form-os", true);
});
$("#btn-cancelar-os").addEventListener("click", () => toggleForm("#form-os", false));

$("#form-cliente").addEventListener("submit", (e) => {
  e.preventDefault();
  db.clientes.push({ id: uid(), nome: $("#c-nome").value.trim(), telefone: $("#c-telefone").value.trim(), email: $("#c-email").value.trim() });
  save(db); e.target.reset(); toggleForm("#form-cliente", false); renderAll();
});
$("#form-veiculo").addEventListener("submit", (e) => {
  e.preventDefault();
  db.veiculos.push({ id: uid(), placa: $("#v-placa").value.trim().toUpperCase(), clienteId: $("#v-cliente").value, marca: $("#v-marca").value.trim(), modelo: $("#v-modelo").value.trim(), ano: $("#v-ano").value, cor: $("#v-cor").value.trim(), km: $("#v-km").value });
  save(db); e.target.reset(); toggleForm("#form-veiculo", false); renderAll();
});
$("#form-os").addEventListener("submit", (e) => {
  e.preventDefault();
  db.ordens.push({ id: uid(), numero: db.seq++, veiculoId: $("#os-veiculo").value, problema: $("#os-problema").value.trim(), previsao: $("#os-previsao").value, kmEntrada: $("#os-km").value, obs: $("#os-obs").value.trim(), status: "aguardando", desconto: 0, descontoTipo: "real", itens: [], entregueEm: null });
  save(db); e.target.reset(); toggleForm("#form-os", false); renderAll();
});

// ---------- Limpar ----------
$("#btn-limpar").addEventListener("click", () => {
  const naNuvem = !!(window.OficinaFirebase && window.OficinaFirebase.usuario);
  if (!confirm(naNuvem
    ? "Apagar TODOS os dados do app neste navegador e na nuvem? O nome da oficina será mantido."
    : "Apagar TODOS os dados do app neste navegador? O nome da oficina será mantido.")) return;
  db = { clientes: [], veiculos: [], ordens: [], seq: 1 };
  ordemAberta = null;
  save(db); renderAll();
  // Garante que a nuvem também fique vazia (o save() já agenda o envio).
  try { if (window.OficinaFirebase) window.OficinaFirebase.sincronizarAgora(); } catch (e) { /* modo local */ }
});

// ---------- Editar nome da oficina ----------
(function () {
  const btnEditar = document.getElementById("btn-editar-nome");
  const dialog = document.getElementById("dialog-nome");
  const inputNome = document.getElementById("input-nome-oficina");
  if (!btnEditar || !dialog || !inputNome) return;
  btnEditar.addEventListener("click", () => {
    inputNome.value = config.nomeOficina;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    inputNome.focus();
    inputNome.select();
  });
  document.getElementById("btn-cancelar-nome").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  document.getElementById("form-nome").addEventListener("submit", (e) => {
    e.preventDefault();
    const novo = inputNome.value.trim();
    if (!novo) { alert("Digite um nome para a oficina."); inputNome.focus(); return; }
    config = { ...config, nomeOficina: novo.slice(0, 60) };
    saveConfig(config);
    aplicarNomeOficina();
    dialog.close();
  });
})();

// ---------- Configurações: cores do app ----------
(function () {
  const inputs = {
    principal: document.getElementById("cor-principal"),
    grafite: document.getElementById("cor-grafite"),
    fundo: document.getElementById("cor-fundo")
  };
  const hexSpans = {
    principal: document.getElementById("hex-principal"),
    grafite: document.getElementById("hex-grafite"),
    fundo: document.getElementById("hex-fundo")
  };
  if (!inputs.principal || !inputs.grafite || !inputs.fundo) return;
  function sincronizarControles() {
    const cores = config.cores || CORES_PADRAO;
    Object.keys(inputs).forEach((chave) => {
      inputs[chave].value = cores[chave];
      if (hexSpans[chave]) hexSpans[chave].textContent = cores[chave];
    });
    const ativo = Object.keys(PRESETS_CORES).find((nome) =>
      Object.keys(CORES_PADRAO).every((chave) => PRESETS_CORES[nome][chave] === cores[chave]));
    document.querySelectorAll("#presets-cores .preset-btn").forEach((b) =>
      b.classList.toggle("active", b.dataset.preset === ativo));
  }
  function salvarEAplicar() {
    config = { ...config, cores: { ...config.cores } };
    saveConfig(config);
    aplicarCores();
    sincronizarControles();
  }
  Object.keys(inputs).forEach((chave) => {
    inputs[chave].addEventListener("input", (e) => {
      config.cores[chave] = e.target.value.toLowerCase();
      salvarEAplicar();
    });
  });
  document.querySelectorAll("#presets-cores .preset-btn").forEach((b) => {
    b.addEventListener("click", () => {
      const preset = PRESETS_CORES[b.dataset.preset];
      if (!preset) return;
      config = { ...config, cores: { ...preset } };
      saveConfig(config);
      aplicarCores();
      sincronizarControles();
    });
  });
  document.getElementById("btn-reset-cores").addEventListener("click", () => {
    config = { ...config, cores: { ...CORES_PADRAO } };
    saveConfig(config);
    aplicarCores();
    sincronizarControles();
  });
  sincronizarControles();
})();

// ---------- Configurações: ordem das abas ----------
(function () {
  const lista = document.getElementById("ordem-abas-lista");
  const btnReset = document.getElementById("btn-reset-ordem-abas");
  if (!lista || !btnReset) return;
  function renderOrdemAbas() {
    const ordem = normalizarOrdemAbas(config.ordemAbas);
    lista.innerHTML = "";
    ordem.forEach((id, i) => {
      const li = document.createElement("li");
      li.className = "ordem-aba-linha";
      const pos = document.createElement("span");
      pos.className = "ordem-aba-pos";
      pos.textContent = (i + 1) + "º";
      const rotulo = document.createElement("span");
      rotulo.className = "ordem-aba-rotulo";
      rotulo.textContent = ROTULOS_ABAS[id] || id;
      const botoes = document.createElement("span");
      botoes.className = "ordem-aba-botoes";
      const btnSubir = document.createElement("button");
      btnSubir.type = "button";
      btnSubir.className = "btn btn-ghost btn-small";
      btnSubir.textContent = "↑";
      btnSubir.title = "Mover para cima";
      btnSubir.setAttribute("aria-label", "Mover " + (ROTULOS_ABAS[id] || id) + " para cima");
      btnSubir.disabled = i === 0;
      btnSubir.addEventListener("click", () => moverAba(id, -1));
      const btnDescer = document.createElement("button");
      btnDescer.type = "button";
      btnDescer.className = "btn btn-ghost btn-small";
      btnDescer.textContent = "↓";
      btnDescer.title = "Mover para baixo";
      btnDescer.setAttribute("aria-label", "Mover " + (ROTULOS_ABAS[id] || id) + " para baixo");
      btnDescer.disabled = i === ordem.length - 1;
      btnDescer.addEventListener("click", () => moverAba(id, 1));
      botoes.appendChild(btnSubir);
      botoes.appendChild(btnDescer);
      li.appendChild(pos);
      li.appendChild(rotulo);
      li.appendChild(botoes);
      lista.appendChild(li);
    });
  }
  function moverAba(id, delta) {
    const ordem = normalizarOrdemAbas(config.ordemAbas);
    const i = ordem.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ordem.length) return;
    ordem.splice(j, 0, ordem.splice(i, 1)[0]);
    config = { ...config, ordemAbas: ordem };
    saveConfig(config);
    aplicarOrdemAbas();
    renderOrdemAbas();
  }
  btnReset.addEventListener("click", () => {
    config = { ...config, ordemAbas: [...ORDEM_ABAS_PADRAO] };
    saveConfig(config);
    aplicarOrdemAbas();
    renderOrdemAbas();
  });
  renderOrdemAbas();
})();

function renderAll() { preencherSelects(); renderPainel(); renderClientes(); renderVeiculos(); renderOrdens(); }
renderAll();
