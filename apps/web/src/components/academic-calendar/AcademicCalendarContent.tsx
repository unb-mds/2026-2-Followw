import type { SemesterCalendar } from '@followw/core/calendar.ts';

import { semesterDates } from '@followw/core/lib/semester-dates.ts';
import { isEnrolled, semesterClassroomsQueryOptions } from '@followw/core/queries/classrooms.ts';
import { latestPostsQueryOptions } from '@followw/core/queries/posts.ts';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { AcademicCalendarView } from '#/components/academic-calendar/AcademicCalendarView';
import { StaleDataNotice } from '#/components/ErrorState';
import { LoadingSkeleton } from '#/components/LoadingSkeleton';
import { Button } from '#/components/ui/button';
import { Skeleton } from '#/components/ui/skeleton';

export function AcademicCalendarContent({
    today,
    semester,
    loggedIn
}: {
    today: string;
    semester: SemesterCalendar;
    loggedIn: boolean;
}) {
    const startDate = semester.events.reduce(
        (start, event) => (event.start_date < start ? event.start_date : start),
        semester.period.start
    );
    const classroomsQuery = useQuery({
        ...semesterClassroomsQueryOptions(semester.semester),
        enabled: loggedIn
    });
    const classrooms = loggedIn ? classroomsQuery.data : undefined;
    const hasClassrooms = classrooms?.some(isEnrolled) ?? false;
    const activities = useQuery({ ...latestPostsQueryOptions, enabled: hasClassrooms });
    const posts = hasClassrooms ? activities.data?.items : undefined;
    const dates = useMemo(
        () => semesterDates(semester.events, classrooms, posts),
        [classrooms, posts, semester.events]
    );
    const loading =
        loggedIn && (classroomsQuery.isPending || (hasClassrooms && activities.isPending));

    const hasFeedback =
        loading || (loggedIn && classroomsQuery.isError) || (hasClassrooms && activities.isError);

    return (
        <AcademicCalendarView today={today} startDate={startDate} dates={dates}>
            {hasFeedback && (
                <>
                    {loading && (
                        <LoadingSkeleton label="Carregando as avaliações das turmas">
                            <div className="flex items-center gap-4">
                                <Skeleton className="size-10" />
                                <div className="flex flex-1 flex-col gap-2">
                                    <Skeleton className="h-4 w-3/4" />
                                    <Skeleton className="h-3 w-1/2" />
                                </div>
                            </div>
                        </LoadingSkeleton>
                    )}
                    {loggedIn &&
                        (classroomsQuery.isLoadingError ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                <p className="text-muted-foreground">
                                    Não foi possível carregar as turmas.
                                </p>
                                <Button
                                    variant="link"
                                    size="sm"
                                    onClick={() => void classroomsQuery.refetch()}
                                >
                                    Tentar novamente
                                </Button>
                            </div>
                        ) : classroomsQuery.isError ? (
                            <StaleDataNotice subject="as turmas" />
                        ) : null)}
                    {hasClassrooms &&
                        (activities.isLoadingError ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                <p className="text-muted-foreground">
                                    Não foi possível carregar as avaliações.
                                </p>
                                <Button
                                    variant="link"
                                    size="sm"
                                    onClick={() => void activities.refetch()}
                                >
                                    Tentar novamente
                                </Button>
                            </div>
                        ) : activities.isError ? (
                            <StaleDataNotice subject="as avaliações" />
                        ) : null)}
                </>
            )}
        </AcademicCalendarView>
    );
}
