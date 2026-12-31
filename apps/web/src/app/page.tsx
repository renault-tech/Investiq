import { ReactNode } from "react";
import Link from "next/link";
import { ProductShot } from "@/components/marketing/ProductShot";
import { ReturningVisitor } from "@/components/marketing/ReturningVisitor";
import { SiteFooter, SiteHeader } from "@/components/marketing/SiteChrome";

const CTA = "h-12 px-6 rounded-[12px] inline-flex items-center text-[15px] font-medium";

const QUESTIONS: { q: string; a: ReactNode }[] = [
  { q: "Ele se conecta sozinho ao meu banco?", a: "Ainda não. Você baixa o extrato no site do banco em OFX e importa aqui, ou lança na mão. O app sugere a categoria de cada linha e reconhece o que já foi importado." },
  { q: "Preciso informar a senha do banco?", a: "Nunca. O InvestIQ não pede senha de banco nem de corretora, e não movimenta dinheiro." },
  { q: "Ele diz em que investir?", a: "Não. Ele mostra o que você tem, quanto rendeu e como se compara com o CDI e o Ibovespa. A decisão é sua." },
  { q: "Funciona no celular?", a: "Sim, no navegador. Dá para instalar na tela inicial e abrir como aplicativo." },
  { q: "E se eu quiser sair?", a: "Em Configurações você baixa todos os seus dados num arquivo e apaga a conta na hora, sem falar com ninguém." },
];

export default function Home() {
  return (
    <>
      <ReturningVisitor />
      <SiteHeader />
      <main>
        <section className="max-w-[1240px] mx-auto px-5 sm:px-8 pt-16 sm:pt-24">
          <h1 className="max-w-[17ch] text-[clamp(38px,6.2vw,76px)] leading-[1.02] font-semibold tracking-[-.045em] text-balance">
            Saiba quanto sobra antes de o mês acabar.
          </h1>
          <div className="mt-7 flex flex-col lg:flex-row lg:items-end justify-between gap-7">
            <p className="max-w-[54ch] text-[17.5px] leading-relaxed text-[var(--text-secondary)]">
              O InvestIQ junta o saldo das contas, a fatura que ainda vai fechar, as contas a vencer e a sua carteira.
              Tudo em reais, na mesma tela.
            </p>
            <div className="flex gap-3 flex-shrink-0">
              <Link href="/register" className={`${CTA} bg-[var(--accent)] text-[var(--on-accent)] hover:opacity-90`}>Criar conta</Link>
              <Link href="/login" className={`${CTA} border border-[var(--border-strong)] hover:bg-[var(--surface-2)]`}>Entrar</Link>
            </div>
          </div>
          <div className="mt-14">
            <ProductShot name="visao-geral" width={1600} height={1000} alt="Visão geral do InvestIQ com saldo, fatura aberta, contas a vencer e carteira" />
            <p className="mt-4 text-[13px] text-[var(--text-muted)]">Telas do app com dados de exemplo.</p>
          </div>
        </section>

        <Feature
          title="A compra parcelada cai na fatura certa"
          shot={<ProductShot name="cartoes" width={1200} height={860} alt="Tela de cartões com faturas por mês e limite usado" />}
        >
          <p>Você diz o cartão e o número de parcelas. O app olha o dia de fechamento e põe cada uma no seu mês, então a fatura de março já aparece em dezembro.</p>
          <p>Quando você paga a fatura, o valor sai da conta e o limite volta. O gasto não é contado duas vezes.</p>
        </Feature>

        <Feature
          flip
          title="Sabe quanto a carteira rendeu, descontados os aportes"
          shot={<ProductShot name="investimentos" width={1200} height={860} alt="Tela de investimentos com evolução da carteira e comparação com CDI e Ibovespa" />}
        >
          <p>Ações, fundos imobiliários, exterior, cripto e renda fixa na mesma conta, já convertidos para reais. O rendimento é comparado com o CDI e o Ibovespa no mesmo período.</p>
          <p>Proventos entram no histórico, desdobramentos ajustam o preço médio e o DARF das vendas sai calculado mês a mês.</p>
        </Feature>

        <section className="max-w-[1240px] mx-auto px-5 sm:px-8 mt-28 sm:mt-36 grid lg:grid-cols-[5fr_7fr] gap-x-16 gap-y-10">
          <h2 className="max-w-[14ch] text-[clamp(28px,3.4vw,42px)] leading-[1.08] font-semibold tracking-[-.035em]">Para quem cuida de mais de uma vida financeira</h2>
          <dl className="grid sm:grid-cols-2 gap-x-10 gap-y-8 text-[15px] leading-relaxed">
            <Point title="Um titular por conta">Suas contas, as da sua mãe, as da empresa. Um filtro separa tudo, inclusive cartões, orçamentos e investimentos.</Point>
            <Point title="O mês que vem já lançado">Aluguel, salário e assinaturas aparecem sozinhos. Pagou, é um clique. Veio outro valor, você muda só naquele mês.</Point>
            <Point title="Segunda etapa no login">Além da senha, um código do seu celular. E você vê e encerra os acessos abertos em outros aparelhos.</Point>
            <Point title="Seus dados saem com você">Relatório do mês em PDF ou planilha, e a conta inteira num arquivo quando quiser.</Point>
          </dl>
        </section>

        <section className="max-w-[1240px] mx-auto px-5 sm:px-8 mt-28 sm:mt-36 grid lg:grid-cols-[5fr_7fr] gap-x-16 gap-y-8">
          <h2 className="text-[clamp(28px,3.4vw,42px)] leading-[1.08] font-semibold tracking-[-.035em]">Perguntas</h2>
          <div className="border-t border-[var(--border)]">
            {QUESTIONS.map(({ q, a }) => (
              <details key={q} className="group border-b border-[var(--border)]">
                <summary className="flex items-center justify-between gap-4 py-4 cursor-pointer text-[16px] font-medium list-none [&::-webkit-details-marker]:hidden">
                  {q}
                  <span aria-hidden className="text-[20px] leading-none text-[var(--text-muted)] transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="pb-5 max-w-[60ch] text-[15px] leading-relaxed text-[var(--text-secondary)]">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="max-w-[1240px] mx-auto px-5 sm:px-8 my-28 sm:my-36">
          <div className="rounded-[20px] border border-[var(--border)] bg-[var(--card)] px-7 sm:px-12 py-12 flex flex-wrap items-center justify-between gap-7">
            <h2 className="max-w-[22ch] text-[clamp(24px,2.8vw,34px)] leading-tight font-semibold tracking-[-.03em]">Traga o extrato deste mês e veja onde foi parar.</h2>
            <Link href="/register" className={`${CTA} bg-[var(--accent)] text-[var(--on-accent)] hover:opacity-90`}>Criar conta</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

function Feature({ title, children, shot, flip = false }: { title: string; children: ReactNode; shot: ReactNode; flip?: boolean }) {
  return (
    <section className="max-w-[1240px] mx-auto px-5 sm:px-8 mt-28 sm:mt-36 grid lg:grid-cols-12 gap-x-12 gap-y-9 items-center">
      <div className={`lg:col-span-5 ${flip ? "lg:order-2 lg:col-start-8" : ""}`}>
        <h2 className="max-w-[17ch] text-[clamp(28px,3.4vw,42px)] leading-[1.08] font-semibold tracking-[-.035em] text-balance">{title}</h2>
        <div className="mt-5 max-w-[46ch] flex flex-col gap-3.5 text-[16px] leading-relaxed text-[var(--text-secondary)]">{children}</div>
      </div>
      <div className="lg:col-span-7">{shot}</div>
    </section>
  );
}

function Point({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-medium">{title}</dt>
      <dd className="mt-1.5 text-[var(--text-secondary)]">{children}</dd>
    </div>
  );
}
