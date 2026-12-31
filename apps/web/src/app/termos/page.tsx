import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/marketing/SiteChrome";

export const metadata: Metadata = { title: "Termos de uso" };

export default function TermsPage() {
  return (
    <LegalPage title="Termos de uso" updated="31 de dezembro de 2026">
      <h2>O que é o InvestIQ</h2>
      <p>É uma ferramenta para organizar contas, cartões, gastos e investimentos que você mesmo registra ou importa. O InvestIQ não é banco, corretora nem consultoria. Ele não guarda dinheiro, não faz pagamentos e não envia ordens de compra ou venda.</p>
      <h2>Não é recomendação de investimento</h2>
      <p>Indicadores, gráficos, comparações e textos gerados por inteligência artificial descrevem dados. Nada aqui é recomendação, oferta ou promessa de rendimento. Rentabilidade passada não garante a futura. Decisões de investimento são suas.</p>
      <h2>Impostos</h2>
      <p>Os cálculos de imposto de renda são uma ajuda, com as limitações descritas na própria tela. Confira os valores antes de pagar um DARF ou entregar a declaração. Quem responde pela declaração é você.</p>
      <h2>Cotações</h2>
      <p>Preços e índices vêm de fontes públicas e podem atrasar, falhar ou conter erros. Não use o InvestIQ para operar em tempo real.</p>
      <h2>Sua conta</h2>
      <ul>
        <li>Informe um e-mail que seja seu e guarde a senha. Recomendamos ligar a verificação em duas etapas.</li>
        <li>Você pode registrar contas de outras pessoas, como familiares, desde que elas saibam e concordem.</li>
        <li>Não é permitido tentar acessar dados de outros usuários, sobrecarregar o serviço ou usá-lo para algo ilegal.</li>
      </ul>
      <h2>Inteligência artificial</h2>
      <p>As análises escritas são opcionais e usam uma chave que você contrata com o provedor. O uso dessa chave segue as regras e os preços dele. O texto pode conter erros.</p>
      <h2>Disponibilidade</h2>
      <p>Trabalhamos para manter o serviço no ar e os dados íntegros, mas pode haver interrupções. Você pode baixar uma cópia de tudo quando quiser, em Configurações.</p>
      <h2>Encerramento</h2>
      <p>Você pode apagar a conta a qualquer momento em Configurações. Podemos suspender contas que violem estes termos, avisando pelo e-mail cadastrado sempre que possível.</p>
      <h2>Mudanças</h2>
      <p>Se estes termos mudarem de forma importante, avisamos dentro do app antes de a mudança valer. O tratamento dos seus dados está na <Link href="/privacidade" className="text-[var(--accent)] underline underline-offset-2">política de privacidade</Link>. Vale a lei brasileira.</p>
    </LegalPage>
  );
}
