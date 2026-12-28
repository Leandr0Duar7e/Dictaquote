import { motivoRecusa } from "./acesso.js";
import { ligarAoVivo } from "./modelos.js";
import { passarATexto, compor, rever, Recusa, MAX_CARACTERES } from "./orcamento.js";

// Tamanhos máximos do pedido. Os 5 minutos que a página grava são cerca de 1,2 MB.
const MAX_GRAVACAO = 3_000_000;
const MAX_TEXTO = MAX_CARACTERES * 3;

const TIPO_JSON = "application/json";
const AO_VIVO = "/api/ao-vivo";
const NAO_ESCREVI = "Não consegui escrever o orçamento. Tente outra vez.";
const CAMINHOS = {
  // A gravação vem em bruto: em base64 dentro de JSON, descodificá-la gastava o tempo todo do Worker.
  "/api/ouvir": { fazer: passarATexto, tipo: "audio/webm", maximo: MAX_GRAVACAO, falhou: "Não consegui passar a texto o que disse. Tente outra vez." },
  "/api/compor": { fazer: compor, tipo: TIPO_JSON, maximo: MAX_TEXTO, falhou: NAO_ESCREVI },
  "/api/rever": { fazer: rever, tipo: TIPO_JSON, maximo: MAX_TEXTO, falhou: NAO_ESCREVI },
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Os ficheiros estáticos são servidos antes do Worker, por isso tudo o que
    // chega aqui ou é /api/* ou não existe.
    const caminho = Object.hasOwn(CAMINHOS, url.pathname) && CAMINHOS[url.pathname];
    if (!caminho && url.pathname !== AO_VIVO) {
      return resposta({ erro: "Não encontrado." }, 404);
    }

    // Antes de tudo o resto: só passa quem trouxer um token válido do Access.
    const recusa = await motivoRecusa(request, env);
    if (recusa) {
      console.error("pedido recusado:", recusa);
      return resposta({ erro: "Sem acesso. Feche a página e entre outra vez." }, 403);
    }

    // Só a própria página chama a API. Um browser marca os pedidos vindos de
    // outro site (incluindo outro subdomínio de leandroduarte.dev, que levaria
    // o cookie do Access); esses ficam à porta. Sem o cabeçalho (curl, browsers
    // antigos) segue, e o Access continua à frente.
    const origem = request.headers.get("sec-fetch-site");
    if (origem && origem !== "same-origin") {
      return resposta({ erro: "Pedido inválido." }, 403);
    }

    if (url.pathname === AO_VIVO) return aoVivo(request, env);

    if (request.method !== "POST") {
      return resposta({ erro: "Método não permitido." }, 405, { Allow: "POST" });
    }

    // O tipo tem de ser exatamente este. Um "text/plain; x=application/json" passaria
    // numa procura por substring, e o browser envia-o de outro site sem preflight.
    const tipo = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (tipo !== caminho.tipo) {
      return resposta({ erro: "Pedido inválido." }, 400);
    }

    // Mede ANTES de tocar no modelo: um pedido enorme é rejeitado sem gastar um
    // único token. O content-length pode faltar, por isso mede-se também o corpo.
    const enorme = () => resposta({ erro: "É demasiado longo." }, 413);
    if (Number(request.headers.get("content-length")) > caminho.maximo) return enorme();
    let corpo;
    try {
      corpo = await request.blob();
      if (corpo.size > caminho.maximo) return enorme();
      if (tipo === TIPO_JSON) corpo = JSON.parse(await corpo.text());
    } catch {
      return resposta({ erro: "Pedido inválido." }, 400);
    }
    if (corpo === null || typeof corpo !== "object" || Array.isArray(corpo)) {
      return resposta({ erro: "Pedido inválido." }, 400);
    }

    try {
      return resposta(await caminho.fazer(env, corpo), 200);
    } catch (erro) {
      if (erro instanceof Recusa) return resposta({ erro: erro.message }, erro.estado);
      // O detalhe fica nos logs da Cloudflare; o browser recebe só isto.
      // Devolver a mensagem de erro de origem é como as chaves acabam na consola.
      console.error("falha do modelo:", erro && erro.message);
      return resposta({ erro: caminho.falhou }, 502);
    }
  },
};

// Um WebSocket não passa pelo preflight, e outro site podia abri-lo com o cookie do
// Access. O browser manda sempre o Origin, mas não o sec-fetch-site: tem de ser o nosso.
async function aoVivo(request, env) {
  if (request.headers.get("upgrade") !== "websocket" || request.headers.get("origin") !== new URL(request.url).origin) {
    return resposta({ erro: "Pedido inválido." }, 400);
  }
  try {
    return await ligarAoVivo(env);
  } catch (erro) {
    console.error("falha do modelo:", erro && erro.message);
    return resposta({ erro: "Sem transcrição ao vivo." }, 502);
  }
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
      ...extra,
    },
  });
}
