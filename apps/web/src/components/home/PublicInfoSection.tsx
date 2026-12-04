import type { Day } from '@followw/core/lib/schedule.ts';
import type { Campus, DailyMenu } from '@followw/core/queries/restaurant.ts';

import { formatMenuDay, previewMenuMeals } from '@followw/core/lib/restaurant.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { CAMPUS_LABELS } from '@followw/core/queries/restaurant.ts';
import { Link } from '@tanstack/react-router';
import { Coffee, Soup, UtensilsCrossed } from 'lucide-react';

import { LinesSkeleton, LoadingSkeleton } from '#/components/LoadingSkeleton';
import { SectionHeader } from '#/components/SectionHeader';
import { Card } from '#/components/ui/card';
import { cn } from '#/lib/shadcn';

const MEAL_ICONS = { breakfast: Coffee, lunch: UtensilsCrossed, dinner: Soup };

interface PublicInfoSectionProps {
    campus: Campus;
    menus?: DailyMenu[];
    isLoading?: boolean;
    // rótulo do dia exibido: "Hoje", "Quarta-feira"...
    day: string;
    date?: string;
    now?: Day & { time: string };
}

export const PublicInfoSection: React.FC<PublicInfoSectionProps> = ({
    campus,
    menus,
    isLoading,
    day,
    date,
    now = nowInBrasilia()
}) => {
    const selectedDate = date ?? now.date;
    const isToday = selectedDate === now.date;
    const meals = previewMenuMeals(menus ?? [], selectedDate, now);
    const published = meals.filter((meal) => meal.dish);
    const next = meals[0];
    const NextMealIcon = MEAL_ICONS[next.key];

    return (
        <section aria-label="RU">
            <SectionHeader title="RU" actionLabel="Ver Cardápio" actionTo="/ru" />
            <Card
                size="sm"
                className={cn(
                    'ui-ru-preview relative gap-3 p-4 lg:p-6',
                    isToday && 'min-h-24 justify-center gap-2'
                )}
            >
                <Link
                    to="/ru"
                    search={isToday ? { date: next.date, meal: next.key } : { date: selectedDate }}
                    aria-label="Ver cardápio do RU"
                    data-overlay
                    className="absolute inset-0 rounded-2xl transition-colors outline-none hover:bg-primary/5"
                />
                <div className="pointer-events-none relative flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    {isToday ? (
                        <h3 className="flex items-center gap-2 font-medium text-muted-foreground">
                            <NextMealIcon className="size-3.5 shrink-0" aria-hidden="true" />
                            {next.date === now.date
                                ? next.label
                                : `${next.label} · ${formatMenuDay(next.date, now.date)}`}
                        </h3>
                    ) : (
                        <span className="font-semibold text-primary">
                            Pratos principais · {day}
                        </span>
                    )}
                    <span className="ml-auto truncate font-medium text-muted-foreground">
                        Campus {CAMPUS_LABELS[campus]}
                    </span>
                </div>
                {isLoading && published.length === 0 ? (
                    <LoadingSkeleton label="Carregando cardápio..." className="pointer-events-none">
                        <LinesSkeleton
                            lines={isToday ? ['h-8 w-3/4'] : ['w-full', 'w-full', 'w-full']}
                        />
                    </LoadingSkeleton>
                ) : isToday ? (
                    <NextMeal meal={next} />
                ) : published.length > 0 ? (
                    <dl className="pointer-events-none relative flex flex-col gap-1.5">
                        {published.map((meal) => {
                            const Icon = MEAL_ICONS[meal.key];
                            return (
                                <div key={meal.key} className="flex items-center gap-2">
                                    <Icon
                                        className="size-3.5 shrink-0 text-muted-foreground"
                                        aria-hidden="true"
                                    />
                                    <dt className="w-24 shrink-0 text-xs text-muted-foreground">
                                        {meal.label}
                                    </dt>
                                    <dd className="min-w-0 truncate text-sm font-semibold">
                                        {meal.dish}
                                    </dd>
                                </div>
                            );
                        })}
                    </dl>
                ) : (
                    <p className="pointer-events-none relative text-xs text-muted-foreground">
                        Cardápio de {day.toLowerCase()} não publicado.
                    </p>
                )}
            </Card>
        </section>
    );
};

function NextMeal({ meal }: { meal: ReturnType<typeof previewMenuMeals>[number] }) {
    return (
        <div className="pointer-events-none relative">
            {meal.dish ? (
                <p className="text-meal-preview font-medium wrap-break-word">{meal.dish}</p>
            ) : (
                <p className="text-xs text-muted-foreground">
                    Cardápio do {meal.label.toLowerCase()} não publicado.
                </p>
            )}
        </div>
    );
}
