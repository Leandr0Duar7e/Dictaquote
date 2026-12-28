import { NEGOCIO } from "./config.js";
import {
  analisar, escreverTexto, revisaoSegura, temOsNumeros,
  renderizarDocumento, renderizarFormulario, renderizarTrabalho,
} from "./documento.js";
import { criarDitado, haMicrofone } from "./ditado.js";

// Todo o estado da aplicação são estes textos, guardados no computador
// dele a cada mudança: se fechar a página sem querer, está tudo cá.
const CHAVES = {
  documento: "orcamento-acacio",               // o orçamento que está na folha
  anterior: "orcamento-acacio-anterior",       // como estava antes da última mudança
  gravacao: "orcamento-acacio-gravacao",       // o que gravou e ainda não passou a texto
  porEnviar: "orcamento-acacio-por-enviar",    // o que disse, em texto, e ainda não foi escrito
  rascunho: "orcamento-acacio-rascunho",       // o que está a escrever na folha e não guardou
};
const VAZIO = { documento: "", anterior: null, gravacao: null, porEnviar: "", rascunho: null };
const guardado = { ...VAZIO };

let desfeito = false;
let aoVivo = "";   // o que se vai ouvindo enquanto ele fala; só para mostrar
let sessaoAcabou = false;
let ocupado = false;
let aEscrever = false;

const el = (id) => document.getElementById(id);
const btnFalar = el("btn-falar");
const btnFalarTexto = el("btn-falar-texto");
const btnEscrever = el("btn-escrever");
const btnVoltar = el("btn-voltar");
const btnGuardar = el("btn-guardar");
const btnSair = el("btn-sair");
const btnImprimir = el("btn-imprimir");
const btnNovo = el("btn-novo");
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
  "sem-sessao": ["ENTRAR OUTRA VEZ", "Está tudo guardado."],
};

const DICA_MUDAR = "Para mudar ou acrescentar, carregue na barra de espaços e fale.";

const PROBLEMAS = {
  "bloqueado": "O microfone está bloqueado. Carregue no cadeado ao lado do endereço e permita o microfone.",
  "sem-microfone": "Não encontrei o microfone.",
};

const ditado = criarDitado({
  aoMudar: () => {
    if (ditado.estado === "a-ligar") aoVivo = "";
    pintar();
  },
  aoOuvir: (texto) => {
    aoVivo = texto;
    pintar();
  },
  aoAcabar: (gravacao, problema) => {
    if (problema) return mostrarErro(PROBLEMAS[problema]);
    guardar({ gravacao });
    enviarDitado();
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
  btnSair.addEventListener("click", sairSemGuardar);
  btnGuardar.addEventListener("click", guardarEdicao);
  btnImprimir.addEventListener("click", () => window.print());
  btnNovo.addEventListener("click", novoOrcamento);
  document.addEventListener("click", umCliqueSo, { capture: true });
  document.addEventListener("keydown", teclaEspaco);
  window.addEventListener("storage", outraJanela);
  window.addEventListener("beforeunload", fecharAGravar);
  docCorpo.addEventListener("click", carregarNaFolha);
  docCorpo.addEventListener("input", mudouEscrita);
  docCorpo.addEventListener("keydown", teclaEnter);
  desenhar();
  if (guardado.rascunho !== null) abrirEscrita(guardado.rascunho);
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

// Ele faz duplo clique em tudo. O segundo clique podia cair no botão que
// apareceu entretanto no mesmo sítio (Guardar → Imprimir), por isso não conta.
function umCliqueSo(e) {
  if (e.detail > 1) {
    e.preventDefault();
    e.stopPropagation();
  }
  // Depois de um clique com o rato, o botão não fica à espera da próxima tecla.
  if (e.detail) e.target.closest("button")?.blur();
}

/* ---------------- botão grande ---------------- */

function faltaEnviar() {
  return Boolean(guardado.gravacao || guardado.porEnviar);
}

function estadoAtual() {
  if (ocupado) return "a-preparar";
  if (ditado.estado !== "parado") return ditado.estado;
  if (sessaoAcabou) return "sem-sessao";
  return faltaEnviar() ? "por-enviar" : "parado";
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
  const { documento, anterior } = guardado;
  const porEnviar = faltaEnviar();

  btnFalarTexto.textContent = texto;
  transcricao.textContent = estado === "por-enviar" ? guardado.porEnviar || aoVivo : "";
  ajuda.textContent = haMicrofone() ? (estado === "parado" && documento ? DICA_MUDAR : dica) : "Abra esta página no Google Chrome para poder falar.";
  btnFalar.dataset.estado = estado;
  btnFalar.disabled = !haMicrofone() || estado === "a-acabar" || estado === "a-preparar";

  btnEscrever.disabled = !parado;
  btnNovo.disabled = !parado || !documento || porEnviar;
  btnImprimir.disabled = !parado || !documento;
  btnVoltar.disabled = !parado;
  btnVoltar.hidden = !porEnviar && anterior === null;
  btnVoltar.textContent = porEnviar ? "Apagar o que disse" : desfeito ? "Repor" : "Voltar atrás";
  folha.classList.toggle("a-preparar", ocupado);
  pintarAoVivo(estado);
}

// Por cima da folha desfocada: o que ele está a dizer e, depois de parar, o que
// disse, até o orçamento aparecer.
function pintarAoVivo(estado) {
  const aOuvir = estado === "a-ouvir";
  const texto = guardado.porEnviar || aoVivo;
  const visivel = aOuvir || estado === "a-acabar" || (estado === "a-preparar" && faltaEnviar());
  const painel = el("ao-vivo");
  const caixa = el("ao-vivo-texto");
  painel.hidden = !visivel;
  painel.classList.toggle("a-escrever-orcamento", !aOuvir);
  folha.classList.toggle("desfocada", visivel);
  el("ao-vivo-titulo").textContent = aOuvir ? "A ouvir…" : "A escrever o orçamento…";
  // Uma frase por linha lê-se melhor.
  caixa.textContent = texto.replace(/([.?!]) +/g, "$1\n") || (aOuvir ? "Pode falar." : "");
  caixa.classList.toggle("a-espera", !texto);
  caixa.scrollTop = caixa.scrollHeight;   // as últimas palavras ficam sempre à vista
}

/* ---------------- servidor ---------------- */

// Primeiro a gravação passa a texto, depois o texto passa a orçamento. Se um dos
// passos falhar, o que ele disse continua guardado e o botão passa a "Tentar outra vez".
async function enviarDitado() {
  if (guardado.gravacao) {
    const ouvido = await pedir("/api/ouvir", bytes(guardado.gravacao));
    if (!ouvido) return;
    guardar({ gravacao: null, porEnviar: ouvido.texto });
    pintar();
    if (!ouvido.texto) return mostrarErro("Não consegui ouvir. Carregue outra vez na barra de espaços.");
  }
  const escrito = await pedir("/api/compor", { documento: guardado.documento, ditado: guardado.porEnviar });
  if (!escrito) return;
  guardar({ porEnviar: "" });
  mudarDocumento(escrito.documento);
  if (!escrito.documento) mostrarErro("Não percebi nada para o orçamento. Fale outra vez.");
  else if (escrito.confirmar) mostrarErro("Veja se está tudo certo, sobretudo os números.");
}

// A gravação guardada volta a ser som.
const bytes = (dataUrl) => new Blob(
  [Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0))],
  { type: "audio/webm" },
);

// `corpo` é a gravação ou um objeto. Devolve a resposta do servidor, ou null se falhou (e o erro fica no ecrã).
async function pedir(caminho, corpo) {
  const som = corpo instanceof Blob;
  ocupado = true;
  esconderErro();
  pintar();
  try {
    const resposta = await fetch(caminho, {
      method: "POST",
      // Com o X-Requested-With, o Access responde 401 a uma sessão expirada em
      // vez de mandar para a página de login, que aqui dentro não abria.
      headers: { "content-type": som ? corpo.type : "application/json", "x-requested-with": "XMLHttpRequest" },
      redirect: "manual",
      signal: AbortSignal.timeout(som ? 90_000 : 30_000),
      body: som ? corpo : JSON.stringify(corpo),
    });
    sessaoAcabou = resposta.type === "opaqueredirect" || [401, 403].includes(resposta.status);
    if (sessaoAcabou) {
      mostrarErro("Precisa de entrar outra vez.");
      return null;
    }
    const dados = await resposta.json();
    if (resposta.ok) return dados;
    mostrarErro(dados.erro || "Não consegui. Tente outra vez.");
  } catch {
    mostrarErro(navigator.onLine ? "Não consegui. Tente outra vez." : "Sem internet.");
  } finally {
    ocupado = false;
    pintar();
  }
  return null;
}

/* ---------------- escrever na folha ---------------- */

function abrirEscrita(texto = guardado.documento, campo = "cliente", linha = 0) {
  aEscrever = true;
  el("app").classList.add("a-escrever");
  esconderErro();
  btnSair.textContent = "Cancelar";
  docCorpo.innerHTML = renderizarFormulario(texto);
  irPara(docCorpo.querySelectorAll(`[name="${campo}"]`)[linha]);
}

function fecharEscrita() {
  aEscrever = false;
  el("app").classList.remove("a-escrever");
  guardar({ rascunho: null });
  desenhar();
}

function irPara(caixa) {
  caixa.focus();
  caixa.setSelectionRange(caixa.value.length, caixa.value.length);
}

function textoDaFolha() {
  const valor = (onde, nome) => onde.querySelector(`[name="${nome}"]`).value;
  const doc = {
    itens: Array.from(docCorpo.querySelectorAll(".f-trabalho:not(.apagado)"), (t) => ({
      descricao: valor(t, "descricao"), quantidade: valor(t, "quantidade"), preco: valor(t, "preco"),
    })),
    extra: Array.from(docCorpo.querySelectorAll('[name="extra"]'), (caixa) => caixa.value),
  };
  for (const nome of ["cliente", "local", "total", "prazo", "notas"]) doc[nome] = valor(docCorpo, nome);
  return escreverTexto(doc);
}

const haMudancas = () => textoDaFolha() !== escreverTexto(analisar(guardado.documento));

function mudouEscrita() {
  guardar({ rascunho: textoDaFolha() });
  btnSair.textContent = "Cancelar";
}

function carregarNaFolha(e) {
  if (!aEscrever) {
    // Carregar numa linha da folha abre-a para escrever, logo nesse sítio.
    const sitio = e.target.closest("[data-campo]");
    if (sitio && !btnEscrever.disabled) abrirEscrita(undefined, sitio.dataset.campo, Number(sitio.dataset.linha || 0));
    return;
  }
  if (e.target.matches(".f-juntar")) {
    e.target.insertAdjacentHTML("beforebegin", renderizarTrabalho());
    irPara(e.target.previousElementSibling.querySelector("textarea"));
  } else if (e.target.matches(".f-apagar")) {
    // Fica riscado, não desaparece: carregar outra vez repõe.
    const trabalho = e.target.closest(".f-trabalho");
    const apagado = trabalho.classList.toggle("apagado");
    for (const caixa of trabalho.querySelectorAll("textarea")) caixa.disabled = apagado;
    e.target.textContent = apagado ? "Repor" : "Apagar";
    mudouEscrita();
  }
}

// Enter passa à caixa seguinte. Cada caixa é uma linha do orçamento.
function teclaEnter(e) {
  if (e.key !== "Enter" || !e.target.matches("textarea")) return;
  e.preventDefault();
  const caixas = [...docCorpo.querySelectorAll("textarea:enabled")];
  const seguinte = caixas[caixas.indexOf(e.target) + 1];
  if (seguinte && !e.repeat) irPara(seguinte);
}

// Só sai à segunda se houver alguma coisa a perder.
function sairSemGuardar() {
  const aviso = "Perder o que mudei";
  if (haMudancas() && btnSair.textContent !== aviso) btnSair.textContent = aviso;
  else fecharEscrita();
}

async function guardarEdicao() {
  const texto = textoDaFolha();
  const deRaiz = !guardado.documento;
  const mudou = haMudancas();
  fecharEscrita();
  if (!mudou) return;

  // Primeiro guarda o que ele escreveu, só depois pede as correções: assim
  // guardar nunca falha, nem sem internet.
  mudarDocumento(texto);
  if (!texto) return;

  // De raiz, ele pode escrever tudo seguido numa caixa: trata-se como um ditado.
  const resposta = deRaiz
    ? await pedir("/api/compor", { documento: "", ditado: texto })
    : await pedir("/api/rever", { documento: texto });
  const revisto = resposta?.documento;
  if (!revisto) {
    mostrarErro("Está guardado. Só não consegui corrigir os erros de escrita.");
  } else if (deRaiz) {
    // Se os números não baterem, fica o que ele escreveu.
    if (!resposta.confirmar && temOsNumeros(texto, revisto)) mudarDocumento(revisto);
  } else if (revisaoSegura(texto, revisto)) {
    guardar({ documento: revisto });   // sem mexer no anterior: "Voltar atrás" desfaz tudo o que ele mudou
    desenhar();
  }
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
    guardar({ anterior: guardado.documento, documento: novo });
    desfeito = false;
  }
  desenhar();
}

// Troca com o anterior em vez de o deitar fora: carregar outra vez repõe.
function voltarAtras() {
  esconderErro();
  if (faltaEnviar()) {
    // Isto não tem volta, por isso só à segunda.
    const aviso = "Carregue outra vez para apagar";
    if (btnVoltar.textContent !== aviso) {
      btnVoltar.textContent = aviso;
      return;
    }
    sessaoAcabou = false;
    guardar({ gravacao: null, porEnviar: "" });
  } else {
    guardar({ documento: guardado.anterior, anterior: guardado.documento });
    desfeito = !desfeito;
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

// Escreve só o que mudou, para não estragar o que outra janela tenha guardado.
function guardar(mudancas) {
  Object.assign(guardado, mudancas);
  try {
    for (const [nome, valor] of Object.entries(mudancas)) {
      if (valor === null) localStorage.removeItem(CHAVES[nome]);
      else localStorage.setItem(CHAVES[nome], valor);
    }
  } catch { /* sem espaço ou modo privado */ }
}

function carregar() {
  try {
    for (const [nome, chave] of Object.entries(CHAVES)) {
      guardado[nome] = localStorage.getItem(chave) ?? VAZIO[nome];
    }
  } catch { /* modo privado */ }
}

// O que está a gravar ainda não está guardado: o Chrome pergunta antes de fechar.
function fecharAGravar(e) {
  if (ditado.estado !== "parado") e.preventDefault();
}

// A página aberta duas vezes: a que está parada acompanha a outra.
function outraJanela() {
  if (aEscrever || ocupado || ditado.estado !== "parado") return;
  carregar();
  desfeito = false;
  desenhar();
}
