import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';

import { type PersonaKey, useWrapped, wrappedYear } from '@followw/core/lib/wrapped.ts';
import { allClassroomsQueryOptions, countsInSemester } from '@followw/core/queries/classrooms.ts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { startTransition, useCallback, useEffect, useMemo, useState } from 'react';

import { WRAPPED_TRANSITION_MS, useCardTransition } from '#/components/wrapped/card-transition';
import { buildStories } from '#/components/wrapped/stories';
import { WrappedError, WrappedLoading } from '#/components/wrapped/WrappedLoading';
import { WrappedPlayer } from '#/components/wrapped/WrappedPlayer';
import { requireUser } from '#/lib/require-user';
import { wrappedPageHead } from '#/lib/wrapped-share';

export const Route = createFileRoute('/wrapped')({
    loader: ({ context: { queryClient }, location }) => requireUser(queryClient, location.href),
    head: wrappedPageHead,
    component: WrappedPage
});

function WrappedPage() {
    const user = Route.useLoaderData();
    const state = useWrapped(user);
    const { data: allClassrooms } = useQuery(allClassroomsQueryOptions);
    const [selected, setSelected] = useState<PersonaKey>();
    const [claimedBadge, setClaimedBadge] = useState<OwnedBadge>();
    // pronta na abertura: o player entra pelo slide, sem passar pelo loading
    const [readyOnOpen] = useState(state.status === 'success');
    const [waited, setWaited] = useState(readyOnOpen);
    const transition = useCardTransition('open');
    useEffect(() => {
        const timer = setTimeout(() => setWaited(true), WRAPPED_TRANSITION_MS);
        return () => clearTimeout(timer);
    }, []);
    const yearPrefix = `${wrappedYear()}.`;
    const yearClassrooms = useMemo(
        () =>
            allClassrooms?.filter(
                (classroom) =>
                    classroom.semester.startsWith(yearPrefix) && countsInSemester(classroom)
            ),
        [allClassrooms, yearPrefix]
    );
    const selectPersona = useCallback(
        (key: PersonaKey) => startTransition(() => setSelected(key)),
        []
    );
    const stories = useMemo(
        () =>
            state.status === 'success'
                ? buildStories(state.wrapped, {
                      selected,
                      onSelect: selectPersona,
                      yearClassrooms,
                      claimedBadge,
                      onBadgeClaimed: setClaimedBadge
                  })
                : null,
        [claimedBadge, selectPersona, selected, state, yearClassrooms]
    );

    if (state.status === 'error') return <WrappedError />;
    // o loading não troca pela retrospectiva no meio do slide de entrada
    if (!stories || !waited)
        return (
            <WrappedLoading
                year={wrappedYear()}
                progress={state.status === 'loading' ? state.progress : null}
            />
        );
    return (
        <WrappedPlayer
            stories={stories}
            startDelay={readyOnOpen && transition ? WRAPPED_TRANSITION_MS : 0}
        />
    );
}
