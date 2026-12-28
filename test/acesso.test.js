import { SELF, env } from "cloudflare:test";
import { describe, it, expect, afterEach, vi } from "vitest";
import { proibirChamadas, simular, campos, tokenAccess } from "./ajuda.js";
import { motivoRecusa } from "../src/acesso.js";

afterEach(() => vi.unstubAllGlobals());

// O Access já barra estranhos antes do Worker. Estes testes provam a segunda
// camada: se a política do Access desaparecer, o Worker não serve ninguém.

const pedido = (token) =>
  new Request("https://exemplo.test/api/compor", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { "cf-access-jwt-assertion": token } : {}) },
    body: JSON.stringify({ documento: "", ditado: "pintar a sala trezentos euros" }),
  });

// Os valores verdadeiros vêm do wrangler.jsonc, como em produção.
const ENV = { ACCESS_TEAM_DOMAIN: env.ACCESS_TEAM_DOMAIN, ACCESS_AUD: env.ACCESS_AUD };

describe("acesso", () => {
  it("recusa um pedido sem token antes de chegar ao modelo", async () => {
    const espia = proibirChamadas();
    const r = await SELF.fetch(pedido(null));
    expect(r.status).toBe(403);
    expect(JSON.parse(await r.text())).toHaveProperty("erro");
    expect(espia.chamadas).toHaveLength(0);
  });

  it("aceita o token do Access", async () => {
    simular({ flash: () => campos({ cliente: "André Silva" }) });
    const r = await SELF.fetch(pedido(await tokenAccess()));
    expect(r.status).toBe(200);
  });

  it("recusa tokens forjados, de outra aplicação, de outro emissor ou expirados", async () => {
    proibirChamadas();
    const outra = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign"],
    );
    const casos = {
      "assinatura inválida": await tokenAccess({ chave: outra.privateKey }),
      "audiência errada": await tokenAccess({ mudar: { aud: ["outra-aplicacao"] } }),
      "emissor errado": await tokenAccess({ mudar: { iss: "https://atacante.cloudflareaccess.com" } }),
      "token expirado": await tokenAccess({ mudar: { exp: Math.floor(Date.now() / 1000) - 3600 } }),
      "token mal formado": "isto.nao-e.um-token",
    };
    for (const [motivo, token] of Object.entries(casos)) {
      expect(await motivoRecusa(pedido(token), ENV), motivo).toBe(motivo);
    }
  });

  it("falha fechado se o Access não estiver configurado", async () => {
    const token = await tokenAccess();
    expect(await motivoRecusa(pedido(token), {})).toBe("Access não configurado");
    expect(await motivoRecusa(pedido(token), { ...ENV, ACCESS_AUD: "" })).toBe("Access não configurado");
  });
});
