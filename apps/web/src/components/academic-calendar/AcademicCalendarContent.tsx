import {
    calendarSemesters,
    calendarSemestersForMonth,
    semesterDates
} from '@followw/core/lib/semester-dates.ts';
import {
    allClassroomsQueryOptions,
    classroomPostsQueryOptions,
    isEnrolled
} from '@followw/core/queries/classrooms.ts';
import { latestPostsQueryOptions } from '@followw/core/queries/posts.ts';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { AcademicCalendarView } from '#/components/academic-calendar/AcademicCalendarView';
import { StaleDataNotice } from '#/components/ErrorState';
import { LoadingSkeleton } from '#/components/LoadingSkeleton';
import { Button } from '#/components/ui/button';
import { Skeleton } from '#/components/ui/skeleton';

export function AcademicCalendarContent({ today, loggedIn }: { today: string; loggedIn: boolean }) {
    const semesters = useMemo(() => calendarSemesters(today), [today]);
    const officialEvents = useMemo(() => semesters.flatMap(({ events }) => events), [semesters]);
    const lastOfficialDate = useMemo(
        () => semesterDates(officialEvents).at(-1)?.date,
        [officialEvents]
    );
    const initialMonth = (
        lastOfficialDate && today > lastOfficialDate ? lastOfficialDate : today
    ).slice(0, 7);
    const [viewedMonth, setViewedMonth] = useState(initialMonth);
    const queryClient = useQueryClient();
    const classroomsQuery = useQuery({
        ...allClassroomsQueryOptions,
        enabled: loggedIn
    });
    const todaySemesters = calendarSemestersForMonth(today.slice(0, 7), semesters);
    const viewedSemesters = calendarSemestersForMonth(viewedMonth, semesters);
    const visibleSemesters = new Set([...todaySemesters, ...viewedSemesters]);
    const includeCurrent = todaySemesters.length === 0 || viewedSemesters.length === 0;
    const classrooms =
        (loggedIn ? classroomsQuery.data : undefined)?.filter(
            (classroom) =>
                isEnrolled(classroom) &&
                (visibleSemesters.has(classroom.semester) || (includeCurrent && classroom.current))
        ) ?? [];
    const currentIdsKey = classrooms
        .filter(({ current }) => current)
        .map(({ id }) => id)
        .join(',');
    const feed = useQuery({
        ...latestPostsQueryOptions,
        enabled: loggedIn && currentIdsKey.length > 0
    });
    const updating = feed.data?.updating ?? false;

    useEffect(() => {
        if (!updating || !currentIdsKey) return undefined;
        return () => {
            for (const id of currentIdsKey.split(',')) {
                void queryClient.invalidateQueries({
                    queryKey: classroomPostsQueryOptions(id).queryKey
                });
            }
        };
    }, [currentIdsKey, queryClient, updating]);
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
        <AcademicCalendarView
            today={today}
            startDate={dates[0]?.date ?? today}
            dates={dates}
            onMonthChange={setViewedMonth}
        >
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
