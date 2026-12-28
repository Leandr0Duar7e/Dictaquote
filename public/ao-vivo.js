// As palavras dele a aparecer enquanto fala, para ele ver que está a ser ouvido.
//
// Só serve para mostrar: o orçamento faz-se com a gravação, que é ouvida outra vez
// no fim por um modelo melhor. Se isto falhar, não se vê o texto e mais nada muda.

import { PALAVRAS_DO_OFICIO } from "./palavras.js";

const HERTZ = 16_000;

// Numa internet lenta, saltam-se bocados: a fila não pode atrasar o envio da gravação.
const MAX_FILA = 200_000;

/** Chama aoOuvir(texto até agora) a cada palavra nova. Devolve a função que o desliga. */
export function ouvirAoVivo(som, aoOuvir) {
  const audio = new AudioContext({ sampleRate: HERTZ });
  const ligacao = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/ao-vivo`);
  const enviar = (mensagem) => ligacao.send(JSON.stringify(mensagem));
  let porEnviar = [];   // o que ele disse antes de a ligação estar pronta; depois, null
  let texto = "";

  ligacao.onmessage = ({ data }) => {
    const mensagem = JSON.parse(data);
    if (mensagem.type === "session.created") {
      enviar({
        type: "session.update",
        session: {
          audio_format: { encoding: "pcm_s16le", sample_rate: HERTZ },
          language: "pt",
          context_bias: PALAVRAS_DO_OFICIO,
        },
      });
      porEnviar.forEach(enviar);
      porEnviar = null;
    } else if (mensagem.type === "transcription.text.delta") {
      texto += mensagem.text;
      aoOuvir(texto.trim());
    }
  };

  ligacao.onclose = () => { porEnviar = null; };

  ligarSom(audio, som, (pedaco) => {
    const mensagem = { type: "input_audio.append", audio: btoa(String.fromCharCode(...new Uint8Array(pedaco.buffer))) };
    if (porEnviar) porEnviar.push(mensagem);
    else if (ligacao.readyState === WebSocket.OPEN && ligacao.bufferedAmount < MAX_FILA) enviar(mensagem);
  }).catch(() => ligacao.close());

  return () => {
    ligacao.onmessage = null;
    ligacao.close();
    audio.close();
  };
}

async function ligarSom(audio, som, aoPedaco) {
  await audio.audioWorklet.addModule("pcm.js");
  const pcm = new AudioWorkletNode(audio, "pcm", { numberOfOutputs: 0 });
  pcm.port.onmessage = ({ data }) => aoPedaco(data);
  audio.createMediaStreamSource(som).connect(pcm);
}
