// What is read out loud to compare transcribers, and what must survive.
// Everything is made up. Recordings never go in this repo.
//
//   diz      the script ([[slnc 2000]] is a two second pause, for macOS `say`)
//   ouvir    must be in the transcript: numbers, or patterns without accents
//   folha    must be in the final quote; `fora` must not be
//   edita    said on top of BASE instead of an empty sheet

import { CASOS, numeros } from "./casos.js";

export const BASE = CASOS.find((c) => c.id === 9).documento;

export const GUIOES = [
  { id: "p1", tipo: "números", diz: "Pintar a sala, sessenta metros quadrados, setecentos e setenta euros.", ouvir: [/pint(ar|ura)/, /sala/, 60, 770] },
  { id: "p2", tipo: "números", diz: "Telhado novo, três mil e cem euros. Andaime, seiscentos e sessenta euros.", ouvir: [/telhado/, 3100, /andaime/, 660] },
  { id: "p3", tipo: "números", diz: "Doze metros e meio de rodapé, a dezasseis euros o metro.", ouvir: [12.5, /rodape/, 16] },
  { id: "p4", tipo: "números", diz: "Colocar uma porta interior, trezentos e quarenta e nove euros e noventa cêntimos.", ouvir: [/\bportas?\b/, 349.9] },
  { id: "p5", tipo: "números", edita: true, diz: "O total são dois mil duzentos e setenta e cinco euros mais IVA. O prazo é de seis semanas.", ouvir: [2275, /\biva\b/, 6, /semanas/] },
  { id: "o1", tipo: "ofício", diz: "Montar pladur no teto e abrir roços para a canalização.", ouvir: [/pladur/, /tec?to/, /rocos/, /canalizacao/] },
  { id: "o2", tipo: "ofício", diz: "Fazer a betonilha do chão e assentar tijoleira com cimento cola.", ouvir: [/betonilha/, /tijoleira/, /cimento[- ]cola/] },
  { id: "o3", tipo: "ofício", diz: "Aplicar capoto na fachada e rebocar o muro com argamassa.", ouvir: [/capoto/, /fachada/, /reboc/, /argamassa/] },
  { id: "o4", tipo: "ofício", diz: "Pôr tela asfáltica no terraço, trocar a soleira e reparar a caleira.", ouvir: [/tela asfaltica/, /terraco/, /soleira/, /caleira/] },
  { id: "o5", tipo: "ofício", diz: "Fazer a cofragem da viga, a laje de betão e a parede de alvenaria.", ouvir: [/cofragem/, /viga/, /laje/, /betao/, /alvenaria/] },
  { id: "n1", tipo: "nomes", diz: "É para a dona Conceição Figueiredo, na Travessa do Cerrado, número catorze, em Alcabideche.", ouvir: [/conceicao figueiredo/, /cerrado/, 14, /alcabideche/] },
  { id: "n2", tipo: "nomes", diz: "Orçamento para o senhor Adérito Quaresma, Rua dos Lagares, número sete, em Mangualde.", ouvir: [/aderito/, /quaresma/, /lagares/, 7, /mangualde/] },
  { id: "n3", tipo: "nomes", diz: "A cliente é a dona Hermínia Sequeira, de Vila Nova de Famalicão.", ouvir: [/herminia/, /sequeira/, /famalicao/] },
  { id: "n4", tipo: "nomes", diz: "Para o senhor Baltasar Nogueira, no Largo do Pelourinho, em Alcochete.", ouvir: [/balta[sz]ar/, /nogueira/, /pelourinho/, /alcochete/] },
  {
    id: "l1", tipo: "longos",
    diz: "Ora bem, isto é para o senhor Joaquim Exemplo, lá em Alcabideche, na rua do Exemplo, número quatro. Então vamos lá. Primeiro é preciso picar o reboco velho da fachada, isso são dois dias e fica por duzentos e oitenta euros. Depois rebocar tudo de novo, são quatro dias, seiscentos e quarenta. E depois pintar a fachada com duas demãos, três dias, quatrocentos e dez. Não, minto, quatrocentos e vinte euros. O andaime são cento e cinquenta euros. E pronto, o total dá mil quatrocentos e noventa, e aquilo deve demorar umas duas semanas. Ah, e diz aí que a água e a luz são por conta do cliente.",
    ouvir: [/joaquim/, /alcabideche/, /reboco/, 280, 640, /demaos/, 420, /andaime/, 150, 1490, /semanas/, /agua/, /luz/], fora: [410],
  },
  {
    id: "l2", tipo: "longos",
    diz: "Para a dona Graça Exemplo, remodelar a cozinha. Tirar os móveis velhos, noventa euros. Canalização nova, trezentos e oitenta euros. Azulejo, quinze metros quadrados a vinte e dois euros o metro. Eletricista, dois dias, duzentos e sessenta euros. Não ponhas o total, que ainda falta ver o balcão.",
    ouvir: [/graca/, /cozinha/, /moveis/, 90, /canalizacao/, 380, /azulejo/, 15, 22, /eletricista/, 260],
  },
  {
    id: "l3", tipo: "longos",
    diz: "Tirar os azulejos velhos, [[slnc 2500]] duzentos e dez euros. [[slnc 3000]] Depois assentar os novos, [[slnc 2000]] quatro dias, [[slnc 1500]] seiscentos e trinta euros.",
    ouvir: [/azulejos/, 210, /assenta/, 4, 630],
  },
  { id: "e1", tipo: "mudanças", edita: true, diz: "O telhado são quatrocentos euros. Não, espera. Quatrocentos e cinquenta euros. E tira o entulho.", ouvir: [/telhado/, 450, /entulho/], folha: [450], fora: [400, /entulho/] },
  { id: "e2", tipo: "mudanças", edita: true, diz: "Junta mais um trabalho, impermeabilizar a varanda, trezentos e vinte euros.", ouvir: [/impermeabiliza/, /varanda/, 320] },
  { id: "e3", tipo: "mudanças", edita: true, diz: "Põe nas notas que a água e a luz são por conta do cliente.", ouvir: [/notas/, /agua/, /luz/, /cliente/], folha: [/agua/, /luz/, /por conta do cliente|cliente paga/] },
];

const simples = (t) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
const tem = (texto, x) => (x instanceof RegExp ? x.test(simples(texto)) : numeros(texto).includes(x));
const nome = (x) => (x instanceof RegExp ? x.source : String(x));

/** What the transcriber lost, out of g.ouvir. */
export const perdeuOuvir = (g, texto) => g.ouvir.filter((x) => !tem(texto, x)).map(nome);
/** What is wrong in the final quote. */
export const perdeuFolha = (g, folha) => [
  ...(g.folha || g.ouvir).filter((x) => !tem(folha, x)).map(nome),
  ...(g.fora || []).filter((x) => tem(folha, x)).map((x) => `ficou ${nome(x)}`),
];
