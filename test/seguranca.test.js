import { SELF, env } from "cloudflare:test";
import { describe, it, expect, afterEach, vi } from "vitest";
import { simularFalhaGemini, proibirChamadas, post } from "./ajuda.js";

afterEach(() => vi.unstubAllGlobals());

describe("segurança", () => {
  // Teste 10 — o pior desfecho possível: a chave no browser.
  it("nunca serve a chave da API nos ficheiros do browser", async () => {
    const chave = env.GEMINI_API_KEY;
    expect(chave).toBeTruthy();

    for (const caminho of ["/", "/app.js", "/config.js", "/documento.js", "/style.css"]) {
      const corpo = await (await SELF.fetch(`https://exemplo.test${caminho}`)).text();
      expect(corpo, `${caminho} contém a chave`).not.toContain(chave);
      expect(corpo, `${caminho} contém um prefixo de chave Google`).not.toContain("AIza");
    }
  });

  // Teste 11
  it("barra um pedido enorme antes de chegar ao modelo", async () => {
    const espia = proibirChamadas();
    const resposta = await SELF.fetch(
      "https://exemplo.test/api/compor",
      post({ documento: "", ditado: "a".repeat(100_000) }),
    );
    expect(resposta.status).toBe(413);
    expect(espia.chamadas).toHaveLength(0);   // nem um token gasto
  });

  // Teste 12, primeira parte
  it("só aceita POST com JSON", async () => {
    for (const method of ["GET", "PUT", "DELETE"]) {
      const r = await SELF.fetch("https://exemplo.test/api/compor", { method });
      expect(r.status, method).toBe(405);
      expect(r.headers.get("allow")).toBe("POST");
    }

    const semTipo = await SELF.fetch("https://exemplo.test/api/compor", {
      method: "POST",
      body: "documento=1&ditado=2",
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(semTipo.status).toBe(400);

    const jsonPartido = await SELF.fetch("https://exemplo.test/api/compor", post("{isto não é json"));
    expect(jsonPartido.status).toBe(400);
  });

  // Teste 12, segunda parte — devolver o erro de origem tal e qual é a maneira
  // clássica de a chave ir parar à consola do browser.
  it("não deixa passar o erro do fornecedor para o browser", async () => {
    const chave = env.GEMINI_API_KEY;
    simularFalhaGemini(401, {
      error: {
        code: 401,
        message: `API key not valid: ${chave}`,
        status: "UNAUTHENTICATED",
      },
    });

    const resposta = await SELF.fetch(
      "https://exemplo.test/api/compor",
      post({ documento: "", ditado: "pintar a sala trezentos euros" }),
    );

    const corpo = await resposta.text();
    expect(resposta.ok).toBe(false);
    expect(corpo).not.toContain(chave);
    expect(corpo).not.toContain("AIza");
    expect(corpo).not.toContain("UNAUTHENTICATED");
    expect(corpo).not.toContain("API key");
    expect(JSON.parse(corpo).erro).toBe("Não consegui escrever o orçamento. Tente outra vez.");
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
