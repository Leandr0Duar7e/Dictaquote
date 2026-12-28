// Compara os números da resposta com os que ele disse. Nunca faz contas.

import { analisar } from "../public/documento.js";

// "1.250,00 €" e "1250 €" são o mesmo número. O 2 de "m2" não é nenhum.
const NUMERO = /(?<!\d|(?<!\p{L})m)(?:\d{1,3}(?:[.\s]\d{3})+(?!\d)|\d+)(?:,\d+)?/gu;
const numeros = (texto) => (texto.match(NUMERO) || []).map((n) => Number(n.replace(/[.\s]/g, "").replace(",", ".")));

// Os que têm de bater: os preços todos, e o resto só a partir de 20, porque é
// normal um número pequeno mudar de forma ("2 dias" passa a "dois dias").
const PRECO = new RegExp(`${NUMERO.source}(?=\\s?(?:€|euros?))`, "gu");
const importantes = (texto) => [...numeros(texto).filter((n) => n >= 20), ...(texto.match(PRECO) || []).flatMap(numeros)];

// "349 euros e 90 cêntimos" fica escrito 349,90.
const eEste = (dito, escrito) => dito === escrito || (Number.isInteger(dito) && Math.floor(escrito) === dito);

const frase = (opcoes) => new RegExp(`(?<!\\p{L})(?:${opcoes})(?!\\p{L})`, "iu");

// Se ele se corrigir ou mandar tirar, é normal faltar um número ou um trabalho.
const CORRIGE = frase("não(?=[,.]|\\s(?:é|são|espera|minto))|minto|espera|afinal|aliás|em vez|tir\\p{L}*|apag\\p{L}*|começar?|novo orçamento");

// Um valor dito por extenso ("3 mil", "seis euros") não se consegue comparar.
const POR_EXTENSO = frase("mil|cem|cento|\\p{L}*[cz]ent[oa]s|quinhent[oa]s|vinte|trinta|(?:quar|cinqu|sess|set|oit|nov)enta|\\p{L}+ euros?");

const inventou = (novo, documento, ditado) => {
  const conhecidos = numeros(`${documento}\n${ditado}`);
  return !POR_EXTENSO.test(ditado) && importantes(novo).some((n) => !conhecidos.some((c) => eEste(c, n)));
};

// Partes de um número que se escrevem de outra maneira: "3 mil", "90 cêntimos", "um metro e 20".
const PARTES = /\d+ (?:mil|cêntimos)(?!\p{L})|(?<=metros? e )\d+/giu;

const perdeu = (novo, antes) => {
  const escritos = numeros(novo);
  return importantes(antes.replace(PARTES, "")).some((n) => !escritos.some((e) => eEste(n, e)));
};

// Cada trabalho que lá estava tem de continuar, com a mesma descrição ou o mesmo preço.
function perdeuTrabalho(novo, documento) {
  let faltam = analisar(documento).itens;
  const restam = analisar(novo).itens;
  for (const campo of ["descricao", "preco"]) {
    faltam = faltam.filter((antigo) => {
      const n = restam.findIndex((item) => item[campo] === antigo[campo]);
      if (n >= 0) restam.splice(n, 1);
      return n < 0;
    });
  }
  return faltam.length > 0;
}

/** O modelo escreveu um número que ele não disse, ou perdeu um número ou um trabalho? */
export function parecemErrados(novo, documento, ditado) {
  if (inventou(novo, documento, ditado)) return true;
  if (CORRIGE.test(ditado)) return false;
  // Se ele não disse número nenhum, os que lá estavam não têm razão para mudar.
  const semNumeros = !numeros(ditado).length && !POR_EXTENSO.test(ditado);
  return perdeu(novo, ditado) || perdeuTrabalho(novo, documento) || (semNumeros && perdeu(novo, documento));
}

// O prompt proíbe contas, mas de vez em quando um modelo soma na mesma. Um total
// que ele não ditou nem estava no orçamento sai, e volta o que lá estava.
const LINHA_TOTAL = /^total[ \t]*:.*$/im;
export function semTotalInventado(novo, documento, ditado) {
  const total = novo.match(LINHA_TOTAL)?.[0];
  const disseTotal = /total|ao todo|(fica|são|dá|faz) tudo|tudo junto/i.test(ditado);
  if (!total || disseTotal || !inventou(total, documento, ditado)) return novo;
  return novo.replace(LINHA_TOTAL, () => documento.match(LINHA_TOTAL)?.[0] ?? "").trim();
}
