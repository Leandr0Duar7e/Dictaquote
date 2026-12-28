// Utilitários partilhados pelos testes que falam com o modelo.
//
// O modelo está sempre simulado: os testes têm de ser gratuitos, offline,
// instantâneos e sempre iguais — e uma chamada verdadeira a um modelo não é
// nenhuma dessas coisas.
//
// Como o Worker e os testes correm no mesmo isolate, trocar o `fetch` global
// chega para apanhar as chamadas que saem do Worker. O SELF.fetch() não passa
// por aqui, é um service binding — por isso os pedidos à app continuam a
// funcionar normalmente.
//
// O simulador também é a espia: guarda tudo o que saiu e conta as chamadas.

import { env } from "cloudflare:test";
import { vi } from "vitest";
import { _definirChavesParaTestes } from "../src/acesso.js";

// --- Cloudflare Access -------------------------------------------------------
// Em produção o Access põe um token assinado em cada pedido. Aqui fazemos de
// Access: uma chave RSA gerada na hora, posta na cache do Worker, e tokens
// assinados com ela. Nada sai para a rede.

const KID = "chave-de-teste";
const parDeChaves = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const publica = await crypto.subtle.exportKey("jwk", parDeChaves.publicKey);
await _definirChavesParaTestes(env.ACCESS_TEAM_DOMAIN, [{ ...publica, kid: KID }]);

/** Um token como o do Access. `mudar` altera os dados; `chave` assina com outra chave. */
export async function tokenAccess({ mudar = {}, chave = parDeChaves.privateKey } = {}) {
  const agora = Math.floor(Date.now() / 1000);
  const dados = {
    iss: env.ACCESS_TEAM_DOMAIN,
    aud: [env.ACCESS_AUD],
    email: "teste@exemplo.test",
    iat: agora,
    nbf: agora,
    exp: agora + 3600,
    ...mudar,
  };
  const parte = (o) => base64Url(new TextEncoder().encode(JSON.stringify(o)));
  const assinado = `${parte({ alg: "RS256", kid: KID, typ: "JWT" })}.${parte(dados)}`;
  const assinatura = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", chave, new TextEncoder().encode(assinado));
  return `${assinado}.${base64Url(new Uint8Array(assinatura))}`;
}

export const TOKEN = await tokenAccess();

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const CHAT = "https://api.mistral.ai/v1/chat/completions";
const VOZ = "https://api.mistral.ai/v1/audio/transcriptions";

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

const CAMPOS = { cliente: "", local: "", itens: [], total: "", prazo: "", notas: "", outras: [] };

/** Os campos que o modelo devolve, só com os que interessam ao teste. `itens` são trios. */
export const campos = ({ itens = [], ...resto }) =>
  ({ ...CAMPOS, ...resto, itens: itens.map(([descricao, quantidade, preco]) => ({ descricao, quantidade, preco })) });

/**
 * Faz de Mistral. `voxtral`, `flash` e `medium` recebem o pedido e devolvem a resposta
 * desse modelo, ou um número para falhar com esse estado HTTP. Os que faltarem rebentam.
 */
export function simular({ voxtral, flash, medium }) {
  const responder = (r, corpo) => (typeof r === "number" ? respostaJson({}, r) : respostaJson(corpo(r)));
  return instalar((url, { body }) => {
    if (url === VOZ && voxtral) return responder(voxtral(body), (text) => ({ text }));
    if (url === CHAT) {
      const { model, messages: [, { content: entrada }] } = JSON.parse(body);
      // O Flash pensa primeiro, por isso responde em pedaços. O Medium responde só o texto.
      if (model === "mistral-5-flash" && flash) {
        return responder(flash(entrada), (r) => ({ choices: [{ message: {
          content: [{ type: "thinking", thinking: [] }, { type: "text", text: JSON.stringify(r) }],
        } }] }));
      }
      if (model === "mistral-medium-3-5" && medium) {
        return responder(medium(entrada), (r) => ({ choices: [{ message: { content: JSON.stringify(r) } }] }));
      }
    }
    throw new Error(`chamada inesperada para ${url}`);
  });
}

/** Todos os modelos respondem o mesmo, com um estado e um corpo à escolha. */
export function simularResposta(estado, corpo) {
  return instalar(() => (typeof corpo === "string" ? new Response(corpo, { status: estado }) : respostaJson(corpo, estado)));
}

/** Qualquer chamada para fora rebenta. Prova que o Worker nem tentou. */
export function proibirChamadas() {
  return instalar((url) => {
    throw new Error(`o Worker não devia ter chamado nada, mas chamou ${url}`);
  });
}

/** Pedido POST como o browser o faria, já com o token do Access. */
export function post(corpo, cabecalhos) {
  return {
    method: "POST",
    headers: { "cf-access-jwt-assertion": TOKEN, ...(cabecalhos || { "content-type": "application/json" }) },
    body: typeof corpo === "string" || corpo instanceof Uint8Array ? corpo : JSON.stringify(corpo),
  };
}

function respostaJson(objeto, estado = 200) {
  return new Response(JSON.stringify(objeto), {
    status: estado,
    headers: { "content-type": "application/json" },
  });
}
