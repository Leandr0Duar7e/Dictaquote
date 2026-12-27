import { PROMPT_COMPOR, PROMPT_REVER } from "./prompts.js";
import { motivoRecusa } from "./acesso.js";

// Confirmado em ai.google.dev/gemini-api/docs/models (2026-09-06).
// A Google renomeia e reforma as variantes Flash com frequência: se um dia
// aparecerem erros 404 da API, é esta linha que muda.
const MODELO_GEMINI = "gemini-3.5-flash-lite";
const MODELO_RESERVA = "@cf/meta/llama-3.1-8b-instruct-fp8-fast";

const MAX_CARACTERES = 6000;
const TIMEOUT_MS = 8000;

// O modelo devolve isto e mais nada — sem "Aqui está o seu orçamento:".
const ESQUEMA = {
  type: "OBJECT",
  properties: { documento: { type: "STRING" } },
  required: ["documento"],
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Os ficheiros estáticos são servidos antes do Worker, por isso tudo o que
    // chega aqui ou é /api/* ou não existe.
    if (url.pathname !== "/api/compor" && url.pathname !== "/api/rever") {
      return resposta({ erro: "Não encontrado." }, 404);
    }

    // Antes de tudo o resto: só passa quem trouxer um token válido do Access.
    const recusa = await motivoRecusa(request, env);
    if (recusa) {
      console.error("pedido recusado:", recusa);
      return resposta({ erro: "Sem acesso. Feche a página e entre outra vez." }, 403);
    }

    if (request.method !== "POST") {
      return resposta({ erro: "Método não permitido." }, 405, { Allow: "POST" });
    }

    // Só a própria página chama a API. Um browser marca os pedidos vindos de
    // outro site (incluindo outro subdomínio de leandroduarte.dev, que levaria
    // o cookie do Access); esses ficam à porta. Sem o cabeçalho (curl, browsers
    // antigos) segue, e o Access continua à frente.
    const origem = request.headers.get("sec-fetch-site");
    if (origem && origem !== "same-origin") {
      return resposta({ erro: "Pedido inválido." }, 403);
    }

    // O tipo tem de ser exatamente application/json. Um "text/plain; x=application/json"
    // passaria numa procura por substring, e o browser envia-o de outro site sem preflight.
    const tipo = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (tipo !== "application/json") {
      return resposta({ erro: "Pedido inválido." }, 400);
    }

    // Lê o corpo como texto e mede-o ANTES de tocar no modelo: um pedido enorme
    // é rejeitado sem gastar um único token.
    let bruto;
    try {
      bruto = await request.text();
    } catch {
      return resposta({ erro: "Pedido inválido." }, 400);
    }
    if (bruto.length > MAX_CARACTERES * 3) {
      return resposta({ erro: "Texto demasiado longo." }, 413);
    }

    let corpo;
    try {
      corpo = JSON.parse(bruto);
    } catch {
      return resposta({ erro: "Pedido inválido." }, 400);
    }
    if (corpo === null || typeof corpo !== "object" || Array.isArray(corpo)) {
      return resposta({ erro: "Pedido inválido." }, 400);
    }

    const documento = typeof corpo.documento === "string" ? corpo.documento : "";
    const ditado = typeof corpo.ditado === "string" ? corpo.ditado : "";

    if (documento.length > MAX_CARACTERES || ditado.length > MAX_CARACTERES) {
      return resposta({ erro: "Texto demasiado longo." }, 413);
    }

    let sistema;
    let entrada;
    if (url.pathname === "/api/compor") {
      if (!ditado.trim()) {
        return resposta({ erro: "Não percebi o que disse." }, 400);
      }
      sistema = PROMPT_COMPOR;
      entrada =
        `DOCUMENTO ATUAL:\n${documento.trim() || "(vazio — ainda não há orçamento)"}\n\n` +
        `O QUE O UTILIZADOR DISSE AGORA:\n${ditado.trim()}`;
    } else {
      if (!documento.trim()) {
        return resposta({ erro: "Não há nada para rever." }, 400);
      }
      sistema = PROMPT_REVER;
      entrada = documento;
    }

    try {
      const texto = await comModelo(env, sistema, entrada);
      if (!texto || !texto.trim()) {
        return resposta({ erro: "Não consegui escrever o orçamento. Tente outra vez." }, 502);
      }
      const final = url.pathname === "/api/compor" ? semTotalInventado(texto, documento, ditado) : texto;
      return resposta({ documento: final.trim() }, 200);
    } catch (erro) {
      // O detalhe fica nos logs da Cloudflare; o browser recebe só isto.
      // Devolver a mensagem de erro de origem é como as chaves acabam na consola.
      console.error("falha do modelo:", erro && erro.message);
      return resposta({ erro: "Não consegui escrever o orçamento. Tente outra vez." }, 502);
    }
  },
};

// O prompt proíbe contas, mas de vez em quando o modelo soma na mesma. Um total
// que ele não ditou nem estava no orçamento sai, e volta o que lá estava.
export function semTotalInventado(novo, documento, ditado) {
  const LINHA = /^total[ \t]*:.*$/im;
  const total = novo.match(LINHA)?.[0];
  if (!total) return novo;

  const soAlgarismos = (texto) => texto.replace(/[.\s]/g, "").replace(/,00?(?!\d)/g, "");
  const valor = soAlgarismos(total).match(/\d+(,\d+)?/)?.[0];
  const disseTotal = /total|ao todo|(fica|são|dá|faz) tudo|tudo junto/i.test(ditado);
  if (!valor || disseTotal || soAlgarismos(`${documento} ${ditado}`).includes(valor)) return novo;

  return novo.replace(LINHA, () => documento.match(LINHA)?.[0] ?? "");
}

// Gemini primeiro; se falhar, Workers AI. Nunca deixa a app sem saída.
async function comModelo(env, sistema, entrada) {
  try {
    return await comGemini(env, sistema, entrada);
  } catch (erro) {
    console.error("gemini falhou, a usar reserva:", erro && erro.message);
    return await comReserva(env, sistema, entrada);
  }
}

async function comGemini(env, sistema, entrada) {
  const chave = env.GEMINI_API_KEY;
  if (!chave) throw new Error("GEMINI_API_KEY em falta");

  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": chave },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: [{ role: "user", parts: [{ text: entrada }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: ESQUEMA,
          temperature: 0.2,
        },
      }),
    },
  );

  if (!resp.ok) {
    // Só o código. O corpo da resposta da Google pode repetir a chave enviada.
    throw new Error(`gemini HTTP ${resp.status}`);
  }

  // JSON.parse errors quote part of the text, which is a client's quote.
  // Use a fixed message instead so it never reaches the logs.
  let texto;
  try {
    const dados = await resp.json();
    texto = dados?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (texto) return JSON.parse(texto).documento;
  } catch {
    throw new Error("gemini returned invalid JSON");
  }
  throw new Error("gemini devolveu resposta vazia");
}

async function comReserva(env, sistema, entrada) {
  if (!env.AI) throw new Error("binding AI indisponível");
  const saida = await env.AI.run(MODELO_RESERVA, {
    messages: [
      { role: "system", content: sistema },
      { role: "user", content: entrada },
    ],
    max_tokens: 1200,
    temperature: 0.2,
  });
  return extrairDocumento(saida?.response ?? "");
}

// O Llama nem sempre devolve JSON limpo. Isto aceita as três formas que ele usa:
// JSON puro, JSON dentro de ``` , ou o documento em texto simples.
export function extrairDocumento(texto) {
  let limpo = String(texto).trim();
  limpo = limpo.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/,  "").trim();

  const abre = limpo.indexOf("{");
  const fecha = limpo.lastIndexOf("}");
  if (abre !== -1 && fecha > abre) {
    try {
      const objeto = JSON.parse(limpo.slice(abre, fecha + 1));
      if (typeof objeto.documento === "string") return objeto.documento;
    } catch {
      // segue para o texto simples
    }
  }
  return limpo;
}

function resposta(objeto, status, extra) {
  return new Response(JSON.stringify(objeto), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      // Sem Access-Control-Allow-Origin: não há chamador legítimo noutra origem,
      // e um "*" deixaria qualquer site gastar a quota.
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...(extra || {}),
    },
  });
}
