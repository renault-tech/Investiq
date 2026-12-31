/**
 * Registro central de tutoriais — fonte única do tour guiado e da central de
 * ajuda.
 *
 * Toda tela do app precisa de uma entrada aqui. `scripts/check-tutorials.mjs`
 * roda no CI e falha quando uma rota nova aparece em `app/(platform)` sem
 * tutorial correspondente, então é impossível publicar uma tela sem explicar
 * para que ela serve — que é o mais perto de "atualizar sozinho" que dá para
 * garantir de verdade: o texto ainda é escrito por uma pessoa, mas o
 * esquecimento vira erro de build em vez de passar despercebido.
 *
 * Ao adicionar uma tela nova: acrescente a rota aqui com pelo menos um passo.
 */

export interface TourStep {
  /** Elemento a destacar, via data-tour="…". Ausente = balão centralizado. */
  target?: string;
  title: string;
  body: string;
}

export interface Tutorial {
  /** Rota exata, como aparece em app/(platform). */
  route: string;
  label: string;
  /** Resumo da tela na central de ajuda. */
  summary: string;
  steps: TourStep[];
}

export const TUTORIALS: Tutorial[] = [
  {
    route: "/overview",
    label: "Visão geral",
    summary: "Patrimônio, contas do mês e o que precisa de atenção, numa tela.",
    steps: [
      { title: "Bem-vindo ao InvestIQ", body: "Aqui você vê quanto tem, quanto entrou e saiu no mês e o que vence nos próximos dias. Tudo o que aparece vem do que você lança ou importa." },
      { target: "topbar-privacy", title: "Esconder valores", body: "Troca todos os números por pontinhos. Bom para abrir o app com alguém do lado." },
      { target: "topbar-period", title: "Período", body: "Muda o intervalo dos gráficos: um mês, seis meses, um ano ou tudo." },
    ],
  },
  {
    route: "/finances",
    label: "Finanças",
    summary: "O mês inteiro: o que entrou, o que saiu, o que falta pagar e como deve fechar.",
    steps: [
      { target: "accounts-bar", title: "Suas contas", body: "Clique numa conta para ver a tela só com ela e clique de novo para voltar ao total. Se você cuida do dinheiro de mais alguém, o filtro de titular separa as contas de cada pessoa." },
      { target: "month-summary", title: "Resumo do mês", body: "A barra mostra o que já foi pago, o que está em aberto e onde ficam as receitas. O gráfico compara o gasto com o do mês passado, dia a dia." },
      { target: "budgets-section", title: "Orçamentos", body: "Escolha uma categoria e quanto quer gastar nela por mês. A barra avisa quando está perto do limite." },
      { target: "new-transaction", title: "Nova transação", body: "Receita, despesa, compra no cartão ou transferência. Compra parcelada já entra em todas as faturas seguintes." },
    ],
  },
  {
    route: "/finances/calendario",
    label: "Calendário",
    summary: "Cada conta e cada recebimento no dia em que vence.",
    steps: [
      { title: "Calendário de contas", body: "Os lançamentos aparecem no dia do vencimento, com os recorrentes e as parcelas. O que já foi pago fica mais claro." },
      { title: "Pagar pelo dia", body: "Clique num dia para ver o que vence nele e marcar como pago ou recebido. O triângulo avisa que há conta vencida." },
    ],
  },
  {
    route: "/finances/planejamento",
    label: "Planejamento",
    summary: "Como o saldo deve ficar nos próximos meses.",
    steps: [
      { title: "Saldo dos próximos meses", body: "A conta soma o que já está lançado (contas fixas, parcelas e faturas) com o gasto de um mês comum seu, tirado dos últimos seis." },
      { title: "Aviso de saldo negativo", body: "Se em algum mês o saldo passar de zero para baixo, a tela diz qual, com tempo de mudar o rumo." },
    ],
  },
  {
    route: "/finances/analise",
    label: "Análise",
    summary: "Quanto você gasta, quanto guarda e quais categorias mudaram.",
    steps: [
      { title: "Seus hábitos em números", body: "Gasto por mês, quanto da renda sobra e por quantos meses o saldo pagaria as contas sem nenhuma entrada." },
      { title: "O que mudou", body: "Cada categoria é comparada com o próprio valor de costume, então um seguro anual não distorce o resto." },
    ],
  },
  {
    route: "/finances/importar",
    label: "Importar extrato",
    summary: "Traz os lançamentos do banco por arquivo, sem digitar um a um.",
    steps: [
      { title: "Importar extrato", body: "Baixe o extrato do banco em OFX ou CSV e solte aqui. O app sugere as categorias e mostra tudo antes de gravar." },
      { title: "Sem duplicar", body: "Importar o mesmo arquivo de novo não repete nada: o que já existe vem bloqueado, e o que é parecido vem desmarcado para você comparar." },
    ],
  },
  {
    route: "/finances/contas",
    label: "Contas",
    summary: "O extrato de cada conta, com o saldo dia a dia.",
    steps: [
      { title: "Extrato da conta", body: "Escolha a conta à esquerda. À direita ficam os lançamentos do mês com o saldo de cada dia e, embaixo, o que ainda vai entrar ou sair." },
      { title: "Conferir saldo", body: "Se o valor não bater com o do banco, use “Conferir saldo”: você informa o valor certo e o app registra a diferença como ajuste." },
    ],
  },
  {
    route: "/finances/cards",
    label: "Cartões de crédito",
    summary: "Faturas mês a mês, limite e parcelas futuras.",
    steps: [
      { title: "Faturas", body: "Clique num mês para abrir a fatura dele. As futuras já mostram as parcelas e assinaturas que vão cair." },
      { title: "Pagar a fatura", body: "“Pagar fatura” debita a conta que você escolher, no valor total ou em parte. O gasto não conta duas vezes: a despesa é a compra, o pagamento só quita." },
      { title: "Importar o PDF", body: "No menu da fatura, envie o PDF do banco. O app lê as compras e você confere antes de lançar." },
    ],
  },
  {
    route: "/investments",
    label: "Investimentos",
    summary: "Posições, alocação, rentabilidade e proventos.",
    steps: [
      { title: "Sua carteira", body: "Crie uma carteira, adicione os ativos e registre as compras. As cotações são buscadas sozinhas." },
      { title: "Ativos no exterior", body: "Aparecem também na moeda original, ao lado do valor em reais." },
    ],
  },
  {
    route: "/investments/[ticker]",
    label: "Detalhe do ativo",
    summary: "Gráfico, indicadores e fundamentos de um ativo.",
    steps: [
      { title: "Detalhe do ativo", body: "Preço, indicadores técnicos e fundamentos. Com uma chave de IA cadastrada, você também pede um comentário sobre esses dados." },
    ],
  },
  {
    route: "/trader",
    label: "Trader",
    summary: "Índices, câmbio, lista de acompanhamento e alertas de preço.",
    steps: [
      { title: "Mercado", body: "Índices, câmbio e commodities no topo e, embaixo, os ativos que você acompanha." },
      { title: "Alertas de preço", body: "Escolha um ativo e um preço. O app avisa quando ele chegar lá." },
    ],
  },
  {
    route: "/transactions",
    label: "Transações",
    summary: "Todos os lançamentos, com busca, filtros e ações em lote.",
    steps: [
      { title: "Achar um lançamento", body: "A busca olha descrição, categoria e valor. Clique na linha para ver os detalhes ao lado." },
      { title: "Vários de uma vez", body: "Marque as linhas para pagar, trocar a categoria ou excluir todas juntas." },
    ],
  },
  {
    route: "/goals",
    label: "Metas",
    summary: "Objetivos com valor, prazo e aportes.",
    steps: [
      { title: "Metas", body: "Defina quanto quer juntar e até quando. A cada aporte o app mostra quanto falta e se o ritmo chega lá no prazo." },
    ],
  },
  {
    route: "/taxes",
    label: "Impostos e IR",
    summary: "Ganho de capital em ações e FIIs, DARF e informe anual.",
    steps: [
      { title: "Impostos e IR", body: "Calcula o imposto das vendas de ações e FIIs mês a mês, com a isenção de R$ 20 mil em ações e a compensação de prejuízos. Day trade, exterior, cripto e renda fixa ficam de fora. Confira com um contador antes de declarar." },
      { target: "tax-darf", title: "DARF do mês", body: "Meses com imposto a pagar aparecem aqui com o código, a competência e o valor." },
      { target: "tax-informe", title: "Informe anual", body: "Dividendos recebidos, total vendido e a posição no fim do ano, para copiar na declaração." },
    ],
  },
  {
    route: "/reports",
    label: "Relatórios",
    summary: "O mês em PDF ou planilha.",
    steps: [
      { title: "Relatórios", body: "Gera um documento com as finanças e os investimentos do mês. PDF para guardar ou mandar, planilha para continuar a conta." },
      { target: "report-builder", title: "Montar o relatório", body: "Escolha o período, o formato e o que entra. A prévia mostra o resultado antes de gerar." },
    ],
  },
  {
    route: "/analysis",
    label: "Análise da carteira",
    summary: "Um comentário escrito sobre concentração, riscos e pontos de atenção.",
    steps: [
      { title: "Análise da carteira", body: "Um modelo de IA lê suas posições e escreve um comentário. Precisa de uma chave de API sua, e a ajuda ensina a criar uma gratuita." },
    ],
  },
  {
    route: "/settings",
    label: "Configurações",
    summary: "Conta, segurança, aparência, cotações e seus dados.",
    steps: [
      { title: "Configurações", body: "Tema, cor de destaque, tamanho do texto, fonte das cotações e segurança da conta." },
      { target: "settings-security", title: "Proteja a conta", body: "Ligue a verificação em duas etapas: além da senha, o app passa a pedir um código do seu celular." },
    ],
  },
  {
    route: "/ajuda",
    label: "Ajuda",
    summary: "Passo a passo e o que cada tela faz.",
    steps: [
      { title: "Ajuda", body: "Busque um assunto ou escolha uma tela. No fim da página dá para refazer o tour." },
    ],
  },
];

export const TUTORIALS_BY_ROUTE: Record<string, Tutorial> = Object.fromEntries(
  TUTORIALS.map((t) => [t.route, t])
);

/** Casa a rota atual com o tutorial mais específico (prefixo mais longo),
 * mesmo padrão que a sidebar usa para marcar o item ativo. */
export function tutorialForPath(pathname: string): Tutorial | undefined {
  const exact = TUTORIALS_BY_ROUTE[pathname];
  if (exact) return exact;
  return TUTORIALS.filter((t) => !t.route.includes("[") && pathname.startsWith(t.route)).sort(
    (a, b) => b.route.length - a.route.length
  )[0];
}

// ---------------------------------------------------------------------------
// Artigos da central de ajuda — passo a passo que não pertence a uma tela só.
// ---------------------------------------------------------------------------

export interface HelpArticle {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  note?: string;
}

export const HELP_ARTICLES: HelpArticle[] = [
  {
    id: "primeiros-passos",
    title: "Por onde começar",
    summary: "A ordem que evita retrabalho.",
    steps: [
      "Em Contas, cadastre uma conta por banco, com o saldo de hoje. Se cuida das contas de outra pessoa, preencha o titular.",
      "Em Cartões, cadastre cada cartão com o dia em que a fatura fecha e o dia em que vence.",
      "Em Finanças, abra Importar e envie o extrato em OFX do banco. É bem mais rápido do que digitar.",
      "Confira as categorias sugeridas. O que você corrigir uma vez, o app acerta nas próximas.",
      "Lance as contas fixas com “Repete” ligado: aluguel, internet, salário. Elas aparecem sozinhas todo mês.",
      "Em Investimentos, crie uma carteira e registre as compras que já fez.",
    ],
  },
  {
    id: "contas",
    title: "Contas, titulares e saldo",
    summary: "Como separar o dinheiro de cada pessoa e manter o saldo certo.",
    steps: [
      "Cada conta tem um saldo próprio, que muda a cada lançamento pago nela.",
      "Preencha o titular nas contas e cartões que não são seus. O filtro de titular vale para o app inteiro.",
      "Clique numa conta em Finanças para ver só ela. Os orçamentos também são separados: com uma conta escolhida, você edita os dela.",
      "Se o saldo não bater com o banco, abra a conta e use “Conferir saldo”.",
      "Para tirar uma conta do total (um dinheiro que não é seu, por exemplo), edite a conta e desligue “Somar no saldo total”.",
    ],
  },
  {
    id: "cartao",
    title: "Compras no cartão e pagamento da fatura",
    summary: "Em que fatura a compra cai e por que ela não conta duas vezes.",
    steps: [
      "Ao lançar uma despesa, escolha o cartão em “Pago com”. O app calcula a fatura pelo dia de fechamento.",
      "Em compra parcelada, informe o valor total e o número de parcelas. Cada uma entra na sua fatura.",
      "Se o banco jogou a compra para outra fatura, abra o menu dela e use “Mover para” com o mês certo.",
      "Quando a fatura fechar, clique em “Pagar fatura” e escolha a conta. O valor sai do saldo e o limite volta.",
      "O gasto do mês conta as compras. O pagamento da fatura é só uma transferência da conta para o cartão.",
    ],
  },
  {
    id: "contas-a-pagar",
    title: "Contas a pagar e recorrentes",
    summary: "Lançar hoje o que só vence depois.",
    steps: [
      "Lance a conta com a data em que ela vence. Data futura entra como pendente.",
      "Ligue “Repete” para o que volta todo mês.",
      "Quando pagar, clique em “Pagar” na lista, no calendário ou no sino.",
      "Se o valor daquele mês veio diferente, edite e escolha “Salvar só este mês”.",
      "O app avisa quando o vencimento chega e a conta continua em aberto.",
    ],
  },
  {
    id: "seguranca",
    title: "Verificação em duas etapas",
    summary: "Mesmo com a sua senha, ninguém entra sem o seu celular.",
    steps: [
      "Instale um aplicativo autenticador, como Google Authenticator, Microsoft Authenticator ou 1Password.",
      "Em Configurações, abra Segurança e clique em “Ativar”.",
      "Leia o QR code com o aplicativo e digite o código de seis números.",
      "Guarde os códigos de recuperação num lugar seguro. Cada um vale uma vez e serve para entrar se você perder o celular.",
    ],
  },
  {
    id: "brapi",
    title: "Cotações da B3 com token da Brapi",
    summary: "O token é gratuito e deixa os preços das ações brasileiras mais estáveis.",
    steps: [
      "Crie uma conta em brapi.dev e copie o seu token.",
      "Em Configurações, abra Cotações, cole o token e salve.",
      "Se quiser usar a Brapi como fonte principal, escolha “Brapi (B3)”.",
    ],
    note: "Sem token o app usa o Yahoo Finance.",
  },
  {
    id: "gemini",
    title: "Chave de IA gratuita (Gemini)",
    summary: "As análises escritas usam uma chave sua. O Google oferece uma sem custo.",
    steps: [
      "Abra aistudio.google.com e entre com a sua conta Google.",
      "Clique em “Get API key” e depois em “Create API key”.",
      "Copie a chave. Se perder, é só gerar outra.",
      "Em Configurações, abra Inteligência artificial, escolha “Gemini (Google)”, cole a chave e salve.",
    ],
    note: "A chave fica criptografada e não é mostrada de novo. Ao pedir uma análise, os dados da carteira são enviados ao provedor que você escolheu.",
  },
];
