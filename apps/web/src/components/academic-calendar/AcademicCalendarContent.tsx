import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactElement } from 'react';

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
import { ApiError } from '@followw/core/queries/errors.ts';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { AcademicCalendarView } from '#/components/academic-calendar/AcademicCalendarView';
import { useCalendarFeed } from '#/components/academic-calendar/useCalendarFeed';
import { StaleDataNotice } from '#/components/ErrorState';
import { LoadingSkeleton } from '#/components/LoadingSkeleton';
import { Button } from '#/components/ui/button';
import { Skeleton } from '#/components/ui/skeleton';

const classroomQueryBehavior = {
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
} as const;

function canRetry(error: unknown) {
    return !(error instanceof ApiError) || error.isServerError || error.isTooManyRequests;
}

export function AcademicCalendarContent({ today, loggedIn }: { today: string; loggedIn: boolean }) {
    const semesters = useMemo(() => calendarSemesters(today), [today]);
    const officialEvents = useMemo(() => semesters.flatMap(({ events }) => events), [semesters]);
    const officialDates = useMemo(() => semesterDates(officialEvents), [officialEvents]);
    const currentMonth = today.slice(0, 7);
    const firstOfficialMonth = officialDates[0]?.date.slice(0, 7) ?? currentMonth;
    const startMonth = firstOfficialMonth < currentMonth ? firstOfficialMonth : currentMonth;
    const endMonth = officialDates.at(-1)?.date.slice(0, 7) ?? currentMonth;
    const [month, setMonth] = useState(currentMonth);
    const viewedMonth = month < startMonth ? startMonth : month > endMonth ? endMonth : month;

    const classroomsQuery = useQuery({
        ...allClassroomsQueryOptions,
        ...classroomQueryBehavior,
        enabled: loggedIn
    });
    const viewedSemesters = new Set(calendarSemestersForMonth(viewedMonth, semesters));
    const classrooms =
        (loggedIn ? classroomsQuery.data : undefined)?.filter(
            (classroom) =>
                isEnrolled(classroom) &&
                (viewedSemesters.has(classroom.semester) ||
                    (viewedSemesters.size === 0 &&
                        viewedMonth === currentMonth &&
                        classroom.current))
        ) ?? [];
    const currentClassroomIds = classrooms.filter(({ current }) => current).map(({ id }) => id);
    const feed = useCalendarFeed(currentClassroomIds);
    const activities = useQueries({
        queries: classrooms.map(({ id }) => ({
            ...classroomPostsQueryOptions(id),
            ...classroomQueryBehavior
        }))
    });
    const dates = semesterDates(
        officialEvents,
        classrooms.map((classroom, index) => ({ classroom, posts: activities[index].data ?? [] }))
    );
    const loading =
        loggedIn && (classroomsQuery.isPending || activities.some((query) => query.isPending));
    const hasFeedback =
        loading ||
        (loggedIn && classroomsQuery.isError) ||
        activities.some((query) => query.isError) ||
        feed.failed ||
        feed.timedOut;

    return (
        <AcademicCalendarView
            today={today}
            startMonth={startMonth}
            endMonth={endMonth}
            month={viewedMonth}
            dates={dates}
            onMonthChange={setMonth}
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
                    {loggedIn && (
                        <CalendarQueryNotice
                            queries={[classroomsQuery]}
                            subject="as turmas"
                            loadError="Não foi possível carregar as turmas."
                        />
                    )}
                    <CalendarQueryNotice
                        queries={activities}
                        subject="as avaliações"
                        loadError="Não foi possível carregar todas as avaliações."
                    />
                    {(feed.failed || feed.timedOut) && (
                        <CalendarNotice
                            message={
                                feed.timedOut
                                    ? 'A sincronização das avaliações demorou mais que o esperado.'
                                    : 'Não foi possível verificar se há novas avaliações.'
                            }
                            onRetry={feed.timedOut || canRetry(feed.error) ? feed.retry : undefined}
                            fetching={feed.fetching}
                        />
                    )}
                </>
            )}
        </AcademicCalendarView>
    );
}

type CalendarQuery = Pick<
    UseQueryResult<unknown, unknown>,
    'isError' | 'isLoadingError' | 'isFetching' | 'error' | 'refetch'
>;

function CalendarQueryNotice({
    queries,
    subject,
    loadError
}: {
    queries: readonly CalendarQuery[];
    subject: string;
    loadError: string;
}) {
    const failures = queries.filter((query) => query.isError);
    if (failures.length === 0) return null;
    const retryable = failures.filter((query) => canRetry(query.error));
    return (
        <CalendarNotice
            message={
                failures.some((query) => query.isLoadingError) ? (
                    loadError
                ) : (
                    <StaleDataNotice subject={subject} />
                )
            }
            onRetry={
                retryable.length === 0
                    ? undefined
                    : () => {
                          for (const query of retryable)
                              void query.refetch({ cancelRefetch: false });
                      }
            }
            fetching={retryable.some((query) => query.isFetching)}
        />
    );
}

function CalendarNotice({
    message,
    onRetry,
    fetching
}: {
    message: string | ReactElement;
    onRetry?: () => void;
    fetching: boolean;
}) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            {typeof message === 'string' ? (
                <output className="text-muted-foreground">{message}</output>
            ) : (
                message
            )}
            {onRetry && (
                <Button
                    type="button"
                    variant="link"
                    size="sm"
                    disabled={fetching}
                    onClick={onRetry}
                >
                    Tentar novamente
                </Button>
            )}
        </div>
    );
}
