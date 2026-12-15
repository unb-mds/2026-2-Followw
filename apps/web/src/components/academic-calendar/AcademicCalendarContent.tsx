import type { ReactElement } from 'react';

import {
    canRetryCalendarError,
    useAcademicCalendar
} from '@followw/core/queries/academic-calendar.ts';

import { AcademicCalendarView } from '#/components/academic-calendar/AcademicCalendarView';
import { StaleDataNotice } from '#/components/ErrorState';
import { LoadingSkeleton } from '#/components/LoadingSkeleton';
import { Button } from '#/components/ui/button';
import { Skeleton } from '#/components/ui/skeleton';

export function AcademicCalendarContent({ today, loggedIn }: { today: string; loggedIn: boolean }) {
    const {
        startMonth,
        endMonth,
        month,
        setMonth,
        dates,
        classroomsQuery,
        feed,
        loading,
        classroomsFailed,
        hasFeedback
    } = useAcademicCalendar(today, loggedIn);

    return (
        <AcademicCalendarView
            today={today}
            startMonth={startMonth}
            endMonth={endMonth}
            month={month}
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
                                canRetryCalendarError(classroomsQuery.error)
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
                            onRetry={
                                feed.timedOut || canRetryCalendarError(feed.error)
                                    ? feed.retry
                                    : undefined
                            }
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
