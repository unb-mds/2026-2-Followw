import type { SemesterCalendar } from '@followw/core/calendar.ts';

import { listSemesters } from '@followw/core/calendar.ts';
import { semesterDates } from '@followw/core/lib/semester-dates.ts';
import {
    classroomPostsQueryOptions,
    isEnrolled,
    semesterClassroomsQueryOptions
} from '@followw/core/queries/classrooms.ts';
import { useQueries, useQuery } from '@tanstack/react-query';

import { AcademicCalendarView } from '#/components/academic-calendar/AcademicCalendarView';
import { StaleDataNotice } from '#/components/ErrorState';
import { LoadingSkeleton } from '#/components/LoadingSkeleton';
import { Button } from '#/components/ui/button';
import { Skeleton } from '#/components/ui/skeleton';

const officialEvents = listSemesters().flatMap(({ events }) => events);

export function AcademicCalendarContent({
    today,
    semester,
    loggedIn
}: {
    today: string;
    semester: SemesterCalendar;
    loggedIn: boolean;
}) {
    const classroomsQuery = useQuery({
        ...semesterClassroomsQueryOptions(semester.semester),
        enabled: loggedIn
    });
    const classrooms = (loggedIn ? classroomsQuery.data : undefined)?.filter(isEnrolled) ?? [];
    const activities = useQueries({
        queries: classrooms.map(({ id }) => classroomPostsQueryOptions(id))
    });
    const dates = semesterDates(
        officialEvents,
        classrooms.map((classroom, index) => ({ classroom, posts: activities[index].data ?? [] }))
    );
    const loading =
        loggedIn && (classroomsQuery.isPending || activities.some((query) => query.isPending));

    const failedActivities = activities.filter((query) => query.isError);
    const hasFeedback =
        loading || (loggedIn && classroomsQuery.isError) || failedActivities.length > 0;

    return (
        <AcademicCalendarView today={today} startDate={dates[0]?.date ?? today} dates={dates}>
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
                    {failedActivities.length > 0 &&
                        (failedActivities.some((query) => query.isLoadingError) ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                <p className="text-muted-foreground">
                                    Não foi possível carregar todas as avaliações.
                                </p>
                                <Button
                                    variant="link"
                                    size="sm"
                                    onClick={() =>
                                        void Promise.all(
                                            failedActivities.map((query) => query.refetch())
                                        )
                                    }
                                >
                                    Tentar novamente
                                </Button>
                            </div>
                        ) : (
                            <StaleDataNotice subject="as avaliações" />
                        ))}
                </>
            )}
        </AcademicCalendarView>
    );
}
