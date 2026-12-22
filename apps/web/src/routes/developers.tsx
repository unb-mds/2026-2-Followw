import type { OAuthClient } from '@followw/core/queries/oauth.ts';

import { useOnline } from '@followw/core/lib/online.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import { oauthClientsQueryOptions } from '@followw/core/queries/oauth.ts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

import type { RevealedSecret } from '#/components/developers/use-client-actions';

import { LoginRedirect } from '#/components/auth/LoginRedirect';
import { ClientCard } from '#/components/developers/ClientCard';
import { ClientFormDialog } from '#/components/developers/ClientFormDialog';
import { ClientSecretDialog } from '#/components/developers/ClientSecretDialog';
import { DevelopersActions } from '#/components/developers/DevelopersActions';
import { EmptyClients } from '#/components/developers/EmptyClients';
import { useClientActions } from '#/components/developers/use-client-actions';
import { ErrorCard, ErrorState } from '#/components/ErrorState';
import { LoadingSkeleton } from '#/components/LoadingSkeleton';
import { StandalonePage } from '#/components/StandalonePage';
import { Skeleton } from '#/components/ui/skeleton';
import { Toaster } from '#/components/ui/toast';
import { requireUser } from '#/lib/require-user';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/developers')({
    head: () => ({ meta: [{ title: 'Portal de desenvolvedores | Followw' }] }),
    loader: async ({ context: { queryClient }, location }) => {
        await requireUser(queryClient, location.href);
        await loadQuery(queryClient, oauthClientsQueryOptions).catch(() => null);
    },
    errorComponent: ErrorState,
    component: DevelopersPage
});

function DevelopersPage() {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const clients = useQuery(oauthClientsQueryOptions);
    const online = useOnline();

    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<OAuthClient | null>(null);
    const [revealedSecret, setRevealedSecret] = useState<RevealedSecret | null>(null);
    const { create, update, rotate, remove, busy, error } = useClientActions(setRevealedSecret);

    if (!user) return <LoginRedirect />;

    const items = clients.data ?? [];

    return (
        <StandalonePage
            to="/perfil"
            title="Portal de desenvolvedores"
            ariaLabel="Voltar ao Followw"
            width="max-w-3xl"
            actions={<DevelopersActions disabled={!online} onCreate={() => setCreateOpen(true)} />}
        >
            {error && (
                <p
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive"
                >
                    {error}
                </p>
            )}

            {clients.isLoadingError ? (
                <ErrorCard
                    message="Não foi possível carregar suas aplicações."
                    onRetry={() => void clients.refetch()}
                />
            ) : clients.isPending ? (
                <LoadingSkeleton label="Carregando aplicações…">
                    <div className="flex flex-col gap-4">
                        <Skeleton className="h-36 w-full rounded-xl" />
                        <Skeleton className="h-36 w-full rounded-xl" />
                    </div>
                </LoadingSkeleton>
            ) : items.length === 0 ? (
                <EmptyClients disabled={!online} onCreate={() => setCreateOpen(true)} />
            ) : (
                <section aria-label="Suas aplicações">
                    <ul className="flex flex-col gap-4">
                        {items.map((item) => (
                            <li key={item.client_id} className="flex flex-col">
                                <ClientCard
                                    client={item}
                                    disabled={!online || busy(item.client_id)}
                                    onEdit={() => setEditing(item)}
                                    onRotateSecret={() => rotate.mutate(item.client_id)}
                                    onDelete={() => remove.mutate(item.client_id)}
                                />
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {createOpen && (
                <ClientFormDialog
                    mode="create"
                    open={createOpen}
                    onOpenChange={setCreateOpen}
                    onSubmit={async (body) => {
                        await create.mutateAsync(body);
                    }}
                />
            )}

            {editing && (
                <ClientFormDialog
                    key={editing.client_id}
                    mode="edit"
                    client={editing}
                    open
                    onOpenChange={(open) => !open && setEditing(null)}
                    onSubmit={async (body) => {
                        await update.mutateAsync({ clientId: editing.client_id, body });
                    }}
                />
            )}

            {revealedSecret && (
                <ClientSecretDialog
                    open
                    onOpenChange={(open) => !open && setRevealedSecret(null)}
                    {...revealedSecret}
                />
            )}
            <Toaster />
        </StandalonePage>
    );
}
