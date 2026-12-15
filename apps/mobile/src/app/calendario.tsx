import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { refreshAcademicCalendar } from '@followw/core/queries/academic-calendar.ts';
import { meQueryOptions } from '@followw/core/queries/me.ts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { AcademicCalendarContent } from '@/components/academic-calendar/AcademicCalendarContent';
import { BackHeader } from '@/components/HeaderBar';
import { Screen } from '@/components/Screen';

export { ErrorState as ErrorBoundary } from '@/components/ErrorState';

export default function AcademicCalendarScreen() {
    const { data: user } = useQuery(meQueryOptions);
    const [today, setToday] = useState(() => nowInBrasilia().date);

    useEffect(() => {
        const update = () => setToday(nowInBrasilia().date);
        const timer = setInterval(update, 30_000);
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') update();
        });
        return () => {
            clearInterval(timer);
            subscription.remove();
        };
    }, []);

    return (
        <Screen
            fullscreen
            header={<BackHeader to="/" title="Calendário" />}
            onRefreshData={user ? (queryClient) => refreshAcademicCalendar(queryClient) : undefined}
        >
            <AcademicCalendarContent today={today} loggedIn={Boolean(user)} />
        </Screen>
    );
}
