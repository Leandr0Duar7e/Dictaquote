import { SELF } from "cloudflare:test";
import { describe, it, expect, afterEach, vi } from "vitest";
import { semTotalInventado } from "../src/index.js";
import { simularGemini, proibirChamadas, post } from "./ajuda.js";

afterEach(() => vi.unstubAllGlobals());

describe("funcionalidade", () => {
  // Teste 4
  it("escreve um orçamento novo a partir do que foi ditado", async () => {
    const espia = simularGemini(() =>
      [
        "Cliente: André Exemplo",
        "Local: Rua Exemplo",
        "",
        "Trabalhos:",
        "- Pintar a parede da sala | 2 dias | 300 €",
        "- Material | | 150 €",
        "",
        "Total: 450 €",
      ].join("\n"),
    );

    const resposta = await SELF.fetch(
      "https://exemplo.test/api/compor",
      post({
        documento: "",
        ditado:
          "orçamento para o senhor André na Rua Exemplo, pintar a parede da sala, dois dias, trezentos euros, material cento e cinquenta, total quatrocentos e cinquenta",
      }),
    );

    expect(resposta.status).toBe(200);
    const dados = await resposta.json();
    expect(dados.documento).toContain("Cliente: André Exemplo");
    expect(dados.documento).toContain("- Pintar a parede da sala | 2 dias | 300 €");
    expect(espia.chamadas).toHaveLength(1);
  });

  // Teste 5 — se o documento atual não seguisse para o modelo, uma correção
  // ditada apagava tudo o resto sem ninguém dar por nada.
  it("manda o documento atual junto com a correção e devolve-o inteiro", async () => {
    const atual = [
      "Cliente: André Exemplo",
      "",
      "Trabalhos:",
      "- Pintar a parede da sala | 2 dias | 300 €",
      "- Material | | 150 €",
      "",
      "Total: 450 €",
    ].join("\n");

    let enviado = null;
    simularGemini((texto) => {
      enviado = texto;
      return atual.replace("300 €", "350 €").replace("450 €", "500 €");
    });

    const resposta = await SELF.fetch(
      "https://exemplo.test/api/compor",
      post({
        documento: atual,
        ditado: "afinal a pintura são trezentos e cinquenta euros, total quinhentos",
      }),
    );

    // o que saiu daqui para o modelo
    expect(enviado).toContain("DOCUMENTO ATUAL:");
    expect(enviado).toContain("- Material | | 150 €");
    expect(enviado).toContain("afinal a pintura são trezentos e cinquenta euros");

    // e o que voltou continua a ser o documento todo
    const dados = await resposta.json();
    expect(dados.documento).toContain("Cliente: André Exemplo");
    expect(dados.documento).toContain("- Material | | 150 €");
    expect(dados.documento).toContain("350 €");
  });

  // Teste 6 — um modelo que reescreve texto já correto é pior que modelo nenhum.
  it("devolve o texto revisto exatamente igual quando não há erros", async () => {
    const limpo = [
      "Cliente: André Exemplo",
      "",
      "Trabalhos:",
      "- Pintar a parede da sala | 2 dias | 300 €",
      "",
      "Total: 300 €",
    ].join("\n");

    simularGemini((texto) => texto);   // devolve exatamente o que recebeu

    const resposta = await SELF.fetch("https://exemplo.test/api/rever", post({ documento: limpo }));

    expect(resposta.status).toBe(200);
    const dados = await resposta.json();
    expect(dados.documento).toBe(limpo);
  });

  it("dá ao modelo as palavras do ofício, só quando ele dita", async () => {
    const instrucoes = [];
    simularGemini((texto, pedido) => {
      instrucoes.push(pedido.systemInstruction.parts[0].text);
      return "Cliente: X";
    });
    await SELF.fetch("https://exemplo.test/api/compor", post({ documento: "", ditado: "plador no teto" }));
    await SELF.fetch("https://exemplo.test/api/rever", post({ documento: "Cliente: X" }));
    expect(instrucoes[0]).toContain("pladur");
    expect(instrucoes[1]).not.toContain("pladur");
  });

  it("tira um total que o modelo somou sozinho", async () => {
    simularGemini(() => "Trabalhos:\n- Sala | | 300 €\n- Material | | 150 €\n\nTotal: 450 €");
    const resposta = await SELF.fetch("https://exemplo.test/api/compor", post({ documento: "", ditado: "sala 300 € material 150 €" }));
    expect((await resposta.json()).documento).toBe("Trabalhos:\n- Sala | | 300 €\n- Material | | 150 €");
  });

  it("repõe o total que lá estava se ele não disse outro", () => {
    expect(semTotalInventado("- A | | 100 €\nTotal: 750 €", "Total: 650 €", "falta A 100 €")).toBe("- A | | 100 €\nTotal: 650 €");
  });

  it("não mexe num total que ele disse, seja qual for a forma", () => {
    for (const [total, ditado] of [
      ["500 €", "sala 300 € material 150 € total quinhentos euros"],
      ["1.250 €", "sala 300 € são 1250 €"],
      ["1250,00 €", "sala 300 € são 1.250 €"],
      ["500 €", "sala 300 € fica tudo por quinhentos"],
    ]) {
      expect(semTotalInventado(`Total: ${total}`, "", ditado)).toBe(`Total: ${total}`);
    }
  });

  it("recusa um ditado vazio sem incomodar o modelo", async () => {
    const espia = proibirChamadas();
    const resposta = await SELF.fetch(
      "https://exemplo.test/api/compor",
      post({ documento: "", ditado: "   " }),
    );
    expect(resposta.status).toBe(400);
    expect(espia.chamadas).toHaveLength(0);
  });
});
