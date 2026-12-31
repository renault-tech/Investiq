import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/SiteChrome";

export const metadata: Metadata = { title: "Privacidade" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Política de privacidade" updated="31 de dezembro de 2026">
      <p className="mt-6"><strong>Em resumo:</strong> guardamos o que você registra para mostrar de volta a você. Não vendemos dados, não exibimos anúncios e não usamos rastreadores.</p>
      <h2>O que guardamos</h2>
      <ul>
        <li><strong>Conta:</strong> e-mail, nome, se você informar, e a senha em formato irreversível.</li>
        <li><strong>Finanças e investimentos:</strong> contas, cartões, lançamentos, metas, carteiras e arquivos que você registra ou importa. Não pedimos número de cartão, senha de banco nem documento.</li>
        <li><strong>Acesso:</strong> aparelho, endereço IP e horário de cada login, para você reconhecer e encerrar sessões.</li>
        <li><strong>Chaves de terceiros:</strong> as que você cadastra ficam criptografadas e não são mostradas de novo.</li>
      </ul>
      <h2>Para que usamos</h2>
      <p>Para prestar o serviço que você contratou e para proteger a sua conta. É essa a base legal do tratamento, nos termos da Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>
      <h2>Com quem compartilhamos</h2>
      <ul>
        <li><strong>Infraestrutura:</strong> hospedagem, banco de dados e envio de e-mail são de fornecedores contratados, que podem ficar fora do Brasil e só tratam os dados para manter o serviço.</li>
        <li><strong>Cotações:</strong> as consultas de preço levam só o código do ativo, sem nada que identifique você.</li>
        <li><strong>Inteligência artificial:</strong> quando você pede uma análise ou a leitura de uma fatura, os dados necessários vão para o provedor que você escolheu, com a sua chave. Sem o seu pedido, nada é enviado.</li>
      </ul>
      <h2>Cookies</h2>
      <p>Usamos um único cookie, que mantém você conectado. Preferências como tema e layout ficam no seu navegador.</p>
      <h2>Seus direitos</h2>
      <p>Em Configurações, na seção Seus dados, você corrige o cadastro, baixa uma cópia completa e apaga a conta. A exclusão é imediata e não tem volta. Cópias de segurança do banco de dados podem conservar registros por um período curto, até serem substituídas.</p>
      <h2>Segurança</h2>
      <p>A conexão é criptografada, cada consulta é restrita ao dono dos dados, tentativas repetidas de login são bloqueadas e há verificação em duas etapas. Se ocorrer um incidente que traga risco a você, avisaremos pelo e-mail cadastrado.</p>
      <h2>Contato</h2>
      <p>Para dúvidas ou pedidos sobre os seus dados, use “Enviar feedback”, no menu da conta dentro do app.</p>
    </LegalPage>
  );
}
