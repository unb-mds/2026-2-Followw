import type { QueryClient } from '@tanstack/react-query';

import { hashKey, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';

import type { ClassroomPost } from './classrooms.ts';
import type { CalendarPost } from './posts.ts';

import { academicCalendar, listSemesters } from '../calendar.ts';
import {
    calendarSemestersForMonth,
    semesterCalendarEvents,
    semesterDates
} from '../lib/semester-dates.ts';
import { allClassroomsQueryOptions, classroomPostsQueryOptions, isEnrolled } from './classrooms.ts';
import { apiClient } from './client.ts';
import { ApiError } from './errors.ts';
import { calendarPostsQueryOptions, POSTS_FEED_POLL_INTERVAL } from './posts.ts';
import { refreshQuery } from './refresh.ts';

const SYNC_WAIT_LIMIT = 90_000;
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

export function canRetryCalendarError(error: unknown) {
    return !(error instanceof ApiError) || error.isServerError || error.isTooManyRequests;
}

/** Atualiza turmas e avaliações do calendário acadêmico. */
export async function refreshAcademicCalendar(queryClient: QueryClient) {
    await refreshQuery(queryClient, allClassroomsQueryOptions);
    await queryClient.refetchQueries({ queryKey: ['get', '/posts/calendar'], type: 'active' });
}

export function useCalendarFeed(classroomIds: readonly string[]) {
    const queryClient = useQueryClient();
    const [timedOutBatch, setTimedOutBatch] = useState<string | null>(null);
    const updatingBatch = useRef<string | null>(null);
    const retryingBatch = useRef<string | null>(null);
    const enabled = classroomIds.length > 0;
    const sortedIds = useMemo(() => classroomIds.toSorted(), [classroomIds]);
    const options = useMemo(() => calendarPostsQueryOptions(sortedIds), [sortedIds]);
    const batch = hashKey(options.queryKey);
    const timedOut = timedOutBatch === batch;
    const feed = useQuery({
        ...options,
        queryFn: async ({ signal }) => {
            const retry = retryingBatch.current === batch;
            if (retry) retryingBatch.current = null;
            const { data } = await apiClient.GET('/posts/calendar', {
                params: {
                    query: { classroom_id: sortedIds, ...(retry ? { retry: true } : {}) }
                },
                signal
            });
            if (!data) throw new Error('Resposta vazia ao consultar o calendário.');
            return data;
        },
        enabled,
        retry: false,
        retryOnMount: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        refetchInterval: (query) =>
            !timedOut && !query.state.error && query.state.data?.updating
                ? POSTS_FEED_POLL_INTERVAL
                : false
    });
    const updating = enabled ? feed.data?.updating : undefined;
    const failed = enabled && feed.isError;
    const waiting = updating === true && !failed && !timedOut;

    if (timedOut && updating !== true) setTimedOutBatch(null);

    useEffect(() => {
        if (!waiting) return undefined;
        const timeout = setTimeout(() => setTimedOutBatch(batch), SYNC_WAIT_LIMIT);
        return () => clearTimeout(timeout);
    }, [waiting, batch]);

    const refreshClassroomPosts = useEffectEvent(() => {
        for (const id of classroomIds) {
            void queryClient.invalidateQueries(
                { queryKey: classroomPostsQueryOptions(id).queryKey, exact: true },
                { cancelRefetch: false }
            );
        }
    });

    useEffect(() => {
        const completed = updatingBatch.current === batch && updating === false;
        updatingBatch.current = updating === true ? batch : null;
        if (completed) refreshClassroomPosts();
    }, [updating, batch]);

    const serverItems = enabled ? feed.data?.items : undefined;
    const items = useMemo(() => {
        if (!enabled) return undefined;
        if (serverItems && !updating) return serverItems;
        let merged: Record<string, CalendarPost[]> | undefined;
        for (const id of classroomIds) {
            if (serverItems?.[id]) continue;
            const posts = queryClient.getQueryData<ClassroomPost[]>(
                classroomPostsQueryOptions(id).queryKey
            );
            if (!posts?.length) continue;
            merged ??= { ...serverItems };
            merged[id] = posts;
        }
        return merged ?? serverItems;
    }, [enabled, serverItems, updating, classroomIds, queryClient]);

    return {
        items,
        loading:
            enabled &&
            (feed.isPending || waiting) &&
            !Object.values(items ?? {}).some((posts) => posts.length),
        failed,
        timedOut: updating === true && timedOut,
        error: feed.error,
        fetching: feed.isFetching,
        retry: () => {
            setTimedOutBatch(null);
            retryingBatch.current = batch;
            void feed.refetch();
        }
    };
}

export function useAcademicCalendar(today: string, loggedIn: boolean) {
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

    return {
        startMonth,
        endMonth,
        month: viewedMonth,
        setMonth,
        dates,
        classroomsQuery,
        feed,
        loading,
        classroomsFailed,
        hasFeedback
    };
}
