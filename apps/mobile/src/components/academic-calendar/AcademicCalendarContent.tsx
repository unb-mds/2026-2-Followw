import type { ReactElement } from 'react';

import {
    canRetryCalendarError,
    useAcademicCalendar
} from '@followw/core/queries/academic-calendar.ts';
import { View } from 'react-native';

import { AcademicCalendarView } from '@/components/academic-calendar/AcademicCalendarView';
import { StaleDataNotice } from '@/components/ErrorState';
import { LoadingSkeleton } from '@/components/LoadingSkeleton';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';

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
                            <View className="flex-row items-center gap-4">
                                <Skeleton className="size-10" />
                                <View className="flex-1 gap-2">
                                    <Skeleton className="h-4 w-3/4" />
                                    <Skeleton className="h-3 w-1/2" />
                                </View>
                            </View>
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
        <View className="flex-row flex-wrap items-center justify-between gap-2">
            {typeof message === 'string' ? (
                <Text role="status" className="text-sm text-muted-foreground">
                    {message}
                </Text>
            ) : (
                message
            )}
            {onRetry && (
                <Button variant="link" size="sm" disabled={fetching} onPress={onRetry}>
                    <Text>Tentar novamente</Text>
                </Button>
            )}
        </View>
    );
}
