import { type PersonaKey, useWrapped, wrappedYear } from '@followw/core/lib/wrapped.ts';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';

import { WRAPPED_TRANSITION_MS } from '#/components/wrapped/card-transition';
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
    const [selected, setSelected] = useState<PersonaKey>();
    const [waited, setWaited] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setWaited(true), WRAPPED_TRANSITION_MS);
        return () => clearTimeout(timer);
    }, []);
    const stories = useMemo(
        () =>
            state.status === 'success'
                ? buildStories(state.wrapped, { selected, onSelect: setSelected })
                : null,
        [selected, state]
    );

    if (state.status === 'error') return <WrappedError />;
    // o slide de entrada termina antes da retrospectiva, mesmo com tudo em cache
    if (!stories || !waited)
        return (
            <WrappedLoading
                year={wrappedYear()}
                progress={state.status === 'loading' ? state.progress : null}
            />
        );
    return <WrappedPlayer stories={stories} />;
}
