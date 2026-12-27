// Transforma o texto do orçamento em HTML, para ler ou para escrever, e de volta.
//
// Funções puras: sem DOM, sem rede, sem estado. É por isso que está num ficheiro
// à parte do app.js — é a única lógica do frontend que vale a pena testar.
//
// REGRA DE OURO: aqui nunca se calcula nada. Não soma parcelas, não valida
// se o total "bate certo". O que estiver escrito é o que aparece impresso.

export function analisar(texto) {
  const doc = {
    cliente: null,
    local: null,
    itens: [],
    total: null,
    prazo: null,
    notas: null,
    extra: [],
  };

  for (const linhaBruta of String(texto || "").split("\n")) {
    const linha = linhaBruta.trim();
    if (!linha) continue;

    // Cabeçalho da secção: é marcação, não conteúdo. É o único texto que
    // desaparece de propósito.
    if (/^trabalhos\s*:?\s*$/i.test(linha)) continue;

    // Um campo repetido (duas linhas "Notas:") segue para baixo, como parágrafo.
    const campo = linha.match(/^(cliente|local|total|prazo|notas)\s*:\s*(.*)$/i);
    if (campo && !doc[campo[1].toLowerCase()]) {
      doc[campo[1].toLowerCase()] = campo[2];
      continue;
    }

    if (/^[-*•]\s+/.test(linha)) {
      const celulas = linha.replace(/^[-*•]\s+/, "").split("|").map((c) => c.trim());
      doc.itens.push({
        descricao: celulas[0] || "",
        quantidade: celulas[1] || "",
        preco: celulas.slice(2).filter(Boolean).join(" "),
      });
      continue;
    }

    // Não reconhecido. Vai para o documento na mesma, como parágrafo:
    // mais vale uma linha fora do sítio do que uma linha perdida.
    doc.extra.push(linha);
  }

  return doc;
}

// O contrário do analisar(): os campos voltam a ser o texto do orçamento.
export function escreverTexto(doc) {
  const linha = (nome, valor) => (umaLinha(valor) ? `${nome}: ${umaLinha(valor)}` : null);
  const blocos = [
    [linha("Cliente", doc.cliente), linha("Local", doc.local)],
    doc.itens
      // O "|" separa as colunas, por isso não pode aparecer dentro de uma.
      .map((i) => [i.descricao, i.quantidade, i.preco].map((c) => umaLinha(c).replaceAll("|", "/")))
      .filter((celulas) => celulas.some(Boolean))
      .map((celulas) => `- ${celulas.join(" | ")}`),
    [linha("Total", doc.total), linha("Prazo", doc.prazo), linha("Notas", doc.notas)],
    // No fim: se for um campo repetido, não pode passar à frente do verdadeiro.
    doc.extra.map(umaLinha),
  ].map((bloco) => bloco.filter(Boolean));
  if (blocos[1].length) blocos[1].unshift("Trabalhos:");
  return blocos.filter((bloco) => bloco.length).map((bloco) => bloco.join("\n")).join("\n\n");
}

const umaLinha = (valor) => String(valor || "").replace(/\s+/g, " ").trim();

const numeros = (texto) => texto.match(/\d+(?:[.,]\d+)*/g) || [];

// O modelo só pode corrigir a escrita. Se mexeu num número, no nome do cliente
// ou perdeu uma linha, fica o que ele escreveu. Compara algarismos, não faz contas.
export function revisaoSegura(antes, depois) {
  const [a, d] = [analisar(antes), analisar(depois)];
  const nome = (doc) => umaLinha(doc.cliente).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return numeros(escreverTexto(a)).join(" ") === numeros(escreverTexto(d)).join(" ")
    && nome(a) === nome(d)
    && ["local", "total", "prazo", "notas"].every((campo) => !a[campo] || d[campo])
    && d.itens.length + d.extra.length >= a.itens.length + a.extra.length;
}

// Quando ele escreve de raiz, o modelo arruma tudo de outra maneira. Aí só se
// exige que nenhum número que ele escreveu desapareça.
export const temOsNumeros = (antes, depois) => numeros(antes).every((n) => numeros(depois).includes(n));

// data-campo e data-linha dizem que campo abrir quando ele carrega nesse sítio.
export function renderizarDocumento(texto) {
  const doc = analisar(texto);
  const partes = [];
  const campo = (nome, titulo, classe) => {
    if (doc[nome]) partes.push(`<p class="${classe}" data-campo="${nome}"><span>${titulo}:</span> ${esc(doc[nome])}</p>`);
  };

  if (doc.cliente || doc.local) {
    partes.push('<div class="doc-cliente">');
    campo("cliente", "Cliente", "");
    campo("local", "Local", "");
    partes.push("</div>");
  }

  if (doc.itens.length) {
    partes.push('<table class="doc-tabela"><thead><tr>');
    partes.push("<th>Descrição</th><th>Quantidade</th><th>Preço</th>");
    partes.push("</tr></thead><tbody>");
    doc.itens.forEach((item, n) => {
      partes.push(
        `<tr><td data-campo="descricao" data-linha="${n}">${esc(item.descricao)}</td>` +
          `<td data-campo="quantidade" data-linha="${n}">${esc(item.quantidade)}</td>` +
          `<td class="doc-preco" data-campo="preco" data-linha="${n}">${esc(item.preco)}</td></tr>`,
      );
    });
    partes.push("</tbody></table>");
  }

  doc.extra.forEach((linha, n) => {
    partes.push(`<p class="doc-extra" data-campo="extra" data-linha="${n}">${esc(linha)}</p>`);
  });

  // Impresso tal e qual foi escrito. Sem somas, sem verificações.
  campo("total", "Total", "doc-total");
  campo("prazo", "Prazo", "doc-linha");
  campo("notas", "Notas", "doc-linha");

  return partes.join("\n");
}

/* ---------- a mesma folha, para escrever ---------- */

export function renderizarFormulario(texto) {
  const doc = analisar(texto);
  const campo = (nome, titulo, exemplo) =>
    `<label class="f-campo f-${nome}"><span>${titulo}</span>${caixa(nome, titulo, doc[nome], exemplo)}</label>`;
  const itens = doc.itens.length ? doc.itens : [{}];

  return [
    campo("cliente", "Cliente", "Nome do cliente"),
    campo("local", "Local", "Morada da obra"),
    '<div class="f-titulos" aria-hidden="true"><span>Trabalho</span><span>Quantidade</span><span>Preço</span></div>',
    ...itens.map(renderizarTrabalho),
    '<button class="btn-secundario f-juntar" type="button">+ Juntar trabalho</button>',
    ...doc.extra.map((linha) => caixa("extra", "Outra linha", linha, "")),
    campo("total", "Total", "Ex.: 300 €"),
    campo("prazo", "Prazo", "Ex.: 2 semanas"),
    campo("notas", "Notas", "Outras informações"),
  ].join("\n");
}

export function renderizarTrabalho(item = {}) {
  return '<div class="f-trabalho">' +
    caixa("descricao", "Trabalho", item.descricao, "Ex.: Pintar a sala") +
    caixa("quantidade", "Quantidade", item.quantidade, "Ex.: 2 dias") +
    caixa("preco", "Preço", item.preco, "Ex.: 300 €") +
    '<button class="btn-secundario f-apagar" type="button">Apagar</button></div>';
}

const caixa = (nome, titulo, valor, exemplo) =>
  `<textarea name="${nome}" rows="1" aria-label="${titulo}" placeholder="${exemplo}">${esc(valor || "")}</textarea>`;

// Escapa só o que é perigoso em HTML. Os acentos passam intactos —
// "ã", "ç", "õ" e "é" são caracteres normais, não precisam de entidades.
function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
