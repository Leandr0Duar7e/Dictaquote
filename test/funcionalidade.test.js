import { SELF } from "cloudflare:test";
import { describe, it, expect, afterEach, vi } from "vitest";
import { parecemErrados, semTotalInventado } from "../src/numeros.js";
import { simular, campos, proibirChamadas, post } from "./ajuda.js";

afterEach(() => vi.unstubAllGlobals());

const pedir = (caminho, corpo) => SELF.fetch(`https://exemplo.test/api/${caminho}`, post(corpo));
const ouvir = (som = "som", tipo = "audio/webm") =>
  SELF.fetch("https://exemplo.test/api/ouvir", post(new TextEncoder().encode(som), { "content-type": tipo }));

const SALA = ["Pintar a sala", "2 dias", "300 €"];
const MATERIAL = ["Material", "", "150 €"];
const ATUAL = [
  "Cliente: André Exemplo",
  "",
  "Trabalhos:",
  "- Pintar a sala | 2 dias | 300 €",
  "- Material |  | 150 €",
  "",
  "Total: 450 €",
].join("\n");

describe("ouvir", () => {
  it("manda a gravação ao Voxtral em português, com as palavras do ofício", async () => {
    let form;
    simular({ voxtral: (f) => { form = f; return " Montar pladur, 300 euros. "; } });
    const resposta = await ouvir();
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ texto: "Montar pladur, 300 euros." });
    expect(form.get("language")).toBe("pt");
    expect(form.getAll("context_bias")).toContain("cimento cola");
    expect(await form.get("file").text()).toBe("som");
  });

  // Silêncio não é uma falha: a página tem de o distinguir, para não ficar presa a repetir.
  it("devolve texto vazio quando não se ouve ninguém", async () => {
    simular({ voxtral: () => "" });
    const resposta = await ouvir();
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ texto: "" });
  });

  it("lê os milhares escritos à inglesa", async () => {
    simular({ voxtral: () => "O total são €2,275, a porta 349,90€, 1,250 metros." });
    expect((await (await ouvir()).json()).texto).toBe("O total são €2275, a porta 349,90€, 1,250 metros.");
  });

  it("recusa o que não é uma gravação, sem gastar nada", async () => {
    const espia = proibirChamadas();
    expect((await ouvir("")).status).toBe(400);
    expect((await ouvir("{}", "application/json")).status).toBe(400);
    expect(espia.chamadas).toHaveLength(0);
  });

  it("diz que falhou quando o Voxtral falha", async () => {
    simular({ voxtral: () => 503 });
    const resposta = await ouvir();
    expect(resposta.status).toBe(502);
    expect((await resposta.json()).erro).toContain("Tente outra vez");
  });
});

describe("escrever", () => {
  it("escreve um orçamento novo a partir do que foi ditado", async () => {
    const espia = simular({
      flash: () => campos({ cliente: "André Exemplo", local: "Rua Exemplo", itens: [SALA, MATERIAL], total: "450 €" }),
    });
    const resposta = await pedir("compor", {
      documento: "",
      ditado: "Para o senhor André Exemplo, na Rua Exemplo, pintar a sala, 2 dias, 300 euros, material 150, total 450.",
    });
    expect(resposta.status).toBe(200);
    expect((await resposta.json()).documento).toBe(ATUAL.replace("\n\n", "\nLocal: Rua Exemplo\n\n"));
    expect(espia.chamadas).toHaveLength(1);
  });

  // Se o orçamento atual não seguisse para o modelo, uma correção ditada
  // apagava tudo o resto sem ninguém dar por nada.
  it("manda o orçamento atual inteiro, também as linhas soltas", async () => {
    let enviado;
    simular({ flash: (texto) => { enviado = texto; return campos({ itens: [SALA] }); } });
    await pedir("compor", { documento: `${ATUAL}\nFalar com o vizinho`, ditado: "tira o material" });
    expect(enviado).toContain("André Exemplo");
    expect(enviado).toContain("150 €");
    expect(enviado).toContain("Falar com o vizinho");
    expect(enviado).toContain("tira o material");
  });

  it("se o Flash falhar, escreve o Medium", async () => {
    simular({ flash: () => 503, medium: () => campos({ itens: [SALA] }) });
    const resposta = await pedir("compor", { documento: "", ditado: "pintar a sala 2 dias 300 euros" });
    expect((await resposta.json()).documento).toContain("Pintar a sala");
  });

  it("se um número não bater com o que ele disse, pergunta ao Medium", async () => {
    simular({
      flash: () => campos({ itens: [["Telhado", "", "3110 €"]] }),
      medium: () => campos({ itens: [["Telhado", "", "3100 €"]] }),
    });
    const resposta = await pedir("compor", { documento: "", ditado: "telhado 3100 euros" });
    expect((await resposta.json()).documento).toContain("| 3100 €");
  });

  it("se nenhum bater, fica o do Flash e pede-lhe que confirme", async () => {
    simular({ flash: () => campos({ itens: [["Telhado", "", "3110 €"]] }), medium: () => 503 });
    const resposta = await pedir("compor", { documento: "", ditado: "telhado 3100 euros" });
    expect(await resposta.json()).toEqual({ documento: "Trabalhos:\n- Telhado |  | 3110 €", confirmar: true });
  });

  it("se o Flash perder um trabalho que lá estava, pergunta ao Medium", async () => {
    const porta = ["Porta", "", "120 €"];
    simular({ flash: () => campos({ itens: [SALA, porta] }), medium: () => campos({ itens: [SALA, MATERIAL, porta] }) });
    const resposta = await pedir("compor", { documento: ATUAL, ditado: "junta uma porta, 120 euros" });
    expect((await resposta.json()).documento).toContain("- Material");
  });

  it("tira um total que os modelos somaram sozinhos", async () => {
    const somou = () => campos({ itens: [SALA, MATERIAL], total: "450 €" });
    simular({ flash: somou, medium: somou });
    const resposta = await pedir("compor", { documento: "", ditado: "pintar a sala 2 dias 300 €, material 150 €" });
    expect((await resposta.json()).documento).toBe("Trabalhos:\n- Pintar a sala | 2 dias | 300 €\n- Material |  | 150 €");
  });

  it("recusa um ditado vazio sem incomodar o modelo", async () => {
    const espia = proibirChamadas();
    expect((await pedir("compor", { documento: "", ditado: "   " })).status).toBe(400);
    expect(espia.chamadas).toHaveLength(0);
  });
});

describe("rever", () => {
  it("devolve o texto exatamente igual quando não há erros", async () => {
    simular({ flash: (texto) => ({ documento: texto }) });
    expect((await (await pedir("rever", { documento: ATUAL })).json()).documento).toBe(ATUAL);
  });

  it("se o Flash falhar, revê o Medium", async () => {
    simular({ flash: () => 500, medium: (texto) => ({ documento: texto }) });
    expect((await (await pedir("rever", { documento: ATUAL })).json()).documento).toBe(ATUAL);
  });
});

describe("números", () => {
  const AB = "Trabalhos:\n- A |  | 300 €\n- B |  | 1.300 €\n\nTotal: 1.600 €";

  it("dá por um número ou um trabalho errado", () => {
    for (const [novo, documento, ditado] of [
      ["- A |  | 3110 €", "", "A 3100 euros"],
      ["- A |  | 300 €", "", "A 300 euros e B 450 euros"],
      ["- Porta |  | 530 €", "", "acrescenta uma porta, 350 euros"],
      ["- A |  | 530 €\n- B |  | 30 €", "", "A 350 euros e B trinta euros"],
      ["- Porta |  | ", "", "porta 350 euros sem IVA"],
      ["- A | 5 m | 12,80 €/m", "", "A 5 metros a 12,50 euros o metro"],
      ["- A | 5 m | 15 €/m", "", "A 5 metros a 12 euros o metro"],
      ["- B |  | 1.300 €\nTotal: 1.600 €", AB, "põe nas notas que não inclui as tintas"],
      ["- A |  | 300 €\n- B |  | 1.300 €", AB, "põe nas notas que a água é do cliente"],
      ["- A |  | 300 €\n- C |  | 120 €\nTotal: 1.600 €", AB, "junta o C, 120 euros"],
    ]) expect(parecemErrados(novo, documento, ditado), `${ditado} → ${novo}`).toBe(true);
  });

  it("não se engana com formatos, correções nem números pequenos", () => {
    for (const [novo, documento, ditado] of [
      ["- A | 2 dias | 1.250 €", "", "A dois dias 1250 euros"],
      ["- Porta |  | 349,90 €", "", "porta 349,90€"],
      ["- Porta |  | 349,90 €", "", "porta 349 euros e 90 cêntimos"],
      ["- A |  | 420 €", "", "A 410, não, minto, 420 euros"],
      ["- A |  | 3000 €", "", "A fica em 3 mil euros"],
      ["- A |  | 6 €/m", "", "A a seis euros o metro"],
      ["- A | 40 m² | 350 €", "", "A 40 m2 350 euros"],
      ["- Mosaico | 20x30 | 350 €", "", "mosaico 20 por 30, 350 euros"],
      ["- A |  | 400 €\n- B |  | 1.300 €", AB, "o A são 400 euros"],
      ["- A |  | 300 €\nTotal: 1.600 €", AB, "tira o B de 1300"],
      ["- A |  | 300 €", AB, "tiro o B"],
      ["Trabalhos:\n- Pintar a sala |  | 300 €\n- B |  | 1300 €\n\nTotal: 1600 €", AB, "o A é pintar a sala"],
    ]) expect(parecemErrados(novo, documento, ditado), `${ditado} → ${novo}`).toBe(false);
  });

  it("repõe o total que lá estava se ele não disse outro", () => {
    expect(semTotalInventado("- A |  | 100 €\nTotal: 750 €", "Total: 650 €", "falta A 100 €")).toBe("- A |  | 100 €\nTotal: 650 €");
  });

  it("não mexe num total que ele disse, seja qual for a forma", () => {
    for (const [total, ditado] of [
      ["500 €", "sala 300 € material 150 € total quinhentos euros"],
      ["1.250 €", "sala 300 € são 1250 €"],
      ["1250,00 €", "sala 300 € são 1.250 €"],
      ["500 €", "sala 300 € fica tudo por quinhentos"],
      ["3000 €", "fica em 3 mil euros"],
    ]) expect(semTotalInventado(`Total: ${total}`, "", ditado)).toBe(`Total: ${total}`);
  });
});
