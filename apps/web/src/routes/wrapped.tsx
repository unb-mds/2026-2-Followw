import type { OwnedBadge } from '@followw/core/queries/followw-profile.ts';

import { type PersonaKey, useWrapped, wrappedYear } from '@followw/core/lib/wrapped.ts';
import { allClassroomsQueryOptions, countsInSemester } from '@followw/core/queries/classrooms.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import { startTransition, useCallback, useMemo, useState } from 'react';

import type { UserProfile } from '#/queries/me';

import { ErrorState } from '#/components/ErrorState';
import { buildStories } from '#/components/wrapped/stories';
import { WrappedExperience } from '#/components/wrapped/WrappedExperience';
import { WrappedError } from '#/components/wrapped/WrappedLoading';
import { wrappedPageHead } from '#/lib/wrapped-share';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/wrapped')({
    // sem redirect aqui: o robô de prévia não tem sessão e precisa deste head
    loader: async ({ context: { queryClient } }) => {
        await loadQuery(queryClient, meQueryOptions);
    },
    head: wrappedPageHead,
    errorComponent: ErrorState,
    component: WrappedPage
});

function WrappedPage() {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    if (!user) return <Navigate to="/" replace />;
    return <WrappedContent user={user} />;
}

function WrappedContent({ user }: { user: UserProfile }) {
    const state = useWrapped(user);
    const { data: allClassrooms } = useQuery(allClassroomsQueryOptions);
    const [selected, setSelected] = useState<PersonaKey>();
    const [claimedBadge, setClaimedBadge] = useState<OwnedBadge>();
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
    const wrapped = state.status === 'success' ? state.wrapped : null;
    const stories = useMemo(
        () =>
            wrapped
                ? buildStories(wrapped, {
                      selected,
                      onSelect: selectPersona,
                      yearClassrooms,
                      claimedBadge,
                      onBadgeClaimed: setClaimedBadge
                  })
                : null,
        [claimedBadge, selectPersona, selected, wrapped, yearClassrooms]
    );

    if (state.status === 'error') return <WrappedError processing={state.processing} />;
    return (
        <WrappedExperience
            year={year}
            progress={state.status === 'loading' ? state.progress : null}
            stories={stories}
        />
    );
}
