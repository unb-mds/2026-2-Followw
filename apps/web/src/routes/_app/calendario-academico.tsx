import { getCurrentSemester } from '@followw/core/calendar.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';

import { AcademicCalendarContent } from '#/components/academic-calendar/AcademicCalendarContent';
import { ErrorState } from '#/components/ErrorState';
import { BackHeader } from '#/components/HeaderBar';
import { Card } from '#/components/ui/card';
import { useBrasiliaClock } from '#/lib/clock';
import { meQueryOptions } from '#/queries/me';

export const Route = createFileRoute('/_app/calendario-academico')({
    loader: () => ({ now: nowInBrasilia() }),
    head: () => ({ meta: [{ title: 'Calendário acadêmico | Followw' }] }),
    staticData: { header: AcademicCalendarHeader, hideNavigation: true },
    errorComponent: ErrorState,
    component: AcademicCalendarPage
});

function AcademicCalendarHeader() {
    return <BackHeader to="/" title="Calendário acadêmico" />;
}

function AcademicCalendarPage() {
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const { date: today } = useBrasiliaClock(Route.useLoaderData().now);
    const semester = getCurrentSemester(new Date(`${today}T12:00:00Z`));
    return (
        <div className="mx-auto w-full max-w-3xl">
            {semester ? (
                <AcademicCalendarContent today={today} semester={semester} loggedIn={!!user} />
            ) : (
                <Card className="p-5 text-sm text-muted-foreground">
                    O calendário acadêmico ainda não está disponível para este período.
                </Card>
            )}
        </div>
    );
}
