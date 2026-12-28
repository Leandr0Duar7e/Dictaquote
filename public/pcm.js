// Corre na linha do áudio: junta o som em pedaços de 100 ms, em PCM de 16 bits.
const AMOSTRAS = 1600;

registerProcessor("pcm", class extends AudioWorkletProcessor {
  pedaco = new Int16Array(AMOSTRAS);
  cheio = 0;

  process([[canal]]) {
    for (const amostra of canal || []) {
      this.pedaco[this.cheio++] = Math.max(-1, Math.min(1, amostra)) * 0x7fff;
      if (this.cheio === AMOSTRAS) {
        this.port.postMessage(this.pedaco);   // vai uma cópia
        this.cheio = 0;
      }
    }
    return true;
  }
});
