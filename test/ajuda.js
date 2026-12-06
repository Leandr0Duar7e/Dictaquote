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
export async function tokenAccess({ mudar = {}, chave = parDeChaves.privateKey, kid = KID } = {}) {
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
  const assinado = `${parte({ alg: "RS256", kid, typ: "JWT" })}.${parte(dados)}`;
  const assinatura = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", chave, new TextEncoder().encode(assinado));
  return `${assinado}.${base64Url(new Uint8Array(assinatura))}`;
}

export const TOKEN = await tokenAccess();

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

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

/** Pedido POST como o browser o faria, já com o token do Access. */
export function post(corpo, cabecalhos) {
  return {
    method: "POST",
    headers: { "cf-access-jwt-assertion": TOKEN, ...(cabecalhos || { "content-type": "application/json" }) },
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  };
}

function respostaJson(objeto, estado = 200) {
  return new Response(JSON.stringify(objeto), {
    status: estado,
    headers: { "content-type": "application/json" },
  });
}
