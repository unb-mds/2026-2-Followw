import { EMAILS, mailto } from '@followw/core/lib/contact.ts';
import { createFileRoute, Link } from '@tanstack/react-router';

import { StandalonePage } from '#/components/StandalonePage';

const REPO_URL = 'https://github.com/unb-mds/2026-2-Followw';

export const Route = createFileRoute('/privacidade')({
    head: () => ({ meta: [{ title: 'Privacidade e termos | Followw' }] }),
    component: PrivacyPage
});

function PrivacyPage() {
    return (
        <StandalonePage to="/login" title="Privacidade e termos" className="gap-10">
            <div className="flex flex-col gap-6">
                <p className="text-sm text-muted-foreground">
                    Atualizado em <time dateTime="2026-12-23">23 de dezembro de 2026</time>
                </p>
                <nav aria-label="Nesta página" className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
                    <a
                        className="rounded-sm text-primary underline underline-offset-4 focus-visible:focus-ring"
                        href="#politica-de-privacidade"
                    >
                        Política de privacidade
                    </a>
                    <a
                        className="rounded-sm text-primary underline underline-offset-4 focus-visible:focus-ring"
                        href="#termos-de-uso"
                    >
                        Termos de uso
                    </a>
                </nav>
            </div>

            <article className="flex flex-col gap-8">
                <section
                    aria-labelledby="politica-de-privacidade"
                    className="article flex flex-col gap-5"
                >
                    <h2
                        id="politica-de-privacidade"
                        className="scroll-mt-20 text-lg font-semibold text-foreground"
                    >
                        Política de privacidade
                    </h2>
                    <p>
                        O Followw é um projeto independente de estudantes da UnB com{' '}
                        <a
                            className="rounded-sm text-primary underline underline-offset-4 focus-visible:focus-ring"
                            href={REPO_URL}
                            target="_blank"
                            rel="noreferrer"
                        >
                            código aberto
                        </a>
                        . Esta página descreve em linguagem direta quais dados coletamos, onde ficam
                        guardados, por quanto tempo permanecem e como você pode exportar ou apagar
                        suas informações.
                    </p>
                    <div className="flex flex-col gap-2">
                        <h3 className="font-semibold text-foreground">
                            O que guardamos no servidor
                        </h3>
                        <p>
                            Para agilizar consultas e evitar sobrecarga no SIGAA, mantemos em nosso
                            banco de dados:
                        </p>
                        <ul className="flex list-disc flex-col gap-1.5 pl-5">
                            <li>
                                <strong>Dados acadêmicos copiados do SIGAA:</strong> nome, matrícula
                                (e matrícula anterior, em caso de troca de curso), foto, e-mail,
                                biografia, curso, matriz curricular, indicadores acadêmicos (IRA, MP
                                e integralização), histórico de disciplinas concluídas ou aprovadas,
                                turmas, participantes, menções, frequência e postagens.
                            </li>
                            <li>
                                <strong>Dados criados por você no Followw:</strong> nome de
                                exibição, emblemas resgatados, preferências da conta, marcações
                                manuais de presença, aplicativos OAuth criados ou autorizados por
                                você e a data da última exclusão de dados solicitada.
                            </li>
                        </ul>
                        <p>
                            Dados coletivos de uma turma (como postagens, aulas, plano de ensino e
                            lista de participantes) podem ser reutilizados nas consultas de outros
                            integrantes autorizados da mesma turma. Esse cache não expira nem é
                            apagado automaticamente no servidor: permanece até que você solicite a
                            exclusão.
                        </p>
                    </div>
                    <div className="flex flex-col gap-2">
                        <h3 className="font-semibold text-foreground">
                            Por que pedimos sua senha do SIGAA e como ela é protegida
                        </h3>
                        <p>
                            O SIGAA e o CAS da UnB não oferecem login oficial via OAuth ou API
                            pública para aplicativos de terceiros. Por isso, o único meio técnico de
                            consultar seus dados acadêmicos é autenticar diretamente no CAS da UnB
                            com a sua matrícula e senha.
                        </p>
                        <p>
                            <strong>
                                Nunca gravamos sua senha no banco de dados, em logs ou em arquivos
                                do servidor.
                            </strong>{' '}
                            Depois do login, sua sessão fica apenas no seu navegador em dois cookies{' '}
                            <code>HttpOnly</code>, <code>Secure</code> e <code>SameSite=Lax</code>,
                            cifrados com AES-256-GCM:
                        </p>
                        <ul className="flex list-disc flex-col gap-1.5 pl-5">
                            <li>
                                <code>access_token</code> (válido por 40 minutos): guarda o token de
                                sessão do SIGAA vinculado à sua matrícula.
                            </li>
                            <li>
                                <code>refresh_token</code> (válido por 14 dias): guarda a matrícula
                                e a senha cifradas para renovar automaticamente a sessão do SIGAA
                                quando ela expira, sem pedir sua senha a todo momento.
                            </li>
                        </ul>
                        <p>
                            A cada requisição que precisa falar com o SIGAA, a API decifra os
                            cookies apenas em memória e descarta tudo ao responder. Tarefas de
                            sincronização em segundo plano rodam no próprio servidor usando as
                            credenciais somente em memória, em uma sessão separada encerrada ao
                            final. Se você autorizar um aplicativo de terceiros via OAuth, a
                            credencial vai cifrada dentro do token entregue ao aplicativo — apenas o
                            servidor do Followw consegue decifrá-la, nunca o aplicativo.
                        </p>
                        <p>
                            Extrato, saldo e QR code da carteirinha do RU, respostas de avaliações
                            institucionais, ofertas de estágio e documentos em PDF (histórico e
                            carteirinha) são consultados direto no SIGAA, sem cache no servidor.
                        </p>
                    </div>
                    <div className="flex flex-col gap-2">
                        <h3 className="font-semibold text-foreground">No seu dispositivo</h3>
                        <p>
                            Além dos cookies de sessão, salvamos no armazenamento local do seu
                            navegador:
                        </p>
                        <ul className="flex list-disc flex-col gap-1.5 pl-5">
                            <li>
                                <strong>Preferências e ferramentas locais:</strong> tema escolhido,
                                grade horária planejada, simulações de IRA, turmas recentes,
                                notícias já vistas e o token local do QR code da carteirinha do RU.
                            </li>
                            <li>
                                <strong>Cache offline:</strong> páginas e dados consultados para
                                acesso sem internet por até 14 dias.
                            </li>
                        </ul>
                        <p>
                            Os dados vinculados à conta e o cache offline são apagados
                            automaticamente ao sair da conta. Você também pode limpar tudo a
                            qualquer momento nas configurações do navegador.
                        </p>
                    </div>
                    <div className="flex flex-col gap-2">
                        <h3 className="font-semibold text-foreground">
                            Análise de uso e logs técnicos
                        </h3>
                        <p>
                            Enviamos ao PostHog eventos de navegação e desempenho (Web Vitals) que
                            podem incluir a URL da página, dados do dispositivo e um identificador
                            de sessão. Desativamos a captura automática de cliques, a gravação de
                            sessão (session replay) e os questionários do PostHog. Nenhuma métrica é
                            enviada nas telas de login (<code>/login</code>) e autorização OAuth (
                            <code>/autorizar</code>).
                        </p>
                        <p>
                            A API registra somente logs técnicos operacionais (rota parametrizada,
                            status HTTP, duração e tipo de erro) para diagnóstico. Cookies, senhas,
                            cabeçalhos, parâmetros de URL e corpos de requisição nunca são gravados
                            em log.
                        </p>
                    </div>
                    <div className="flex flex-col gap-2">
                        <h3 className="font-semibold text-foreground">Exportar seus dados</h3>
                        <p>
                            Se você estiver conectado, pode baixar a qualquer momento uma cópia em
                            JSON com os dados pessoais da conta no servidor, preferências locais,
                            grade planejada, simulações, turmas recentes e notícias vistas. Se
                            estiverem salvos neste navegador, incluímos também o extrato do RU e a
                            lista de avaliações institucionais com a situação de resposta. A cópia
                            exclui credenciais, tokens, respostas aos questionários e o conteúdo
                            coletivo das turmas. Para baixar, acesse{' '}
                            <Link
                                className="rounded-sm text-primary underline underline-offset-4 focus-visible:focus-ring"
                                to="/configuracoes"
                            >
                                Configurações
                            </Link>
                            .
                        </p>
                    </div>
                    <div className="flex flex-col gap-2">
                        <h3 className="font-semibold text-foreground">Excluir seus dados</h3>
                        <p>
                            Para apagar seus dados acadêmicos, marcações, emblemas, aplicativos
                            OAuth e preferências salvos no Followw, acesse a página{' '}
                            <Link
                                className="rounded-sm text-primary underline underline-offset-4 focus-visible:focus-ring"
                                to="/excluir-conta"
                            >
                                Excluir meus dados
                            </Link>
                            . Nome, matrícula, foto, e-mail, curso e participação nas turmas são
                            mantidos, assim como os dados coletivos. A exclusão não altera seus
                            registros na UnB e não impede novas coletas caso você entre de novo ou
                            continue usando o Followw em outro dispositivo.
                        </p>
                        <p>
                            Dúvidas sobre privacidade ou segurança? Escreva para{' '}
                            <a
                                className="rounded-sm text-primary underline underline-offset-4 focus-visible:focus-ring"
                                href={mailto(EMAILS.contact)}
                            >
                                {EMAILS.contact}
                            </a>
                            .
                        </p>
                    </div>
                </section>
                <section
                    aria-labelledby="termos-de-uso"
                    className="article flex flex-col gap-4 border-t border-border pt-8"
                >
                    <h2
                        id="termos-de-uso"
                        className="scroll-mt-20 text-lg font-semibold text-foreground"
                    >
                        Termos de uso
                    </h2>
                    <p>
                        Use o Followw com responsabilidade e respeite a privacidade das outras
                        pessoas. Integrações, scripts e automações são permitidos desde que utilizem
                        o OAuth para acessar contas de outras pessoas, solicitem apenas as
                        permissões necessárias, respeitem os controles de acesso e não prejudiquem o
                        Followw ou os sistemas da UnB.
                    </p>
                    <p>
                        Aplicativos de terceiros não devem solicitar sua senha do SIGAA. Você pode
                        revisar e revogar os acessos nas configurações. Caso tenha dúvidas ou
                        precise integrar nossa API, entre em contato conosco através do e-mail{' '}
                        <a
                            className="rounded-sm text-primary underline underline-offset-4 focus-visible:focus-ring"
                            href={mailto(EMAILS.contact)}
                        >
                            {EMAILS.contact}
                        </a>
                        , será um prazer ajudar.
                    </p>
                    <p>
                        É proibido sobrecarregar o serviço, burlar restrições, acessar contas ou
                        dados sem autorização, adulterar informações de forma mal-intencionada ou
                        usar dados para perseguição (stalking), assédio, vigilância de pessoas ou
                        outras práticas abusivas. O Followw reserva o direito de suspender o acesso
                        em caso de suspeita de violação destes termos a qualquer momento.
                    </p>
                    <p>
                        O Followw depende dos sistemas da UnB e pode apresentar indisponibilidade ou
                        dados desatualizados. Confira informações e procedimentos acadêmicos
                        importantes nos canais oficiais.
                    </p>
                </section>
            </article>
        </StandalonePage>
    );
}
