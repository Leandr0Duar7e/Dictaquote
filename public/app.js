import { NEGOCIO } from "./config.js";
import { renderizarDocumento } from "./documento.js";

const CHAVE_GUARDADO = "orcamento-acacio";

// Todo o estado da aplicação é esta string: o texto do orçamento.
// O painel da direita é sempre só isto, desenhado.
let documentoTexto = "";

let reconhecimento = null;
let gravando = false;
let paragemPedida = false;
let ditadoAtual = "";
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

iniciar();

function iniciar() {
  el("negocio-nome").textContent = NEGOCIO.nome;
  el("negocio-telefone").textContent = NEGOCIO.telefone;
  el("negocio-empresa").textContent = NEGOCIO.empresa;
  el("doc-data").textContent = new Date().toLocaleDateString("pt-PT", {
    day: "2-digit", month: "long", year: "numeric",
  });

  documentoTexto = carregar();
  desenhar();

  btnFalar.addEventListener("click", alternarGravacao);
  btnEscrever.addEventListener("click", () => abrirEscrita());
  btnCancelar.addEventListener("click", fecharEscrita);
  btnGuardar.addEventListener("click", guardarEdicao);
  btnImprimir.addEventListener("click", () => window.print());
  btnNovo.addEventListener("click", novoOrcamento);
  document.addEventListener("keydown", teclaEspaco);

  if (!obterReconhecimento()) {
    btnFalar.disabled = true;
    ajuda.textContent = "Abra esta página no Google Chrome para poder falar.";
  }
}

/* ---------------- barra de espaços ---------------- */

function teclaEspaco(e) {
  if (e.code !== "Space" || e.repeat) return;

  // Enquanto ele escreve, o espaço é um espaço.
  const alvo = e.target;
  if (alvo && (alvo.tagName === "TEXTAREA" || alvo.tagName === "INPUT")) return;

  // preventDefault trata de duas coisas ao mesmo tempo: não deixa a página
  // saltar, e não deixa o espaço "carregar" no botão que tiver o foco —
  // senão gravava e parava na mesma tecla.
  e.preventDefault();
  if (aEscrever || btnFalar.disabled) return;
  alternarGravacao();
}

/* ---------------- ditado ---------------- */

function obterReconhecimento() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function alternarGravacao() {
  if (ocupado) return;
  if (gravando) pararGravacao();
  else comecarGravacao();
}

function comecarGravacao() {
  const Reconhecimento = obterReconhecimento();
  if (!Reconhecimento) return;

  esconderErro();
  ditadoAtual = "";
  paragemPedida = false;

  reconhecimento = new Reconhecimento();
  reconhecimento.lang = "pt-PT";
  reconhecimento.continuous = true;
  reconhecimento.interimResults = true;

  reconhecimento.onresult = (evento) => {
    let provisorio = "";
    for (let i = evento.resultIndex; i < evento.results.length; i++) {
      const texto = evento.results[i][0].transcript;
      if (evento.results[i].isFinal) ditadoAtual += texto + " ";
      else provisorio += texto;
    }
    transcricao.textContent = (ditadoAtual + provisorio).trim();
  };

  reconhecimento.onerror = (evento) => {
    if (evento.error === "not-allowed" || evento.error === "service-not-allowed") {
      paragemPedida = true;
      mostrarErro("O microfone está bloqueado. Carregue no cadeado ao lado do endereço e permita o microfone.");
    } else if (evento.error === "audio-capture") {
      paragemPedida = true;
      mostrarErro("Não encontrei o microfone.");
    }
    // "no-speech" e "network" não dizem nada aqui: o onend volta a arrancar.
  };

  reconhecimento.onend = () => {
    // O Chrome pára sozinho ao fim de uns segundos de silêncio. Enquanto ele
    // não carregar para parar, voltamos a arrancar — senão era cortado a meio.
    if (!paragemPedida) {
      try { reconhecimento.start(); return; } catch { /* segue para terminar */ }
    }
    gravando = false;
    pintarBotaoFalar();
    const dito = ditadoAtual.trim();
    ditadoAtual = "";
    if (dito) enviarCompor(dito);
    else if (erro.hidden) mostrarErro("Não consegui ouvir. Carregue outra vez na barra de espaços.");
  };

  try {
    reconhecimento.start();
    gravando = true;
    pintarBotaoFalar();
  } catch {
    mostrarErro("Não consegui ligar o microfone. Tente outra vez.");
  }
}

function pararGravacao() {
  paragemPedida = true;
  try { reconhecimento.stop(); } catch { /* já tinha parado */ }
}

function pintarBotaoFalar() {
  btnEscrever.disabled = gravando;
  btnFalar.classList.toggle("a-gravar", gravando);
  btnFalarTexto.textContent = gravando ? "PARAR" : "FALAR";
  ajuda.textContent = gravando
    ? "A ouvir… carregue outra vez na barra de espaços para parar."
    : "Carregue na barra de espaços e fale.";
}

/* ---------------- servidor ---------------- */

async function enviarCompor(ditado) {
  await pedir("/api/compor", { documento: documentoTexto, ditado });
}

// Returns true if the quote was saved, false if the request failed.
async function pedir(caminho, corpo) {
  ocupado = true;
  btnEscrever.disabled = true;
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
    btnEscrever.disabled = false;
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
  btnImprimir.disabled = !documentoTexto;
}

function novoOrcamento() {
  if (documentoTexto && !confirm("Começar um orçamento novo? O que está escrito desaparece.")) return;
  documentoTexto = "";
  ditadoAtual = "";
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
