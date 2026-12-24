import { loadQuery } from '@followw/core/queries/load.ts';
import { useQuery } from '@tanstack/react-query';
import { Outlet, createFileRoute } from '@tanstack/react-router';

import { AnnouncementDialog } from '#/components/AnnouncementDialog';
import { AppLayout } from '#/components/AppLayout';
import { WrappedPreload } from '#/components/wrapped/WrappedPreload';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/_app')({
    loader: async ({ context: { queryClient } }) => {
        await loadQuery(queryClient, meQueryOptions);
    },
    component: AppPage
});

function AppPage() {
    const { data: user } = useQuery(meQueryOptions);
    return (
        <AppLayout>
            {user && <WrappedPreload />}
            {user && <AnnouncementDialog />}
            <Outlet />
        </AppLayout>
    );
}
