import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { AcademicCalendarContent } from '#/components/academic-calendar/AcademicCalendarContent';
import { ErrorState } from '#/components/ErrorState';
import { BackHeader } from '#/components/HeaderBar';
import { useBrasiliaClock } from '#/lib/clock';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/_app/calendario-academico')({
    loader: () => ({ now: nowInBrasilia() }),
    head: () => ({ meta: [{ title: 'Calendário | Followw' }] }),
    staticData: { header: AcademicCalendarHeader, hideNavigation: true },
    errorComponent: ErrorState,
    component: AcademicCalendarPage
});

function AcademicCalendarHeader() {
    return <BackHeader to="/" title="Calendário" />;
}

function AcademicCalendarPage() {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const { date: today } = useBrasiliaClock(Route.useLoaderData().now);
    return (
        <div className="mx-auto w-full max-w-3xl">
            <AcademicCalendarContent today={today} loggedIn={!!user} />
        </div>
    );
}
