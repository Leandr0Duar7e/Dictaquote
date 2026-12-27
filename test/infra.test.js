import { SELF, env } from "cloudflare:test";
import { describe, it, expect } from "vitest";

// Nota sobre como isto está montado, porque não é óbvio:
//
// Em produção há duas camadas. Primeiro o servidor de ficheiros estáticos vê
// o pedido; só o que não corresponder a nenhum ficheiro é que desce ao Worker.
//
//   pedido → [ficheiros estáticos] → (não existe?) → [src/index.js]
//
// Nos testes, o SELF é uma ligação direta ao Worker: salta a primeira camada.
// Por isso os ficheiros pedem-se pelo env.ASSETS (a primeira camada) e a API
// pede-se pelo SELF (a segunda). Testar tudo pelo SELF dava 404 em tudo e
// parecia que a app estava partida quando não estava.

const pedir = (caminho) => env.ASSETS.fetch(new Request(`https://exemplo.test${caminho}`));

describe("infraestrutura", () => {
  // Teste 1
  it("serve a página", async () => {
    const resposta = await pedir("/");
    expect(resposta.status).toBe(200);
    const html = await resposta.text();
    expect(html).toContain("<title>Orçamentos</title>");
    expect(html).toContain("btn-imprimir");
    expect(html).toContain('src="app.js"');
  });

  // Teste 2
  it("serve os ficheiros estáticos", async () => {
    const css = await pedir("/style.css");
    expect(css.status).toBe(200);
    expect(css.headers.get("content-type")).toContain("text/css");

    for (const ficheiro of ["/app.js", "/ditado.js", "/documento.js", "/config.js"]) {
      const resposta = await pedir(ficheiro);
      expect(resposta.status, ficheiro).toBe(200);
    }
  });

  // Teste 3, primeira metade: a camada dos ficheiros não pode reclamar /api/*,
  // senão o pedido nunca chegava ao Worker e a app respondia com uma página web
  // onde devia responder com JSON.
  it("deixa os pedidos de /api/ passarem para o Worker", async () => {
    const resposta = await pedir("/api/compor");
    expect(resposta.status).toBe(404);
  });

  // Teste 3, segunda metade: e o Worker responde-lhes em JSON.
  it("devolve 404 em JSON numa rota de API que não existe, não a página", async () => {
    const resposta = await SELF.fetch("https://exemplo.test/api/nao-existe", { method: "POST" });
    expect(resposta.status).toBe(404);
    const corpo = await resposta.text();
    expect(corpo).not.toContain("<!doctype html>");
    expect(JSON.parse(corpo)).toHaveProperty("erro");
  });
});
