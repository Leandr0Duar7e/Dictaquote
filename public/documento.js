// Transforma o texto do orçamento em HTML.
//
// Função pura: sem DOM, sem rede, sem estado. É por isso que está num ficheiro
// à parte do app.js — é a única lógica do frontend que vale a pena testar.
//
// REGRA DE OURO: esta função nunca calcula nada. Não soma parcelas, não valida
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

    const campo = (nome) => {
      const m = linha.match(new RegExp(`^${nome}\\s*:\\s*(.*)$`, "i"));
      return m ? m[1].trim() : null;
    };

    // Cabeçalho da secção: é marcação, não conteúdo. É o único texto que
    // desaparece de propósito.
    if (/^trabalhos\s*:?\s*$/i.test(linha)) continue;

    const cliente = campo("cliente");
    if (cliente !== null) { doc.cliente = cliente; continue; }

    const local = campo("local");
    if (local !== null) { doc.local = local; continue; }

    const total = campo("total");
    if (total !== null) { doc.total = total; continue; }

    const prazo = campo("prazo");
    if (prazo !== null) { doc.prazo = prazo; continue; }

    const notas = campo("notas");
    if (notas !== null) { doc.notas = notas; continue; }

    if (/^[-*•]\s+/.test(linha)) {
      const celulas = linha.replace(/^[-*•]\s+/, "").split("|").map((c) => c.trim());
      doc.itens.push({
        descricao: celulas[0] || "",
        quantidade: celulas[1] || "",
        preco: celulas[2] || "",
      });
      continue;
    }

    // Não reconhecido. Vai para o documento na mesma, como parágrafo:
    // mais vale uma linha fora do sítio do que uma linha perdida.
    doc.extra.push(linha);
  }

  return doc;
}

export function renderizarDocumento(texto) {
  const doc = analisar(texto);
  const partes = [];

  if (doc.cliente || doc.local) {
    partes.push('<div class="doc-cliente">');
    if (doc.cliente) partes.push(`<p><span>Cliente:</span> ${esc(doc.cliente)}</p>`);
    if (doc.local) partes.push(`<p><span>Local:</span> ${esc(doc.local)}</p>`);
    partes.push("</div>");
  }

  if (doc.itens.length) {
    partes.push('<table class="doc-tabela"><thead><tr>');
    partes.push("<th>Descrição</th><th>Quantidade</th><th>Preço</th>");
    partes.push("</tr></thead><tbody>");
    for (const item of doc.itens) {
      partes.push(
        `<tr><td>${esc(item.descricao)}</td>` +
          `<td>${esc(item.quantidade)}</td>` +
          `<td class="doc-preco">${esc(item.preco)}</td></tr>`,
      );
    }
    partes.push("</tbody></table>");
  }

  for (const linha of doc.extra) {
    partes.push(`<p class="doc-extra">${esc(linha)}</p>`);
  }

  // Impresso tal e qual foi escrito. Sem somas, sem verificações.
  if (doc.total) {
    partes.push(`<p class="doc-total"><span>Total:</span> ${esc(doc.total)}</p>`);
  }
  if (doc.prazo) {
    partes.push(`<p class="doc-linha"><span>Prazo:</span> ${esc(doc.prazo)}</p>`);
  }
  if (doc.notas) {
    partes.push(`<p class="doc-linha"><span>Notas:</span> ${esc(doc.notas)}</p>`);
  }

  return partes.join("\n");
}

// Escapa só o que é perigoso em HTML. Os acentos passam intactos —
// "ã", "ç", "õ" e "é" são caracteres normais, não precisam de entidades.
function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
