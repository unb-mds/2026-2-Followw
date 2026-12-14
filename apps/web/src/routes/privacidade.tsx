import { EMAILS, mailto } from '@followw/core/lib/contact.ts';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';

import { FollowwLogo } from '#/components/FollowwLogo';
import { useGoBack } from '#/components/useGoBack';

export const Route = createFileRoute('/privacidade')({
    head: () => ({ meta: [{ title: 'Privacidade e termos | Followw' }] }),
    component: PrivacyPage
});

function PrivacyPage() {
    const goBack = useGoBack();
    return (
        <main className="min-h-dvh bg-background px-6 py-10 text-foreground">
            <div className="mx-auto flex max-w-2xl flex-col gap-10">
                <header className="flex flex-col gap-6">
                    <Link
                        to="/login"
                        onClick={goBack}
                        className="flex w-fit items-center gap-2 text-sm text-primary underline-offset-4 hover:underline"
                    >
                        <ArrowLeft className="size-4" aria-hidden="true" />
                        Voltar
                    </Link>
                    <div className="flex items-center gap-3">
                        <FollowwLogo className="size-10" />
                        <h1 className="text-3xl font-bold tracking-tight">Privacidade e termos</h1>
                    </div>
                    <p className="text-sm text-muted-foreground">
                        Atualizado em <time dateTime="2026-11-27">27 de novembro de 2026</time>
                    </p>
                    <nav
                        aria-label="Nesta página"
                        className="flex flex-wrap gap-x-6 gap-y-3 text-sm"
                    >
                        <a
                            className="text-primary underline underline-offset-4"
                            href="#politica-de-privacidade"
                        >
                            Política de privacidade
                        </a>
                        <a
                            className="text-primary underline underline-offset-4"
                            href="#termos-de-uso"
                        >
                            Termos de uso
                        </a>
                    </nav>
                </header>

                <article>
                    <section
                        aria-labelledby="politica-de-privacidade"
                        className="article flex flex-col gap-4"
                    >
                        <h2
                            id="politica-de-privacidade"
                            className="scroll-mt-6 text-xl font-bold text-foreground"
                        >
                            Política de privacidade
                        </h2>
                        <div>
                            <h3 className="font-semibold text-foreground">Dados e cache</h3>
                            <p>
                                Guardamos em nosso banco de dados cópias de informações do SIGAA
                                para agilizar consultas: nome, matrícula, foto, e-mail, biografia,
                                curso, indicadores acadêmicos, turmas, participantes, menções,
                                frequência e postagens. Também salvamos suas preferências e
                                marcações de presença. Dados de uma turma podem ser reutilizados nas
                                consultas de outros integrantes autorizados dessa turma.
                            </p>
                            <p className="mt-2">
                                Esse cache é atualizado conforme o tipo de informação, mas não tem
                                prazo automático de exclusão no servidor: permanece até uma
                                solicitação de exclusão. O vencimento do prazo de atualização não
                                apaga os dados.
                            </p>
                        </div>
                        <div>
                            <h3 className="font-semibold text-foreground">Credenciais e sessão</h3>
                            <p>
                                Não guardamos sua senha sob nenhuma circunstância, nem no banco de
                                dados, nem em logs. Elas ficam apenas em cookies cifrados no seu
                                navegador e são necessárias para autenticar no CAS/SIGAA. Tarefas de
                                sincronização usam as credenciais só em memória, no próprio
                                servidor, logo depois de responder à requisição. Extrato e QR code
                                do RU são consultados sem cache no servidor.
                            </p>
                        </div>
                        <div>
                            <h3 className="font-semibold text-foreground">No seu dispositivo</h3>
                            <p>
                                Usamos cookies para manter seu acesso e armazenamento local para
                                preferências, páginas e dados consultados. O cache de dados permite
                                acesso offline por até 14 dias e é limpo ao sair da conta. Você
                                também pode remover os dados do site nas configurações do navegador.
                            </p>
                        </div>
                        <div>
                            <h3 className="font-semibold text-foreground">Análise de uso</h3>
                            <p>
                                Usamos PostHog para métricas de navegação e gravação de sessões, com
                                informações sobre páginas, interações e dispositivo, para entender o
                                uso e corrigir problemas. Esses dados são enviados ao PostHog. A API
                                também registra dados técnicos das requisições, como rota, status e
                                duração, para diagnóstico.
                            </p>
                        </div>
                        <div>
                            <h3 className="font-semibold text-foreground">Excluir seus dados</h3>
                            <p>
                                Para apagar seus dados acadêmicos e preferências salvos no Followw,
                                acesse a página{' '}
                                <Link
                                    className="text-primary underline underline-offset-4"
                                    to="/excluir-conta"
                                >
                                    Excluir meus dados
                                </Link>
                                . Nome, matrícula, foto, e-mail, curso e participação nas turmas são
                                mantidos, assim como os dados coletivos. A exclusão não altera seus
                                registros na UnB e não impede novas coletas: seus dados voltam se
                                você entrar de novo ou seguir usando o Followw em outro dispositivo.
                                A página explica o que será apagado e pede confirmação antes de
                                excluir.
                            </p>
                        </div>
                    </section>
                    <section
                        aria-labelledby="termos-de-uso"
                        className="article flex flex-col gap-4 border-t border-border pt-8"
                    >
                        <h2
                            id="termos-de-uso"
                            className="scroll-mt-6 text-xl font-bold text-foreground"
                        >
                            Termos de uso
                        </h2>
                        <p>
                            Use o Followw com responsabilidade e respeite a privacidade das outras
                            pessoas. Integrações, scripts e automações são permitidos desde que
                            utilizem o OAuth para acessar contas de outras pessoas, solicitem apenas
                            as permissões necessárias, respeitem os controles de acesso e não
                            prejudiquem o Followw ou os sistemas da UnB.
                        </p>
                        <p>
                            Aplicativos de terceiros não devem solicitar sua senha do SIGAA. Você
                            pode revisar e revogar os acessos nas configurações. Caso tenha dúvidas
                            ou precise integrar nossa API, entre em contato conosco através do
                            e-mail{' '}
                            <a
                                className="text-primary underline underline-offset-4"
                                href={mailto(EMAILS.contact)}
                            >
                                {EMAILS.contact}
                            </a>
                            , será um prazer ajudar.
                        </p>
                        <p>
                            É proibido sobrecarregar o serviço, burlar restrições, acessar contas ou
                            dados sem autorização, adulterar informações de forma mal-intencionada
                            ou usar dados para perseguição (stalking), assédio, vigilância de
                            pessoas ou outras práticas abusivas. O Followw reserva o direito de
                            suspender o acesso em caso de suspeita de violação destes termos a
                            qualquer momento.
                        </p>
                        <p></p>
                        <p>
                            O Followw depende dos sistemas da UnB e pode apresentar
                            indisponibilidade ou dados desatualizados. Confira informações e
                            procedimentos acadêmicos importantes nos canais oficiais.
                        </p>
                    </section>
                </article>
            </div>
        </main>
    );
}
