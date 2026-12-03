import { useWrapped, wrappedYear } from '@followw/core/lib/wrapped.ts';
import { createFileRoute } from '@tanstack/react-router';
import { useMemo } from 'react';

import { buildStories } from '#/components/wrapped/stories';
import { WrappedError, WrappedLoading } from '#/components/wrapped/WrappedLoading';
import { WrappedPlayer } from '#/components/wrapped/WrappedPlayer';
import { requireUser } from '#/lib/require-user';

export const Route = createFileRoute('/wrapped')({
    loader: ({ context: { queryClient }, location }) => requireUser(queryClient, location.href),
    head: () => ({ meta: [{ title: `Wrapped ${wrappedYear()} | Followw` }] }),
    component: WrappedPage
});

function WrappedPage() {
    const user = Route.useLoaderData();
    const state = useWrapped(user);
    const stories = useMemo(
        () => (state.status === 'success' ? buildStories(state.wrapped) : null),
        [state]
    );

    if (state.status === 'error') return <WrappedError />;
    if (!stories) {
        return (
            <WrappedLoading
                year={wrappedYear()}
                progress={state.status === 'loading' ? state.progress : 1}
            />
        );
    }
    return <WrappedPlayer stories={stories} />;
}
