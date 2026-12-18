import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';

import { type PersonaKey, useWrapped, wrappedYear } from '@followw/core/lib/wrapped.ts';
import { allClassroomsQueryOptions, countsInSemester } from '@followw/core/queries/classrooms.ts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { startTransition, useCallback, useEffect, useMemo, useState } from 'react';

import type { UserProfile } from '#/queries/me';

import { LoginRedirect } from '#/components/auth/LoginRedirect';
import { ErrorState } from '#/components/ErrorState';
import { WRAPPED_TRANSITION_MS, useCardTransition } from '#/components/wrapped/card-transition';
import { buildStories } from '#/components/wrapped/stories';
import { WrappedError, WrappedLoading } from '#/components/wrapped/WrappedLoading';
import { WrappedPlayer } from '#/components/wrapped/WrappedPlayer';
import { requireUser } from '#/lib/require-user';
import { wrappedPageHead } from '#/lib/wrapped-share';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/wrapped')({
    loader: ({ context: { queryClient }, location }) => requireUser(queryClient, location.href),
    head: wrappedPageHead,
    errorComponent: ErrorState,
    component: WrappedPage
});

function WrappedPage() {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    if (!user) return <LoginRedirect />;
    return <WrappedContent user={user} />;
}

function WrappedContent({ user }: { user: UserProfile }) {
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
    const year = wrappedYear();
    const yearClassrooms = useMemo(() => {
        const semesters = new Set([`${year}.1`, `${year}.2`]);
        return allClassrooms?.filter(
            (classroom) => semesters.has(classroom.semester) && countsInSemester(classroom)
        );
    }, [allClassrooms, year]);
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
                year={year}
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
