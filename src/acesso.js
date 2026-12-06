// Segunda camada de autenticação: o Cloudflare Access já barra quem não está
// na lista antes de o pedido chegar aqui, mas se a política um dia for apagada
// ou mal configurada, o Worker serviria toda a gente e gastaria a quota.
// Por isso o Worker confirma ele próprio o token que o Access lhe passa no
// cabeçalho Cf-Access-Jwt-Assertion: assinatura, emissor, audiência e validade.
//
// Configuração (wrangler.jsonc → vars):
//   ACCESS_TEAM_DOMAIN  https://<equipa>.cloudflareaccess.com
//   ACCESS_AUD          a "Application Audience (AUD) tag" da aplicação Access
// Sem as duas, recusa tudo: falha fechado.

const CABECALHO = "cf-access-jwt-assertion";
const VALIDADE_CHAVES_MS = 60 * 60 * 1000;
const FOLGA_S = 60;

// Chaves públicas do Access, em memória por isolate. { equipa, ate, chaves: Map<kid, CryptoKey> }
let cache = null;

/** Devolve null se o pedido vem do Access, ou o motivo da recusa (só para os logs). */
export async function motivoRecusa(request, env) {
  const equipa = (env.ACCESS_TEAM_DOMAIN || "").replace(/\/+$/, "");
  const aud = env.ACCESS_AUD || "";
  if (!equipa || !aud) return "Access não configurado";

  const token = request.headers.get(CABECALHO);
  if (!token) return "sem token";

  const partes = token.split(".");
  if (partes.length !== 3) return "token mal formado";

  let cabecalho, dados, assinatura;
  try {
    cabecalho = JSON.parse(textoBase64Url(partes[0]));
    dados = JSON.parse(textoBase64Url(partes[1]));
    assinatura = bytesBase64Url(partes[2]);
  } catch {
    return "token mal formado";
  }
  if (cabecalho.alg !== "RS256" || typeof cabecalho.kid !== "string") return "algoritmo inválido";

  const chave = await chavePublica(equipa, cabecalho.kid);
  if (!chave) return "chave desconhecida";

  const assinado = new TextEncoder().encode(`${partes[0]}.${partes[1]}`);
  const valida = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", chave, assinatura, assinado);
  if (!valida) return "assinatura inválida";

  if (dados.iss !== equipa) return "emissor errado";
  const audiencias = Array.isArray(dados.aud) ? dados.aud : [dados.aud];
  if (!audiencias.includes(aud)) return "audiência errada";

  const agora = Math.floor(Date.now() / 1000);
  if (typeof dados.exp !== "number" || dados.exp < agora - FOLGA_S) return "token expirado";
  if (typeof dados.nbf === "number" && dados.nbf > agora + FOLGA_S) return "token ainda não válido";

  return null;
}

async function chavePublica(equipa, kid) {
  const fresco = cache && cache.equipa === equipa && cache.ate > Date.now();
  if (fresco && cache.chaves.has(kid)) return cache.chaves.get(kid);

  // Chave nova (o Access roda-as) ou cache velho: vai buscar outra vez, uma vez.
  try {
    const resp = await fetch(`${equipa}/cdn-cgi/access/certs`);
    if (!resp.ok) throw new Error(`certs HTTP ${resp.status}`);
    const { keys } = await resp.json();
    await guardarChaves(equipa, keys, Date.now() + VALIDADE_CHAVES_MS);
  } catch (erro) {
    console.error("não consegui obter as chaves do Access:", erro && erro.message);
    return null;
  }
  return cache.chaves.get(kid) || null;
}

async function guardarChaves(equipa, jwks, ate) {
  const chaves = new Map();
  for (const jwk of jwks || []) {
    if (jwk.kty !== "RSA" || !jwk.kid) continue;
    const chave = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    chaves.set(jwk.kid, chave);
  }
  cache = { equipa, ate, chaves };
}

/** Só para os testes: põe chaves conhecidas na cache, para não haver rede. */
export async function _definirChavesParaTestes(equipa, jwks) {
  await guardarChaves(equipa, jwks, Date.now() + VALIDADE_CHAVES_MS);
}

function bytesBase64Url(texto) {
  const base64 = texto.replace(/-/g, "+").replace(/_/g, "/");
  const binario = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}

function textoBase64Url(texto) {
  return new TextDecoder().decode(bytesBase64Url(texto));
}
