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
// Status das ordens de serviço — separadas das ordens da mecânica.
const STATUS_ESTETICA = {
  "aguardando": "Aguardando",
  "em-andamento": "Em andamento",
  "pronto": "Pronto",
  "entregue": "Entregue",
  "cancelado": "Cancelado"
};
function normalizarEsteticaOrdem(o) {
  if (!o || typeof o !== "object") return o;
  if (!Array.isArray(o.servicos)) o.servicos = [];
  o.servicos.forEach((s) => {
    if (typeof s.nome !== "string") s.nome = "";
    if (typeof s.categoria !== "string") s.categoria = "";
    if (!(Number(s.preco) >= 0)) s.preco = 0;
    if (!(Number(s.qtd) > 0)) s.qtd = 1;
  });
  if (!STATUS_ESTETICA[o.status]) o.status = "aguardando";
  if (typeof o.clienteId !== "string") o.clienteId = "";
  if (typeof o.veiculoId !== "string") o.veiculoId = "";
  if (typeof o.obs !== "string") o.obs = "";
  if (typeof o.data !== "string") o.data = "";
  // Desconto: mesmo padrão da ordem da mecânica — inteiro, tipo % ou R$.
  // Ordens antigas sem esses campos tratam como sem desconto.
  if (!(Number(o.desconto) >= 0)) o.desconto = 0;
  o.desconto = Math.round(Number(o.desconto) || 0);
  if (o.descontoTipo !== "porcentagem") o.descontoTipo = "real";
  return o;
}
// Totais da ordem de estética, com o mesmo cálculo de desconto da
// ordem da mecânica: % limitado a 100% e aplicado sobre o subtotal.
function totaisEstetica(o) {
  const subtotal = (o.servicos || []).reduce((s, it) => s + (Number(it.qtd) || 0) * (Number(it.preco) || 0), 0);
  const descontoValor = Math.round(Number(o.desconto) || 0);
  const descontoTipo = o.descontoTipo === "porcentagem" ? "porcentagem" : "real";
  const desconto = Math.round(descontoTipo === "porcentagem"
    ? Math.min(subtotal, subtotal * Math.max(0, Math.min(100, descontoValor)) / 100)
    : Math.max(0, descontoValor));
  return { subtotal, desconto, descontoTipo, descontoValor, total: Math.max(0, subtotal - desconto) };
}
function totalEstetica(o) {
  return totaisEstetica(o).total;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === "object") {
        if (!Array.isArray(d.clientes)) d.clientes = [];
        if (!Array.isArray(d.veiculos)) d.veiculos = [];
        if (!Array.isArray(d.ordens)) d.ordens = [];
        if (!Array.isArray(d.fornecedores)) d.fornecedores = [];
        if (!Array.isArray(d.estetica)) d.estetica = [];
        // Serviços antigos não têm vínculo: tratam como sem cliente/veículo.
        d.estetica.forEach((s) => { if (typeof s.clienteId !== "string") s.clienteId = ""; if (typeof s.veiculoId !== "string") s.veiculoId = ""; });
        if (!Array.isArray(d.esteticaOrdens)) d.esteticaOrdens = [];
        if (!Array.isArray(d.financeiro)) d.financeiro = [];
        d.financeiro.forEach((l) => normalizarFinanceiro(l));
        // Ordens de serviço: próprias, separadas das ordens da mecânica.
        d.esteticaOrdens.forEach((o) => normalizarEsteticaOrdem(o));
        if (!(Number(d.seqEstetica) > 0)) d.seqEstetica = 1;
        if (!(Number(d.seq) > 0)) d.seq = 1;
        return d;
      }
    }
  } catch (e) { /* dados corrompidos: recomeça vazio */ }
  return { clientes: [], veiculos: [], ordens: [], fornecedores: [], estetica: [], esteticaOrdens: [], financeiro: [], seq: 1, seqEstetica: 1 };
}
function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) {
    // Armazenamento cheio (fotos grandes demais, por exemplo): os dados
    // continuam na tela, mas avisa para não perder nada sem saber.
    if (e && (e.name === "QuotaExceededError" || e.code === 22)) {
      alert("Não foi possível salvar — o armazenamento deste navegador está cheio. Remova algumas fotos do checklist para liberar espaço e tente de novo.");
      return;
    }
    throw e;
  }
  // Se alguém está logado na nuvem, envia a mudança para o Firestore
  // (com atraso curto, para não mandar uma vez a cada tecla).
  try { if (window.OficinaFirebase) window.OficinaFirebase.agendarSync(); } catch (e) { /* modo local */ }
}

// ---------- Checklist de entrada (vistoria) ----------
const COMBUSTIVEL_OPCOES = ["Reserva", "1/4", "1/2", "3/4", "Cheio"];
const CONDICOES_CHECKLIST = ["OK", "Riscado", "Amassado", "Quebrado", "Faltando", "Outro"];
const FOTO_MAX_BYTES = 700 * 1024; // após comprimir; acima disso a foto é recusada
function normalizarChecklist(o) {
  if (!o.checklist || typeof o.checklist !== "object") o.checklist = { combustivel: "", itens: [] };
  if (typeof o.checklist.combustivel !== "string") o.checklist.combustivel = "";
  if (!Array.isArray(o.checklist.itens)) o.checklist.itens = [];
  o.checklist.itens.forEach((it) => {
    if (!it.id) it.id = uid();
    if (typeof it.peca !== "string") it.peca = "";
    if (typeof it.condicao !== "string") it.condicao = "OK";
    if (typeof it.obs !== "string") it.obs = "";
    if (typeof it.foto !== "string") it.foto = "";
  });
  return o.checklist;
}
// Lê os campos do checklist da tela para o objeto da ordem (sem re-renderizar).
function lerChecklistDaTela(o) {
  const cl = normalizarChecklist(o);
  const selComb = document.getElementById("det-combustivel");
  if (selComb) cl.combustivel = selComb.value;
  document.querySelectorAll("#checklist-itens .check-item").forEach((linha) => {
    const it = cl.itens.find((x) => x.id === linha.dataset.id);
    if (!it) return;
    const peca = linha.querySelector('[data-campo="peca"]');
    const cond = linha.querySelector('[data-campo="condicao"]');
    const obs = linha.querySelector('[data-campo="obs"]');
    if (peca) it.peca = peca.value;
    if (cond) it.condicao = cond.value;
    if (obs) it.obs = obs.value;
  });
  return cl;
}
// Comprime a foto no navegador (máx. 1024 px no lado maior, JPEG 0.7)
// e devolve um data URL. Rejeita se mesmo comprimida ficar grande demais.
function comprimirFoto(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onerror = () => reject(new Error("leitura"));
    leitor.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("imagem"));
      img.onload = () => {
        const escala = Math.min(1, 1024 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * escala));
        canvas.height = Math.max(1, Math.round(img.height * escala));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob) { reject(new Error("compressao")); return; }
          const leitor2 = new FileReader();
          leitor2.onerror = () => reject(new Error("leitura"));
          leitor2.onload = () => {
            const url = String(leitor2.result || "");
            if (url.length > FOTO_MAX_BYTES) reject(new Error("grande"));
            else resolve(url);
          };
          leitor2.readAsDataURL(blob);
        }, "image/jpeg", 0.7);
      };
      img.src = String(leitor.result);
    };
    leitor.readAsDataURL(arquivo);
  });
}

// ---------- PDF do orçamento (compartilhar com o cliente) ----------
// Gera o PDF com jsPDF (CDN, carregado só na hora de compartilhar).
// Se o jsPDF não carregar (sem internet, por exemplo), cai para a
// impressão: o documento é montado em #print-area e impresso/salvo
// em PDF pelo navegador.
const JSPDF_CDN = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
let jspdfPromise = null;
function carregarJsPDF() {
  if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (jspdfPromise) return jspdfPromise;
  jspdfPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = JSPDF_CDN;
    const timer = setTimeout(() => reject(new Error("timeout")), 15000);
    script.onload = () => {
      clearTimeout(timer);
      if (window.jspdf && window.jspdf.jsPDF) resolve(window.jspdf.jsPDF);
      else reject(new Error("jspdf"));
    };
    script.onerror = () => { clearTimeout(timer); reject(new Error("rede")); };
    document.head.appendChild(script);
  });
  jspdfPromise.catch(() => { jspdfPromise = null; });
  return jspdfPromise;
}
function dadosOrcamento(o) {
  const v = veiculoDe(o.veiculoId) || {};
  const cliente = db.clientes.find((c) => c.id === v.clienteId) || {};
  const cl = normalizarChecklist(o);
  return {
    nomeOficina: (config.nomeOficina || NOME_PADRAO).trim() || NOME_PADRAO,
    data: new Date().toLocaleDateString("pt-BR"),
    numero: o.numero,
    problema: o.problema || "",
    previsao: o.previsao || "",
    kmEntrada: o.kmEntrada || "",
    obs: o.obs || "",
    cliente: { nome: cliente.nome || "—", telefone: cliente.telefone || "", email: cliente.email || "" },
    veiculo: {
      descricao: [v.marca, v.modelo].filter(Boolean).join(" ") || "—",
      placa: v.placa || "—", ano: v.ano || "", cor: v.cor || ""
    },
    itens: (o.itens || []).map((it) => ({
      tipo: it.tipo === "peca" ? "Peça" : "Serviço",
      descricao: it.descricao || "",
      qtd: Number(it.qtd) || 0,
      preco: Number(it.preco) || 0,
      fornecedor: fornecedorNome(it.fornecedorId)
    })),
    totais: totais(o),
    combustivel: cl.combustivel || "",
    checklistItens: cl.itens.filter((it) => it.peca || it.obs)
  };
}
function nomeArquivoPdf(o, d) {
  const cliente = (d.cliente.nome || "cliente").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "cliente";
  return `Orcamento-OS-${o.numero}-${cliente}.pdf`;
}
function gerarPdfOrcamento(o) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const d = dadosOrcamento(o);
  const MARGEM = 14, LARGURA_UTIL = 210 - MARGEM * 2;
  const GRAFITE = [43, 43, 46], LARANJA = [249, 115, 22], CINZA_TEXTO = [90, 90, 96];
  let y = 18;
  function precisaNovaPagina(altura) {
    if (y + altura > 275) { doc.addPage(); y = 16; }
  }
  function secao(titulo) {
    precisaNovaPagina(14);
    y += 4;
    doc.setFont("helvetica", "bold"); doc.setFontSize(12);
    doc.setTextColor(...GRAFITE);
    doc.text(titulo, MARGEM, y);
    y += 2;
    doc.setDrawColor(...LARANJA); doc.setLineWidth(0.6);
    doc.line(MARGEM, y, MARGEM + LARGURA_UTIL, y);
    y += 6;
  }
  function paragrafo(rotulo, valor) {
    if (!valor) return;
    doc.setFont("helvetica", "bold"); doc.setFontSize(10);
    doc.setTextColor(...GRAFITE);
    const rotuloLargura = doc.getTextWidth(rotulo + " ");
    doc.text(rotulo, MARGEM, y);
    doc.setFont("helvetica", "normal");
    const linhas = doc.splitTextToSize(String(valor), LARGURA_UTIL - rotuloLargura);
    linhas.forEach((linha, i) => {
      precisaNovaPagina(6);
      doc.text(linha, MARGEM + (i === 0 ? rotuloLargura : 0), y);
      y += 5.5;
    });
    y += 1;
  }
  // Cabeçalho
  doc.setFillColor(...LARANJA); doc.rect(0, 0, 210, 4, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(18);
  doc.setTextColor(...GRAFITE);
  doc.text(d.nomeOficina, MARGEM, y);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.setTextColor(...CINZA_TEXTO);
  doc.text(d.data, 210 - MARGEM, y, { align: "right" });
  y += 8;
  doc.setFont("helvetica", "bold"); doc.setFontSize(13);
  doc.setTextColor(...GRAFITE);
  doc.text(`Orçamento — Ordem de Serviço nº ${d.numero}`, MARGEM, y);
  y += 4;
  doc.setDrawColor(...GRAFITE); doc.setLineWidth(0.4);
  doc.line(MARGEM, y, MARGEM + LARGURA_UTIL, y);
  y += 8;
  // Cliente e veículo
  secao("Cliente");
  paragrafo("Nome:", d.cliente.nome);
  paragrafo("Telefone:", d.cliente.telefone);
  paragrafo("E-mail:", d.cliente.email);
  secao("Veículo");
  paragrafo("Veículo:", d.veiculo.descricao);
  paragrafo("Placa:", d.veiculo.placa);
  paragrafo("Ano:", d.veiculo.ano ? String(d.veiculo.ano) : "");
  paragrafo("Cor:", d.veiculo.cor);
  paragrafo("Km de entrada:", d.kmEntrada ? String(d.kmEntrada) : "");
  paragrafo("Previsão de entrega:", d.previsao ? String(d.previsao).split("-").reverse().join("/") : "");
  paragrafo("Problema relatado:", d.problema);
  // Itens
  secao("Itens do orçamento");
  const colDesc = MARGEM, colQtd = 122, colPreco = 142, colSub = 172, colFim = MARGEM + LARGURA_UTIL;
  doc.setFillColor(...GRAFITE);
  doc.rect(MARGEM, y - 4.5, LARGURA_UTIL, 7, "F");
  doc.setFont("helvetica", "bold"); doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text("Descrição", colDesc + 2, y);
  doc.text("Qtd.", colQtd, y);
  doc.text("Preço un.", colPreco, y);
  doc.text("Subtotal", colSub, y);
  y += 5;
  doc.setTextColor(...GRAFITE);
  doc.setFont("helvetica", "normal");
  if (!d.itens.length) {
    doc.text("Nenhum item no orçamento.", MARGEM, y);
    y += 6;
  }
  d.itens.forEach((it) => {
    const linhas = doc.splitTextToSize(`${it.descricao} (${it.tipo})`, colQtd - colDesc - 4);
    const altura = Math.max(7, linhas.length * 5.5 + 1.5) + (it.fornecedor ? 5 : 0);
    precisaNovaPagina(altura);
    linhas.forEach((linha, i) => doc.text(linha, colDesc + 2, y + i * 5.5));
    if (it.fornecedor) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(9);
      doc.setTextColor(...CINZA_TEXTO);
      doc.text(`Fornecedor: ${it.fornecedor}`, colDesc + 2, y + linhas.length * 5.5);
      doc.setFontSize(10); doc.setTextColor(...GRAFITE);
    }
    doc.text(String(it.qtd), colQtd, y);
    doc.text(brl(it.preco), colPreco, y);
    doc.text(brl(it.qtd * it.preco), colSub, y);
    y += altura;
    doc.setDrawColor(221, 221, 225); doc.setLineWidth(0.2);
    doc.line(MARGEM, y - 1.5, colFim, y - 1.5);
  });
  // Totais
  y += 3;
  const t = d.totais;
  function linhaTotal(rotulo, valor, destaque) {
    precisaNovaPagina(7);
    doc.setFont("helvetica", destaque ? "bold" : "normal");
    doc.setFontSize(destaque ? 13 : 10);
    doc.text(rotulo, colPreco - 30, y, { align: "right" });
    doc.text(valor, colFim, y, { align: "right" });
    y += destaque ? 7 : 6;
  }
  linhaTotal("Subtotal", brl(t.subtotal), false);
  linhaTotal(t.descontoTipo === "porcentagem" ? `Desconto (${t.descontoValor}%)` : "Desconto", "− " + brl(t.desconto), false);
  linhaTotal("Total", brl(t.total), true);
  // Checklist de entrada (sem fotos — as fotos ficam no app)
  if (d.combustivel || d.checklistItens.length) {
    secao("Checklist de entrada — como o veículo chegou");
    paragrafo("Combustível na entrada:", d.combustivel);
    d.checklistItens.forEach((it) => {
      precisaNovaPagina(6);
      doc.setFont("helvetica", "normal"); doc.setFontSize(10);
      doc.setTextColor(...GRAFITE);
      const texto = `• ${it.peca || "Peça"} — ${it.condicao || ""}${it.obs ? ": " + it.obs : ""}`;
      doc.splitTextToSize(texto, LARGURA_UTIL).forEach((linha) => {
        precisaNovaPagina(6);
        doc.text(linha, MARGEM, y);
        y += 5.5;
      });
    });
    y += 1;
  }
  // Observações e validade
  if (d.obs) { secao("Observações"); paragrafo("", d.obs); }
  precisaNovaPagina(10);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.setTextColor(...CINZA_TEXTO);
  doc.text("Orçamento válido por 15 dias.", MARGEM, y);
  y += 20;
  // Assinatura
  precisaNovaPagina(24);
  doc.setDrawColor(...GRAFITE); doc.setLineWidth(0.4);
  doc.line(MARGEM, y, MARGEM + 80, y);
  y += 5;
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.setTextColor(...GRAFITE);
  doc.text("Assinatura do cliente", MARGEM, y);
  y += 5;
  doc.text(d.cliente.nome, MARGEM, y);
  // Numeração de páginas
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9);
    doc.setTextColor(...CINZA_TEXTO);
    doc.text(`Página ${i} de ${paginas}`, 105, 290, { align: "center" });
  }
  return doc;
}
// Versão em HTML do mesmo documento, usada quando o PDF não pode
// ser gerado (jsPDF sem internet): abre a impressão do navegador,
// de onde dá para salvar em PDF ou imprimir.
function gerarHtmlOrcamento(o) {
  const d = dadosOrcamento(o);
  const t = d.totais;
  const linha = (rotulo, valor) => valor ? `<p><strong>${esc(rotulo)}</strong> ${esc(valor)}</p>` : "";
  return `<div class="print-doc">
    <h1>${esc(d.nomeOficina)}</h1>
    <p class="print-data">${esc(d.data)}</p>
    <h2>Orçamento — Ordem de Serviço nº ${d.numero}</h2>
    <h3>Cliente</h3>
    ${linha("Nome:", d.cliente.nome)}
    ${linha("Telefone:", d.cliente.telefone)}
    ${linha("E-mail:", d.cliente.email)}
    <h3>Veículo</h3>
    ${linha("Veículo:", d.veiculo.descricao)}
    ${linha("Placa:", d.veiculo.placa)}
    ${linha("Ano:", d.veiculo.ano ? String(d.veiculo.ano) : "")}
    ${linha("Cor:", d.veiculo.cor)}
    ${linha("Km de entrada:", d.kmEntrada ? String(d.kmEntrada) : "")}
    ${linha("Previsão de entrega:", d.previsao ? String(d.previsao).split("-").reverse().join("/") : "")}
    ${linha("Problema relatado:", d.problema)}
    <h3>Itens do orçamento</h3>
    ${d.itens.length ? `<table><thead><tr><th>Descrição</th><th>Qtd.</th><th>Preço un.</th><th>Subtotal</th></tr></thead><tbody>
      ${d.itens.map((it) => `<tr><td>${esc(it.descricao)} (${esc(it.tipo)})${it.fornecedor ? `<br><small>Fornecedor: ${esc(it.fornecedor)}</small>` : ""}</td><td>${it.qtd}</td><td>${brl(it.preco)}</td><td>${brl(it.qtd * it.preco)}</td></tr>`).join("")}
    </tbody></table>` : "<p>Nenhum item no orçamento.</p>"}
    <p>Subtotal: <strong>${brl(t.subtotal)}</strong></p>
    <p>${t.descontoTipo === "porcentagem" ? `Desconto (${t.descontoValor}%)` : "Desconto"}: <strong>− ${brl(t.desconto)}</strong></p>
    <p class="print-total">Total: <strong>${brl(t.total)}</strong></p>
    ${(d.combustivel || d.checklistItens.length) ? `<h3>Checklist de entrada — como o veículo chegou</h3>
    ${linha("Combustível na entrada:", d.combustivel)}
    ${d.checklistItens.map((it) => `<p>• ${esc(it.peca || "Peça")} — ${esc(it.condicao || "")}${it.obs ? ": " + esc(it.obs) : ""}</p>`).join("")}` : ""}
    ${d.obs ? `<h3>Observações</h3><p>${esc(d.obs)}</p>` : ""}
    <p>Orçamento válido por 15 dias.</p>
    <div class="print-assinatura"><p>________________________________</p><p>Assinatura do cliente</p><p>${esc(d.cliente.nome)}</p></div>
  </div>`;
}
function imprimirOrcamento(o) {
  const area = document.getElementById("print-area");
  if (!area) { window.print(); return; }
  area.innerHTML = gerarHtmlOrcamento(o);
  window.print();
}
async function compartilharPdfOrcamento(o, botao) {
  const d = dadosOrcamento(o);
  const nomeArquivo = nomeArquivoPdf(o, d);
  const textoOriginal = botao ? botao.textContent : "";
  if (botao) { botao.disabled = true; botao.textContent = "Gerando PDF…"; }
  try {
    await carregarJsPDF();
    const doc = gerarPdfOrcamento(o);
    const blob = doc.output("blob");
    const arquivo = new File([blob], nomeArquivo, { type: "application/pdf" });
    if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
      try {
        await navigator.share({
          files: [arquivo],
          title: `Orçamento — OS #${o.numero}`,
          text: `Orçamento da ${d.nomeOficina} — Ordem de Serviço nº ${o.numero}`
        });
        return;
      } catch (e) {
        // Usuário fechou o menu de compartilhar: não abre a impressão.
        if (e && e.name === "AbortError") return;
        throw e;
      }
    }
    // Sem compartilhamento (PC, por exemplo): baixa o PDF.
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = nomeArquivo;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (e) {
    // jsPDF não carregou ou o compartilhamento falhou: usa a impressão
    // do navegador, de onde dá para salvar em PDF.
    imprimirOrcamento(o);
  } finally {
    if (botao) { botao.disabled = false; botao.textContent = textoOriginal; }
  }
}

// ---------- Nome da oficina (por usuário/navegador) ----------
// Chave separada dos dados: "Limpar dados" não apaga o nome da oficina.
// O manifesto PWA continua "Oficina Mecânica" — só o nome na interface muda.
const CONFIG_KEY = "oficina-mecanica-config";
const NOME_PADRAO = "Oficina Mecânica";
const CORES_PADRAO = { principal: "#f97316", grafite: "#2b2b2e", fundo: "#f2f2f3" };
const ORDEM_ABAS_PADRAO = ["painel", "ordens", "veiculos", "clientes", "fornecedores", "estetica", "financeiro", "configuracoes"];
const ROTULOS_ABAS = {
  painel: "Painel",
  ordens: "Ordens de serviço",
  veiculos: "Veículos",
  clientes: "Clientes",
  fornecedores: "Fornecedores",
  estetica: "Estética e Funilaria",
  financeiro: "Financeiro",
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
  // Aba nova (ou que faltava na lista salva) volta no lugar dela na
  // ordem padrão — antes de Configurações, nunca depois dela.
  ORDEM_ABAS_PADRAO.forEach((id) => {
    if (semRepetir.includes(id)) return;
    const posConfig = semRepetir.indexOf("configuracoes");
    if (id !== "configuracoes" && posConfig >= 0) semRepetir.splice(posConfig, 0, id);
    else semRepetir.push(id);
  });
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

// ---------- Planos e assinaturas ----------
// O plano vem do firebase-sync.js (window.OficinaAssinatura.estado). Sem
// login, vale o último plano conhecido em cache; sem nada disso, é o
// modo local, sem bloqueio. "somenteLeitura" = teste de 14 dias acabou
// e não há assinatura: dá para ver tudo, mas não criar nem mudar nada.
const PLANO_CACHE_KEY_APP = "oficina-mecanica-plano";
const MSG_TESTE_ACABOU_APP = "Seu período de teste acabou. Fale com a oficina para liberar sua assinatura.";
function obterPlano() {
  try {
    const ao = window.OficinaAssinatura;
    if (ao && ao.estado && ao.estado.carregado) return ao.estado;
  } catch (e) { /* sem firebase-sync */ }
  try {
    const raw = localStorage.getItem(PLANO_CACHE_KEY_APP);
    if (raw) {
      const c = JSON.parse(raw);
      if (c && typeof c === "object" && (c.plano === "premium" || c.plano === "gratuito")) return c;
    }
  } catch (e) { /* sem cache */ }
  return { plano: "local", somenteLeitura: false, isAdmin: false, email: "", expiraEm: null, testeAte: null, assinaturaCriadoEm: null };
}
function formatarDataCurta(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}
function textoPlano(p) {
  if (p.plano === "premium") {
    return p.expiraEm ? "Plano: Premium até " + formatarDataCurta(p.expiraEm) : "Plano: Premium (vitalício)";
  }
  if (p.plano === "gratuito") {
    if (p.somenteLeitura) {
      return p.expiraEm
        ? "Plano: Gratuito — assinatura vencida em " + formatarDataCurta(p.expiraEm) + " (somente leitura)"
        : "Plano: Gratuito — teste encerrado (somente leitura)";
    }
    return p.testeAte ? "Plano: Gratuito — teste até " + formatarDataCurta(p.testeAte) : "Plano: Gratuito — em teste";
  }
  return "";
}
// ---------- Preços dos planos ----------
// Mensal R$ 30 · Trimestral R$ 81 (3×30 = 90, −10% = economiza R$ 9)
// Anual R$ 288 (12×30 = 360, −20% = economiza R$ 72).
// O pagamento é feito na InfinitePay, pelo Checkout Integrado; a
// assinatura é liberada automaticamente pelo webhook (e pela
// confirmação na volta do cliente), depois de confirmar o pagamento
// no payment_check da InfinitePay.
const PLANOS = {
  mensal: { nome: "Mensal", total: 30, porMes: 30, duracao: "30 dias", desconto: 0, economia: 0, semDesconto: 30 },
  trimestral: { nome: "Trimestral", total: 81, porMes: 27, duracao: "90 dias", desconto: 10, economia: 9, semDesconto: 90 },
  anual: { nome: "Anual", total: 288, porMes: 24, duracao: "1 ano", desconto: 20, economia: 72, semDesconto: 360 },
};
function brlPlano(v) { return "R$ " + Number(v).toFixed(0).replace(".", ","); }
function brlValor(v) {
  return Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
// ---------- Cupom de desconto da assinatura ----------
// O cliente digita o código na tela de planos; o app lê o cupom no
// Firestore só para MOSTRAR o preço com desconto. Quem valida de
// verdade e calcula o valor cobrado é o servidor
// (/api/create-infinitepay-checkout) — o navegador não decide preço.
// Preço final mínimo: R$ 1,00 (cupom de 100% não zera a cobrança).
const PRECO_MINIMO_CUPOM = 1;
let cupomAplicado = null; // { codigo, tipo, valor, descontoMensal, descontoTrimestral, descontoAnual } ou null
function normalizarCodigoCupom(codigo) {
  return String(codigo || "").trim().toUpperCase().replace(/\s+/g, "");
}
// Desconto diferente por plano: descontoMensal/Trimestral/Anual em %
// (0–100). Cupom antigo, sem esses campos, vale igual em todos.
const CAMPO_DESCONTO_PLANO = { mensal: "descontoMensal", trimestral: "descontoTrimestral", anual: "descontoAnual" };
function pctDescontoPlano(cupom, planoId) {
  const campo = CAMPO_DESCONTO_PLANO[planoId];
  if (!campo || !cupom || cupom[campo] == null) return null;
  const pct = Math.round(Number(cupom[campo]));
  return isNaN(pct) ? null : Math.max(0, Math.min(100, pct));
}
function cupomPorPlano(cupom) {
  return Object.keys(CAMPO_DESCONTO_PLANO).some((id) => pctDescontoPlano(cupom, id) != null);
}
function descontoCupomReais(cupom, preco, planoId) {
  if (!cupom || !(preco > 0)) return 0;
  const pctPlano = pctDescontoPlano(cupom, planoId);
  let desconto;
  if (pctPlano != null) {
    desconto = Math.round(preco * pctPlano) / 100;
  } else {
    const valor = Math.round(Number(cupom.valor) || 0);
    desconto = cupom.tipo === "porcentagem"
      ? Math.round(preco * Math.min(100, valor)) / 100
      : valor;
  }
  return Math.min(desconto, Math.max(0, preco - PRECO_MINIMO_CUPOM));
}
function precoComCupom(cupom, preco, planoId) {
  return Math.round((preco - descontoCupomReais(cupom, preco, planoId)) * 100) / 100;
}
// Sem planoId: resumo do cupom (lista do admin). Com planoId: o
// desconto daquele plano, para a tela de planos do cliente.
function textoDescontoCupom(cupom, planoId) {
  if (cupomPorPlano(cupom)) {
    if (planoId && PLANOS[planoId]) {
      return (pctDescontoPlano(cupom, planoId) || 0) + "% de desconto no " + PLANOS[planoId].nome;
    }
    return (pctDescontoPlano(cupom, "mensal") || 0) + "% / " +
      (pctDescontoPlano(cupom, "trimestral") || 0) + "% / " +
      (pctDescontoPlano(cupom, "anual") || 0) + "% por plano (Mensal / Trimestral / Anual)";
  }
  return cupom.tipo === "porcentagem" ? cupom.valor + "% de desconto" : brlValor(cupom.valor) + " de desconto";
}
// Redesenha preço e botão de cada plano, com ou sem cupom aplicado,
// deixando claro o que o cliente paga em cada caso.
function renderPrecosPlanos() {
  Object.keys(PLANOS).forEach((planoId) => {
    const plano = PLANOS[planoId];
    const precoEl = document.getElementById("plano-preco-" + planoId);
    const infoEl = document.getElementById("plano-cupom-info-" + planoId);
    const btn = document.querySelector('[data-assinar-plano="' + planoId + '"]');
    if (!cupomAplicado) {
      if (precoEl) precoEl.innerHTML = brlPlano(plano.total) + ' <span class="muted">no total</span>';
      if (infoEl) { infoEl.textContent = ""; infoEl.classList.add("hidden"); }
      if (btn && !btn.disabled) btn.textContent = "Pagar com InfinitePay — " + brlPlano(plano.total);
      return;
    }
    const desconto = descontoCupomReais(cupomAplicado, plano.total, planoId);
    const final = precoComCupom(cupomAplicado, plano.total, planoId);
    if (desconto <= 0) {
      if (precoEl) precoEl.innerHTML = brlPlano(plano.total) + ' <span class="muted">no total</span>';
      if (infoEl) {
        infoEl.textContent = "O cupom " + cupomAplicado.codigo + " não dá desconto no plano " + plano.nome +
          ". Você paga " + brlValor(plano.total) + " e usa o Premium por " + plano.duracao + ".";
        infoEl.classList.remove("hidden");
      }
      if (btn && !btn.disabled) btn.textContent = "Pagar com InfinitePay — " + brlPlano(plano.total);
      return;
    }
    if (precoEl) {
      precoEl.innerHTML = "<s>" + brlValor(plano.total) + "</s> " + brlValor(final) +
        ' <span class="muted">no total, com o cupom ' + esc(cupomAplicado.codigo) + "</span>";
    }
    if (infoEl) {
      infoEl.textContent = "Cupom " + cupomAplicado.codigo + " (" + textoDescontoCupom(cupomAplicado, planoId) + "): −" +
        brlValor(desconto) + ". Você paga " + brlValor(final) + " e usa o Premium por " + plano.duracao + ".";
      infoEl.classList.remove("hidden");
    }
    if (btn && !btn.disabled) btn.textContent = "Pagar com InfinitePay — " + brlValor(final);
  });
  const btnRemover = document.getElementById("btn-remover-cupom");
  if (btnRemover) btnRemover.classList.toggle("hidden", !cupomAplicado);
}
function msgCupomPlanos(texto) {
  const msg = document.getElementById("planos-cupom-msg");
  if (msg) msg.textContent = texto || "";
}
async function aplicarCupomPlanos() {
  const input = document.getElementById("planos-cupom-codigo");
  const codigo = normalizarCodigoCupom(input ? input.value : "");
  if (!codigo) { msgCupomPlanos("Digite o código do cupom."); return; }
  if (!/^[A-Z0-9]{3,20}$/.test(codigo)) {
    msgCupomPlanos("Cupom inválido. Confira o código — só letras e números, sem espaços.");
    return;
  }
  const p = obterPlano();
  if (!p.email) {
    msgCupomPlanos("Para usar o cupom, primeiro crie uma conta ou entre com a sua (aba Configurações → Entrar / criar conta) e volte aqui.");
    return;
  }
  msgCupomPlanos("Conferindo o cupom…");
  try {
    const cupom = await window.OficinaCupons.buscar(codigo);
    if (!cupom) { cupomAplicado = null; renderPrecosPlanos(); msgCupomPlanos("Cupom não encontrado. Confira o código e tente de novo — ou compre sem cupom."); return; }
    if (!cupom.ativo) { cupomAplicado = null; renderPrecosPlanos(); msgCupomPlanos("Este cupom não está ativo."); return; }
    if (cupom.validade && new Date(cupom.validade) < new Date()) {
      cupomAplicado = null; renderPrecosPlanos();
      msgCupomPlanos("Este cupom já venceu em " + formatarDataCurta(cupom.validade) + ".");
      return;
    }
    if (cupom.limiteUsos != null && cupom.usos >= cupom.limiteUsos) {
      cupomAplicado = null; renderPrecosPlanos();
      msgCupomPlanos("Este cupom já atingiu o limite de usos.");
      return;
    }
    cupomAplicado = {
      codigo: cupom.codigo, tipo: cupom.tipo, valor: cupom.valor,
      descontoMensal: cupom.descontoMensal, descontoTrimestral: cupom.descontoTrimestral,
      descontoAnual: cupom.descontoAnual
    };
    renderPrecosPlanos();
    msgCupomPlanos(cupomPorPlano(cupom)
      ? "Cupom " + cupom.codigo + " aplicado: o desconto muda por plano — " + textoDescontoCupom(cupom) +
        ". Confira o preço final em cada plano antes de pagar."
      : "Cupom " + cupom.codigo + " aplicado: " + textoDescontoCupom(cupom) + " em qualquer plano. Confira o preço final em cada plano antes de pagar.");
  } catch (e) {
    msgCupomPlanos("Não foi possível conferir o cupom agora. Tente de novo ou compre sem cupom.");
  }
}
(function () {
  const btnAplicar = document.getElementById("btn-aplicar-cupom");
  if (btnAplicar) btnAplicar.addEventListener("click", aplicarCupomPlanos);
  const input = document.getElementById("planos-cupom-codigo");
  if (input) input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); aplicarCupomPlanos(); }
  });
  const btnRemover = document.getElementById("btn-remover-cupom");
  if (btnRemover) btnRemover.addEventListener("click", () => {
    cupomAplicado = null;
    if (input) input.value = "";
    renderPrecosPlanos();
    msgCupomPlanos("Cupom removido. Os preços voltaram ao valor normal.");
  });
})();
function abrirPlanos() {
  const p = obterPlano();
  const atual = document.getElementById("planos-plano-atual");
  if (atual) atual.textContent = "Seu plano atual: " + (textoPlano(p) || "modo local (sem login)");
  const msg = document.getElementById("planos-msg");
  if (msg) { msg.textContent = ""; msg.classList.add("hidden"); }
  renderPrecosPlanos();
  const dlg = document.getElementById("dialog-planos");
  if (dlg && typeof dlg.showModal === "function") dlg.showModal();
}
(function () {
  const btn = document.getElementById("btn-ver-planos");
  if (btn) btn.addEventListener("click", abrirPlanos);
  const fechar = document.getElementById("btn-fechar-planos");
  if (fechar) fechar.addEventListener("click", () => {
    const dlg = document.getElementById("dialog-planos");
    if (dlg) dlg.close();
  });
  // Assinar: cria o pagamento na InfinitePay pelo backend e leva o
  // cliente para pagar lá. Cada plano tem um botão só
  // (/api/create-infinitepay-checkout, devolve url). Precisa estar
  // logado, porque a assinatura é liberada no e-mail da conta. Se o
  // pagamento automático ainda não estiver configurado no servidor,
  // mostra a mensagem de falar com a oficina (nada quebra).
  document.querySelectorAll("[data-assinar-plano]").forEach((b) => b.addEventListener("click", async () => {
    const planoId = b.dataset.assinarPlano;
    const plano = PLANOS[planoId];
    if (!plano) return;
    const msg = document.getElementById("planos-msg");
    const mostrarMsg = (texto) => { if (msg) { msg.textContent = texto; msg.classList.remove("hidden"); } };
    const p = obterPlano();
    if (!p.email) {
      mostrarMsg("Para assinar, primeiro crie uma conta ou entre com a sua. Feche esta janela e toque em “Entrar / criar conta” na aba Configurações — depois volte aqui e escolha o plano.");
      return;
    }
    b.disabled = true;
    const textoOriginal = b.textContent;
    b.textContent = "Abrindo o pagamento…";
    try {
      const resp = await fetch("/api/create-infinitepay-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plano: planoId, email: p.email, cupom: cupomAplicado ? cupomAplicado.codigo : undefined })
      });
      const dados = await resp.json().catch(() => ({}));
      const linkPagamento = dados.url || dados.link || dados.checkout_url || dados.payment_url || dados.init_point;
      if (!resp.ok || !linkPagamento) throw new Error((dados && dados.erro) || "Pagamento indisponível.");
      window.location.href = linkPagamento;
    } catch (e) {
      const detalhe = e && e.message && e.message !== "Pagamento indisponível." ? e.message : "";
      mostrarMsg(detalhe || ("Não foi possível abrir o pagamento automático agora. Para assinar o plano " + plano.nome + " (" + brlPlano(plano.total) + " por " + plano.duracao + "), fale com a oficina e informe o plano escolhido. Após a confirmação do pagamento, sua assinatura é liberada nesta conta."));
      b.disabled = false;
      b.textContent = textoOriginal;
    }
  }));
})();
// true = bloqueado (e mostra o aviso). Usado em tudo que cria ou muda dados.
function planoBloqueiaEdicao() {
  if (!obterPlano().somenteLeitura) return false;
  alert(MSG_TESTE_ACABOU_APP);
  return true;
}
// Gráficos (comparativo do Financeiro e veículos por mês do Painel):
// só quem assinou Trimestral (90 dias), Anual (1 ano) ou Vitalício.
// Quem assinou só o Mensal (30 dias) não vê, porque usa por um mês só
// e não tem mês anterior para comparar. Admin sempre vê. Modo local
// (sem login) também vê, como hoje não há bloqueio sem conta.
const MSG_GRAFICOS_PLANOS = "Os gráficos de comparação estão disponíveis nos planos Trimestral e Anual.";
const DIA_MS = 24 * 60 * 60 * 1000;
function planoTemGraficos() {
  const p = obterPlano();
  if (!p || p.plano === "local") return true;
  if (p.isAdmin) return true;
  if (p.plano !== "premium") return false;
  if (!p.expiraEm) return true; // vitalício
  if (p.assinaturaCriadoEm) {
    const ini = new Date(p.assinaturaCriadoEm);
    const fim = new Date(p.expiraEm);
    if (!isNaN(ini) && !isNaN(fim)) return (fim - ini) >= 60 * DIA_MS;
    return false;
  }
  // Estado em cache antigo, sem assinaturaCriadoEm: se faltarem mais
  // de 60 dias para expirar, é Trimestral ou Anual.
  const fim = new Date(p.expiraEm);
  if (!isNaN(fim)) return (fim - Date.now()) > 60 * DIA_MS;
  return false;
}
function htmlSemGraficos() {
  return '<p class="muted">' + MSG_GRAFICOS_PLANOS + '</p><div class="form-actions"><button class="btn btn-primary" type="button" data-ver-planos>Ver planos</button></div>';
}
function ligarBotaoVerPlanos(raiz) {
  if (!raiz) return;
  raiz.querySelectorAll("[data-ver-planos]").forEach((b) => b.addEventListener("click", abrirPlanos));
}
function atualizarPlanoNaTela() {
  const p = obterPlano();
  const badge = document.getElementById("plano-badge");
  if (badge) {
    const texto = textoPlano(p);
    badge.textContent = texto;
    badge.classList.toggle("hidden", !texto);
    badge.classList.toggle("premium", p.plano === "premium");
    badge.classList.toggle("somente-leitura", !!p.somenteLeitura);
  }
  const status = document.getElementById("plano-status");
  if (status) {
    status.textContent = p.plano === "local"
      ? "Você está no modo local (sem login): sem bloqueio de plano. Entre com uma conta para usar a assinatura na nuvem."
      : textoPlano(p) + (p.somenteLeitura ? " — " + MSG_TESTE_ACABOU_APP : "");
  }
  const aviso = document.getElementById("aviso-plano");
  if (aviso) {
    aviso.textContent = p.somenteLeitura ? MSG_TESTE_ACABOU_APP : "";
    aviso.classList.toggle("hidden", !p.somenteLeitura);
  }
  const cardAdmin = document.getElementById("card-assinaturas");
  if (cardAdmin) {
    cardAdmin.classList.toggle("hidden", !p.isAdmin);
    if (p.isAdmin) renderListaAssinaturas();
  }
  const cardCupons = document.getElementById("card-cupons");
  if (cardCupons) {
    cardCupons.classList.toggle("hidden", !p.isAdmin);
    if (p.isAdmin) renderListaCupons();
  }
}
window.addEventListener("plano-atualizado", () => {
  atualizarPlanoNaTela();
  // O plano mudou: os gráficos aparecem ou somem conforme o plano.
  renderGraficoVeiculos();
  renderComparativoFinanceiro();
});
// Lista de assinaturas liberadas (só o administrador vê). Revogar apaga
// o documento: a conta volta ao teste (ou ao somente leitura).
async function renderListaAssinaturas() {
  const lista = document.getElementById("assinaturas-lista");
  if (!lista) return;
  const ao = window.OficinaAssinatura;
  if (!ao || !ao.listar) { lista.innerHTML = '<p class="muted">Login na nuvem não configurado.</p>'; return; }
  lista.innerHTML = '<p class="muted">Carregando assinaturas…</p>';
  try {
    const itens = await ao.listar();
    if (!itens.length) { lista.innerHTML = '<p class="muted">Nenhuma assinatura liberada ainda.</p>'; return; }
    const agora = new Date();
    lista.innerHTML = itens.map((a) => {
      const ativa = !a.expiraEm || new Date(a.expiraEm) > agora;
      return `<div class="assinatura-linha"><div><strong>${esc(a.email)}</strong><br><span class="muted">${a.expiraEm ? "até " + formatarDataCurta(a.expiraEm) : "Sem prazo (vitalício)"}${a.liberadoPor ? " · liberado por " + esc(a.liberadoPor) : ""}</span></div>
      <span class="badge ${ativa ? "pronto" : "cancelado"}">${ativa ? "Ativa" : "Expirada"}</span>
      <button class="btn btn-ghost btn-small" data-revogar-assinatura="${esc(a.email)}" type="button">Remover</button></div>`;
    }).join("");
    lista.querySelectorAll("[data-revogar-assinatura]").forEach((b) => b.addEventListener("click", async () => {
      const email = b.dataset.revogarAssinatura;
      if (!confirm("Remover a assinatura de " + email + "? A conta volta ao teste (ou ao somente leitura, se o teste já passou).")) return;
      try { await window.OficinaAssinatura.revogar(email); renderListaAssinaturas(); }
      catch (e) { alert("Não foi possível remover: " + (e && e.message ? e.message : "tente de novo.")); }
    }));
  } catch (e) {
    lista.innerHTML = '<p class="muted">Não foi possível carregar as assinaturas. Se for erro de permissão, publique as regras novas no Firebase Console (Firestore Database &gt; Regras &gt; Publicar).</p>';
  }
}
(function () {
  const form = document.getElementById("form-assinatura");
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = document.getElementById("assinaturas-msg");
    const email = document.getElementById("assinatura-email").value.trim();
    const prazo = document.getElementById("assinatura-prazo").value;
    const dias = prazo === "vitalicio" ? null : Number(prazo);
    if (msg) msg.textContent = "Liberando…";
    try {
      const r = await window.OficinaAssinatura.liberar(email, dias);
      if (msg) msg.textContent = "Assinatura liberada para " + r.email + (r.expiraEm ? " até " + formatarDataCurta(r.expiraEm) + "." : " (sem prazo).");
      form.reset();
      renderListaAssinaturas();
    } catch (err) {
      if (msg) msg.textContent = "Não foi possível liberar: " + (err && err.message ? err.message : "tente de novo.") + " Se for erro de permissão, publique as regras novas no Firebase Console (Firestore Database > Regras > Publicar).";
    }
  });
})();
atualizarPlanoNaTela();
// ---------- Cupons (só o administrador) ----------
// Criar, ativar/desativar e excluir cupons. A lista mostra código,
// desconto, usos/limite, validade e status. Quem grava é o
// firebase-sync.js (window.OficinaCupons); as regras do Firestore só
// deixam o admin escrever na coleção "cupons".
function statusCupom(c) {
  if (!c.ativo) return { texto: "Desativado", classe: "cancelado" };
  if (c.validade && new Date(c.validade) < new Date()) return { texto: "Vencido", classe: "cancelado" };
  if (c.limiteUsos != null && c.usos >= c.limiteUsos) return { texto: "Esgotado", classe: "cancelado" };
  return { texto: "Ativo", classe: "pronto" };
}

// ---------- Cupom de afiliado: conta de quem divulga ----------
// Comissão em % sobre o valor final pago pelo cliente (já com o
// desconto). Tudo em centavos, igual ao servidor (api/_cupom.js).
const TAXA_CARTAO_ESTIMATIVA = 0.042; // ~4,20% D+1 na InfinitePay (estimativa)
function contaCupomCentavos(tipo, valor, comissaoPct, precoCentavos, pctPlano) {
  const desconto = Math.min(
    pctPlano != null ? Math.round(precoCentavos * Math.max(0, Math.min(100, pctPlano)) / 100)
      : tipo === "porcentagem" ? Math.round(precoCentavos * Math.min(100, valor) / 100) : valor * 100,
    Math.max(0, precoCentavos - PRECO_MINIMO_CUPOM * 100)
  );
  const paga = precoCentavos - desconto;
  const comissao = Math.round(paga * Math.max(0, Math.min(100, comissaoPct)) / 100);
  const taxaCartao = Math.round(paga * TAXA_CARTAO_ESTIMATIVA);
  return {
    desconto, paga, comissao, taxaCartao,
    sobraPix: paga - comissao,
    sobraCartao: paga - comissao - taxaCartao
  };
}
function brlCentavos(c) { return brlValor((Number(c) || 0) / 100); }
// Simulador ao vivo no formulário: mostra, plano a plano, quanto o
// cliente paga, quanto ganha quem divulga e quanto sobra.
// Lê o modo de desconto do formulário do admin: "unico" (tipo/valor)
// ou "porPlano" (uma % para Mensal, Trimestral e Anual).
function modoDescontoFormulario() {
  const el = document.getElementById("cupom-modo-desconto");
  return el && el.value === "porPlano" ? "porPlano" : "unico";
}
function pctFormularioPlano(planoId) {
  const el = document.getElementById("cupom-desconto-" + planoId);
  const texto = el ? el.value.trim() : "";
  if (texto === "") return null;
  const pct = Math.round(Number(texto));
  return isNaN(pct) ? null : pct;
}
function atualizarModoDescontoFormulario() {
  const porPlano = modoDescontoFormulario() === "porPlano";
  const unico = document.getElementById("cupom-desconto-unico");
  const planos = document.getElementById("cupom-desconto-por-plano");
  if (unico) unico.classList.toggle("hidden", porPlano);
  if (planos) planos.classList.toggle("hidden", !porPlano);
}
function renderSimuladorCupom() {
  const caixa = document.getElementById("cupom-simulador");
  if (!caixa) return;
  const porPlano = modoDescontoFormulario() === "porPlano";
  const tipo = document.getElementById("cupom-tipo").value === "real" ? "real" : "porcentagem";
  const valor = Math.round(Number(document.getElementById("cupom-valor").value) || 0);
  const comissaoPct = Math.round(Number(document.getElementById("cupom-comissao").value) || 0);
  const nome = document.getElementById("cupom-afiliado").value.trim() || "Quem divulga";
  const temDesconto = porPlano
    ? Object.keys(PLANOS).some((id) => (pctFormularioPlano(id) || 0) > 0)
    : valor >= 1;
  if (!temDesconto) {
    caixa.innerHTML = "<h5>Simular a conta</h5><p class=\"muted\">Digite o desconto" +
      (porPlano ? " de cada plano" : "") + (comissaoPct > 0 ? " e a comissão" : "") +
      " e a conta de cada plano aparece aqui.</p>";
    return;
  }
  let aviso = "";
  const linhas = Object.keys(PLANOS).map((planoId) => {
    const plano = PLANOS[planoId];
    const precoCentavos = Math.round(plano.total * 100);
    const pctPlano = porPlano ? (pctFormularioPlano(planoId) || 0) : null;
    const c = contaCupomCentavos(tipo, valor, comissaoPct, precoCentavos, pctPlano);
    if (c.sobraPix <= 0) aviso = "⚠️ Atenção: com esses valores não sobra nada pra você no Pix. Diminua o desconto ou a comissão.";
    else if (!aviso && c.sobraPix < precoCentavos * 0.3) aviso = "⚠️ Atenção: desconto + comissão comem quase tudo — sobra menos de 30% do preço. Veja se compensa.";
    const comissaoTxt = comissaoPct > 0
      ? " · " + esc(nome) + " ganha " + brlCentavos(c.comissao) + " (" + comissaoPct + "%)"
      : "";
    return "<p><strong>" + plano.nome + "</strong> (" + brlValor(plano.total) +
      (porPlano ? ", −" + pctPlano + "%" : "") + "): cliente paga <strong>" +
      brlCentavos(c.paga) + "</strong>" + comissaoTxt +
      " · sobra pra você <strong>" + brlCentavos(c.sobraPix) + "</strong> no Pix" +
      " (no cartão, estimativa " + brlCentavos(c.sobraCartao) + ")</p>";
  }).join("");
  caixa.innerHTML = "<h5>Simular a conta</h5>" + linhas +
    (aviso ? "<p class=\"sim-aviso\">" + aviso + "</p>" : "") +
    "<p class=\"muted\">Pix sem taxa. Cartão é estimativa com taxa de ~4,20%.</p>";
}
async function renderListaCupons() {
  const lista = document.getElementById("cupons-lista");
  if (!lista) return;
  const oc = window.OficinaCupons;
  if (!oc || !oc.listar) { lista.innerHTML = '<p class="muted">Login na nuvem não configurado.</p>'; return; }
  lista.innerHTML = '<p class="muted">Carregando cupons…</p>';
  try {
    const itens = await oc.listar();
    if (!itens.length) { lista.innerHTML = '<p class="muted">Nenhum cupom criado ainda. Crie o primeiro no formulário acima.</p>'; return; }
    lista.innerHTML = itens.map((c) => {
      const st = statusCupom(c);
      const usos = c.usos + (c.limiteUsos != null ? " de " + c.limiteUsos + " usos" : " uso(s), sem limite");
      const validade = c.validade ? "válido até " + formatarDataCurta(c.validade) : "sem validade";
      let afiliado = "";
      if (c.comissaoPct > 0 || c.afiliadoNome) {
        const aPagar = Math.max(0, (c.comissaoCentavos || 0) - (c.comissaoPagaCentavos || 0));
        afiliado = `<br><span class="cupom-resumo">Divulgação: <strong>${esc(c.afiliadoNome || "sem nome")}</strong> ganha ${c.comissaoPct}% de cada venda · ${c.usos} venda(s) · total vendido ${brlCentavos(c.vendasCentavos)} · comissão acumulada ${brlCentavos(c.comissaoCentavos)} · já pago ${brlCentavos(c.comissaoPagaCentavos)}${c.comissaoPagaEm ? " (último em " + formatarDataCurta(c.comissaoPagaEm) + ")" : ""} · <strong>a pagar ${brlCentavos(aPagar)}</strong></span>`;
      }
      const aPagar = Math.max(0, (c.comissaoCentavos || 0) - (c.comissaoPagaCentavos || 0));
      return `<div class="cupom-linha"><div><strong>${esc(c.codigo)}</strong> — ${esc(textoDescontoCupom(c))}<br><span class="muted">${usos} · ${validade}</span>${afiliado}</div>
      <span class="badge ${st.classe}">${st.texto}</span>
      <button class="btn btn-ghost btn-small" data-editar-cupom="${esc(c.codigo)}" type="button">Editar</button>
      ${aPagar > 0 ? `<button class="btn btn-ghost btn-small" data-pagar-comissao="${esc(c.codigo)}" type="button">Marcar comissão como paga</button>` : ""}
      <button class="btn btn-ghost btn-small" data-alternar-cupom="${esc(c.codigo)}" data-ativo="${c.ativo ? "1" : ""}" type="button">${c.ativo ? "Desativar" : "Ativar"}</button>
      <button class="btn btn-ghost btn-small" data-excluir-cupom="${esc(c.codigo)}" type="button">Excluir</button></div>`;
    }).join("");
    lista.querySelectorAll("[data-editar-cupom]").forEach((b) => b.addEventListener("click", () => {
      const c = itens.find((x) => x.codigo === b.dataset.editarCupom);
      if (c) preencherFormularioCupom(c);
    }));
    lista.querySelectorAll("[data-pagar-comissao]").forEach((b) => b.addEventListener("click", async () => {
      const codigo = b.dataset.pagarComissao;
      const c = itens.find((x) => x.codigo === codigo);
      const aPagar = c ? Math.max(0, (c.comissaoCentavos || 0) - (c.comissaoPagaCentavos || 0)) : 0;
      if (!confirm("Marcar " + brlCentavos(aPagar) + " de comissão do cupom " + codigo + " como pago? O histórico de vendas continua guardado e o a pagar volta a zero.")) return;
      try {
        await window.OficinaCupons.marcarComissaoPaga(codigo);
        const msg = document.getElementById("cupons-msg");
        if (msg) msg.textContent = "Comissão do cupom " + codigo + " marcada como paga (" + brlCentavos(aPagar) + ").";
        renderListaCupons();
      } catch (e) { alert("Não foi possível marcar a comissão como paga: " + (e && e.message ? e.message : "tente de novo.")); }
    }));
    lista.querySelectorAll("[data-alternar-cupom]").forEach((b) => b.addEventListener("click", async () => {
      const codigo = b.dataset.alternarCupom;
      const ativar = !b.dataset.ativo;
      try { await window.OficinaCupons.alternarAtivo(codigo, ativar); renderListaCupons(); }
      catch (e) { alert("Não foi possível " + (ativar ? "ativar" : "desativar") + " o cupom: " + (e && e.message ? e.message : "tente de novo.")); }
    }));
    lista.querySelectorAll("[data-excluir-cupom]").forEach((b) => b.addEventListener("click", async () => {
      const codigo = b.dataset.excluirCupom;
      if (!confirm("Excluir o cupom " + codigo + "? Quem já pagou com ele não é afetado, mas ninguém mais consegue usar esse código.")) return;
      try { await window.OficinaCupons.excluir(codigo); renderListaCupons(); }
      catch (e) { alert("Não foi possível excluir o cupom: " + (e && e.message ? e.message : "tente de novo.")); }
    }));
  } catch (e) {
    lista.innerHTML = '<p class="muted">Não foi possível carregar os cupons. Se for erro de permissão, publique as regras novas no Firebase Console (Banco de dados Firestore &gt; Regras &gt; Publicar).</p>';
  }
}

let cupomEditando = null; // código do cupom em edição, ou null (criando)
function preencherFormularioCupom(c) {
  cupomEditando = c.codigo;
  const codigoEl = document.getElementById("cupom-codigo");
  codigoEl.value = c.codigo;
  codigoEl.readOnly = true;
  document.getElementById("cupom-modo-desconto").value = cupomPorPlano(c) ? "porPlano" : "unico";
  document.getElementById("cupom-tipo").value = c.tipo;
  document.getElementById("cupom-valor").value = c.valor;
  document.getElementById("cupom-desconto-mensal").value = c.descontoMensal == null ? "" : c.descontoMensal;
  document.getElementById("cupom-desconto-trimestral").value = c.descontoTrimestral == null ? "" : c.descontoTrimestral;
  document.getElementById("cupom-desconto-anual").value = c.descontoAnual == null ? "" : c.descontoAnual;
  atualizarModoDescontoFormulario();
  document.getElementById("cupom-afiliado").value = c.afiliadoNome || "";
  document.getElementById("cupom-comissao").value = c.comissaoPct > 0 ? c.comissaoPct : "";
  document.getElementById("cupom-validade").value = c.validade ? c.validade.slice(0, 10) : "";
  document.getElementById("cupom-limite").value = c.limiteUsos == null ? "" : c.limiteUsos;
  document.getElementById("btn-salvar-cupom").textContent = "Salvar alterações do cupom " + c.codigo;
  document.getElementById("btn-cancelar-edicao-cupom").classList.remove("hidden");
  const msg = document.getElementById("cupons-msg");
  if (msg) msg.textContent = "Editando o cupom " + c.codigo + ": ajuste o desconto, quem divulga e a comissão, confira a conta no simulador e salve. O código não muda.";
  renderSimuladorCupom();
  document.getElementById("form-cupom").scrollIntoView({ behavior: "smooth", block: "center" });
}
function sairEdicaoCupom(form) {
  cupomEditando = null;
  const codigoEl = document.getElementById("cupom-codigo");
  codigoEl.readOnly = false;
  document.getElementById("btn-salvar-cupom").textContent = "Criar cupom";
  document.getElementById("btn-cancelar-edicao-cupom").classList.add("hidden");
  if (form) form.reset();
  atualizarModoDescontoFormulario();
  renderSimuladorCupom();
}
(function () {
  const form = document.getElementById("form-cupom");
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = document.getElementById("cupons-msg");
    const dizer = (t) => { if (msg) msg.textContent = t; };
    const codigo = normalizarCodigoCupom(document.getElementById("cupom-codigo").value);
    const porPlano = modoDescontoFormulario() === "porPlano";
    let tipo = document.getElementById("cupom-tipo").value === "real" ? "real" : "porcentagem";
    let valor = Math.round(Number(document.getElementById("cupom-valor").value));
    const descontoMensal = porPlano ? pctFormularioPlano("mensal") : null;
    const descontoTrimestral = porPlano ? pctFormularioPlano("trimestral") : null;
    const descontoAnual = porPlano ? pctFormularioPlano("anual") : null;
    const validadeData = document.getElementById("cupom-validade").value;
    const limiteTexto = document.getElementById("cupom-limite").value.trim();
    const limiteUsos = limiteTexto === "" ? null : Math.round(Number(limiteTexto));
    const afiliadoNome = document.getElementById("cupom-afiliado").value.trim();
    const comissaoTexto = document.getElementById("cupom-comissao").value.trim();
    const comissaoPct = comissaoTexto === "" ? 0 : Math.round(Number(comissaoTexto));

    if (!/^[A-Z0-9]{3,20}$/.test(codigo)) {
      dizer("Código inválido: use de 3 a 20 letras e números, sem espaços (ex.: OFICINA10).");
      return;
    }
    if (porPlano) {
      const pcts = [descontoMensal, descontoTrimestral, descontoAnual];
      if (pcts.some((p) => p == null || !Number.isInteger(p) || p < 0 || p > 100)) {
        dizer("Desconto por plano inválido: preencha Mensal, Trimestral e Anual com números inteiros de 0 a 100 (%). Use 0 no plano sem desconto.");
        return;
      }
      if (!pcts.some((p) => p > 0)) {
        dizer("Desconto por plano inválido: pelo menos um plano precisa ter desconto maior que zero.");
        return;
      }
      // tipo/valor ficam só como reserva para versão antiga do app;
      // quem manda no cálculo são os três campos por plano.
      tipo = "porcentagem";
      valor = Math.max(descontoMensal, descontoTrimestral, descontoAnual);
    } else {
      if (!Number.isInteger(valor) || valor < 1) {
        dizer("Valor do desconto inválido: digite um número inteiro maior que zero.");
        return;
      }
      if (tipo === "porcentagem" && valor > 100) {
        dizer("Desconto em porcentagem vai até 100%. Para desconto maior, use o tipo Valor em R$.");
        return;
      }
    }
    if (!Number.isInteger(comissaoPct) || comissaoPct < 0 || comissaoPct > 100) {
      dizer("Comissão inválida: digite um número inteiro de 0 a 100 (%), ou deixe vazio para cupom sem comissão.");
      return;
    }
    if (limiteUsos != null && (!Number.isInteger(limiteUsos) || limiteUsos < 1)) {
      dizer("Limite de usos inválido: deixe vazio para sem limite, ou digite um número inteiro a partir de 1.");
      return;
    }
    let validade = null;
    if (validadeData) {
      // Vale até o fim do dia escolhido, no horário de quem criou.
      const fim = new Date(validadeData + "T23:59:59");
      if (isNaN(fim)) { dizer("Data de validade inválida."); return; }
      validade = fim.toISOString();
    }
    const dados = { codigo, tipo, valor, descontoMensal, descontoTrimestral, descontoAnual, validade, limiteUsos, afiliadoNome, comissaoPct };
    const resumoDesconto = textoDescontoCupom(dados) + (porPlano ? "" : " em qualquer plano");
    const resumoAfiliado = comissaoPct > 0
      ? " Quem divulga (" + (afiliadoNome || "sem nome") + ") ganha " + comissaoPct + "% de cada venda com esse cupom."
      : "";
    dizer(cupomEditando ? "Salvando alterações…" : "Criando cupom…");
    try {
      if (cupomEditando) {
        await window.OficinaCupons.atualizar(cupomEditando, dados);
        dizer("Cupom " + codigo + " atualizado: " + resumoDesconto + "." + resumoAfiliado);
        sairEdicaoCupom(form);
      } else {
        await window.OficinaCupons.criar(dados);
        dizer("Cupom " + codigo + " criado: " + resumoDesconto + ". É só passar o código para o cliente digitar na tela de planos." + resumoAfiliado);
        form.reset();
        atualizarModoDescontoFormulario();
        renderSimuladorCupom();
      }
      renderListaCupons();
    } catch (err) {
      dizer("Não foi possível " + (cupomEditando ? "salvar o cupom" : "criar o cupom") + ": " + (err && err.message ? err.message : "tente de novo.") +
        " Se for erro de permissão, publique as regras novas no Firebase Console (Banco de dados Firestore > Regras > Publicar).");
    }
  });
  ["cupom-tipo", "cupom-valor", "cupom-afiliado", "cupom-comissao",
   "cupom-desconto-mensal", "cupom-desconto-trimestral", "cupom-desconto-anual"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) { el.addEventListener("input", renderSimuladorCupom); el.addEventListener("change", renderSimuladorCupom); }
  });
  const modoEl = document.getElementById("cupom-modo-desconto");
  if (modoEl) modoEl.addEventListener("change", () => { atualizarModoDescontoFormulario(); renderSimuladorCupom(); });
  atualizarModoDescontoFormulario();
  const btnCancelar = document.getElementById("btn-cancelar-edicao-cupom");
  if (btnCancelar) btnCancelar.addEventListener("click", () => sairEdicaoCupom(form));
  renderSimuladorCupom();
})();

function clienteNome(id) { const c = db.clientes.find((x) => x.id === id); return c ? c.nome : "—"; }
function fornecedorNome(id) {
  if (!id) return "";
  const f = (db.fornecedores || []).find((x) => x.id === id);
  return f ? f.nome : "";
}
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
  $("#stat-veiculos").textContent = (db.veiculos || []).length;
  renderGraficoVeiculos();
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

// ---------- Gráfico mensal de veículos atendidos (Painel) ----------
// Aceita data ISO ("2026-12-11T...") e data em pt-BR ("11/12/2026").
// Ordens sem data válida são ignoradas.
function parseDataOrdem(str) {
  if (!str || typeof str !== "string") return null;
  let d = new Date(str);
  if (!isNaN(d)) return d;
  const m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    d = new Date(+m[3], +m[2] - 1, +m[1]);
    if (!isNaN(d)) return d;
  }
  return null;
}
function renderGraficoVeiculos() {
  const el = $("#grafico-veiculos");
  const totalEl = $("#grafico-veiculos-total");
  if (!el) return;
  if (!planoTemGraficos()) {
    el.innerHTML = htmlSemGraficos();
    ligarBotaoVerPlanos(el);
    if (totalEl) totalEl.textContent = "";
    return;
  }
  const agora = new Date();
  const meses = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1);
    meses.push({
      chave: d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"),
      rotulo: d.toLocaleDateString("pt-BR", { month: "long" }),
      veiculos: new Set()
    });
  }
  // Ordens da mecânica e da estética. A ordem da mecânica não guardava
  // data de criação até agora, então para as antigas usa a data de
  // entrega (entregueEm), quando houver; as novas já nascem com data.
  const todas = [...(db.ordens || []), ...(db.esteticaOrdens || [])];
  todas.forEach((o) => {
    const dt = parseDataOrdem(o.data) || parseDataOrdem(o.entregueEm);
    if (!dt || !o.veiculoId) return;
    const chave = dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0");
    const m = meses.find((x) => x.chave === chave);
    if (m) m.veiculos.add(o.veiculoId);
  });
  const valores = meses.map((m) => m.veiculos.size);
  const total = valores.reduce((s, v) => s + v, 0);
  const max = Math.max(1, ...valores);
  el.innerHTML = meses.map((m, i) => `<div class="grafico-linha"><span class="grafico-rotulo">${esc(m.rotulo)}</span><div class="grafico-trilho"><div class="grafico-barra" style="width:${Math.round((valores[i] / max) * 100)}%;background:var(--laranja, #f97316)"></div></div><span class="grafico-valor">${valores[i]} ${valores[i] === 1 ? "veículo" : "veículos"}</span></div>`).join("");
  if (totalEl) totalEl.textContent = "Total nos últimos 6 meses: " + total + (total === 1 ? " veículo" : " veículos") + " atendidos.";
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
    if (planoBloqueiaEdicao()) return;
    if (!confirm("Excluir este cliente e seus veículos e ordens?")) return;
    const id = b.dataset.excluirCliente;
    const vids = db.veiculos.filter((v) => v.clienteId === id).map((v) => v.id);
    db.clientes = db.clientes.filter((c) => c.id !== id);
    db.veiculos = db.veiculos.filter((v) => v.clienteId !== id);
    db.ordens = db.ordens.filter((o) => !vids.includes(o.veiculoId));
    db.esteticaOrdens = (db.esteticaOrdens || []).filter((o) => !vids.includes(o.veiculoId));
    // O vínculo do cliente nos serviços de estética é limpo, sem apagar o serviço.
    (db.estetica || []).forEach((s) => { if (s.clienteId === id) { s.clienteId = ""; s.veiculoId = ""; } });
    save(db); renderAll();
  }));
}

// ---------- Fornecedores ----------
let buscaFornecedor = "";
let fornecedorEditando = null;
function renderFornecedores() {
  const lista = $("#fornecedores-list");
  const fornecedores = (db.fornecedores || []).filter((f) =>
    !buscaFornecedor || (f.nome || "").toLowerCase().includes(buscaFornecedor.toLowerCase()));
  if (!(db.fornecedores || []).length) {
    lista.innerHTML = '<div class="empty">Nenhum fornecedor cadastrado ainda. Cadastre quem vende suas peças — se uma peça der defeito, você já sabe onde trocar.</div>';
    return;
  }
  if (!fornecedores.length) {
    lista.innerHTML = '<div class="empty">Nenhum fornecedor com esse nome.</div>';
    return;
  }
  lista.innerHTML = fornecedores.map((f) => {
    const emUso = db.ordens.some((o) => (o.itens || []).some((it) => it.fornecedorId === f.id));
    return `<div class="card"><div class="item-head"><strong>${esc(f.nome)}</strong><span>${esc(f.telefone || "")}</span></div>
      <p class="muted">${f.cnpj ? "CNPJ: " + esc(f.cnpj) + " · " : ""}${esc(f.email || "")}</p>
      <p class="muted">${esc(f.endereco || "")}</p>
      ${f.obs ? `<p>${esc(f.obs)}</p>` : ""}
      ${emUso ? '<p class="muted">Usado em orçamentos.</p>' : ""}
      <div class="form-actions">
        <button class="btn btn-ghost btn-small" data-editar-fornecedor="${f.id}" type="button">Editar</button>
        <button class="btn btn-ghost btn-small" data-excluir-fornecedor="${f.id}" type="button">Excluir</button>
      </div></div>`;
  }).join("");
  lista.querySelectorAll("[data-editar-fornecedor]").forEach((b) => b.addEventListener("click", () => {
    if (planoBloqueiaEdicao()) return;
    const f = (db.fornecedores || []).find((x) => x.id === b.dataset.editarFornecedor);
    if (!f) return;
    fornecedorEditando = f.id;
    $("#f-nome").value = f.nome || "";
    $("#f-cnpj").value = f.cnpj || "";
    $("#f-telefone").value = f.telefone || "";
    $("#f-email").value = f.email || "";
    $("#f-endereco").value = f.endereco || "";
    $("#f-obs").value = f.obs || "";
    toggleForm("#form-fornecedor", true);
    $("#f-nome").focus();
  }));
  lista.querySelectorAll("[data-excluir-fornecedor]").forEach((b) => b.addEventListener("click", () => {
    if (planoBloqueiaEdicao()) return;
    if (!confirm("Excluir este fornecedor? As peças que usavam ele ficam sem fornecedor.")) return;
    const id = b.dataset.excluirFornecedor;
    db.fornecedores = (db.fornecedores || []).filter((f) => f.id !== id);
    db.ordens.forEach((o) => (o.itens || []).forEach((it) => { if (it.fornecedorId === id) it.fornecedorId = ""; }));
    save(db); renderAll();
  }));
}
// ---------- Estética Automotiva e Funilaria e Pintura ----------
const CATEGORIAS_ESTETICA = ["Estética Automotiva", "Funilaria", "Pintura"];
let buscaEstetica = "";
let esteticaEditando = null;
let esteticaOrdemAberta = null;
let esteticaUsarServico = null;
// Serviços pré-selecionados no formulário de nova ordem de serviço
// (quando vem do botão "Usar na ordem" de um serviço do catálogo).
let esteticaOrdemServicos = [];
function formatarDuracao(min) {
  const m = Number(min) || 0;
  if (m <= 0) return "—";
  if (m < 60) return m + " min";
  const h = Math.floor(m / 60), resto = m % 60;
  return resto ? h + "h " + resto + " min" : h + "h";
}
// Preenche os seletores de cliente e veículo do formulário de estética.
// O seletor de veículo mostra só os veículos do cliente escolhido.
function preencherSelectsEstetica(clienteId, veiculoId) {
  const selC = $("#e-cliente"), selV = $("#e-veiculo");
  if (!selC || !selV) return;
  const cid = clienteId || "";
  selC.innerHTML = `<option value="">Sem cliente vinculado</option>` + db.clientes.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join("");
  selC.value = cid;
  const veiculos = cid ? db.veiculos.filter((v) => v.clienteId === cid) : [];
  selV.innerHTML = veiculos.length
    ? `<option value="">Sem veículo vinculado</option>` + veiculos.map((v) => `<option value="${v.id}">${veiculoLabel(v)}</option>`).join("")
    : `<option value="">${cid ? "Este cliente não tem veículo cadastrado" : "Escolha um cliente primeiro"}</option>`;
  selV.value = veiculoId || "";
  selV.disabled = !veiculos.length;
}
function renderEstetica() {
  const lista = $("#estetica-list");
  if (!lista) return;
  const busca = buscaEstetica.toLowerCase();
  const servicos = (db.estetica || []).filter((s) =>
    !buscaEstetica
    || (s.nome || "").toLowerCase().includes(busca)
    || clienteNome(s.clienteId || "").toLowerCase().includes(busca));
  if (!(db.estetica || []).length) {
    lista.innerHTML = '<div class="empty">Nenhum serviço de estética, funilaria ou pintura cadastrado ainda. Cadastre os serviços que você oferece — depois é só usar na ordem de serviço do cliente.</div>';
    return;
  }
  if (!servicos.length) {
    lista.innerHTML = '<div class="empty">Nenhum serviço com esse nome ou cliente.</div>';
    return;
  }
  lista.innerHTML = servicos.map((s) => {
    const cliente = (db.clientes || []).find((c) => c.id === (s.clienteId || ""));
    const veiculo = veiculoDe(s.veiculoId || "");
    const vinculo = cliente
      ? `Cliente: ${esc(cliente.nome)}${veiculo ? ` · ${veiculoLabel(veiculo)}` : ""}`
      : "Sem cliente vinculado";
    return `<div class="card"><div class="item-head"><strong>${esc(s.nome)}</strong><span class="badge">${esc(s.categoria || "")}</span></div>
      <p><strong>${brl(Number(s.preco) || 0)}</strong> <span class="muted">· ${formatarDuracao(s.duracao)}</span></p>
      <p class="muted">${vinculo}</p>
      ${s.descricao ? `<p class="muted">${esc(s.descricao)}</p>` : ""}
      <div class="form-actions">
        <button class="btn btn-primary btn-small" data-usar-ordem="${s.id}" type="button">Usar na ordem</button>
        <button class="btn btn-ghost btn-small" data-editar-estetica="${s.id}" type="button">Editar</button>
        <button class="btn btn-ghost btn-small" data-excluir-estetica="${s.id}" type="button">Excluir</button>
      </div></div>`;
  }).join("");
  lista.querySelectorAll("[data-editar-estetica]").forEach((b) => b.addEventListener("click", () => {
    if (planoBloqueiaEdicao()) return;
    const s = (db.estetica || []).find((x) => x.id === b.dataset.editarEstetica);
    if (!s) return;
    esteticaEditando = s.id;
    $("#e-nome").value = s.nome || "";
    $("#e-categoria").value = CATEGORIAS_ESTETICA.includes(s.categoria) ? s.categoria : CATEGORIAS_ESTETICA[0];
    $("#e-preco").value = s.preco ?? "";
    $("#e-duracao").value = s.duracao ?? "";
    $("#e-desc").value = s.descricao || "";
    preencherSelectsEstetica(s.clienteId || "", s.veiculoId || "");
    toggleForm("#form-estetica", true);
    $("#e-nome").focus();
  }));
  lista.querySelectorAll("[data-excluir-estetica]").forEach((b) => b.addEventListener("click", () => {
    if (planoBloqueiaEdicao()) return;
    const s = (db.estetica || []).find((x) => x.id === b.dataset.excluirEstetica);
    if (!confirm("Excluir o serviço \"" + (s ? s.nome : "") + "\"? Ele não poderá mais ser usado em ordens de serviço (os serviços já incluídos em ordens não mudam).")) return;
    db.estetica = (db.estetica || []).filter((x) => x.id !== b.dataset.excluirEstetica);
    save(db); renderAll();
  }));
  lista.querySelectorAll("[data-usar-ordem]").forEach((b) => b.addEventListener("click", () => {
    abrirUsarNaOrdem(b.dataset.usarOrdem);
  }));
}
// ---------- Ordens de serviço (próprias, separadas da mecânica) ----------
// Uma estética / funilaria e pintura usa o site do mesmo jeito que uma
// oficina: com as PRÓPRIAS ordens. Os serviços do catálogo nunca entram
// na ordem de serviço da mecânica nem no Painel dela.
// Abre o seletor para usar o serviço: numa ordem de serviço aberta
// ou numa nova ordem de serviço já com ele incluído.
function abrirUsarNaOrdem(servicoId) {
  if (planoBloqueiaEdicao()) return;
  const s = (db.estetica || []).find((x) => x.id === servicoId);
  if (!s) return;
  esteticaUsarServico = s.id;
  const abertas = (db.esteticaOrdens || []).filter((o) => ["aguardando", "em-andamento", "pronto"].includes(o.status));
  const sel = $("#estetica-usar-select");
  if (sel) {
    sel.innerHTML = `<option value="">Nova ordem de serviço</option>` + abertas.map((o) => {
      const v = veiculoDe(o.veiculoId);
      return `<option value="${o.id}">Ordem #${o.numero} — ${veiculoLabel(v)} (${esc(clienteNome(o.clienteId || (v ? v.clienteId : "")))})</option>`;
    }).join("");
  }
  const titulo = $("#estetica-usar-titulo");
  if (titulo) titulo.textContent = "Usar \"" + s.nome + "\" (" + brl(Number(s.preco) || 0) + ") em qual ordem de serviço?";
  const dlg = document.getElementById("dialog-estetica-usar");
  if (dlg && typeof dlg.showModal === "function") dlg.showModal();
}
// Preenche os seletores de cliente e veículo do formulário de ordem de serviço.
function preencherSelectsEsteticaOrdem(clienteId, veiculoId) {
  const selC = $("#eo-cliente"), selV = $("#eo-veiculo");
  if (!selC || !selV) return;
  const cid = clienteId || "";
  selC.innerHTML = db.clientes.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join("");
  selC.value = cid;
  const veiculos = cid ? db.veiculos.filter((v) => v.clienteId === cid) : [];
  selV.innerHTML = veiculos.length
    ? veiculos.map((v) => `<option value="${v.id}">${veiculoLabel(v)}</option>`).join("")
    : `<option value="">${cid ? "Este cliente não tem veículo cadastrado" : "Escolha um cliente primeiro"}</option>`;
  selV.value = veiculoId || "";
  selV.disabled = !veiculos.length;
}
// Lista de serviços do catálogo com checkbox no formulário de ordem.
function renderEsteticaOrdemServicos() {
  const el = $("#estetica-ordem-servicos");
  if (!el) return;
  const servicos = db.estetica || [];
  if (!servicos.length) {
    el.innerHTML = '<p class="muted">Nenhum serviço cadastrado ainda. Cadastre um serviço no catálogo acima primeiro.</p>';
  } else {
    el.innerHTML = servicos.map((s) => `<label class="check-linha"><input type="checkbox" data-servico-ordem="${s.id}" ${esteticaOrdemServicos.includes(s.id) ? "checked" : ""}> ${esc(s.nome)} <span class="muted">· ${esc(s.categoria || "")} · ${brl(Number(s.preco) || 0)}</span></label>`).join("");
    el.querySelectorAll("[data-servico-ordem]").forEach((cb) => cb.addEventListener("change", () => {
      esteticaOrdemServicos = [...el.querySelectorAll("[data-servico-ordem]:checked")].map((x) => x.dataset.servicoOrdem);
      atualizarTotalEsteticaOrdem();
    }));
  }
  atualizarTotalEsteticaOrdem();
}
function lerDescontoEsteticaOrdem() {
  const tipoEl = $("#eo-desconto-tipo");
  const valorEl = $("#eo-desconto");
  const tipo = tipoEl && tipoEl.value === "porcentagem" ? "porcentagem" : "real";
  const valor = Math.round(Number(valorEl ? valorEl.value : 0) || 0);
  return {
    descontoTipo: tipo,
    desconto: tipo === "porcentagem" ? Math.max(0, Math.min(100, valor)) : Math.max(0, valor)
  };
}
function resetarDescontoEsteticaOrdem() {
  const tipoEl = $("#eo-desconto-tipo");
  const valorEl = $("#eo-desconto");
  const unidadeEl = $("#eo-desconto-unidade");
  if (tipoEl) tipoEl.value = "real";
  if (valorEl) { valorEl.value = "0"; valorEl.removeAttribute("max"); }
  if (unidadeEl) unidadeEl.textContent = "R$";
}
function atualizarTotalEsteticaOrdem() {
  const el = $("#eo-total");
  if (!el) return;
  const subtotal = esteticaOrdemServicos.reduce((s, id) => {
    const sv = (db.estetica || []).find((x) => x.id === id);
    return s + (sv ? Number(sv.preco) || 0 : 0);
  }, 0);
  const { descontoTipo, desconto } = lerDescontoEsteticaOrdem();
  const valorDesconto = Math.round(descontoTipo === "porcentagem"
    ? Math.min(subtotal, subtotal * Math.max(0, Math.min(100, desconto)) / 100)
    : Math.max(0, desconto));
  const subEl = $("#eo-subtotal");
  const descEl = $("#eo-desconto-valor");
  if (subEl) subEl.textContent = brl(subtotal);
  if (descEl) descEl.textContent = "− " + brl(valorDesconto);
  el.textContent = brl(Math.max(0, subtotal - valorDesconto));
}
function renderEsteticaOrdens() {
  const lista = $("#estetica-ordens-list");
  if (!lista) return;
  const ordens = [...(db.esteticaOrdens || [])].sort((a, b) => b.numero - a.numero);
  if (!ordens.length) {
    lista.innerHTML = '<div class="empty">Nenhuma ordem de serviço ainda. Toque em “+ Nova ordem de serviço” e escolha os serviços do catálogo.</div>';
  } else {
    lista.innerHTML = ordens.map((o) => {
      const v = veiculoDe(o.veiculoId);
      return `<div class="card"><div class="item-head"><strong>Ordem #${o.numero} — ${veiculoLabel(v)}</strong><span class="badge ${o.status}">${STATUS_ESTETICA[o.status] || o.status}</span></div>
        <p>${esc(clienteNome(o.clienteId || (v ? v.clienteId : "")))} · ${(o.servicos || []).length} serviço(s)</p>
        <p class="muted">Total: <strong>${brl(totalEstetica(o))}</strong>${o.data ? ` · ${new Date(o.data).toLocaleDateString("pt-BR")}` : ""}</p>
        <div class="form-actions">
          <button class="btn btn-primary btn-small" data-abrir-estetica-ordem="${o.id}" type="button">Abrir</button>
          <button class="btn btn-ghost btn-small" data-excluir-estetica-ordem="${o.id}" type="button">Excluir</button>
        </div></div>`;
    }).join("");
    lista.querySelectorAll("[data-abrir-estetica-ordem]").forEach((b) => b.addEventListener("click", () => { esteticaOrdemAberta = b.dataset.abrirEsteticaOrdem; renderDetalheEstetica(); }));
    lista.querySelectorAll("[data-excluir-estetica-ordem]").forEach((b) => b.addEventListener("click", () => {
      if (planoBloqueiaEdicao()) return;
      if (!confirm("Excluir esta ordem de serviço?")) return;
      db.esteticaOrdens = (db.esteticaOrdens || []).filter((o) => o.id !== b.dataset.excluirEsteticaOrdem);
      if (esteticaOrdemAberta === b.dataset.excluirEsteticaOrdem) esteticaOrdemAberta = null;
      save(db); renderAll();
    }));
  }
  renderDetalheEstetica();
}
function renderDetalheEstetica() {
  const el = $("#estetica-ordem-detalhe");
  if (!el) return;
  const o = (db.esteticaOrdens || []).find((x) => x.id === esteticaOrdemAberta);
  if (!o) { el.innerHTML = ""; return; }
  normalizarEsteticaOrdem(o);
  const t = totaisEstetica(o);
  const v = veiculoDe(o.veiculoId);
  el.innerHTML = `<div class="card">
    <div class="item-head"><h3>Ordem de serviço #${o.numero} — ${veiculoLabel(v)}</h3>
    <select id="det-est-status">${Object.entries(STATUS_ESTETICA).map(([k, label]) => `<option value="${k}" ${o.status === k ? "selected" : ""}>${label}</option>`).join("")}</select></div>
    <p class="muted">Cliente: ${esc(clienteNome(o.clienteId || (v ? v.clienteId : "")))}${o.data ? ` · ${new Date(o.data).toLocaleDateString("pt-BR")}` : ""}</p>
    <h4>Serviços</h4>
    ${o.servicos.length ? `<table><thead><tr><th>Serviço</th><th>Categoria</th><th>Qtd.</th><th>Preço un.</th><th>Subtotal</th><th></th></tr></thead><tbody>
      ${o.servicos.map((s, i) => `<tr><td>${esc(s.nome)}</td><td>${esc(s.categoria || "")}</td><td>${s.qtd}</td><td>${brl(s.preco)}</td><td>${brl(s.qtd * s.preco)}</td><td><button class="btn btn-ghost btn-small" data-remover-est-servico="${i}" type="button">Remover</button></td></tr>`).join("")}
    </tbody></table>` : '<p class="muted">Nenhum serviço ainda. Adicione um serviço do catálogo abaixo.</p>'}
    <form id="form-est-add-servico" class="form" style="margin-top:12px">
      <div class="row">
        <label>Serviço do catálogo <select id="det-est-add-servico">${(db.estetica || []).map((s) => `<option value="${s.id}">${esc(s.nome)} — ${brl(Number(s.preco) || 0)}</option>`).join("")}</select></label>
        <label>Qtd. <input id="det-est-add-qtd" type="number" min="1" step="1" value="1" required></label>
      </div>
      <button class="btn btn-primary" type="submit">Adicionar serviço</button>
    </form>
    <div class="row" style="margin-top:12px">
      <label>Desconto (<span id="det-est-desconto-unidade">${t.descontoTipo === "porcentagem" ? "%" : "R$"}</span>) <input id="det-est-desconto" type="number" min="0" step="1" ${t.descontoTipo === "porcentagem" ? 'max="100"' : ""} value="${o.desconto || 0}"></label>
      <label>Tipo de desconto <select id="det-est-desconto-tipo"><option value="real" ${t.descontoTipo !== "porcentagem" ? "selected" : ""}>R$ (valor fixo)</option><option value="porcentagem" ${t.descontoTipo === "porcentagem" ? "selected" : ""}>% (porcentagem)</option></select></label>
      <label>Observações <input id="det-est-obs" value="${esc(o.obs || "")}"></label>
    </div>
    <div class="totais">
      <div><span>Subtotal</span><span>${brl(t.subtotal)}</span></div>
      <div><span>Desconto${t.descontoTipo === "porcentagem" ? ` (${t.descontoValor}%)` : ""}</span><span>− ${brl(t.desconto)}</span></div>
      <div class="total"><span>Total</span><span>${brl(t.total)}</span></div>
    </div>
    <div class="form-actions" style="margin-top:12px">
      <button class="btn btn-primary" id="btn-salvar-detalhe-est" type="button">Salvar alterações</button>
      <button class="btn btn-primary" id="btn-compartilhar-pdf-est" type="button">📄 Compartilhar PDF</button>
      <button class="btn btn-ghost" id="btn-fechar-detalhe-est" type="button">Fechar</button>
    </div>
  </div>`;
  if (obterPlano().somenteLeitura) {
    el.querySelectorAll("input, select, textarea").forEach((c) => { c.disabled = true; });
    const nota = document.createElement("p");
    nota.className = "aviso-plano";
    nota.textContent = MSG_TESTE_ACABOU_APP;
    const cartao = el.querySelector(".card");
    if (cartao) cartao.prepend(nota);
  }
  $("#det-est-status").addEventListener("change", (e) => {
    if (planoBloqueiaEdicao()) { renderDetalheEstetica(); return; }
    o.status = e.target.value;
    save(db); renderAll(); esteticaOrdemAberta = o.id; renderDetalheEstetica();
  });
  el.querySelectorAll("[data-remover-est-servico]").forEach((b) => b.addEventListener("click", () => {
    if (planoBloqueiaEdicao()) return;
    o.servicos.splice(Number(b.dataset.removerEstServico), 1);
    save(db); renderAll(); esteticaOrdemAberta = o.id; renderDetalheEstetica();
  }));
  $("#form-est-add-servico").addEventListener("submit", (e) => {
    e.preventDefault();
    if (planoBloqueiaEdicao()) return;
    const s = (db.estetica || []).find((x) => x.id === $("#det-est-add-servico").value);
    if (!s) { alert("Cadastre um serviço no catálogo primeiro."); return; }
    o.servicos.push({ servicoId: s.id, nome: s.nome, categoria: s.categoria || "", preco: Number(s.preco) || 0, qtd: Math.max(1, Math.round(Number($("#det-est-add-qtd").value) || 1)) });
    save(db); renderAll(); esteticaOrdemAberta = o.id; renderDetalheEstetica();
  });
  $("#det-est-desconto-tipo").addEventListener("change", (e) => {
    const pct = e.target.value === "porcentagem";
    $("#det-est-desconto-unidade").textContent = pct ? "%" : "R$";
    const input = $("#det-est-desconto");
    input.step = "1";
    if (pct) { input.max = "100"; if (Number(input.value) > 100) input.value = "100"; }
    else input.removeAttribute("max");
  });
  function salvarDetalheEstetica() {
    if (planoBloqueiaEdicao()) return;
    o.descontoTipo = $("#det-est-desconto-tipo").value === "porcentagem" ? "porcentagem" : "real";
    const d = Math.round(Number($("#det-est-desconto").value) || 0);
    o.desconto = o.descontoTipo === "porcentagem" ? Math.max(0, Math.min(100, d)) : Math.max(0, d);
    o.obs = $("#det-est-obs").value.trim();
    save(db); renderAll(); esteticaOrdemAberta = o.id; renderDetalheEstetica();
    const btn = document.getElementById("btn-salvar-detalhe-est");
    if (btn) {
      btn.textContent = "Salvo ✓";
      setTimeout(() => { const b = document.getElementById("btn-salvar-detalhe-est"); if (b) b.textContent = "Salvar alterações"; }, 1200);
    }
  }
  $("#btn-salvar-detalhe-est").addEventListener("click", salvarDetalheEstetica);
  ["#det-est-desconto", "#det-est-desconto-tipo", "#det-est-obs"].forEach((sel) => {
    const campo = $(sel);
    if (campo) campo.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); salvarDetalheEstetica(); } });
  });
  const btnPdf = $("#btn-compartilhar-pdf-est");
  if (btnPdf) btnPdf.addEventListener("click", () => compartilharPdfOrcamento(ordemEsteticaComoOrcamento(o), btnPdf));
  $("#btn-fechar-detalhe-est").addEventListener("click", () => { esteticaOrdemAberta = null; renderDetalheEstetica(); });
}
// Monta a ordem de serviço no formato de orçamento da mecânica para
// reaproveitar o PDF (cliente, veículo, serviços e total). A ordem de
// estética em si nunca entra no PDF de uma ordem mecânica.
function ordemEsteticaComoOrcamento(eo) {
  return {
    numero: eo.numero,
    veiculoId: eo.veiculoId,
    problema: "Estética e Funilaria — serviços de estética, funilaria e pintura",
    previsao: "", kmEntrada: "", obs: eo.obs || "",
    desconto: Math.round(Number(eo.desconto) || 0), descontoTipo: eo.descontoTipo === "porcentagem" ? "porcentagem" : "real",
    itens: (eo.servicos || []).map((s) => ({ id: s.servicoId || uid(), tipo: "servico", descricao: s.nome, qtd: Number(s.qtd) || 1, preco: Number(s.preco) || 0, fornecedorId: "" })),
    checklist: { combustivel: "", itens: [] }
  };
}
// Máscara simples de CNPJ: 00.000.000/0000-00 (opcional — vazio é válido).
function formatarCnpj(valor) {
  const d = String(valor || "").replace(/\D/g, "").slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}
function cnpjValido(valor) {
  const d = String(valor || "").replace(/\D/g, "");
  return d === "" || d.length === 14;
}

// ---------- Financeiro (controle de gestão) ----------
// Entradas e saídas (fluxo de caixa), contas a pagar/receber
// (lançamentos pendentes) e lucro por ordem de serviço.
const CATEGORIAS_FINANCEIRO = ["Serviço", "Peça", "Aluguel", "Salário", "Fornecedor", "Outro"];
const FORMAS_PAGAMENTO = ["Pix", "Dinheiro", "Cartão", "Boleto", "Outro"];
let buscaFinanceiro = "";
let filtroTipoFinanceiro = "";
let financeiroEditando = null;
// Mês selecionado no formato AAAA-MM; vazio = todos os meses.
let financeMes = new Date().toISOString().slice(0, 7);
function normalizarFinanceiro(l) {
  if (!l || typeof l !== "object") return l;
  if (l.tipo !== "despesa") l.tipo = "receita";
  if (typeof l.descricao !== "string") l.descricao = "";
  if (!(Number(l.valor) > 0)) l.valor = 0;
  if (typeof l.data !== "string") l.data = "";
  if (typeof l.categoria !== "string" || !l.categoria) l.categoria = "Outro";
  if (typeof l.forma !== "string" || !l.forma) l.forma = "Outro";
  if (l.status !== "pendente") l.status = "pago";
  if (typeof l.vencimento !== "string") l.vencimento = "";
  if (typeof l.ordemId !== "string") l.ordemId = "";
  if (l.ordemOrigem !== "estetica") l.ordemOrigem = "mecanica";
  return l;
}
function hojeISO() { return new Date().toISOString().slice(0, 10); }
function estaVencido(l) {
  if (l.status === "pago") return false;
  const v = l.vencimento || l.data || "";
  return !!v && v < hojeISO();
}
function ordemFinanceiroLabel(l) {
  if (!l.ordemId) return "";
  if (l.ordemOrigem === "estetica") {
    const o = (db.esteticaOrdens || []).find((x) => x.id === l.ordemId);
    if (!o) return "";
    return `Ordem de serviço #${o.numero} (Estética) — ${veiculoLabel(veiculoDe(o.veiculoId))}`;
  }
  const o = (db.ordens || []).find((x) => x.id === l.ordemId);
  if (!o) return "";
  return `OS #${o.numero} — ${veiculoLabel(veiculoDe(o.veiculoId))}`;
}
function preencherSelectOrdemFinanceiro(sel) {
  if (!sel) return;
  const atual = sel.value || "";
  const mec = (db.ordens || []).map((o) => `<option value="mecanica:${o.id}">OS #${o.numero} — ${esc(veiculoLabel(veiculoDe(o.veiculoId)))} (Mecânica)</option>`).join("");
  const est = (db.esteticaOrdens || []).map((o) => `<option value="estetica:${o.id}">Ordem de serviço #${o.numero} — ${esc(veiculoLabel(veiculoDe(o.veiculoId)))} (Estética)</option>`).join("");
  sel.innerHTML = `<option value="">Sem ordem vinculada</option>` + mec + est;
  sel.value = atual;
}
function despesasDaOrdem(ordemId) {
  return (db.financeiro || [])
    .filter((l) => l.tipo === "despesa" && l.ordemId === ordemId)
    .reduce((s, l) => s + (Number(l.valor) || 0), 0);
}
// ---------- Comparativo: mês anterior × mês atual (Financeiro) ----------
// Barras em HTML/CSS, sem biblioteca externa. Só entram lançamentos pagos.
const MESES_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
function nomeMes(anoMes) {
  const partes = (anoMes || "").split("-");
  const a = Number(partes[0]), m = Number(partes[1]);
  if (!a || !m || m < 1 || m > 12) return anoMes || "";
  return MESES_PT[m - 1] + " de " + a;
}
function mesAnterior(anoMes) {
  const partes = (anoMes || "").split("-");
  const a = Number(partes[0]), m = Number(partes[1]);
  if (!a || !m) return anoMes;
  const d = new Date(a, m - 2, 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}
function totaisMesFinanceiro(anoMes) {
  const lanc = (db.financeiro || []).filter((l) => l.status === "pago" && (l.data || "").slice(0, 7) === anoMes);
  const entradas = lanc.filter((l) => l.tipo === "receita").reduce((s, l) => s + (Number(l.valor) || 0), 0);
  const saidas = lanc.filter((l) => l.tipo === "despesa").reduce((s, l) => s + (Number(l.valor) || 0), 0);
  return { entradas, saidas, saldo: entradas - saidas };
}
function renderComparativoFinanceiro() {
  const elGrafico = $("#comparativo-grafico");
  const elVar = $("#comparativo-variacao");
  const elSub = $("#comparativo-subtitulo");
  if (!elGrafico && !elVar && !elSub) return;
  if (!planoTemGraficos()) {
    if (elSub) elSub.textContent = "";
    if (elGrafico) { elGrafico.innerHTML = htmlSemGraficos(); ligarBotaoVerPlanos(elGrafico); }
    if (elVar) elVar.innerHTML = "";
    return;
  }
  // O "mês atual" é o mês selecionado; sem seleção, é o mês de hoje.
  const mesAtual = financeMes || new Date().toISOString().slice(0, 7);
  const mesAnt = mesAnterior(mesAtual);
  const ant = totaisMesFinanceiro(mesAnt);
  const atu = totaisMesFinanceiro(mesAtual);
  if (elSub) elSub.textContent = "Comparando " + nomeMes(mesAnt) + " com " + nomeMes(mesAtual) + " · só lançamentos pagos entram na conta.";
  if (elGrafico) {
    const max = Math.max(ant.entradas, ant.saidas, Math.abs(ant.saldo), atu.entradas, atu.saidas, Math.abs(atu.saldo), 1);
    const barra = (rotulo, valor, cor) => {
      const larg = valor > 0 ? Math.max(4, (Math.abs(valor) / max) * 100) : 0;
      return `<div class="grafico-linha"><span class="grafico-rotulo">${rotulo}</span><div class="grafico-trilho"><div class="grafico-barra" style="width:${larg}%;background:${cor}"></div></div><span class="grafico-valor">${brl(valor)}</span></div>`;
    };
    const grupo = (titulo, t) => `<div class="grafico-grupo"><h4>${esc(titulo)}</h4>`
      + barra("Entradas", t.entradas, "var(--verde)")
      + barra("Saídas", t.saidas, "var(--vermelho)")
      + barra("Saldo", t.saldo, "var(--laranja)") + `</div>`;
    elGrafico.innerHTML = grupo(nomeMes(mesAnt), ant) + grupo(nomeMes(mesAtual), atu);
  }
  if (elVar) {
    // Variação: seta e cor — para entradas e saldo, subir é bom (verde);
    // para saídas, subir é ruim (vermelho). Mês anterior zerado: só a diferença em R$.
    const linhaVariacao = (rotulo, anterior, atual, subirEhBom) => {
      const dif = atual - anterior;
      const seta = dif > 0 ? "▲" : dif < 0 ? "▼" : "—";
      const cor = dif === 0 ? "var(--muted)" : (dif > 0) === subirEhBom ? "var(--verde)" : "var(--vermelho)";
      const texto = anterior === 0
        ? (dif === 0 ? "sem variação" : `diferença de ${dif > 0 ? "+" : ""}${brl(dif)}`)
        : `${seta} ${((Math.abs(dif) / Math.abs(anterior)) * 100).toFixed(1).replace(".", ",")}% (${dif > 0 ? "+" : ""}${brl(dif)})`;
      return `<div><strong>${rotulo}:</strong> <span style="color:${cor};font-weight:700">${texto}</span></div>`;
    };
    elVar.innerHTML = linhaVariacao("Entradas", ant.entradas, atu.entradas, true)
      + linhaVariacao("Saídas", ant.saidas, atu.saidas, false)
      + linhaVariacao("Saldo", ant.saldo, atu.saldo, true);
  }
}
function renderFinanceiro() {
  const mesInput = $("#fin-mes");
  if (mesInput && !mesInput.value && financeMes) mesInput.value = financeMes;
  const mes = financeMes || "";
  const noMes = (l) => !mes || (l.data || "").slice(0, 7) === mes;
  const pagos = (db.financeiro || []).filter((l) => l.status === "pago" && noMes(l));
  const entradas = pagos.filter((l) => l.tipo === "receita").reduce((s, l) => s + (Number(l.valor) || 0), 0);
  const saidas = pagos.filter((l) => l.tipo === "despesa").reduce((s, l) => s + (Number(l.valor) || 0), 0);
  const elE = $("#fin-entradas"), elS = $("#fin-saidas"), elSaldo = $("#fin-saldo");
  if (elE) elE.textContent = brl(entradas);
  if (elS) elS.textContent = brl(saidas);
  if (elSaldo) elSaldo.textContent = brl(entradas - saidas);
  const elMes = $("#fin-mes-label");
  if (elMes) elMes.textContent = mes ? "Mês: " + mes.split("-").reverse().join("/") : "Todos os meses (só lançamentos pagos entram no saldo)";
  renderComparativoFinanceiro();

  // --- Lista de lançamentos (com busca e filtros) ---
  const lista = $("#financeiro-list");
  if (lista) {
    const busca = buscaFinanceiro.toLowerCase();
    const lanc = (db.financeiro || []).filter((l) =>
      noMes(l)
      && (!filtroTipoFinanceiro || l.tipo === filtroTipoFinanceiro)
      && (!buscaFinanceiro
        || (l.descricao || "").toLowerCase().includes(busca)
        || (l.categoria || "").toLowerCase().includes(busca)));
    if (!(db.financeiro || []).length) {
      lista.innerHTML = '<div class="empty">Nenhum lançamento ainda. Registre o que entra e o que sai — pagamentos de clientes, peças, aluguel, salário e mais.</div>';
    } else if (!lanc.length) {
      lista.innerHTML = '<div class="empty">Nenhum lançamento para esse mês, tipo ou busca.</div>';
    } else {
      lista.innerHTML = lanc.map((l) => {
        const ordem = ordemFinanceiroLabel(l);
        return `<div class="card"><div class="item-head"><strong>${esc(l.descricao)}</strong><span class="${l.tipo === "receita" ? "badge" : "badge"}">${l.tipo === "receita" ? "+" : "−"} ${brl(Number(l.valor) || 0)}</span></div>
          <p class="muted">${l.data || "—"} · ${esc(l.categoria)} · ${esc(l.forma)} · ${l.status === "pago" ? "Pago" : "Pendente"}${estaVencido(l) ? ' · <strong style="color:#b91c1c">Vencido</strong>' : ""}</p>
          ${l.vencimento ? `<p class="muted">Vencimento: ${esc(l.vencimento)}</p>` : ""}
          ${ordem ? `<p class="muted">${esc(ordem)}</p>` : ""}
          <div class="form-actions">
            ${l.status === "pendente" ? `<button class="btn btn-primary btn-small" data-pagar-financeiro="${l.id}" type="button">Marcar como ${l.tipo === "receita" ? "recebido" : "pago"}</button>` : ""}
            <button class="btn btn-ghost btn-small" data-editar-financeiro="${l.id}" type="button">Editar</button>
            <button class="btn btn-ghost btn-small" data-excluir-financeiro="${l.id}" type="button">Excluir</button>
          </div></div>`;
      }).join("");
      lista.querySelectorAll("[data-pagar-financeiro]").forEach((b) => b.addEventListener("click", () => {
        if (planoBloqueiaEdicao()) return;
        const l = (db.financeiro || []).find((x) => x.id === b.dataset.pagarFinanceiro);
        if (!l) return;
        l.status = "pago";
        save(db); renderAll();
      }));
      lista.querySelectorAll("[data-editar-financeiro]").forEach((b) => b.addEventListener("click", () => {
        if (planoBloqueiaEdicao()) return;
        const l = (db.financeiro || []).find((x) => x.id === b.dataset.editarFinanceiro);
        if (!l) return;
        financeiroEditando = l.id;
        $("#fin-tipo").value = l.tipo;
        $("#fin-descricao").value = l.descricao || "";
        $("#fin-valor").value = l.valor ?? "";
        $("#fin-data").value = l.data || "";
        $("#fin-categoria").value = CATEGORIAS_FINANCEIRO.includes(l.categoria) ? l.categoria : "Outro";
        $("#fin-forma").value = FORMAS_PAGAMENTO.includes(l.forma) ? l.forma : "Outro";
        $("#fin-status").value = l.status;
        $("#fin-vencimento").value = l.vencimento || "";
        preencherSelectOrdemFinanceiro($("#fin-ordem"));
        $("#fin-ordem").value = l.ordemId ? (l.ordemOrigem || "mecanica") + ":" + l.ordemId : "";
        toggleForm("#form-financeiro", true);
        $("#fin-descricao").focus();
      }));
      lista.querySelectorAll("[data-excluir-financeiro]").forEach((b) => b.addEventListener("click", () => {
        if (planoBloqueiaEdicao()) return;
        if (!confirm("Excluir este lançamento?")) return;
        db.financeiro = (db.financeiro || []).filter((l) => l.id !== b.dataset.excluirFinanceiro);
        save(db); renderAll();
      }));
    }
  }

  // --- Contas a pagar e a receber (lançamentos pendentes) ---
  const aReceber = (db.financeiro || []).filter((l) => l.tipo === "receita" && l.status === "pendente");
  const aPagar = (db.financeiro || []).filter((l) => l.tipo === "despesa" && l.status === "pendente");
  const elAR = $("#contas-receber-total"), elAP = $("#contas-pagar-total");
  if (elAR) elAR.textContent = brl(aReceber.reduce((s, l) => s + (Number(l.valor) || 0), 0));
  if (elAP) elAP.textContent = brl(aPagar.reduce((s, l) => s + (Number(l.valor) || 0), 0));
  const renderContas = (elId, itens, verbo) => {
    const el = $(elId);
    if (!el) return;
    if (!itens.length) { el.innerHTML = '<div class="empty">Nada pendente.</div>'; return; }
    el.innerHTML = itens.map((l) => `<div class="card"><div class="item-head"><strong>${esc(l.descricao)}</strong><span>${brl(Number(l.valor) || 0)}</span></div>
      <p class="muted">${l.vencimento ? "Vencimento: " + esc(l.vencimento) : "Data: " + (l.data || "—")}${estaVencido(l) ? ' · <strong style="color:#b91c1c">Vencido</strong>' : ""}</p>
      <div class="form-actions"><button class="btn btn-primary btn-small" data-pagar-financeiro="${l.id}" type="button">Marcar como ${verbo}</button></div></div>`).join("");
    el.querySelectorAll("[data-pagar-financeiro]").forEach((b) => b.addEventListener("click", () => {
      if (planoBloqueiaEdicao()) return;
      const l = (db.financeiro || []).find((x) => x.id === b.dataset.pagarFinanceiro);
      if (!l) return;
      l.status = "pago";
      save(db); renderAll();
    }));
  };
  renderContas("#contas-receber-list", aReceber, "recebido");
  renderContas("#contas-pagar-list", aPagar, "pago");

  // --- Lucro por ordem ---
  const elLucro = $("#lucro-list");
  if (elLucro) {
    const linhas = [];
    (db.ordens || []).forEach((o) => {
      const total = totais(o).total;
      const desp = despesasDaOrdem(o.id);
      linhas.push({ rotulo: `OS #${o.numero} (Mecânica)`, cliente: clienteNome(veiculoDe(o.veiculoId) ? veiculoDe(o.veiculoId).clienteId : ""), total, desp, lucro: total - desp, mesOrdem: (o.entregueEm || "").slice(0, 7) });
    });
    (db.esteticaOrdens || []).forEach((o) => {
      const total = totaisEstetica(o).total;
      const desp = despesasDaOrdem(o.id);
      linhas.push({ rotulo: `Ordem de serviço #${o.numero} (Estética)`, cliente: clienteNome(o.clienteId || ""), total, desp, lucro: total - desp, mesOrdem: (o.data || "").slice(0, 7) });
    });
    const lucroMes = linhas.filter((r) => !mes || r.mesOrdem === mes).reduce((s, r) => s + r.lucro, 0);
    const elLM = $("#lucro-mes-total");
    if (elLM) elLM.textContent = brl(lucroMes);
    if (!linhas.length) {
      elLucro.innerHTML = '<div class="empty">Nenhuma ordem de serviço ainda. O lucro de cada ordem aparece aqui: total da ordem menos as despesas vinculadas a ela.</div>';
    } else {
      elLucro.innerHTML = linhas.map((r) => `<div class="card"><div class="item-head"><strong>${esc(r.rotulo)}</strong><span>Lucro: <strong>${brl(r.lucro)}</strong></span></div>
        <p class="muted">${esc(r.cliente || "—")}</p>
        <p class="muted">Total da ordem: ${brl(r.total)} · Despesas vinculadas: ${brl(r.desp)}</p></div>`).join("");
    }
  }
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
    if (planoBloqueiaEdicao()) return;
    if (!confirm("Excluir este veículo e suas ordens?")) return;
    const id = b.dataset.excluirVeiculo;
    db.veiculos = db.veiculos.filter((v) => v.id !== id);
    db.ordens = db.ordens.filter((o) => o.veiculoId !== id);
    db.esteticaOrdens = (db.esteticaOrdens || []).filter((o) => o.veiculoId !== id);
    (db.estetica || []).forEach((s) => { if (s.veiculoId === id) s.veiculoId = ""; });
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
      if (planoBloqueiaEdicao()) return;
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
    <h4>Checklist de entrada — vistoria do veículo</h4>
    <div class="checklist">
      <div class="row">
        <label>Combustível na entrada
          <select id="det-combustivel">
            <option value="">Selecione…</option>
            ${COMBUSTIVEL_OPCOES.map((n) => `<option value="${n}" ${normalizarChecklist(o).combustivel === n ? "selected" : ""}>${n}</option>`).join("")}
          </select>
        </label>
      </div>
      <div id="checklist-itens">
        ${normalizarChecklist(o).itens.length ? normalizarChecklist(o).itens.map((it) => `
        <div class="check-item" data-id="${it.id}">
          <div class="row">
            <label>Peça <input data-campo="peca" value="${esc(it.peca)}" placeholder="Ex.: Para-choque"></label>
            <label>Condição <select data-campo="condicao">${CONDICOES_CHECKLIST.map((c) => `<option value="${c}" ${it.condicao === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
          </div>
          <label>Detalhe / defeito <input data-campo="obs" value="${esc(it.obs)}" placeholder="Ex.: trinca no canto direito"></label>
          <div class="check-foto">
            ${it.foto ? `<a href="${it.foto}" target="_blank" rel="noopener"><img class="check-foto-thumb" src="${it.foto}" alt="Foto de ${esc(it.peca || "peça")}"></a>
            <button class="btn btn-ghost btn-small" data-remover-foto="${it.id}" type="button">Remover foto</button>` : ""}
            <label class="btn btn-ghost btn-small check-foto-btn">${it.foto ? "Trocar foto" : "📷 Adicionar foto"}<input type="file" accept="image/*" capture="environment" data-foto-item="${it.id}" class="hidden"></label>
          </div>
          <button class="btn btn-ghost btn-small" data-remover-check-item="${it.id}" type="button">Remover item</button>
        </div>`).join("") : '<p class="muted">Nenhum item ainda. Toque em + Novo item e registre cada peça com defeito — é a prova de como o carro chegou.</p>'}
      </div>
      <div class="form-actions">
        <button class="btn btn-primary btn-small" id="btn-novo-check-item" type="button">+ Novo item</button>
      </div>
      <p class="muted">As fotos ficam salvas neste aparelho.</p>
    </div>
    <h4>Itens do orçamento</h4>
    ${o.itens.length ? `<table><thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd.</th><th>Preço un.</th><th>Subtotal</th><th></th></tr></thead><tbody>
      ${o.itens.map((it) => `<tr><td>${it.tipo === "peca" ? "Peça" : "Serviço"}</td><td>${esc(it.descricao)}${fornecedorNome(it.fornecedorId) ? `<br><small class="muted">Fornecedor: ${esc(fornecedorNome(it.fornecedorId))}</small>` : ""}</td><td>${it.qtd}</td><td>${brl(it.preco)}</td><td>${brl(it.qtd * it.preco)}</td><td><button class="btn btn-ghost btn-small" data-remover-item="${it.id}" type="button">Remover</button></td></tr>`).join("")}
    </tbody></table>` : '<p class="muted">Nenhum item ainda. Adicione peças e serviços abaixo.</p>'}
    <form id="form-item" class="form" style="margin-top:12px">
      <div class="row">
        <label>Tipo <select id="it-tipo"><option value="peca">Peça</option><option value="servico">Serviço / mão de obra</option></select></label>
        <label>Descrição <input id="it-desc" required placeholder="Ex.: Pastilha de freio"></label>
        <label>Qtd. <input id="it-qtd" type="number" min="1" step="1" value="1" required></label>
        <label>Preço unitário (R$) <input id="it-preco" type="number" min="0" step="0.01" required placeholder="150.00"></label>
        <label>Fornecedor (opcional) <select id="it-fornecedor"><option value="">Sem fornecedor</option>${(db.fornecedores || []).map((f) => `<option value="${f.id}">${esc(f.nome)}</option>`).join("")}</select></label>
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
      <button class="btn btn-primary" id="btn-compartilhar-pdf" type="button">📄 Compartilhar PDF</button>
      <button class="btn btn-ghost" id="btn-fechar-detalhe" type="button">Fechar</button>
    </div>
  </div>`;
  // Somente leitura (teste acabou, sem assinatura): os campos ficam
  // travados para ver, sem mudar nada; os botões avisam ao tocar.
  if (obterPlano().somenteLeitura) {
    el.querySelectorAll("input, select, textarea").forEach((c) => { c.disabled = true; });
    const nota = document.createElement("p");
    nota.className = "aviso-plano";
    nota.textContent = MSG_TESTE_ACABOU_APP;
    const cartao = el.querySelector(".card");
    if (cartao) cartao.prepend(nota);
  }
  $("#det-status").addEventListener("change", (e) => {
    if (planoBloqueiaEdicao()) { renderDetalhe(); return; }
    o.status = e.target.value;
    if (o.status === "entregue" && !o.entregueEm) o.entregueEm = new Date().toISOString();
    if (o.status !== "entregue") o.entregueEm = null;
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
  });
  // ---------- Checklist de entrada ----------
  $("#det-combustivel").addEventListener("change", (e) => {
    normalizarChecklist(o).combustivel = e.target.value;
    save(db);
  });
  // Edição dos itens: atualiza a ordem na hora, sem re-renderizar.
  el.querySelectorAll("#checklist-itens .check-item [data-campo]").forEach((campo) => {
    campo.addEventListener("input", () => { lerChecklistDaTela(o); save(db); });
  });
  $("#btn-novo-check-item").addEventListener("click", () => {
    if (planoBloqueiaEdicao()) return;
    lerChecklistDaTela(o);
    normalizarChecklist(o).itens.push({ id: uid(), peca: "", condicao: "OK", obs: "", foto: "" });
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
  });
  el.querySelectorAll("[data-remover-check-item]").forEach((b) => b.addEventListener("click", () => {
    if (planoBloqueiaEdicao()) return;
    lerChecklistDaTela(o);
    normalizarChecklist(o).itens = normalizarChecklist(o).itens.filter((it) => it.id !== b.dataset.removerCheckItem);
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
  }));
  el.querySelectorAll("[data-remover-foto]").forEach((b) => b.addEventListener("click", () => {
    if (planoBloqueiaEdicao()) return;
    const it = normalizarChecklist(o).itens.find((x) => x.id === b.dataset.removerFoto);
    if (it) it.foto = "";
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
  }));
  el.querySelectorAll("[data-foto-item]").forEach((input) => input.addEventListener("change", async () => {
    const arquivo = input.files && input.files[0];
    if (!arquivo) return;
    const it = normalizarChecklist(o).itens.find((x) => x.id === input.dataset.fotoItem);
    if (!it) return;
    try {
      it.foto = await comprimirFoto(arquivo);
      save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
    } catch (e) {
      alert("Não foi possível salvar a foto — ela é grande demais. Tente uma foto menor ou remova outra foto.");
      input.value = "";
    }
  }));
  $("#form-item").addEventListener("submit", (e) => {
    e.preventDefault();
    if (planoBloqueiaEdicao()) return;
    o.itens.push({ id: uid(), tipo: $("#it-tipo").value, descricao: $("#it-desc").value.trim(), qtd: Number($("#it-qtd").value), preco: Number($("#it-preco").value), fornecedorId: $("#it-fornecedor").value || "" });
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
  });
  el.querySelectorAll("[data-remover-item]").forEach((b) => b.addEventListener("click", () => {
    if (planoBloqueiaEdicao()) return;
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
    if (planoBloqueiaEdicao()) return;
    o.descontoTipo = $("#det-desconto-tipo").value === "porcentagem" ? "porcentagem" : "real";
    const d = Math.round(Number($("#det-desconto").value) || 0);
    o.desconto = o.descontoTipo === "porcentagem" ? Math.max(0, Math.min(100, d)) : Math.max(0, d);
    o.obs = $("#det-obs").value.trim();
    lerChecklistDaTela(o);
    save(db); renderAll(); ordemAberta = o.id; renderDetalhe();
    const btn = document.getElementById("btn-salvar-detalhe");
    if (btn) {
      btn.textContent = "Salvo ✓";
      setTimeout(() => { const b = document.getElementById("btn-salvar-detalhe"); if (b) b.textContent = "Salvar alterações"; }, 1200);
    }
  }
  $("#btn-salvar-detalhe").addEventListener("click", salvarDetalhe);
  const btnPdf = $("#btn-compartilhar-pdf");
  if (btnPdf) btnPdf.addEventListener("click", () => compartilharPdfOrcamento(o, btnPdf));
  ["#det-desconto", "#det-desconto-tipo", "#det-obs"].forEach((sel) => {
    const campo = $(sel);
    if (campo) campo.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); salvarDetalhe(); } });
  });
  $("#btn-fechar-detalhe").addEventListener("click", () => { ordemAberta = null; renderDetalhe(); });
}

// ---------- Formulários ----------
function toggleForm(id, show) { $(id).classList.toggle("hidden", !show); }
$("#btn-novo-cliente").addEventListener("click", () => { if (planoBloqueiaEdicao()) return; toggleForm("#form-cliente", true); });
$("#btn-cancelar-cliente").addEventListener("click", () => toggleForm("#form-cliente", false));
$("#btn-novo-fornecedor").addEventListener("click", () => { if (planoBloqueiaEdicao()) return; fornecedorEditando = null; toggleForm("#form-fornecedor", true); });
$("#btn-cancelar-fornecedor").addEventListener("click", () => { fornecedorEditando = null; toggleForm("#form-fornecedor", false); });
$("#btn-novo-estetica").addEventListener("click", () => { if (planoBloqueiaEdicao()) return; esteticaEditando = null; preencherSelectsEstetica("", ""); toggleForm("#form-estetica", true); });
$("#e-cliente").addEventListener("change", (e) => { preencherSelectsEstetica(e.target.value || "", ""); });
$("#btn-cancelar-estetica").addEventListener("click", () => { esteticaEditando = null; toggleForm("#form-estetica", false); });
$("#busca-estetica").addEventListener("input", (e) => { buscaEstetica = e.target.value.trim(); renderEstetica(); });
$("#f-cnpj").addEventListener("input", (e) => { e.target.value = formatarCnpj(e.target.value); });
$("#busca-fornecedor").addEventListener("input", (e) => { buscaFornecedor = e.target.value.trim(); renderFornecedores(); });
$("#btn-novo-veiculo").addEventListener("click", () => {
  if (planoBloqueiaEdicao()) return;
  if (!db.clientes.length) { alert("Cadastre um cliente primeiro."); irPara("clientes"); return; }
  toggleForm("#form-veiculo", true);
});
$("#btn-cancelar-veiculo").addEventListener("click", () => toggleForm("#form-veiculo", false));
$("#btn-nova-os").addEventListener("click", () => {
  if (planoBloqueiaEdicao()) return;
  if (!db.veiculos.length) { alert("Cadastre um veículo primeiro."); irPara("veiculos"); return; }
  toggleForm("#form-os", true);
});
$("#btn-cancelar-os").addEventListener("click", () => toggleForm("#form-os", false));

$("#form-cliente").addEventListener("submit", (e) => {
  e.preventDefault();
  if (planoBloqueiaEdicao()) return;
  db.clientes.push({ id: uid(), nome: $("#c-nome").value.trim(), telefone: $("#c-telefone").value.trim(), email: $("#c-email").value.trim() });
  save(db); e.target.reset(); toggleForm("#form-cliente", false); renderAll();
});
$("#form-fornecedor").addEventListener("submit", (e) => {
  e.preventDefault();
  if (planoBloqueiaEdicao()) return;
  if (!cnpjValido($("#f-cnpj").value)) { alert("CNPJ incompleto — digite os 14 dígitos ou deixe em branco."); $("#f-cnpj").focus(); return; }
  const dados = { nome: $("#f-nome").value.trim(), cnpj: $("#f-cnpj").value.trim(), telefone: $("#f-telefone").value.trim(), email: $("#f-email").value.trim(), endereco: $("#f-endereco").value.trim(), obs: $("#f-obs").value.trim() };
  if (fornecedorEditando) {
    const f = (db.fornecedores || []).find((x) => x.id === fornecedorEditando);
    if (f) Object.assign(f, dados);
    fornecedorEditando = null;
  } else {
    if (!Array.isArray(db.fornecedores)) db.fornecedores = [];
    db.fornecedores.push({ id: uid(), ...dados });
  }
  save(db); e.target.reset(); toggleForm("#form-fornecedor", false); renderAll();
});
$("#form-estetica").addEventListener("submit", (e) => {
  e.preventDefault();
  if (planoBloqueiaEdicao()) return;
  const nome = $("#e-nome").value.trim();
  if (!nome) { alert("Digite o nome do serviço."); $("#e-nome").focus(); return; }
  const dados = {
    nome,
    categoria: CATEGORIAS_ESTETICA.includes($("#e-categoria").value) ? $("#e-categoria").value : CATEGORIAS_ESTETICA[0],
    preco: Math.max(0, Number($("#e-preco").value) || 0),
    duracao: Math.max(0, Math.round(Number($("#e-duracao").value) || 0)),
    descricao: $("#e-desc").value.trim(),
    // Vínculo opcional: veículo só vale se pertencer ao cliente escolhido.
    clienteId: $("#e-cliente").value || "",
    veiculoId: ""
  };
  if (dados.clienteId) {
    const v = veiculoDe($("#e-veiculo").value || "");
    if (v && v.clienteId === dados.clienteId) dados.veiculoId = v.id;
  }
  if (esteticaEditando) {
    const s = (db.estetica || []).find((x) => x.id === esteticaEditando);
    if (s) Object.assign(s, dados);
    esteticaEditando = null;
  } else {
    if (!Array.isArray(db.estetica)) db.estetica = [];
    db.estetica.push({ id: uid(), ...dados });
  }
  save(db); e.target.reset(); toggleForm("#form-estetica", false); renderAll();
});
// ---------- Ordens de serviço: formulário e "Usar na ordem" ----------
$("#btn-nova-estetica-ordem").addEventListener("click", () => {
  if (planoBloqueiaEdicao()) return;
  if (!db.veiculos.length) { alert("Cadastre um veículo primeiro."); irPara("veiculos"); return; }
  if (!(db.estetica || []).length) { alert("Cadastre um serviço de estética no catálogo primeiro."); return; }
  esteticaOrdemServicos = [];
  preencherSelectsEsteticaOrdem(db.veiculos[0].clienteId || "", db.veiculos[0].id);
  renderEsteticaOrdemServicos();
  resetarDescontoEsteticaOrdem();
  atualizarTotalEsteticaOrdem();
  toggleForm("#form-estetica-ordem", true);
});
$("#eo-cliente").addEventListener("change", (e) => {
  const cid = e.target.value || "";
  const primeiro = db.veiculos.find((v) => v.clienteId === cid);
  preencherSelectsEsteticaOrdem(cid, primeiro ? primeiro.id : "");
});
$("#eo-desconto").addEventListener("input", atualizarTotalEsteticaOrdem);
$("#eo-desconto-tipo").addEventListener("change", (e) => {
  const pct = e.target.value === "porcentagem";
  const unidade = $("#eo-desconto-unidade");
  if (unidade) unidade.textContent = pct ? "%" : "R$";
  const input = $("#eo-desconto");
  if (input) {
    input.step = "1";
    if (pct) { input.max = "100"; if (Number(input.value) > 100) input.value = "100"; }
    else input.removeAttribute("max");
  }
  atualizarTotalEsteticaOrdem();
});
$("#btn-cancelar-estetica-ordem").addEventListener("click", () => { esteticaOrdemServicos = []; toggleForm("#form-estetica-ordem", false); });
$("#form-estetica-ordem").addEventListener("submit", (e) => {
  e.preventDefault();
  if (planoBloqueiaEdicao()) return;
  if (!esteticaOrdemServicos.length) { alert("Escolha pelo menos um serviço do catálogo."); return; }
  if (!Array.isArray(db.esteticaOrdens)) db.esteticaOrdens = [];
  if (!(Number(db.seqEstetica) > 0)) db.seqEstetica = 1;
  const { desconto, descontoTipo } = lerDescontoEsteticaOrdem();
  const nova = {
    id: uid(),
    numero: db.seqEstetica++,
    clienteId: $("#eo-cliente").value || "",
    veiculoId: $("#eo-veiculo").value || "",
    desconto,
    descontoTipo,
    servicos: esteticaOrdemServicos.map((id) => {
      const s = (db.estetica || []).find((x) => x.id === id);
      return { servicoId: s.id, nome: s.nome, categoria: s.categoria || "", preco: Number(s.preco) || 0, qtd: 1 };
    }).filter((s) => s.nome),
    status: "aguardando",
    data: new Date().toISOString(),
    obs: $("#eo-obs").value.trim()
  };
  db.esteticaOrdens.push(normalizarEsteticaOrdem(nova));
  esteticaOrdemAberta = nova.id;
  esteticaOrdemServicos = [];
  save(db); e.target.reset(); toggleForm("#form-estetica-ordem", false); renderAll();
});
// Confirmar o "Usar na ordem": o serviço vai para uma ordem de serviço
// aberta ou abre uma nova ordem de serviço já com ele incluído —
// nunca para a ordem de serviço da mecânica.
(function () {
  const dlg = document.getElementById("dialog-estetica-usar");
  if (!dlg) return;
  const btnConfirmar = document.getElementById("btn-confirmar-estetica-usar");
  const btnCancelar = document.getElementById("btn-cancelar-estetica-usar");
  if (btnCancelar) btnCancelar.addEventListener("click", () => { esteticaUsarServico = null; dlg.close(); });
  if (btnConfirmar) btnConfirmar.addEventListener("click", () => {
    if (planoBloqueiaEdicao()) return;
    const s = (db.estetica || []).find((x) => x.id === esteticaUsarServico);
    const sel = document.getElementById("estetica-usar-select");
    if (!s) { dlg.close(); return; }
    if (sel && sel.value) {
      const o = (db.esteticaOrdens || []).find((x) => x.id === sel.value);
      if (o) {
        normalizarEsteticaOrdem(o);
        o.servicos.push({ servicoId: s.id, nome: s.nome, categoria: s.categoria || "", preco: Number(s.preco) || 0, qtd: 1 });
        save(db);
        esteticaUsarServico = null;
        dlg.close();
        esteticaOrdemAberta = o.id;
        renderAll();
        alert("Serviço \"" + s.nome + "\" incluído na ordem de serviço #" + o.numero + " (" + brl(Number(s.preco) || 0) + ").");
        return;
      }
    }
    // Nova ordem: abre o formulário já com o serviço pré-selecionado.
    esteticaUsarServico = null;
    dlg.close();
    if (!db.veiculos.length) { alert("Cadastre um veículo primeiro."); irPara("veiculos"); return; }
    const cid = s.clienteId || db.veiculos[0].clienteId || "";
    const vid = s.veiculoId || (db.veiculos.find((v) => v.clienteId === cid) || {}).id || db.veiculos[0].id;
    esteticaOrdemServicos = [s.id];
    preencherSelectsEsteticaOrdem(cid, vid);
    renderEsteticaOrdemServicos();
    resetarDescontoEsteticaOrdem();
    atualizarTotalEsteticaOrdem();
    toggleForm("#form-estetica-ordem", true);
    document.getElementById("form-estetica-ordem").scrollIntoView({ behavior: "smooth", block: "start" });
  });
})();
$("#form-veiculo").addEventListener("submit", (e) => {
  e.preventDefault();
  if (planoBloqueiaEdicao()) return;
  db.veiculos.push({ id: uid(), placa: $("#v-placa").value.trim().toUpperCase(), clienteId: $("#v-cliente").value, marca: $("#v-marca").value.trim(), modelo: $("#v-modelo").value.trim(), ano: $("#v-ano").value, cor: $("#v-cor").value.trim(), km: $("#v-km").value });
  save(db); e.target.reset(); toggleForm("#form-veiculo", false); renderAll();
});
$("#form-os").addEventListener("submit", (e) => {
  e.preventDefault();
  if (planoBloqueiaEdicao()) return;
  db.ordens.push({ id: uid(), numero: db.seq++, veiculoId: $("#os-veiculo").value, problema: $("#os-problema").value.trim(), previsao: $("#os-previsao").value, kmEntrada: $("#os-km").value, obs: $("#os-obs").value.trim(), status: "aguardando", data: new Date().toISOString(), desconto: 0, descontoTipo: "real", itens: [], checklist: { combustivel: "", itens: [] }, entregueEm: null });
  save(db); e.target.reset(); toggleForm("#form-os", false); renderAll();
});


// ---------- Financeiro: eventos ----------
$("#btn-novo-financeiro").addEventListener("click", () => {
  if (planoBloqueiaEdicao()) return;
  financeiroEditando = null;
  const f = $("#form-financeiro");
  f.reset();
  $("#fin-data").value = hojeISO();
  preencherSelectOrdemFinanceiro($("#fin-ordem"));
  toggleForm("#form-financeiro", true);
});
$("#btn-cancelar-financeiro").addEventListener("click", () => { financeiroEditando = null; toggleForm("#form-financeiro", false); });
$("#busca-financeiro").addEventListener("input", (e) => { buscaFinanceiro = e.target.value.trim(); renderFinanceiro(); });
$("#filtro-tipo-financeiro").addEventListener("change", (e) => { filtroTipoFinanceiro = e.target.value; renderFinanceiro(); });
$("#fin-mes").addEventListener("change", (e) => { financeMes = e.target.value || ""; renderFinanceiro(); });
$("#btn-fin-mes-todos").addEventListener("click", () => { financeMes = new Date().toISOString().slice(0, 7); const m = $("#fin-mes"); if (m) m.value = financeMes; renderFinanceiro(); });
$("#form-financeiro").addEventListener("submit", (e) => {
  e.preventDefault();
  if (planoBloqueiaEdicao()) return;
  const descricao = $("#fin-descricao").value.trim();
  const valor = Number($("#fin-valor").value);
  if (!descricao) { alert("Descreva o lançamento (ex.: pagamento do cliente, aluguel)."); return; }
  if (!(valor > 0)) { alert("Informe um valor maior que zero."); return; }
  const ordemSel = $("#fin-ordem").value || "";
  const partes = ordemSel.split(":");
  const dados = {
    tipo: $("#fin-tipo").value === "despesa" ? "despesa" : "receita",
    descricao,
    valor,
    data: $("#fin-data").value || hojeISO(),
    categoria: $("#fin-categoria").value,
    forma: $("#fin-forma").value,
    status: $("#fin-status").value === "pendente" ? "pendente" : "pago",
    vencimento: $("#fin-vencimento").value || "",
    ordemId: partes.length === 2 ? partes[1] : "",
    ordemOrigem: partes.length === 2 ? partes[0] : "mecanica"
  };
  if (financeiroEditando) {
    const l = (db.financeiro || []).find((x) => x.id === financeiroEditando);
    if (l) Object.assign(l, dados);
    financeiroEditando = null;
  } else {
    if (!Array.isArray(db.financeiro)) db.financeiro = [];
    db.financeiro.push({ id: uid(), ...dados });
  }
  save(db); e.target.reset(); toggleForm("#form-financeiro", false); renderAll();
});

// ---------- Limpar ----------
$("#btn-limpar").addEventListener("click", () => {
  if (planoBloqueiaEdicao()) return;
  const naNuvem = !!(window.OficinaFirebase && window.OficinaFirebase.usuario);
  if (!confirm(naNuvem
    ? "Apagar TODOS os dados do app neste navegador e na nuvem? O nome da oficina será mantido."
    : "Apagar TODOS os dados do app neste navegador? O nome da oficina será mantido.")) return;
  db = { clientes: [], veiculos: [], ordens: [], fornecedores: [], estetica: [], esteticaOrdens: [], financeiro: [], seq: 1, seqEstetica: 1 };
  ordemAberta = null;
  esteticaOrdemAberta = null;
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

function renderAll() { preencherSelects(); renderPainel(); renderClientes(); renderFornecedores(); renderEstetica(); renderEsteticaOrdens(); renderFinanceiro(); renderVeiculos(); renderOrdens(); atualizarPlanoNaTela(); }
renderAll();

// Volta do pagamento (InfinitePay): o checkout devolve para o site
// com ?pagamento=aprovado (ou falhou/pendente), junto com order_nsu,
// transaction_nsu e slug. Quando aprovado, confirma o pagamento no
// servidor (payment_check) — reforço para o caso de o webhook não ter
// chegado — e recarrega a assinatura da conta.
(function retornoPagamento() {
  let params;
  try { params = new URLSearchParams(window.location.search); } catch (e) { return; }
  const status = params.get("pagamento");
  if (!status) return;
  const orderNsu = params.get("order_nsu") || params.get("orderNSU") || "";
  const transactionNsu = params.get("transaction_nsu") || params.get("transactionNSU") || "";
  const slug = params.get("slug") || params.get("invoice_slug") || "";
  try { window.history.replaceState({}, "", window.location.pathname); } catch (e) { /* mantém a URL */ }
  const ao = window.OficinaAssinatura;
  if (ao && ao.recarregar) ao.recarregar().catch(() => {});
  if (status === "aprovado" && orderNsu && transactionNsu && slug) {
    // Confirma no servidor e recarrega o plano de novo depois.
    fetch("/api/confirm-infinitepay-payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_nsu: orderNsu, transaction_nsu: transactionNsu, slug })
    }).catch(() => {}).finally(() => {
      if (ao && ao.recarregar) ao.recarregar().catch(() => {});
      setTimeout(() => { if (ao && ao.recarregar) ao.recarregar().catch(() => {}); }, 5000);
    });
  }
  // Dá um tempo para o webhook processar e confere de novo.
  setTimeout(() => { if (ao && ao.recarregar) ao.recarregar().catch(() => {}); }, 5000);
  if (status === "aprovado") {
    setTimeout(() => {
      abrirPlanos();
      const msg = document.getElementById("planos-msg");
      if (msg) {
        msg.textContent = "Pagamento aprovado! Sua assinatura está sendo liberada e já deve aparecer no seu plano acima. Se ainda não aparecer em alguns segundos, feche e abra o app de novo.";
        msg.classList.remove("hidden");
      }
    }, 800);
  } else if (status === "falhou") {
    setTimeout(() => {
      abrirPlanos();
      const msg = document.getElementById("planos-msg");
      if (msg) { msg.textContent = "O pagamento não foi concluído. Você pode tentar assinar de novo quando quiser."; msg.classList.remove("hidden"); }
    }, 800);
  }
})();
