import type { ReactElement } from 'react';

import { academicCalendar, listSemesters } from '@followw/core/calendar.ts';
import {
    calendarSemestersForMonth,
    semesterCalendarEvents,
    semesterDates
} from '@followw/core/lib/semester-dates.ts';
import { allClassroomsQueryOptions, isEnrolled } from '@followw/core/queries/classrooms.ts';
import { ApiError } from '@followw/core/queries/errors.ts';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { AcademicCalendarView } from '#/components/academic-calendar/AcademicCalendarView';
import { useCalendarFeed } from '#/components/academic-calendar/useCalendarFeed';
import { StaleDataNotice } from '#/components/ErrorState';
import { LoadingSkeleton } from '#/components/LoadingSkeleton';
import { Button } from '#/components/ui/button';
import { Skeleton } from '#/components/ui/skeleton';

const CALENDAR_START_MONTH = '2026-01';
const CALENDAR_START_DATE = `${CALENDAR_START_MONTH}-01`;
const SEMESTER_EVENTS = listSemesters().flatMap(semesterCalendarEvents);
const CALENDAR_END_MONTH = SEMESTER_EVENTS.reduce(
    (latest, { end_date }) => (end_date > latest ? end_date : latest),
    ''
).slice(0, 7);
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
    const currentMonth = today.slice(0, 7);
    const startMonth = CALENDAR_START_MONTH;
    const endMonth = CALENDAR_END_MONTH || currentMonth;
    const [month, setMonth] = useState(currentMonth);
    const viewedMonth = month < startMonth ? startMonth : month > endMonth ? endMonth : month;

    const classroomsQuery = useQuery({
        ...allClassroomsQueryOptions,
        ...classroomQueryBehavior,
        enabled: loggedIn
    });
    const classrooms = useMemo(() => {
        if (!loggedIn || !classroomsQuery.data) return [];
        const viewedSemesters = new Set(calendarSemestersForMonth(viewedMonth));
        return classroomsQuery.data.filter(
            (classroom) =>
                isEnrolled(classroom) &&
                (viewedSemesters.has(classroom.semester) ||
                    (viewedSemesters.size === 0 &&
                        viewedMonth === currentMonth &&
                        classroom.current))
        );
    }, [loggedIn, classroomsQuery.data, viewedMonth, currentMonth]);
    const classroomIds = useMemo(() => classrooms.map(({ id }) => id), [classrooms]);
    const feed = useCalendarFeed(classroomIds);
    const dates = useMemo(
        () =>
            semesterDates(
                [...SEMESTER_EVENTS, ...academicCalendar.holidays],
                classrooms.map((classroom) => ({
                    classroom,
                    posts: feed.items?.[classroom.id] ?? []
                }))
            ).filter(({ date }) => date >= CALENDAR_START_DATE),
        [classrooms, feed.items]
    );
    const loading = loggedIn && (classroomsQuery.isPending || feed.loading);
    const classroomsFailed = loggedIn && classroomsQuery.isError;
    const hasFeedback = loading || classroomsFailed || feed.failed || feed.timedOut;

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
                    {classroomsFailed && (
                        <CalendarNotice
                            message={
                                classroomsQuery.isLoadingError ? (
                                    'Não foi possível carregar as turmas.'
                                ) : (
                                    <StaleDataNotice subject="as turmas" />
                                )
                            }
                            onRetry={
                                canRetry(classroomsQuery.error)
                                    ? () => void classroomsQuery.refetch({ cancelRefetch: false })
                                    : undefined
                            }
                            fetching={classroomsQuery.isFetching}
                        />
                    )}
                    {(feed.failed || feed.timedOut) && (
                        <CalendarNotice
                            message={
                                feed.timedOut ? (
                                    'A sincronização das avaliações demorou mais que o esperado.'
                                ) : feed.items ? (
                                    <StaleDataNotice subject="as avaliações" />
                                ) : (
                                    'Não foi possível carregar todas as avaliações.'
                                )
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
