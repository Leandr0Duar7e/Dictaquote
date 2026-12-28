// O microfone: ligar, gravar, parar. Não sabe nada de orçamentos.
//
//   parado → a-ligar → a-ouvir → a-acabar → parado
//
// Só diz "a-ouvir" quando já está mesmo a gravar. Antes disso, as primeiras
// palavras perdiam-se.

import { ouvirAoVivo } from "./ao-vivo.js";

// Voz em opus: 5 minutos são cerca de 1,2 MB, que cabem no localStorage.
const FORMATO = { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 32_000 };

// Se ele se esquecer do microfone ligado, pára sozinho. O que disse fica.
const MAXIMO_MS = 5 * 60_000;

// Um duplo clique não pode começar e parar logo a seguir.
const DUPLO_CLIQUE_MS = 700;

export const haMicrofone = () => Boolean(navigator.mediaDevices && window.MediaRecorder?.isTypeSupported(FORMATO.mimeType));

/**
 * aoMudar(), aoOuvir(texto até agora), aoAcabar(gravação, problema).
 * A gravação é um data URL, ou null. `problema` é null, "bloqueado" ou "sem-microfone".
 */
export function criarDitado({ aoMudar, aoOuvir, aoAcabar }) {
  let estado = "parado";
  let desde = -Infinity;
  let gravador = null;
  let relogio;

  function mudar(novo) {
    estado = novo;
    desde = performance.now();
    if (novo === "a-ouvir") apitar(880);
    if (novo === "a-acabar") apitar(440);
    aoMudar();
  }

  function carregar() {
    if (performance.now() - desde < DUPLO_CLIQUE_MS) return;
    if (estado === "parado") comecar();
    else if (estado === "a-ouvir") gravador.stop();
  }

  async function comecar() {
    mudar("a-ligar");
    let som;
    try {
      som = await navigator.mediaDevices.getUserMedia({ audio: true });
      gravar(som);
    } catch (erro) {
      desligar(som);
      mudar("parado");
      aoAcabar(null, erro.name === "NotAllowedError" ? "bloqueado" : "sem-microfone");
    }
  }

  function gravar(som) {
    const pedacos = [];
    let calar = () => {};
    gravador = new MediaRecorder(som, FORMATO);
    gravador.onstart = () => {
      mudar("a-ouvir");
      try { calar = ouvirAoVivo(som, aoOuvir); } catch { /* fica sem as palavras; a gravação segue */ }
      relogio = setTimeout(() => gravador.stop(), MAXIMO_MS);
    };
    gravador.ondataavailable = ({ data }) => pedacos.push(data);
    // Também chega aqui sozinho se o microfone for desligado a meio.
    gravador.onstop = async () => {
      clearTimeout(relogio);
      calar();
      desligar(som);
      mudar("a-acabar");
      const gravacao = new Blob(pedacos, { type: "audio/webm" });
      const guardavel = gravacao.size ? await dataUrl(gravacao) : null;
      mudar("parado");
      aoAcabar(guardavel, guardavel ? null : "sem-microfone");
    };
    gravador.start();
  }

  return { carregar, get estado() { return estado; } };
}

// Apaga a luz do microfone.
const desligar = (som) => som?.getTracks().forEach((faixa) => faixa.stop());

const dataUrl = (blob) => new Promise((pronto) => {
  const leitor = new FileReader();
  leitor.onload = () => pronto(leitor.result);
  leitor.readAsDataURL(blob);
});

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
