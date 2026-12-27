// O microfone: ligar, ouvir, parar. Não sabe nada de orçamentos.
//
//   parado → a-ligar → a-ouvir → a-acabar → parado
//
// Só diz "a-ouvir" quando o Chrome já está mesmo a gravar (cerca de um segundo
// depois de carregar). Antes disso, as primeiras palavras perdiam-se.

const MAX_FALHAS = 3;
const ESPERA_FIM_MS = 4000;

// Quanto tempo um novo toque é ignorado em cada estado: apanha os toques
// duplos sem o deixar preso se o microfone nunca chegar a ligar.
const IGNORAR_MS = { "parado": 700, "a-ligar": 3000, "a-ouvir": 700, "a-acabar": Infinity };

const obterReconhecimento = () => window.SpeechRecognition || window.webkitSpeechRecognition;

export const haMicrofone = () => Boolean(obterReconhecimento());

export const juntar = (a, b) => `${a} ${b}`.replace(/\s+/g, " ").trim();

/**
 * aoMudar(estado), aoOuvir(texto até agora), aoAcabar(texto, problema).
 * `problema` é null, "bloqueado", "sem-microfone" ou "rede".
 */
export function criarDitado({ aoMudar, aoOuvir, aoAcabar }) {
  let estado = "parado";
  let desde = -Infinity;
  let reconhecimento = null;
  let texto = "";      // o que ficou das escutas anteriores
  let atual = "";      // o que a escuta em curso já ouviu
  let falhas = 0;
  let problema = null;
  let relogio;

  function mudar(novo) {
    estado = novo;
    desde = performance.now();
    if (novo === "a-ouvir") apitar(880);
    if (novo === "a-acabar") apitar(440);
    aoMudar(novo);
  }

  function carregar() {
    if (performance.now() - desde < IGNORAR_MS[estado]) return;
    if (estado === "parado") comecar();
    else parar();
  }

  function comecar() {
    texto = atual = "";
    falhas = 0;
    problema = null;
    mudar("a-ligar");
    escutar();
  }

  function escutar() {
    const este = new (obterReconhecimento())();
    reconhecimento = este;
    este.lang = "pt-PT";
    este.continuous = true;
    este.interimResults = true;

    const comecouAOuvir = () => {
      if (este === reconhecimento && estado === "a-ligar") mudar("a-ouvir");
    };
    este.onaudiostart = comecouAOuvir;

    este.onresult = (evento) => {
      if (este !== reconhecimento) return;
      comecouAOuvir();
      falhas = 0;
      // Conta tudo, mesmo o que o Chrome ainda não confirmou: se está no ecrã,
      // ele julga que ficou dito.
      atual = Array.from(evento.results, (r) => r[0].transcript).join(" ");
      aoOuvir(juntar(texto, atual));
    };

    este.onerror = ({ error }) => {
      if (este !== reconhecimento) return;
      if (error === "not-allowed" || error === "service-not-allowed") problema = "bloqueado";
      else if (error === "audio-capture") problema = "sem-microfone";
      else if (error !== "no-speech") falhas++;
    };

    este.onend = () => {
      if (este !== reconhecimento) return;
      if (falhas >= MAX_FALHAS) problema ??= "rede";
      if (estado === "a-acabar" || problema) return acabar();
      // O Chrome pára sozinho ao fim de uns segundos de silêncio. Enquanto ele
      // não carregar para parar, voltamos a escutar — senão era cortado a meio.
      texto = juntar(texto, atual);
      atual = "";
      relogio = setTimeout(escutar, falhas ? 1000 : 0);
    };

    try {
      este.start();
    } catch {
      problema = "sem-microfone";
      acabar();
    }
  }

  function parar() {
    mudar("a-acabar");
    // Se o Chrome nunca disser que acabou, acabamos nós com o que já ouvimos.
    clearTimeout(relogio);
    relogio = setTimeout(acabar, ESPERA_FIM_MS);
    reconhecimento.stop();
  }

  function acabar() {
    clearTimeout(relogio);
    const velho = reconhecimento;
    reconhecimento = null;   // a partir daqui, o que ele ainda disser é ignorado
    velho.abort();
    mudar("parado");
    aoAcabar(juntar(texto, atual), problema);
  }

  return { carregar, get estado() { return estado; } };
}

let audio;
function apitar(frequencia) {
  try {
    audio ??= new AudioContext();
    const som = audio.createOscillator();
    const volume = audio.createGain();
    som.frequency.value = frequencia;
    volume.gain.setValueAtTime(0.15, audio.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.15);
    som.connect(volume).connect(audio.destination);
    som.start();
    som.stop(audio.currentTime + 0.15);
  } catch { /* sem som, a cor e a palavra no botão chegam */ }
}
