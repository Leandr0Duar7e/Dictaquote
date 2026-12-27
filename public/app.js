import { NEGOCIO } from "./config.js";
import { renderizarDocumento } from "./documento.js";
import { criarDitado, haMicrofone } from "./ditado.js";

// Todo o estado da aplicação são estes três textos, guardados no computador
// dele a cada mudança: se fechar a página sem querer, está tudo cá.
const CHAVES = {
  documento: "orcamento-acacio",               // o orçamento que está na folha
  anterior: "orcamento-acacio-anterior",       // como estava antes da última mudança
  porEnviar: "orcamento-acacio-por-enviar",    // o que ele disse e ainda não foi escrito
};
const guardado = { documento: "", anterior: null, porEnviar: "" };

let desfeito = false;
let sessaoAcabou = false;
let ocupado = false;
let aEscrever = false;

const el = (id) => document.getElementById(id);
const modoFalar = el("modo-falar");
const modoEscrever = el("modo-escrever");
const btnFalar = el("btn-falar");
const btnFalarTexto = el("btn-falar-texto");
const btnEscrever = el("btn-escrever");
const btnVoltar = el("btn-voltar");
const btnGuardar = el("btn-guardar");
const btnCancelar = el("btn-cancelar");
const btnImprimir = el("btn-imprimir");
const btnNovo = el("btn-novo");
const editor = el("editor");
const transcricao = el("transcricao");
const folha = el("folha");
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
  "por-enviar": ["TENTAR OUTRA VEZ", "O que disse está guardado."],
  "sem-sessao": ["ENTRAR OUTRA VEZ", "O que disse está guardado."],
};

const PROBLEMAS = {
  "bloqueado": "O microfone está bloqueado. Carregue no cadeado ao lado do endereço e permita o microfone.",
  "sem-microfone": "Não encontrei o microfone.",
  "rede": "Sem internet. Tente daqui a pouco.",
};

const ditado = criarDitado({
  aoMudar: pintar,
  aoOuvir: (texto) => { mudarPorEnviar(texto); },
  aoAcabar: (texto, problema) => {
    if (problema) mostrarErro(PROBLEMAS[problema]);
    if (texto) enviarDitado();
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

  carregar();

  btnFalar.addEventListener("click", botaoGrande);
  btnVoltar.addEventListener("click", voltarAtras);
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

function estadoAtual() {
  if (ocupado) return "a-preparar";
  if (ditado.estado !== "parado") return ditado.estado;
  if (sessaoAcabou) return "sem-sessao";
  return guardado.porEnviar ? "por-enviar" : "parado";
}

function botaoGrande() {
  const estado = estadoAtual();
  esconderErro();
  if (estado === "sem-sessao") location.reload();   // o Access pede o login e volta aqui
  else if (estado === "por-enviar") enviarDitado();
  else ditado.carregar();
}

function pintar() {
  const estado = estadoAtual();
  const [texto, dica] = BOTAO[estado];
  const parado = !ocupado && ditado.estado === "parado";
  const { documento, anterior, porEnviar } = guardado;

  btnFalarTexto.textContent = texto;
  ajuda.textContent = haMicrofone() ? dica : "Abra esta página no Google Chrome para poder falar.";
  btnFalar.dataset.estado = estado;
  btnFalar.disabled = !haMicrofone() || estado === "a-acabar" || estado === "a-preparar";

  btnEscrever.disabled = !parado;
  btnNovo.disabled = !parado || !documento || Boolean(porEnviar);
  btnImprimir.disabled = !parado || !documento;
  btnVoltar.disabled = !parado;
  btnVoltar.hidden = !porEnviar && anterior === null;
  btnVoltar.textContent = porEnviar ? "Apagar o que disse" : desfeito ? "Repor" : "Voltar atrás";
  folha.classList.toggle("a-preparar", ocupado);
}

/* ---------------- servidor ---------------- */

async function enviarDitado() {
  const novo = await pedir("/api/compor", { documento: guardado.documento, ditado: guardado.porEnviar });
  if (novo === null) return;   // continua guardado, e o botão passa a "Tentar outra vez"
  mudarPorEnviar("");
  mudarDocumento(novo);
}

// Devolve o orçamento escrito, ou null se falhou (e o erro fica no ecrã).
async function pedir(caminho, corpo) {
  ocupado = true;
  esconderErro();
  pintar();
  try {
    const resposta = await fetch(caminho, {
      method: "POST",
      // Com o X-Requested-With, o Access responde 401 a uma sessão expirada em
      // vez de mandar para a página de login, que aqui dentro não abria.
      headers: { "content-type": "application/json", "x-requested-with": "XMLHttpRequest" },
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify(corpo),
    });
    sessaoAcabou = resposta.type === "opaqueredirect" || [401, 403].includes(resposta.status);
    if (sessaoAcabou) {
      mostrarErro("Precisa de entrar outra vez.");
      return null;
    }
    const dados = await resposta.json();
    if (resposta.ok && dados.documento) return dados.documento;
    mostrarErro(dados.erro || "Não consegui escrever o orçamento.");
  } catch {
    mostrarErro(navigator.onLine ? "Não consegui escrever o orçamento." : "Sem internet.");
  } finally {
    ocupado = false;
    pintar();
  }
  return null;
}

/* ---------------- escrever à mão ---------------- */

function abrirEscrita(texto = guardado.documento) {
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
  const novo = guardado.documento
    ? await pedir("/api/rever", { documento: texto })
    : await pedir("/api/compor", { documento: "", ditado: texto });
  // If it failed, give him back what he typed. The error stays on screen.
  if (novo === null) abrirEscrita(texto);
  else mudarDocumento(novo);
}

/* ---------------- desenhar ---------------- */

function desenhar() {
  const { documento, anterior } = guardado;
  docCorpo.innerHTML = documento
    ? renderizarDocumento(documento)
    : anterior
      ? '<p class="vazio">Folha nova. Se foi sem querer, carregue em «Voltar atrás».</p>'
      : '<p class="vazio">Aqui vai aparecer o orçamento.</p>';
  pintar();
}

/* ---------------- mudar o orçamento ---------------- */

function mudarDocumento(novo) {
  if (novo !== guardado.documento) {
    guardado.anterior = guardado.documento;
    guardado.documento = novo;
    desfeito = false;
    guardar();
  }
  desenhar();
}

function mudarPorEnviar(texto) {
  guardado.porEnviar = texto;
  transcricao.textContent = texto;
  guardar();
}

// Troca com o anterior em vez de o deitar fora: carregar outra vez repõe.
function voltarAtras() {
  esconderErro();
  if (guardado.porEnviar) {
    sessaoAcabou = false;
    mudarPorEnviar("");
  } else {
    [guardado.documento, guardado.anterior] = [guardado.anterior, guardado.documento];
    desfeito = !desfeito;
    guardar();
  }
  desenhar();
}

// Não pergunta nada: se foi sem querer, o "Voltar atrás" traz tudo de volta.
function novoOrcamento() {
  esconderErro();
  mudarDocumento("");
}

function mostrarErro(mensagem) {
  erro.textContent = mensagem;
  erro.hidden = false;
}
function esconderErro() {
  erro.hidden = true;
}

/* ---------------- guardar no computador ---------------- */

function guardar() {
  try {
    for (const [nome, chave] of Object.entries(CHAVES)) {
      if (guardado[nome] === null) localStorage.removeItem(chave);
      else localStorage.setItem(chave, guardado[nome]);
    }
  } catch { /* sem espaço ou modo privado */ }
}
function carregar() {
  try {
    for (const [nome, chave] of Object.entries(CHAVES)) {
      guardado[nome] = localStorage.getItem(chave) ?? guardado[nome];
    }
  } catch { /* modo privado */ }
  transcricao.textContent = guardado.porEnviar;
}
