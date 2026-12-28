// Runs the made-up cases through the real code and the real models, and scores them.
// Costs a few cents. Keys come from .dev.vars.
//
//   node evals/avaliar.js [ids, e.g. 1-18,21]     what he says, as text → the quote
//   node evals/avaliar.js voz <folder>            <id>.webm of each script in guioes.js → the quote

import { readFileSync, existsSync } from "node:fs";
import { compor, rever, passarATexto } from "../src/orcamento.js";
import { analisar } from "../public/documento.js";
import { CASOS } from "./casos.js";
import { GUIOES, BASE, perdeuOuvir, perdeuFolha } from "./guioes.js";

const INTERVALO_MS = 1500;   // Mistral allows about 41 Flash requests a minute

const env = Object.fromEntries(readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
  .split("\n").map((l) => l.match(/^(\w+)\s*=\s*["']?(.*?)["']?\s*$/)?.slice(1)).filter(Boolean));

async function escrito(id) {
  const caso = CASOS.find((c) => c.id === id);
  const { documento, confirmar } = await (caso.rever ? rever : compor)(env, caso);
  return { documento, confirmar, erros: caso.verificar(documento, analisar(documento)).map(([tipo, texto]) => `${tipo}: ${texto}`) };
}

async function falado(id, pasta) {
  const guiao = GUIOES.find((g) => g.id === id);
  const { texto } = await passarATexto(env, new Blob([readFileSync(`${pasta}/${id}.webm`)], { type: "audio/webm" }));
  const { documento, confirmar } = await compor(env, { documento: guiao.edita ? BASE : "", ditado: texto });
  const erros = [
    ...perdeuOuvir(guiao, texto).map((p) => `misheard ${p}`),
    ...perdeuFolha(guiao, documento).map((p) => `quote ${p}`),
  ];
  return { texto, documento, confirmar, erros };
}

const [modo = "1-999", pasta] = process.argv.slice(2);
const intervalos = modo.split(",").map((i) => i.split("-").map(Number));
const ids = modo === "voz"
  ? GUIOES.map((g) => g.id).filter((id) => existsSync(`${pasta}/${id}.webm`))
  : CASOS.map((c) => c.id).filter((id) => intervalos.some(([de, ate = de]) => id >= de && id <= ate));

const resultados = await Promise.all(ids.map(async (id, n) => {
  await new Promise((r) => setTimeout(r, n * INTERVALO_MS));
  const inicio = performance.now();
  const r = await (modo === "voz" ? falado(id, pasta) : escrito(id)).catch((e) => ({ erros: [e.message] }));
  return { id, s: (performance.now() - inicio) / 1000, ...r };
}));

for (const { id, erros, texto, documento } of resultados.filter((r) => r.erros.length)) {
  console.log(`\n## ${id}: ${erros.join("; ")}${texto === undefined ? "" : `\nheard: ${texto}`}\n${documento ?? ""}`);
}
const tempos = resultados.map((r) => r.s).sort((a, b) => a - b);
const certos = resultados.filter((r) => !r.erros.length).length;
console.log(`\n${certos}/${ids.length} right, median ${tempos[ids.length >> 1]?.toFixed(1)} s, slowest ${tempos.at(-1)?.toFixed(1)} s`);
console.log(`asked him to check the numbers: ${resultados.filter((r) => r.confirmar).map((r) => r.id).join(", ") || "never"}`);
