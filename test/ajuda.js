// Utilitários partilhados pelos testes que falam com o modelo.
//
// O modelo está sempre simulado: os testes têm de ser gratuitos, offline,
// instantâneos e sempre iguais — e uma chamada verdadeira ao Gemini não é
// nenhuma dessas coisas.
//
// Como o Worker e os testes correm no mesmo isolate, trocar o `fetch` global
// chega para apanhar as chamadas que saem do Worker. O SELF.fetch() não passa
// por aqui, é um service binding — por isso os pedidos à app continuam a
// funcionar normalmente.
//
// O simulador também é a espia: guarda tudo o que saiu e conta as chamadas.

import { vi } from "vitest";

export const CAMINHO_GEMINI = "generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";

function instalar(responder) {
  const espia = { chamadas: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, opcoes) => {
      espia.chamadas.push({ url: String(url), opcoes });
      return responder(String(url), opcoes);
    }),
  );
  return espia;
}

/** Responde como o Gemini responderia. `responder` recebe o texto enviado. */
export function simularGemini(responder) {
  return instalar((url, opcoes) => {
    if (!url.includes(CAMINHO_GEMINI)) {
      throw new Error(`chamada inesperada para ${url}`);
    }
    const pedido = JSON.parse(opcoes.body);
    const documento = responder(textoEnviado(pedido), pedido);
    return respostaJson({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ documento }) }] } }],
    });
  });
}

/** Faz o Gemini falhar com um estado e um corpo à escolha. */
export function simularFalhaGemini(estado, corpo) {
  return instalar(() => respostaJson(corpo, estado));
}

/** Qualquer chamada para fora rebenta. Prova que o Worker nem tentou. */
export function proibirChamadas() {
  return instalar((url) => {
    throw new Error(`o Worker não devia ter chamado nada, mas chamou ${url}`);
  });
}

export function textoEnviado(pedido) {
  return pedido.contents[0].parts[0].text;
}

export function post(corpo, cabecalhos) {
  return {
    method: "POST",
    headers: cabecalhos || { "content-type": "application/json" },
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  };
}

function respostaJson(objeto, estado = 200) {
  return new Response(JSON.stringify(objeto), {
    status: estado,
    headers: { "content-type": "application/json" },
  });
}
