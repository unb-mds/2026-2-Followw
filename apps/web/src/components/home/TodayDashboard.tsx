import type { Day } from '@followw/core/lib/schedule.ts';
import type { ReactNode } from 'react';

import { isOutsideClassPeriod } from '@followw/core/calendar.ts';
import { lessonsOn } from '@followw/core/lib/schedule.ts';
import { weekLessonsQueryOptions } from '@followw/core/queries/lessons.ts';
import { campusOf, useMenuPreview } from '@followw/core/queries/restaurant.ts';
import { useQuery } from '@tanstack/react-query';

import type { UserProfile } from '#/queries/me';

import { PublicInfoSection } from '#/components/home/PublicInfoSection';
import { SemesterSection } from '#/components/home/SemesterSection';
import { TodayClassesSection } from '#/components/home/TodayClassesSection';
import { WrappedCard } from '#/components/home/WrappedCard';
import { cn } from '#/lib/shadcn';

interface TodayDashboardProps {
    user: UserProfile | null;
    day: Day;
    now: Day & { time: string };
    label: string;
    dayPicker?: ReactNode;
}

export function TodayDashboard({ user, day, now, label, dayPicker }: TodayDashboardProps) {
    const lessons = useQuery({ ...weekLessonsQueryOptions, enabled: Boolean(user) });
    const campus = campusOf(user?.unit?.code);
    const preview = useMenuPreview({ campus, date: day.date, now });
    const selected = lessons.data?.find((item) => item.date === day.date);
    const time = day.date === now.date ? now.time : undefined;
    const classes = lessonsOn(selected?.lessons ?? [], day.weekday, time);
    const showClasses = classes.length > 0 || !isOutsideClassPeriod(day.date);
    const hasLeftColumn = showClasses || !user;

    return (
        <div
            className={cn(
                'flex flex-col gap-6',
                hasLeftColumn
                    ? 'home-columns lg:grid lg:items-start lg:gap-x-8 lg:gap-y-0'
                    : 'mx-auto w-full max-w-2xl'
            )}
        >
            <div
                className={cn(
                    'min-w-0 empty:hidden',
                    !hasLeftColumn && '-mb-4',
                    hasLeftColumn &&
                        user &&
                        'lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:grid lg:grid-rows-subgrid lg:self-stretch'
                )}
            >
                {dayPicker}
                {!user && <WrappedCard loggedIn={false} />}
                {user && showClasses && (
                    <TodayClassesSection
                        className="lg:row-start-2"
                        noClassReason={selected?.no_class_reason ?? undefined}
                        isLoadingError={lessons.isLoadingError}
                        onRetry={() => void lessons.refetch()}
                        classes={classes}
                        date={day.date}
                        now={now}
                    />
                )}
            </div>
            <div
                className={cn(
                    'flex min-w-0 flex-col gap-6',
                    hasLeftColumn && 'lg:col-start-2',
                    hasLeftColumn && user && 'lg:row-start-2'
                )}
            >
                <PublicInfoSection
                    campus={campus}
                    menus={preview.menus}
                    isLoading={preview.isLoading}
                    day={label}
                    date={day.date}
                    now={now}
                />
                <SemesterSection today={now.date} loggedIn={Boolean(user)} />
            </div>
        </div>
    );
}
