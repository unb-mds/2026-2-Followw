import { loadQuery } from '@followw/core/queries/load.ts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Suspense, useState } from 'react';

import { ErrorState } from '#/components/ErrorState';
import { CardSkeleton, LoadingSkeleton } from '#/components/LoadingSkeleton';
import { DeleteAccountForm } from '#/components/settings/DeleteAccountForm';
import { StandalonePage } from '#/components/StandalonePage';
import { buttonVariants } from '#/components/ui/button';
import { Card, CardContent } from '#/components/ui/card';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/excluir-conta')({
    head: () => ({ meta: [{ title: 'Excluir meus dados | Followw' }] }),
    loader: async ({ context: { queryClient } }) => {
        await loadQuery(queryClient, meQueryOptions).catch(() => null);
    },
    errorComponent: ErrorState,
    component: DeleteAccountPage
});

function focusHeading(element: HTMLHeadingElement | null) {
    element?.focus();
}

function DeleteAccountPage() {
    const [deleted, setDeleted] = useState(false);

    if (deleted) {
        return (
            <main className="min-h-dvh bg-background px-6 py-10 text-foreground">
                <Card as="section" className="mx-auto max-w-2xl py-5">
                    <CardContent className="flex flex-col gap-4 px-5">
                        <h1 ref={focusHeading} tabIndex={-1} className="text-xl font-semibold">
                            Exclusão concluída
                        </h1>
                        <p className="text-sm text-muted-foreground">
                            Seus dados acadêmicos e preferências foram apagados do Followw e você
                            foi desconectado.
                        </p>
                        <Link
                            to="/"
                            className={buttonVariants({
                                variant: 'outline',
                                className: 'self-start'
                            })}
                        >
                            Voltar ao início
                        </Link>
                    </CardContent>
                </Card>
            </main>
        );
    }

    return (
        <StandalonePage to="/privacidade" title="Excluir meus dados" className="gap-5">
            <p className="article">Excluir seus dados do Followw não afeta sua conta do SIGAA.</p>
            <section className="article flex flex-col gap-2">
                <h2 className="text-lg font-semibold text-foreground">O que será apagado</h2>
                <ul className="flex list-disc flex-col gap-1 pl-5">
                    <li>IRA, MP, progresso, vínculo com a matriz e histórico de disciplinas.</li>
                    <li>
                        Menções, frequência, marcações de presença, biografia, emblemas e
                        preferências.
                    </li>
                    <li>Grade planejada, simulações e dados offline deste navegador.</li>
                </ul>
            </section>
            <section className="article flex flex-col gap-2">
                <h2 className="text-lg font-semibold text-foreground">O que será mantido</h2>
                <p>
                    Dados visíveis para outros usuários, como nome, matrícula, foto, e-mail, curso e
                    participação nas turmas.
                </p>
            </section>
            <section className="article flex flex-col gap-2">
                <h2 className="text-lg font-semibold text-foreground">O que acontece depois</h2>
                <p>
                    Você será desconectado deste dispositivo. Os dados salvos em outros dispositivos
                    permanecerão neles.
                </p>
                <p>
                    Se entrar de novo, o Followw voltará a salvar seus dados acadêmicos. Os emblemas
                    apagados não poderão ser recuperados.
                </p>
            </section>
            <Suspense
                fallback={
                    <LoadingSkeleton label="Verificando sua sessão">
                        <CardSkeleton />
                    </LoadingSkeleton>
                }
            >
                <DeletionPanel onDeleted={() => setDeleted(true)} />
            </Suspense>
        </StandalonePage>
    );
}

function DeletionPanel({ onDeleted }: { onDeleted: () => void }) {
    const { data: user } = useSuspenseQuery(meQueryOptions);

    if (user) return <DeleteAccountForm user={user} onDeleted={onDeleted} />;

    return (
        <Card as="section" className="py-5">
            <CardContent className="flex flex-col gap-4 px-5">
                <h2 className="font-semibold">Você não está conectado</h2>
                <p className="text-sm leading-6 text-muted-foreground">
                    Entre com o SIGAA para continuar. Se você nunca entrou no Followw, não há dados
                    obtidos pelo seu login para apagar.
                </p>
                <Link
                    to="/login"
                    search={{ returnTo: '/excluir-conta' }}
                    className={buttonVariants({ className: 'self-start' })}
                >
                    Entrar para excluir meus dados
                </Link>
            </CardContent>
        </Card>
    );
}
