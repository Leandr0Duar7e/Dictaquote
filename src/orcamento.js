// O que a app faz com o que ele diz: ouvir, escrever e rever. Sem HTTP nem sessões.

import { PROMPT_COMPOR, PROMPT_REVER } from "./prompts.js";
import { ouvir, preencher, FLASH, MEDIUM } from "./modelos.js";
import { parecemErrados, semTotalInventado } from "./numeros.js";
import { analisar, escreverTexto } from "../public/documento.js";
import { PALAVRAS_DO_OFICIO } from "../public/palavras.js";

export const MAX_CARACTERES = 6000;

// O modelo preenche os campos do orçamento e o código escreve o texto. Assim o
// formato nunca varia, e não vem nenhum "Aqui está o seu orçamento:".
const texto = { type: "string" };
const lista = (items) => ({ type: "array", items });
const objeto = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const ESQUEMA_COMPOR = objeto({
  cliente: texto,
  local: texto,
  itens: lista(objeto({ descricao: texto, quantidade: texto, preco: texto })),
  total: texto,
  prazo: texto,
  notas: texto,
  outras: lista(texto),
});
const ESQUEMA_REVER = objeto({ documento: texto });

// Um erro que é para ele ler, com o estado HTTP certo.
export class Recusa extends Error {
  constructor(mensagem, estado) {
    super(mensagem);
    this.estado = estado;
  }
}

/** A gravação → { texto }, que é "" se não se ouvir ninguém. */
export async function passarATexto(env, gravacao) {
  if (!gravacao.size) throw new Recusa("Pedido inválido.", 400);
  const texto = await ouvir(env, gravacao, PALAVRAS_DO_OFICIO);
  // Às vezes escreve "€2,275", à inglesa. Ninguém diz um preço com três casas decimais.
  return { texto: texto.replace(/€\s?\d{1,3},\d{3}(?!\d)|(?<!\d)\d{1,3},\d{3}(?=\s?(?:€|euros))/g, (n) => n.replace(",", "")) };
}

/**
 * { documento, ditado } → { documento, confirmar }, já com o que ele disse.
 * `confirmar` avisa que os números podem não estar certos.
 */
export async function compor(env, corpo) {
  const documento = textoCurto(corpo.documento);
  const ditado = textoCurto(corpo.ditado);
  if (!ditado) throw new Recusa("Não percebi o que disse.", 400);

  const { extra, ...campos } = analisar(documento);
  const atual = documento
    ? JSON.stringify({ ...campos, outras: extra }, null, 1)
    : "(vazio — ainda não há orçamento)";
  const pedido = {
    sistema: PROMPT_COMPOR,
    esquema: ESQUEMA_COMPOR,
    entrada: `ORÇAMENTO ATUAL:\n${atual}\n\nO QUE O UTILIZADOR DISSE AGORA:\n${ditado}`,
  };

  // Se o Flash falhar ou os números não baterem com o que ele disse, pede-se ao
  // Medium. Se nenhum bater, fica o primeiro que respondeu.
  let primeiro = null;
  for (const modelo of [FLASH, MEDIUM]) {
    try {
      const { outras, ...resto } = await preencher(env, modelo, pedido);
      const novo = escreverTexto({ ...resto, extra: outras });
      if (!parecemErrados(novo, documento, ditado)) return { documento: novo, confirmar: false };
      primeiro ??= novo;
    } catch (erro) {
      console.error("falha do modelo:", erro && erro.message);
    }
  }
  if (primeiro === null) throw new Error("nenhum modelo escreveu o orçamento");
  return { documento: semTotalInventado(primeiro, documento, ditado), confirmar: true };
}

/** { documento } → { documento }, só com os erros de escrita corrigidos. */
export async function rever(env, corpo) {
  const documento = textoCurto(corpo.documento);
  if (!documento) throw new Recusa("Não há nada para rever.", 400);
  const pedido = { sistema: PROMPT_REVER, esquema: ESQUEMA_REVER, entrada: documento };
  const { documento: revisto } = await preencher(env, FLASH, pedido).catch((erro) => {
    console.error("falha do modelo:", erro && erro.message);
    return preencher(env, MEDIUM, pedido);
  });
  if (!revisto?.trim()) throw new Error("revisão vazia");
  return { documento: revisto.trim() };
}

function textoCurto(valor) {
  const limpo = typeof valor === "string" ? valor.trim() : "";
  if (limpo.length > MAX_CARACTERES) throw new Recusa("Texto demasiado longo.", 413);
  return limpo;
}
