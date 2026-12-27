import { describe, it, expect } from "vitest";
import { renderizarDocumento, renderizarFormulario, analisar, escreverTexto, revisaoSegura, temOsNumeros } from "../public/documento.js";

describe("desenhar o documento", () => {
  // Teste 7
  it("nunca perde uma linha que não reconhece", () => {
    const texto = [
      "Cliente: André Exemplo",
      "Trabalhos:",
      "- Pintar a sala | 2 dias | 300 €",
      "Combinado por telefone na terça-feira",   // não corresponde a nada
      "Total: 300 €",
    ].join("\n");

    const html = renderizarDocumento(texto);
    expect(html).toContain("Combinado por telefone na terça-feira");
  });

  // Teste 8 — o teste que fixa a regra toda: a app nunca faz contas.
  it("imprime o total ditado mesmo quando não bate certo com as parcelas", () => {
    const texto = [
      "Cliente: André Exemplo",
      "Trabalhos:",
      "- Pintar a sala | 2 dias | 300 €",
      "- Material | | 150 €",
      "Total: 500 €",                            // 300 + 150 = 450, e não interessa
    ].join("\n");

    const html = renderizarDocumento(texto);
    expect(html).toContain("500 €");
    expect(html).not.toContain("450");
  });

  // Teste 9
  it("mantém os acentos portugueses intactos", () => {
    const texto = "Cliente: João Exemplo\nNotas: Demolição da divisão, três operários";
    const html = renderizarDocumento(texto);
    expect(html).toContain("João Exemplo");
    expect(html).toContain("Demolição da divisão, três operários");
    expect(html).not.toContain("&#");
  });

  it("escapa HTML sem estragar o texto", () => {
    const html = renderizarDocumento("Cliente: <script>alert(1)</script>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("lê o formato completo", () => {
    const doc = analisar(
      [
        "Cliente: André Exemplo",
        "Local: Rua Exemplo, Lisboa",
        "",
        "Trabalhos:",
        "- Pintar a sala | 2 dias | 300 €",
        "- Material | | 150 €",
        "",
        "Total: 450 €",
        "Prazo: 1 semana",
        "Notas: Começa na segunda.",
      ].join("\n"),
    );

    expect(doc.cliente).toBe("André Exemplo");
    expect(doc.local).toBe("Rua Exemplo, Lisboa");
    expect(doc.itens).toHaveLength(2);
    expect(doc.itens[1]).toEqual({ descricao: "Material", quantidade: "", preco: "150 €" });
    expect(doc.total).toBe("450 €");
    expect(doc.prazo).toBe("1 semana");
    expect(doc.notas).toBe("Começa na segunda.");
    expect(doc.extra).toEqual([]);
  });

  it("não perde campos repetidos nem colunas a mais", () => {
    const html = renderizarDocumento("Notas: primeira\nNotas: segunda\n- a | b | 10 € | com IVA");
    for (const pedaco of ["primeira", "segunda", "10 € com IVA"]) expect(html).toContain(pedaco);
  });

  it("aguenta texto vazio", () => {
    expect(renderizarDocumento("")).toBe("");
    expect(renderizarDocumento(null)).toBe("");
  });
});

describe("escrever na folha", () => {
  const texto = [
    "Cliente: André Exemplo", "Local: Rua Exemplo", "",
    "Trabalhos:", "- Pintar a sala | 2 dias | 300 €", "- Material |  | 150 €", "",
    "Total: 500 €", "Prazo: 1 semana", "Notas: Começa na segunda.", "", "Combinado por telefone",
  ].join("\n");

  it("o texto vai para os campos e volta igual", () => {
    expect(escreverTexto(analisar(texto))).toBe(texto);
    expect(escreverTexto(analisar(""))).toBe("");
  });

  it("uma coluna nunca parte a linha", () => {
    const doc = { itens: [{ descricao: "Muro | alto\ne largo", quantidade: "", preco: "9 €" }, {}], extra: [] };
    expect(analisar(escreverTexto(doc)).itens).toEqual([{ descricao: "Muro / alto e largo", quantidade: "", preco: "9 €" }]);
  });

  it("escapa HTML dentro das caixas", () => {
    const html = renderizarFormulario("Cliente: </textarea><img src=x onerror=alert(1)>");
    expect(html).not.toContain("<img");
  });

  it("só aceita a revisão se não mexeu em números, no cliente nem perdeu linhas", () => {
    expect(revisaoSegura(texto, texto.replace("Começa", "Comeca"))).toBe(true);
    expect(revisaoSegura(texto.replace("André", "andre"), texto)).toBe(true);
    expect(revisaoSegura(texto, texto.replace("500 €", "450 €"))).toBe(false);
    expect(revisaoSegura(texto, texto.replace("André", "Andreia"))).toBe(false);
    expect(revisaoSegura(texto, texto.replace("Combinado por telefone", ""))).toBe(false);
    expect(revisaoSegura(texto, texto.replace("300", "x").replace("150", "300").replace("x", "150"))).toBe(false);
    expect(revisaoSegura("Total: 1.500 €", "Total: 1,500 €")).toBe(false);
    expect(revisaoSegura(texto, texto.replace("Local: Rua Exemplo\n", ""))).toBe(false);
  });

  it("um total repetido não troca com o verdadeiro ao guardar", () => {
    const repetido = "Total: 500 €\nTotal: 600 €";
    expect(analisar(escreverTexto(analisar(repetido))).total).toBe("500 €");
  });

  it("de raiz, nenhum número escrito pode desaparecer", () => {
    expect(temOsNumeros("Maria, pintar 300 euros", "Cliente: Maria\n- Pintar | | 300 €")).toBe(true);
    expect(temOsNumeros("pintar 300 euros", "- Pintar | | 30 €")).toBe(false);
  });
});
