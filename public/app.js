import { NEGOCIO } from "./config.js";
import { renderizarDocumento } from "./documento.js";
import { criarDitado, haMicrofone } from "./ditado.js";

const CHAVE_GUARDADO = "orcamento-acacio";

// Todo o estado da aplicação é esta string: o texto do orçamento.
// O painel da direita é sempre só isto, desenhado.
let documentoTexto = "";

let ocupado = false;
let aEscrever = false;

const el = (id) => document.getElementById(id);
const modoFalar = el("modo-falar");
const modoEscrever = el("modo-escrever");
const btnFalar = el("btn-falar");
const btnFalarTexto = el("btn-falar-texto");
const btnEscrever = el("btn-escrever");
const btnGuardar = el("btn-guardar");
const btnCancelar = el("btn-cancelar");
const btnImprimir = el("btn-imprimir");
const btnNovo = el("btn-novo");
const editor = el("editor");
const transcricao = el("transcricao");
const docCorpo = el("doc-corpo");
const ajuda = el("ajuda");
const erro = el("erro");

// O que o botão grande diz em cada momento, e a ajuda por baixo.
const BOTAO = {
  "parado": ["FALAR", "Carregue na barra de espaços e fale."],
  "a-ligar": ["ESPERE…", "A ligar o microfone. Se aparecer uma pergunta, carregue em Permitir."],
  "a-ouvir": ["PARAR", "Pode falar. Quando acabar, carregue outra vez na barra de espaços."],
  "a-acabar": ["ESPERE…", "A acabar de ouvir…"],
  "a-preparar": ["A ESCREVER…", "Só um momento."],
};

const PROBLEMAS = {
  "bloqueado": "O microfone está bloqueado. Carregue no cadeado ao lado do endereço e permita o microfone.",
  "sem-microfone": "Não encontrei o microfone.",
  "rede": "Sem internet. Tente daqui a pouco.",
};

const ditado = criarDitado({
  aoMudar: pintar,
  aoOuvir: (texto) => { transcricao.textContent = texto; },
  aoAcabar: (texto, problema) => {
    if (problema) mostrarErro(PROBLEMAS[problema]);
    if (texto) enviarCompor(texto);
    else if (!problema) mostrarErro("Não consegui ouvir. Carregue outra vez na barra de espaços.");
  },
});

iniciar();

function iniciar() {
  el("negocio-nome").textContent = NEGOCIO.nome;
  el("negocio-telefone").textContent = NEGOCIO.telefone;
  el("negocio-empresa").textContent = NEGOCIO.empresa;
  el("doc-data").textContent = new Date().toLocaleDateString("pt-PT", {
    day: "2-digit", month: "long", year: "numeric",
  });

  documentoTexto = carregar();

  btnFalar.addEventListener("click", () => {
    esconderErro();
    ditado.carregar();
  });
  btnEscrever.addEventListener("click", () => abrirEscrita());
  btnCancelar.addEventListener("click", fecharEscrita);
  btnGuardar.addEventListener("click", guardarEdicao);
  btnImprimir.addEventListener("click", () => window.print());
  btnNovo.addEventListener("click", novoOrcamento);
  document.addEventListener("keydown", teclaEspaco);
  document.addEventListener("click", largarBotao);
  desenhar();
}

/* ---------------- barra de espaços ---------------- */

// A barra de espaços é o botão grande, e mais nada.
function teclaEspaco(e) {
  if (e.code !== "Space") return;

  // Enquanto ele escreve, o espaço é um espaço.
  if (e.target.matches?.("textarea, input")) return;

  // Antes de tudo o resto, e também nas repetições de uma tecla premida muito
  // tempo: senão o espaço carregava também no botão que tivesse o foco, e
  // imprimia ou apagava enquanto gravava.
  e.preventDefault();
  if (!e.repeat && !aEscrever) btnFalar.click();   // um botão desligado ignora o click()
}

// Depois de um clique com o rato, o botão não fica à espera da próxima tecla.
function largarBotao(e) {
  if (e.detail) e.target.closest("button")?.blur();
}

/* ---------------- botão grande ---------------- */

function pintar() {
  const estado = ocupado ? "a-preparar" : ditado.estado;
  const livre = estado === "parado";
  const [texto, dica] = BOTAO[estado];
  btnFalarTexto.textContent = texto;
  ajuda.textContent = haMicrofone() ? dica : "Abra esta página no Google Chrome para poder falar.";
  btnFalar.dataset.estado = estado;
  btnFalar.disabled = !haMicrofone() || estado === "a-acabar" || estado === "a-preparar";
  btnEscrever.disabled = !livre;
  btnNovo.disabled = !livre;
  btnImprimir.disabled = !livre || !documentoTexto;
}

/* ---------------- servidor ---------------- */

async function enviarCompor(ditado) {
  await pedir("/api/compor", { documento: documentoTexto, ditado });
}

// Returns true if the quote was saved, false if the request failed.
async function pedir(caminho, corpo) {
  ocupado = true;
  pintar();
  esconderErro();
  docCorpo.innerHTML = '<p class="vazio">A preparar o orçamento…</p>';
  try {
    const resposta = await fetch(caminho, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
    });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) throw new Error(dados.erro || "erro");
    documentoTexto = dados.documento || "";
    guardar();
    transcricao.textContent = "";
    return true;
  } catch (falha) {
    mostrarErro(
      navigator.onLine
        ? "Não consegui escrever o orçamento. Tente outra vez."
        : "Sem internet. Tente daqui a pouco.",
    );
    return false;
  } finally {
    ocupado = false;
    desenhar();
  }
}

/* ---------------- escrever à mão ---------------- */

function abrirEscrita(texto = documentoTexto) {
  aEscrever = true;
  editor.value = texto;
  modoFalar.hidden = true;
  modoEscrever.hidden = false;
  editor.focus();
}

function fecharEscrita() {
  aEscrever = false;
  modoEscrever.hidden = true;
  modoFalar.hidden = false;
  esconderErro();
}

async function guardarEdicao() {
  const texto = editor.value.trim();
  if (!texto) { fecharEscrita(); return; }
  fecharEscrita();
  // Starting from scratch, he may write plain sentences: treat them like
  // dictation. Editing an existing quote only fixes the spelling.
  const guardado = documentoTexto
    ? await pedir("/api/rever", { documento: texto })
    : await pedir("/api/compor", { documento: "", ditado: texto });
  // If it failed, give him back what he typed. The error stays on screen.
  if (!guardado) abrirEscrita(texto);
}

/* ---------------- desenhar ---------------- */

function desenhar() {
  docCorpo.innerHTML = documentoTexto
    ? renderizarDocumento(documentoTexto)
    : '<p class="vazio">Aqui vai aparecer o orçamento.</p>';
  pintar();
}

function novoOrcamento() {
  if (documentoTexto && !confirm("Começar um orçamento novo? O que está escrito desaparece.")) return;
  documentoTexto = "";
  transcricao.textContent = "";
  esconderErro();
  guardar();
  desenhar();
}

function mostrarErro(mensagem) {
  erro.textContent = mensagem;
  erro.hidden = false;
}
function esconderErro() {
  erro.hidden = true;
}

/* ---------------- rascunho ---------------- */
// Não é persistência de dados, é uma rede de segurança: se ele fechar a página
// sem querer, o orçamento ainda lá está quando voltar.

function guardar() {
  try { localStorage.setItem(CHAVE_GUARDADO, documentoTexto); } catch { /* sem espaço ou modo privado */ }
}
function carregar() {
  try { return localStorage.getItem(CHAVE_GUARDADO) || ""; } catch { return ""; }
}
