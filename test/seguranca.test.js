import headersFile from "../public/_headers?raw";
import { SELF, env } from "cloudflare:test";
import { describe, it, expect, afterEach, vi } from "vitest";
import { simularResposta, proibirChamadas, post, TOKEN } from "./ajuda.js";

afterEach(() => vi.unstubAllGlobals());

describe("segurança", () => {
  // O pior desfecho possível: a chave no browser.
  it("nunca serve a chave da API nos ficheiros do browser", async () => {
    const chave = env.MISTRAL_API_KEY;
    expect(chave).toBeTruthy();

    // Pelo env.ASSETS, que é quem serve estes ficheiros em produção. Pelo SELF
    // todos dariam o 404 do Worker e o teste passava sem ver ficheiro nenhum.
    for (const caminho of ["/", "/app.js", "/ditado.js", "/ao-vivo.js", "/palavras.js", "/pcm.js", "/config.js", "/documento.js", "/style.css"]) {
      const r = await env.ASSETS.fetch(new Request(`https://exemplo.test${caminho}`));
      expect(r.status, caminho).toBe(200);
      const corpo = await r.text();
      expect(corpo.length, caminho).toBeGreaterThan(0);
      expect(corpo, `${caminho} contém a chave`).not.toContain(chave);
    }
  });

  it("barra um pedido enorme antes de chegar ao modelo", async () => {
    const espia = proibirChamadas();
    const resposta = await SELF.fetch(
      "https://exemplo.test/api/compor",
      post({ documento: "", ditado: "a".repeat(100_000) }),
    );
    expect(resposta.status).toBe(413);
    const gravacao = await SELF.fetch(
      "https://exemplo.test/api/ouvir",
      post(new Uint8Array(3_000_001), { "content-type": "audio/webm" }),
    );
    expect(gravacao.status).toBe(413);
    expect(espia.chamadas).toHaveLength(0);   // nem um token gasto
  });

  it("só aceita POST com JSON", async () => {
    for (const method of ["GET", "PUT", "DELETE"]) {
      const r = await SELF.fetch("https://exemplo.test/api/compor", {
        method,
        headers: { "cf-access-jwt-assertion": TOKEN },
      });
      expect(r.status, method).toBe(405);
      expect(r.headers.get("allow")).toBe("POST");
    }

    const semTipo = await SELF.fetch("https://exemplo.test/api/compor", {
      method: "POST",
      body: "documento=1&ditado=2",
      headers: { "content-type": "application/x-www-form-urlencoded", "cf-access-jwt-assertion": TOKEN },
    });
    expect(semTipo.status).toBe(400);

    // Procurar "application/json" dentro do tipo deixava passar isto, que um
    // browser envia de outro site sem pedir licença (sem preflight).
    const disfarcado = await SELF.fetch("https://exemplo.test/api/compor", {
      method: "POST",
      body: JSON.stringify({ documento: "", ditado: "x" }),
      headers: { "content-type": "text/plain; x=application/json", "cf-access-jwt-assertion": TOKEN },
    });
    expect(disfarcado.status).toBe(400);

    const comCharset = await SELF.fetch(
      "https://exemplo.test/api/compor",
      post({ documento: "", ditado: "" }, { "content-type": "Application/JSON; charset=utf-8" }),
    );
    expect(comCharset.status).toBe(400); // passa o tipo; o 400 é do ditado vazio
    expect((await comCharset.json()).erro).toBe("Não percebi o que disse.");

    const jsonPartido = await SELF.fetch("https://exemplo.test/api/compor", post("{isto não é json"));
    expect(jsonPartido.status).toBe(400);
  });

  // Devolver o erro de origem tal e qual é a maneira
  // clássica de a chave ir parar à consola do browser.
  it("não deixa passar o erro do fornecedor para o browser", async () => {
    simularResposta(401, { error: { message: `API key not valid: ${env.MISTRAL_API_KEY}`, status: "UNAUTHENTICATED" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    for (const [caminho, pedido] of [
      ["ouvir", post(new Uint8Array(3), { "content-type": "audio/webm" })],
      ["compor", post({ documento: "", ditado: "pintar a sala 300 euros" })],
      ["rever", post({ documento: "Cliente: X" })],
    ]) {
      const resposta = await SELF.fetch(`https://exemplo.test/api/${caminho}`, pedido);
      expect(resposta.status, caminho).toBe(502);
      expect(Object.keys(await resposta.clone().json())).toEqual(["erro"]);
      const visto = (await resposta.text()) + JSON.stringify(log.mock.calls);
      for (const segredo of [env.MISTRAL_API_KEY, "UNAUTHENTICATED", "API key"]) {
        expect(visto, caminho).not.toContain(segredo);
      }
    }
    log.mockRestore();
  });

  it("recusa pedidos vindos de outro site, mesmo com o cookie do Access", async () => {
    const espia = proibirChamadas();
    for (const origem of ["cross-site", "same-site"]) {
      const r = await SELF.fetch(
        "https://exemplo.test/api/compor",
        post({ documento: "", ditado: "pintar a sala" }, { "content-type": "application/json", "sec-fetch-site": origem }),
      );
      expect(r.status, origem).toBe(403);
    }
    expect(espia.chamadas).toHaveLength(0);
  });

  // Um WebSocket aberto por outro site levaria o cookie do Access e gastaria a quota.
  it("só a própria página abre a transcrição ao vivo", async () => {
    const espia = proibirChamadas();
    const abrir = (cabecalhos) => SELF.fetch("https://exemplo.test/api/ao-vivo", { headers: cabecalhos });
    const certo = { upgrade: "websocket", origin: "https://exemplo.test" };
    expect((await abrir(certo)).status).toBe(403);   // sem token
    for (const mudar of [{ origin: "https://outro.leandroduarte.dev" }, { origin: "" }, { upgrade: "" }]) {
      const r = await abrir({ "cf-access-jwt-assertion": TOKEN, ...certo, ...mudar });
      expect(r.status, JSON.stringify(mudar)).toBe(400);
    }
    expect(espia.chamadas).toHaveLength(0);
  });

  // JSON.parse errors quote the text they failed to read: a client's data.
  it("keeps the quote out of the logs when a model returns broken JSON", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    simularResposta(200, "Carlos Segredo, Rua das Flores");
    await SELF.fetch("https://exemplo.test/api/compor", post({ documento: "", ditado: "pintar a sala" }));
    const logged = JSON.stringify(log.mock.calls);
    log.mockRestore();
    expect(logged).toContain("mistral-5-flash devolveu JSON inválido");
    expect(logged).not.toContain("Carlos");
  });

  it("blocks framing and outside scripts, but allows the microphone", () => {
    expect(headersFile).toContain("script-src 'self';");
    expect(headersFile).toContain("frame-ancestors 'none'");
    expect(headersFile).toContain("microphone=(self)"); // dictation needs it
  });

  // Não há chamador legítimo noutra origem. Um "*" deixava qualquer site
  // gastar a quota a partir do browser de quem lá entrasse.
  it("não abre a API a outras origens", async () => {
    proibirChamadas();
    const r = await SELF.fetch("https://exemplo.test/api/compor", post({ documento: "", ditado: "" }));
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    expect(r.headers.get("cache-control")).toBe("no-store");
  });
});
