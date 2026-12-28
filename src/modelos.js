// As chamadas à Mistral: ouvir (Voxtral) e escrever. Os nomes dos modelos estão todos aqui.
//
// O Voxtral e o Flash são versões de pré-lançamento: podem ser retirados com um mês
// de aviso. O Medium é estável, mas acaba a 30 de abril de 2027.

const MODELO_VOZ = "voxtral-small-transcribe-3-1";
const MODELO_AO_VIVO = "voxtral-mini-transcribe-realtime-3-1";

// O primeiro escreve melhor; o segundo é a reserva, e responde em menos de um segundo.
export const FLASH = { model: "mistral-5-flash", reasoning_effort: "low" };
export const MEDIUM = { model: "mistral-medium-3-5", reasoning_effort: "none", temperature: 0.2 };

// A página espera mais do que isto (app.js): 90 s pela voz, e 30 s pela escrita, onde
// têm de caber os dois modelos, um a seguir ao outro.
const LIMITE_VOZ_MS = 60_000;
const LIMITE_ESCRITA_MS = 13_000;

/** A gravação passa a texto. Devolve "" se não se ouvir ninguém. */
export async function ouvir(env, gravacao, palavras) {
  const form = new FormData();
  form.append("model", MODELO_VOZ);
  form.append("language", "pt");
  for (const palavra of palavras) form.append("context_bias", palavra);
  form.append("file", gravacao, "ditado.webm");
  const dados = await pedirJson(MODELO_VOZ, "audio/transcriptions", env, form, LIMITE_VOZ_MS);
  if (typeof dados.text !== "string") throw new Error(`${MODELO_VOZ} devolveu resposta vazia`);
  return dados.text.trim();
}

/**
 * Liga a página à transcrição ao vivo. As mensagens passam de um lado para o outro sem
 * o Worker lhes tocar (ver public/ao-vivo.js); aqui só se junta a chave, que não sai daqui.
 */
export async function ligarAoVivo(env) {
  const resp = await fetch(`https://api.mistral.ai/v1/audio/transcriptions/realtime?model=${MODELO_AO_VIVO}`, {
    headers: { upgrade: "websocket", authorization: `Bearer ${env.MISTRAL_API_KEY}` },
  });
  if (!resp.webSocket) throw new Error(`${MODELO_AO_VIVO} HTTP ${resp.status}`);
  return new Response(null, { status: 101, webSocket: resp.webSocket });
}

/** Pede a um modelo de escrita que preencha o `esquema`, e devolve o objeto. */
export async function preencher(env, modelo, { sistema, entrada, esquema }) {
  const dados = await pedirJson(modelo.model, "chat/completions", env, JSON.stringify({
    ...modelo,
    messages: [{ role: "system", content: sistema }, { role: "user", content: entrada }],
    response_format: { type: "json_schema", json_schema: { name: "orcamento", strict: true, schema: esquema } },
  }), LIMITE_ESCRITA_MS);
  // Quando o modelo pensa primeiro, o conteúdo vem em pedaços: o raciocínio e a resposta.
  const conteudo = dados.choices?.[0]?.message?.content;
  return lerJson(modelo.model, Array.isArray(conteudo)
    ? conteudo.filter((c) => c.type === "text").map((c) => c.text).join("")
    : conteudo);
}

// Os erros vão para os logs, por isso levam só o nome e o código: o corpo da
// resposta pode repetir a chave, e um erro do JSON.parse cita o texto do cliente.
async function pedirJson(nome, caminho, env, body, limite) {
  const resp = await fetch(`https://api.mistral.ai/v1/${caminho}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.MISTRAL_API_KEY}`,
      ...(typeof body === "string" ? { "content-type": "application/json" } : {}),   // o FormData traz o seu
    },
    signal: AbortSignal.timeout(limite),
    body,
  });
  if (!resp.ok) throw new Error(`${nome} HTTP ${resp.status}`);
  return lerJson(nome, await resp.text());
}

function lerJson(nome, texto) {
  try {
    return JSON.parse(texto);
  } catch {
    throw new Error(`${nome} devolveu JSON inválido`);
  }
}
