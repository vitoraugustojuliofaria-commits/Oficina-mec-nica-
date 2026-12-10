// Oficina Mecânica — app estático, dados salvos em localStorage.
// Começa vazio. O botão "Adicionar dados de exemplo" cria dados fictícios
// claramente marcados como exemplo, que podem ser apagados em "Limpar dados".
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
function save(data) { localStorage.setItem(KEY, JSON.stringify(data)); }

// ---------- Nome da oficina (por usuário/navegador) ----------
// Chave separada dos dados: "Limpar dados" não apaga o nome da oficina.
// O manifesto PWA continua "Oficina Mecânica" — só o nome na interface muda.
const CONFIG_KEY = "oficina-mecanica-config";
const NOME_PADRAO = "Oficina Mecânica";
function loadConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      if (c && typeof c.nomeOficina === "string" && c.nomeOficina.trim()) {
        return { nomeOficina: c.nomeOficina.trim().slice(0, 60) };
      }
    }
  } catch (e) { /* config corrompida: volta ao padrão */ }
  return { nomeOficina: NOME_PADRAO };
}
function saveConfig(cfg) { localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg)); }
let config = loadConfig();
function aplicarNomeOficina() {
  const nome = (config.nomeOficina || NOME_PADRAO).trim() || NOME_PADRAO;
  const h1 = document.getElementById("nome-oficina");
  if (h1) h1.textContent = nome;
  document.title = nome + " — Gestão";
}
aplicarNomeOficina();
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
  const desconto = Number(os.desconto) || 0;
  return { pecas, mao, subtotal, desconto, total: Math.max(0, subtotal - desconto) };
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
      <label>Desconto (R$) <input id="det-desconto" type="number" min="0" step="0.01" value="${o.desconto || 0}"></label>
      <label>Observações <input id="det-obs" value="${esc(o.obs || "")}"></label>
    </div>
    <div class="totais">
      <div><span>Peças</span><span>${brl(t.pecas)}</span></div>
      <div><span>Mão de obra</span><span>${brl(t.mao)}</span></div>
      <div><span>Subtotal</span><span>${brl(t.subtotal)}</span></div>
      <div><span>Desconto</span><span>− ${brl(t.desconto)}</span></div>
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
  $("#btn-salvar-detalhe").addEventListener("click", () => {
    o.desconto = Number($("#det-desconto").value) || 0;
    o.obs = $("#det-obs").value.trim();
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
    alert("Ordem salva.");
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
  db.ordens.push({ id: uid(), numero: db.seq++, veiculoId: $("#os-veiculo").value, problema: $("#os-problema").value.trim(), previsao: $("#os-previsao").value, kmEntrada: $("#os-km").value, obs: $("#os-obs").value.trim(), status: "aguardando", desconto: 0, itens: [], entregueEm: null });
  save(db); e.target.reset(); toggleForm("#form-os", false); renderAll();
});

// ---------- Exemplo / limpar ----------
$("#btn-exemplo").addEventListener("click", () => {
  if (db.clientes.length || db.veiculos.length || db.ordens.length) { alert("Já há dados cadastrados. Limpe os dados primeiro para carregar o exemplo."); return; }
  if (!confirm("Adicionar dados de EXEMPLO (fictícios) para testar o app? Você pode apagar tudo em 'Limpar dados'.")) return;
  const c = { id: uid(), nome: "Cliente Exemplo", telefone: "(11) 99999-0000", email: "exemplo@teste.com" };
  const v = { id: uid(), placa: "EXM1P23", clienteId: c.id, marca: "Fiat", modelo: "Uno Mille", ano: "2012", cor: "Prata", km: "120000" };
  const os = { id: uid(), numero: db.seq++, veiculoId: v.id, problema: "Troca de pastilha de freio e revisão", previsao: "", kmEntrada: "120000", obs: "Exemplo fictício", status: "em-servico", desconto: 20, itens: [
    { id: uid(), tipo: "peca", descricao: "Pastilha de freio", qtd: 2, preco: 150 },
    { id: uid(), tipo: "servico", descricao: "Mão de obra — freio", qtd: 1, preco: 120 }
  ], entregueEm: null };
  db.clientes.push(c); db.veiculos.push(v); db.ordens.push(os);
  save(db); renderAll();
});
$("#btn-limpar").addEventListener("click", () => {
  if (!confirm("Apagar TODOS os dados do app neste navegador? O nome da oficina será mantido.")) return;
  db = { clientes: [], veiculos: [], ordens: [], seq: 1 };
  ordemAberta = null;
  save(db); renderAll();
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
    config = { nomeOficina: novo.slice(0, 60) };
    saveConfig(config);
    aplicarNomeOficina();
    dialog.close();
  });
})();

function renderAll() { preencherSelects(); renderPainel(); renderClientes(); renderVeiculos(); renderOrdens(); }
renderAll();
