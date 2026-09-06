import { describe, it, expect } from "vitest";
import { renderizarDocumento, analisar } from "../public/documento.js";

describe("desenhar o documento", () => {
  // Teste 7
  it("nunca perde uma linha que não reconhece", () => {
    const texto = [
      "Cliente: André Silva",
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
      "Cliente: André Silva",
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
    const texto = "Cliente: João Conceição\nNotas: Demolição da divisão, três operários";
    const html = renderizarDocumento(texto);
    expect(html).toContain("João Conceição");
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
        "Cliente: André Silva",
        "Local: Rua das Flores, Lisboa",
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

    expect(doc.cliente).toBe("André Silva");
    expect(doc.local).toBe("Rua das Flores, Lisboa");
    expect(doc.itens).toHaveLength(2);
    expect(doc.itens[1]).toEqual({ descricao: "Material", quantidade: "", preco: "150 €" });
    expect(doc.total).toBe("450 €");
    expect(doc.prazo).toBe("1 semana");
    expect(doc.notas).toBe("Começa na segunda.");
    expect(doc.extra).toEqual([]);
  });

  it("aguenta texto vazio", () => {
    expect(renderizarDocumento("")).toBe("");
    expect(renderizarDocumento(null)).toBe("");
  });
});
