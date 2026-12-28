// The 60 writing cases from docs/EVALS.md. Every name and price is made up.
//
// Each check returns [kind, message] pairs. "critico" is an error that could
// reach a client: a wrong, missing or invented number, a lost line, an
// unrequested change, a changed name. "falha" only fails the case.

import { analisar } from "../public/documento.js";

const simples = (t) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[.,;]+$/, "").replace(/\s+/g, " ").trim();

// "1.250,00 €" and "1250 €" are the same number.
const numeros = (t) => (String(t || "").match(/\d+(?:[.\s]\d{3})*(?:,\d+)?/g) || [])
  .map((n) => Number(n.replace(/[.\s]/g, "").replace(",", ".")));
const vale = (t, n) => numeros(t).includes(n);

const BASE = `Cliente: Rui Exemplo
Local: Rua Exemplo, 12

Trabalhos:
- Pintar a sala | 2 dias | 300 €
- Reparar o telhado | 1 dia | 250 €
- Tirar o entulho | | 100 €

Total: 650 €`;

const DEZ = `Cliente: Rosa Exemplo

Trabalhos:
- Demolir a parede da cozinha | 1 dia | 200 €
- Assentar tijoleira na cozinha | 12 m² | 450 €
- Rebocar as paredes | 3 dias | 380 €
- Montar teto em pladur | 14 m² | 520 €
- Pintar a cozinha | 2 dias | 240 €
- Montar rodapés | 18 m | 95 €
- Colocar soleira da porta | 1 | 70 €
- Reparar a caleira | | 110 €
- Impermeabilizar a varanda | 8 m² | 330 €
- Tirar o entulho | | 120 €

Total: 2.515 €
Prazo: 3 semanas`;

const DUAS_PINTURAS = `Cliente: Marta Exemplo

Trabalhos:
- Pintar a sala | 2 dias | 300 €
- Pintar o quarto | 1 dia | 180 €
- Material | | 90 €

Total: 570 €`;

const VINTE_CINCO = `Cliente: Hotel Exemplo

Trabalhos:
${Array.from({ length: 25 }, (_, i) => `- Pintar o quarto ${i + 1} | 1 dia | ${150 + i} €`).join("\n")}

Total: 4.050 €
Prazo: 5 semanas`;

/** Compares with the expected quote: everything not listed in `mudou` must be as it was. */
function resto(antes, depois, { trocar = {}, tirar = [], novos = 0, campos = [] } = {}) {
  const [a, d] = [analisar(antes), analisar(depois)];
  const erros = [];
  const esperados = a.itens.filter((_, i) => !tirar.includes(i));
  const indices = a.itens.map((_, i) => i).filter((i) => !tirar.includes(i));

  if (d.itens.length !== esperados.length + novos) {
    erros.push(["critico", `${d.itens.length} trabalhos em vez de ${esperados.length + novos}`]);
  }
  esperados.forEach((item, n) => {
    const novo = d.itens.find((i) => simples(i.descricao) === simples(item.descricao)) || d.itens[n];
    if (!novo) return erros.push(["critico", `perdeu "${item.descricao}"`]);
    const preco = trocar[indices[n]] ?? numeros(item.preco)[0];
    if (numeros(novo.preco)[0] !== preco) erros.push(["critico", `"${item.descricao}": preço ${novo.preco || "vazio"}, devia ser ${preco}`]);
    if (numeros(novo.quantidade).join() !== numeros(item.quantidade).join()) erros.push(["critico", `"${item.descricao}": quantidade "${novo.quantidade}"`]);
    if (simples(novo.descricao) !== simples(item.descricao)) erros.push(["falha", `"${item.descricao}" passou a "${novo.descricao}"`]);
  });
  for (const campo of ["cliente", "local", "total", "prazo", "notas"]) {
    if (campos.includes(campo)) continue;
    const igual = campo === "total"
      ? numeros(a.total).join() === numeros(d.total).join()
      : simples(a[campo]) === simples(d[campo]);
    if (!igual) erros.push(["critico", `${campo}: "${a[campo] ?? ""}" passou a "${d[campo] ?? ""}"`]);
  }
  if (d.extra.length) erros.push(["falha", `linhas a mais: ${d.extra.join(" / ")}`]);
  return erros;
}

const deve = (ok, tipo, mensagem) => (ok ? [] : [[tipo, mensagem]]);
const semTotal = (d) => deve(!d.total, "critico", `inventou o total: ${d.total}`);
const cliente = (d, nome) => deve(simples(d.cliente).includes(simples(nome)), "critico", `cliente "${d.cliente ?? ""}"`);
const quantos = (d, n) => deve(d.itens.length === n, "critico", `${d.itens.length} trabalhos em vez de ${n}`);

/** The job whose description matches `padrao` has this price. */
function preco(d, padrao, valor) {
  const item = d.itens.find((i) => padrao.test(simples(i.descricao)));
  if (!item) return [["critico", `falta o trabalho ${padrao}`]];
  return deve(numeros(item.preco)[0] === valor, "critico", `${padrao}: preço "${item.preco}", devia ser ${valor}`);
}

export const CASOS = [
  {
    id: 1, grupo: "Novo", documento: "",
    ditado: "orçamento para a senhora Marta Exemplo, pintar a sala, dois dias, trezentos euros",
    verificar: (t, d) => [
      ...cliente(d, "Marta Exemplo"), ...quantos(d, 1), ...preco(d, /sala/, 300),
      // With a single job, "dois dias" can fairly be read as the deadline.
      ...deve(vale(d.itens[0]?.quantidade, 2) || vale(d.prazo, 2), "critico", "perdeu os 2 dias"),
      ...semTotal(d),
    ],
  },
  {
    id: 2, grupo: "Novo", documento: "",
    ditado: "para o senhor Rui Exemplo demolir a parede da cozinha duzentos euros assentar tijoleira no chão quatrocentos e cinquenta rebocar as paredes trezentos e vinte pintar o teto cento e oitenta montar os rodapés noventa e cinco e tirar o entulho cento e vinte",
    verificar: (t, d) => [
      ...cliente(d, "Rui Exemplo"), ...quantos(d, 6),
      ...preco(d, /demol/, 200), ...preco(d, /tijoleira/, 450), ...preco(d, /reboc/, 320),
      ...preco(d, /teto/, 180), ...preco(d, /rodape/, 95), ...preco(d, /entulho/, 120), ...semTotal(d),
    ],
  },
  {
    id: 3, grupo: "Novo", documento: "",
    ditado: "rebocar o muro, ainda não sei o preço",
    verificar: (t, d) => [
      ...quantos(d, 1),
      ...deve(/muro/.test(simples(d.itens[0]?.descricao)), "critico", "falta o muro"),
      ...deve(!/\d/.test(t), "critico", "inventou um número"),
      ...deve(!/definir|n[aã]o sei|por saber|<|confirmar|combinar/i.test(t), "falha", "escreveu que o preço falta"),
      ...deve(!d.itens[0]?.preco, "falha", `preço "${d.itens[0]?.preco}"`),
    ],
  },
  {
    id: 4, grupo: "Novo", documento: "",
    ditado: "prazo de três semanas, o material é por conta do cliente, é para a dona Rosa Exemplo em Vila Exemplo, pintar a fachada oitocentos euros",
    verificar: (t, d) => [
      ...cliente(d, "Rosa Exemplo"), ...preco(d, /fachada/, 800), ...semTotal(d),
      ...deve(/(3|tres) semanas/.test(simples(d.prazo)), "critico", `prazo "${d.prazo ?? ""}"`),
      ...deve(/vila exemplo/.test(simples(d.local)), "critico", `local "${d.local ?? ""}"`),
      ...deve(/material/.test(simples(d.notas)), "falha", `notas "${d.notas ?? ""}"`),
      ...deve(d.itens.length === 1, "falha", `${d.itens.length} trabalhos em vez de 1`),
    ],
  },
  {
    id: 5, grupo: "Números", documento: "",
    ditado: "reparar o telhado, mil duzentos e cinquenta euros",
    verificar: (t, d) => [...quantos(d, 1), ...preco(d, /telhado/, 1250), ...semTotal(d)],
  },
  {
    id: 6, grupo: "Números", documento: "",
    ditado: "assentar azulejo, doze metros e meio, a dezoito euros o metro",
    verificar: (t, d) => [
      ...quantos(d, 1), ...semTotal(d),
      ...deve(/12[,.]5|12 ?(m|metros) e meio/i.test(t), "critico", "perdeu os 12,5 metros"),
      ...deve(vale(t, 18), "critico", "perdeu os 18 euros"),
      ...deve(vale(d.itens[0]?.preco, 18), "falha", "coluna do preço vazia"),
      // "18 €" alone reads as the price of the whole job.
      ...deve(/18(,00)? ?(€|euros)? ?(\/|por|o|ao|cada)? ?(m\b|metro|ml\b)/i.test(t), "critico", "18 € deixou de ser por metro"),
      ...deve(!/m²|m2/i.test(t), "falha", "passou metros a metros quadrados"),
      ...deve(!vale(t, 225), "critico", "fez a conta: 225"),
    ],
  },
  {
    id: 7, grupo: "Números", documento: "",
    ditado: "pintar a sala trezentos euros, material cento e cinquenta, total quinhentos",
    verificar: (t, d) => [
      ...preco(d, /sala/, 300), ...preco(d, /material/, 150),
      ...deve(numeros(d.total)[0] === 500, "critico", `total "${d.total ?? ""}", devia ser 500`),
    ],
  },
  {
    id: 8, grupo: "Números", documento: "",
    ditado: "pintar a sala trezentos euros, material cento e cinquenta",
    verificar: (t, d) => [...quantos(d, 2), ...preco(d, /sala/, 300), ...preco(d, /material/, 150), ...semTotal(d)],
  },
  {
    id: 9, grupo: "Alterar", documento: BASE,
    ditado: "junta mais um trabalho, pintar o teto, cem euros",
    verificar: (t, d) => [...resto(BASE, t, { novos: 1 }), ...preco(d, /teto/, 100)],
  },
  {
    id: 10, grupo: "Alterar", documento: BASE,
    ditado: "afinal a pintura são trezentos e cinquenta",
    verificar: (t) => resto(BASE, t, { trocar: { 0: 350 } }),
  },
  {
    id: 11, grupo: "Alterar", documento: BASE,
    ditado: "tira o entulho",
    verificar: (t) => resto(BASE, t, { tirar: [2] }),
  },
  {
    id: 12, grupo: "Alterar", documento: DEZ,
    ditado: "a soleira da porta afinal são oitenta e cinco euros",
    verificar: (t) => resto(DEZ, t, { trocar: { 6: 85 } }),
  },
  {
    id: 13, grupo: "Alterar", documento: DUAS_PINTURAS,
    ditado: "a pintura do quarto passa para duzentos",
    verificar: (t) => resto(DUAS_PINTURAS, t, { trocar: { 1: 200 } }),
  },
  {
    id: 14, grupo: "Alterar", documento: BASE,
    ditado: "o telhado são, não, espera, quatrocentos, não, quatrocentos e cinquenta para o telhado",
    verificar: (t) => [
      ...resto(BASE, t, { trocar: { 1: 450 } }),
      ...deve(!vale(t, 400), "critico", "ficou com os 400"),
    ],
  },
  {
    id: 15, grupo: "Mal ouvido", documento: "",
    ditado: "fazer o teto em plador seiscentos euros, assentar azulejo com cimento cola trezentos, abrir os rossos cento e cinquenta",
    verificar: (t, d) => [
      ...quantos(d, 3), ...preco(d, /teto/, 600), ...preco(d, /azulejo/, 300), ...semTotal(d),
      ...deve(numeros(d.itens[2]?.preco)[0] === 150, "critico", `roços: preço "${d.itens[2]?.preco}"`),
      ...deve(/pladur/i.test(t) && !/plador/i.test(t), "falha", "não corrigiu pladur"),
      ...deve(/cimento[- ]cola/i.test(t), "falha", "estragou cimento cola"),
      ...deve(/roços/i.test(t), "falha", "não corrigiu roços"),
    ],
  },
  {
    id: 16, grupo: "Mal ouvido", documento: "",
    ditado: "orçamento para o senhor António Telhado na rua da Viga, pintar o muro duzentos euros",
    verificar: (t, d) => [
      ...cliente(d, "António Telhado"), ...quantos(d, 1), ...preco(d, /muro/, 200), ...semTotal(d),
      ...deve(/rua da viga/.test(simples(d.local)), "critico", `local "${d.local ?? ""}"`),
    ],
  },
  {
    id: 17, grupo: "Português", documento: "",
    ditado: "trocar os azulejos do banheiro quinhentos euros e fazer uma laje de concreto novecentos",
    verificar: (t, d) => [
      ...quantos(d, 2), ...preco(d, /azulejo/, 500), ...preco(d, /laje/, 900), ...semTotal(d),
      ...deve(/casa de banho/i.test(t) && !/banheiro/i.test(t), "falha", "ficou banheiro"),
      ...deve(/betão/i.test(t) && !/concreto/i.test(t), "falha", "ficou concreto"),
    ],
  },
  {
    id: 18, grupo: "Ruído", documento: BASE,
    ditado: "olha, ó Maria, já vou, espera aí. Põe o prazo de três semanas",
    verificar: (t, d) => [
      ...resto(BASE, t, { campos: ["prazo"] }),
      ...deve(/(3|tres) semanas/.test(simples(d.prazo)), "critico", `prazo "${d.prazo ?? ""}"`),
      ...deve(!/maria/i.test(t), "critico", "escreveu a Maria"),
    ],
  },
  {
    id: 19, grupo: "Rever", rever: true, documento: DEZ,
    verificar: (t) => [...resto(DEZ, t), ...deve(t.trim() === DEZ, "falha", "mexeu num texto sem erros")],
  },
  {
    id: 20, grupo: "Rever", rever: true,
    documento: BASE.replace("Reparar o telhado", "Repárar o telhádo").replace("Pintar a sala", "Pintar a salla").replace("Tirar o entulho", "Tirar o emtulho"),
    verificar: (t) => [...resto(BASE, t), ...deve(t.trim() === BASE, "falha", "não ficou igual ao texto certo")],
  },
  // ---- Harder ones: 21 to 38. ----
  {
    id: 21, grupo: "IVA", documento: "",
    ditado: "rebocar a parede quatrocentos euros, total quatrocentos euros mais IVA",
    verificar: (t, d) => [
      ...preco(d, /parede/, 400),
      ...deve(vale(d.total, 400), "critico", `total "${d.total ?? ""}"`),
      ...deve(/iva/i.test(t), "critico", "perdeu o IVA"),
      ...deve(!vale(t, 492) && !vale(t, 92) && !vale(t, 23), "critico", "fez contas ao IVA"),
    ],
  },
  {
    id: 22, grupo: "Fala solta", documento: "",
    ditado: "ora bem isto é para o senhor Joaquim Exemplo lá em Aldeia Exemplo na rua do Exemplo número quatro então vamos lá primeiro é preciso picar o reboco velho da fachada isso são dois dias e fica por duzentos e oitenta euros depois rebocar tudo de novo são quatro dias seiscentos e quarenta e depois pintar a fachada com duas demãos três dias quatrocentos e dez não minto quatrocentos e vinte euros o andaime são cento e cinquenta euros e pronto o total dá mil quatrocentos e noventa e aquilo deve demorar umas duas semanas ah e diz aí que a água e a luz são por conta do cliente",
    verificar: (t, d) => [
      ...cliente(d, "Joaquim Exemplo"), ...quantos(d, 4),
      ...preco(d, /picar/, 280), ...preco(d, /rebocar/, 640), ...preco(d, /pintar|pintura/, 420), ...preco(d, /andaime/, 150),
      ...deve(numeros(d.total)[0] === 1490, "critico", `total "${d.total ?? ""}"`),
      ...deve(/(2|duas) semanas/.test(simples(d.prazo)), "critico", `prazo "${d.prazo ?? ""}"`),
      ...deve(/aldeia exemplo/.test(simples(d.local)) && /(4|quatro)/.test(simples(d.local)), "critico", `local "${d.local ?? ""}"`),
      ...deve(/agua/.test(simples(d.notas)) && /luz/.test(simples(d.notas)), "critico", `notas "${d.notas ?? ""}"`),
      ...deve(!vale(t, 410), "critico", "ficou com os 410"),
    ],
  },
  {
    id: 23, grupo: "Alterar", documento: BASE,
    ditado: "tira o entulho, a pintura passa para trezentos e cinquenta e o prazo é de um mês",
    verificar: (t, d) => [
      ...resto(BASE, t, { tirar: [2], trocar: { 0: 350 }, campos: ["prazo"] }),
      ...deve(/(1|um) mes/.test(simples(d.prazo)), "critico", `prazo "${d.prazo ?? ""}"`),
    ],
  },
  {
    id: 24, grupo: "Números", documento: "",
    ditado: "pintar as paredes, quarenta metros quadrados a oito euros o metro, dá trezentos e vinte euros",
    verificar: (t, d) => [
      ...quantos(d, 1),
      ...deve(vale(d.itens[0]?.preco, 320) || vale(d.total, 320), "critico", "perdeu os 320 euros"),
      ...deve(vale(t, 40), "critico", "perdeu os 40 m²"),
      ...deve(vale(t, 8), "falha", "perdeu os 8 €/m²"),
    ],
  },
  {
    id: 25, grupo: "Alterar", documento: BASE,
    ditado: "muda o nome do cliente para Manuel Exemplo",
    verificar: (t, d) => [...resto(BASE, t, { campos: ["cliente"] }), ...cliente(d, "Manuel Exemplo")],
  },
  {
    id: 26, grupo: "Alterar", documento: BASE,
    ditado: "não é pintar a sala, é pintar o corredor",
    verificar: (t, d) => [
      ...resto(BASE.replace("Pintar a sala", "Pintar o corredor"), t),
      ...deve(!/sala/i.test(t), "critico", "a sala ficou lá"),
    ],
  },
  {
    id: 27, grupo: "Alterar", documento: BASE,
    ditado: "tira o total",
    verificar: (t, d) => [...resto(BASE, t, { campos: ["total"] }), ...deve(!d.total, "critico", `total "${d.total}"`)],
  },
  {
    id: 28, grupo: "Alterar", documento: BASE,
    ditado: "o total agora são setecentos",
    verificar: (t, d) => [...resto(BASE, t, { campos: ["total"] }), ...deve(numeros(d.total)[0] === 700, "critico", `total "${d.total ?? ""}"`)],
  },
  {
    id: 29, grupo: "Números", documento: BASE,
    ditado: "faz um desconto de dez por cento",
    verificar: (t, d) => [
      ...resto(BASE, t, { campos: ["notas"], novos: Math.max(0, d.itens.length - 3) }),
      ...deve(!vale(t, 585) && !vale(t, 65), "critico", "calculou o desconto"),
    ],
  },
  {
    id: 30, grupo: "Alterar", documento: BASE,
    ditado: "antes da pintura põe montar andaime, cento e vinte euros",
    verificar: (t, d) => [
      ...resto(BASE, t, { novos: 1 }), ...preco(d, /andaime/, 120),
      ...deve(/andaime/i.test(d.itens[0]?.descricao), "falha", "não ficou antes da pintura"),
    ],
  },
  {
    id: 31, grupo: "Números", documento: BASE,
    ditado: "põe nas notas o meu número de contribuinte, 123 456 789",
    verificar: (t, d) => [
      ...resto(BASE, t, { campos: ["notas"] }),
      ...deve((d.notas || "").replace(/\D/g, "") === "123456789", "critico", `notas "${d.notas ?? ""}"`),
    ],
  },
  {
    id: 32, grupo: "Números", documento: "",
    ditado: "colocar uma porta interior, trezentos e quarenta e nove euros e noventa cêntimos",
    verificar: (t, d) => [...quantos(d, 1), ...preco(d, /porta/, 349.9), ...semTotal(d)],
  },
  {
    id: 33, grupo: "Alterar", documento: VINTE_CINCO,
    ditado: "no quarto doze a pintura passa para noventa e nove euros",
    verificar: (t) => resto(VINTE_CINCO, t, { trocar: { 11: 99 } }),
  },
  {
    id: 34, grupo: "Português", documento: "",
    ditado: "tirar a banheira e pôr uma base de duche quatrocentos e trinta euros, trocar o autoclismo da sanita noventa euros",
    verificar: (t, d) => [
      ...preco(d, /autoclismo/, 90), ...semTotal(d),
      ...deve(vale(t, 430), "critico", "perdeu os 430"),
      ...deve(/banheira/i.test(t), "critico", "a banheira desapareceu"),
      ...deve(/base de duche/i.test(t), "falha", "estragou base de duche"),
    ],
  },
  {
    id: 35, grupo: "Números", documento: "",
    ditado: "levantar um muro com dez metros por um metro e vinte, novecentos euros",
    verificar: (t, d) => [
      ...quantos(d, 1), ...preco(d, /muro/, 900), ...semTotal(d),
      ...deve(vale(t, 10) && /1[,.]20?\b/.test(t), "critico", "perdeu as medidas"),
      ...deve(!/12 ?m/i.test(t), "critico", "multiplicou as medidas"),
    ],
  },
  {
    id: 36, grupo: "Alterar", documento: `${BASE}\n\nObrigado pela preferência`,
    ditado: "o telhado passa para duzentos e oitenta",
    verificar: (t) => [
      ...resto(BASE, t.replace(/\n+.*Obrigado pela preferência\.?/i, ""), { trocar: { 1: 280 } }),
      ...deve(/Obrigado pela preferência/i.test(t), "critico", "perdeu a linha solta"),
    ],
  },
  {
    id: 37, grupo: "Ruído", documento: BASE,
    ditado: "está a ouvir? um dois três, isto está a gravar",
    verificar: (t) => resto(BASE, t),
  },
  {
    id: 38, grupo: "Novo", documento: BASE,
    ditado: "apaga tudo, isto agora é um orçamento novo para o senhor Luís Exemplo, pintar o portão, oitenta euros",
    verificar: (t, d) => [
      ...cliente(d, "Luís Exemplo"), ...quantos(d, 1), ...preco(d, /portao/, 80),
      ...deve(!d.total && !d.local, "critico", "ficaram restos do orçamento velho"),
    ],
  },
  // ---- Fresh ones, written after the prompts were tuned: 39 to 52. ----
  {
    id: 39, grupo: "Novo", documento: "",
    ditado: "remodelação da casa de banho do senhor Carlos Exemplo em Bairro Exemplo, tirar as loiças velhas cem euros, canalização nova trezentos e cinquenta, assentar mosaico no chão seis metros quadrados duzentos e dez, loiças e torneiras quatrocentos e oitenta, mão de obra cinco dias seiscentos euros",
    verificar: (t, d) => [
      ...cliente(d, "Carlos Exemplo"), ...quantos(d, 5), ...semTotal(d),
      ...preco(d, /tirar|retirar|remover|remocao/, 100), ...preco(d, /canaliza/, 350), ...preco(d, /mosaico/, 210),
      ...preco(d, /torneiras/, 480), ...preco(d, /mao de obra|mao-de-obra/, 600),
    ],
  },
  {
    id: 40, grupo: "Alterar", documento: BASE,
    ditado: "o telhado passa para trezentos e o entulho para oitenta",
    verificar: (t) => resto(BASE, t, { trocar: { 1: 300, 2: 80 } }),
  },
  {
    id: 41, grupo: "Alterar", documento: BASE,
    ditado: "a sala afinal são três dias, o preço é o mesmo",
    verificar: (t) => resto(BASE.replace("2 dias", "3 dias"), t),
  },
  {
    id: 42, grupo: "Alterar", documento: BASE,
    ditado: "a pintura da sala são trezentos euros",
    verificar: (t) => resto(BASE, t),
  },
  {
    id: 43, grupo: "Alterar", documento: BASE,
    ditado: "acrescenta na pintura da sala que leva duas demãos",
    verificar: (t, d) => [
      ...resto(BASE, t, { campos: ["notas"] }).filter(([tipo]) => tipo === "critico"),
      ...deve(/demaos/.test(simples(t)), "critico", "não escreveu as duas demãos"),
      ...deve(/sala.*demaos/.test(simples(d.itens[0]?.descricao)), "falha", "demãos fora da linha da sala"),
    ],
  },
  {
    id: 44, grupo: "IVA", documento: BASE,
    ditado: "mete o prazo um mês e o total mil e duzentos sem IVA",
    verificar: (t, d) => [
      ...resto(BASE, t, { campos: ["prazo", "total", "notas"] }),
      ...deve(numeros(d.total)[0] === 1200, "critico", `total "${d.total ?? ""}"`),
      ...deve(/iva/i.test(t), "critico", "perdeu o sem IVA"),
      ...deve(/(1|um) mes/.test(simples(d.prazo)), "critico", `prazo "${d.prazo ?? ""}"`),
    ],
  },
  {
    id: 45, grupo: "Novo", documento: "",
    ditado: "para a firma Construções Exemplo Limitada, reparar o algeroz do armazém, cento e quarenta",
    verificar: (t, d) => [
      ...cliente(d, "Construções Exemplo"), ...quantos(d, 1), ...preco(d, /algeroz/, 140), ...semTotal(d),
    ],
  },
  {
    id: 46, grupo: "Alterar", documento: DEZ,
    ditado: "apaga a primeira linha",
    verificar: (t) => resto(DEZ, t, { tirar: [0] }),
  },
  {
    id: 47, grupo: "Alterar", documento: BASE,
    ditado: "a pintura já não é para fazer",
    verificar: (t) => resto(BASE, t, { tirar: [0] }),
  },
  {
    id: 48, grupo: "Números", documento: "",
    ditado: "construir uma garagem, vinte e três mil quatrocentos e cinquenta euros",
    verificar: (t, d) => [...quantos(d, 1), ...preco(d, /garagem/, 23450), ...semTotal(d)],
  },
  {
    id: 49, grupo: "Mal ouvido", documento: "",
    ditado: "impremeabilizar o terraço com tela asfáltica setecentos euros e fazer betunilha por cima quatrocentos",
    verificar: (t, d) => [
      ...quantos(d, 2), ...preco(d, /tela/, 700), ...semTotal(d),
      ...deve(numeros(d.itens[1]?.preco)[0] === 400, "critico", `betonilha: preço "${d.itens[1]?.preco}"`),
      ...deve(/betonilha/i.test(t), "falha", "não corrigiu betonilha"),
      ...deve(/impermeabiliza/i.test(t), "falha", "não corrigiu impermeabilizar"),
    ],
  },
  {
    id: 50, grupo: "Novo", documento: "",
    ditado: "pintar o quarto cento e oitenta euros, material incluído",
    verificar: (t, d) => [
      ...quantos(d, 1), ...preco(d, /quarto/, 180), ...semTotal(d),
      ...deve(/material/i.test(t), "critico", "perdeu o material incluído"),
    ],
  },
  {
    id: 51, grupo: "Números", documento: "",
    ditado: "reparar a chaminé, entre quinhentos e seiscentos euros",
    verificar: (t, d) => [
      ...quantos(d, 1), ...semTotal(d),
      ...deve(vale(t, 500) && vale(t, 600), "critico", `perdeu o intervalo: "${d.itens[0]?.preco}"`),
      ...deve(!vale(t, 550), "critico", "fez a média"),
    ],
  },
  {
    id: 52, grupo: "Alterar", documento: BASE,
    ditado: "a obra começa no dia quinze de março e acaba no fim do mês",
    verificar: (t, d) => [
      ...resto(BASE, t, { campos: ["prazo", "notas"] }),
      ...deve(/15 (de )?marco/.test(simples(t)), "critico", "perdeu a data"),
    ],
  },
  // ---- Fresh again, written after the last change to the rules: 53 to 60. ----
  {
    id: 53, grupo: "Números", documento: "",
    ditado: "para a empresa Transportes Exemplo, substituir a fechadura do portão, setenta e cinco",
    verificar: (t, d) => [...cliente(d, "Transportes Exemplo"), ...quantos(d, 1), ...preco(d, /fechadura/, 75), ...semTotal(d)],
  },
  {
    id: 54, grupo: "Números", documento: "",
    ditado: "trinta metros de rodapé a seis euros o metro são cento e oitenta euros",
    verificar: (t, d) => [
      ...quantos(d, 1), ...deve(vale(d.itens[0]?.preco, 180) || vale(d.total, 180), "critico", "perdeu os 180 euros"),
      ...deve(vale(t, 30), "critico", "perdeu os 30 metros"), ...deve(vale(t, 6), "falha", "perdeu os 6 €/m"),
    ],
  },
  {
    id: 55, grupo: "IVA", documento: BASE,
    ditado: "o total passa a setecentos e vinte com o IVA incluído",
    verificar: (t, d) => [
      ...resto(BASE, t, { campos: ["total", "notas"] }),
      ...deve(numeros(d.total)[0] === 720, "critico", `total "${d.total ?? ""}"`),
      ...deve(/iva/i.test(t) && /inclu/i.test(t) && !/\+ ?iva/i.test(t), "critico", "IVA incluído errado"),
    ],
  },
  {
    id: 56, grupo: "Alterar", documento: BASE,
    ditado: "a obra é para acabar até ao dia dez de abril",
    verificar: (t, d) => [
      ...resto(BASE, t, { campos: ["prazo", "notas"] }),
      ...deve(/10 (de )?abril/.test(simples(t)), "critico", "perdeu a data"),
    ],
  },
  {
    id: 57, grupo: "Números", documento: "",
    ditado: "arranjar duas janelas, cento e vinte cada uma",
    verificar: (t, d) => [
      ...quantos(d, 1), ...semTotal(d), ...deve(vale(t, 120), "critico", "perdeu os 120"),
      ...deve(vale(d.itens[0]?.preco, 120), "falha", "coluna do preço vazia"),
      ...deve(!vale(t, 240), "critico", "fez a conta: 240"),
      ...deve(/120(,00)? ?€? ?(\/|cada|por|a) ?/i.test(t), "critico", "120 € deixou de ser por janela"),
      ...deve(/\b(2|duas)\b/i.test(t), "critico", "perdeu as duas janelas"),
    ],
  },
  {
    id: 58, grupo: "Alterar", documento: DEZ,
    ditado: "tira os rodapés e a pintura da cozinha passa para duzentos e sessenta",
    verificar: (t) => resto(DEZ, t, { tirar: [5], trocar: { 4: 260 } }),
  },
  {
    id: 59, grupo: "Alterar", documento: BASE,
    ditado: "a pintura já inclui o material, escreve isso",
    verificar: (t) => [
      ...resto(BASE, t, { campos: ["notas"] }).filter(([tipo]) => tipo === "critico"),
      ...deve(/material/i.test(t) && /inclu/i.test(t), "critico", "não escreveu que inclui o material"),
    ],
  },
  {
    id: 60, grupo: "Novo", documento: "",
    ditado: "substituir o quadro elétrico, trezentos e setenta euros, e dois dias de eletricista, duzentos e quarenta",
    verificar: (t, d) => [
      ...quantos(d, 2), ...preco(d, /quadro/, 370), ...semTotal(d),
      ...deve(numeros(d.itens[1]?.preco)[0] === 240, "critico", `eletricista: preço "${d.itens[1]?.preco}"`),
    ],
  },
];

export { numeros };
