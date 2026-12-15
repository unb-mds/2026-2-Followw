import { useFailureMessage } from '@followw/core/lib/online.ts';
import {
    currentOrNextMeal,
    formatMenuDay,
    lastMenuDay,
    MEAL_TIMES,
    restaurantSharePath,
    type RestaurantSelection
} from '@followw/core/lib/restaurant.ts';
import { addDays, nowInBrasilia, weekDays } from '@followw/core/lib/schedule.ts';
import { meQueryOptions } from '@followw/core/queries/me.ts';
import { refreshQuery } from '@followw/core/queries/refresh.ts';
import {
    credentialsQueryOptions,
    hasValidCard,
    statementQueryOptions
} from '@followw/core/queries/restaurant-account.ts';
import {
    CAMPUS_LABELS,
    CAMPUS_OPTIONS,
    campusOf,
    weeklyMenuQueryOptions
} from '@followw/core/queries/restaurant.ts';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, Coffee, Soup, UtensilsCrossed } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { BackToTodayBar } from '@/components/BackToTodayBar';
import { HeaderBar, HeaderToggle } from '@/components/HeaderBar';
import { LinesSkeleton, LoadingSkeleton, repeat } from '@/components/LoadingSkeleton';
import { MealDetails } from '@/components/ru/MealDetails';
import { MenuEmptyState } from '@/components/ru/MenuEmptyState';
import { RestaurantAccount } from '@/components/ru/RestaurantAccount';
import { Screen } from '@/components/Screen';
import { ShareButton } from '@/components/ShareButton';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Text } from '@/components/ui/text';
import { WeekDayPicker } from '@/components/WeekDayPicker';
import { SlideSwitch, useSlideDirection } from '@/lib/motion';
import { share } from '@/lib/share';
import { cn } from '@/lib/utils';
import { shareMenuImage } from '@/queries/restaurant-share';

export { ErrorState as ErrorBoundary } from '@/components/ErrorState';

const MEAL_ICONS = { breakfast: Coffee, lunch: UtensilsCrossed, dinner: Soup };
const MEALS = MEAL_TIMES.map(({ key, label, start, end }) => ({
    key,
    label,
    start,
    end,
    icon: MEAL_ICONS[key]
}));

export default function RUPage() {
    const router = useRouter();
    const params = useLocalSearchParams<{
        carteirinha?: string;
        date?: string;
        meal?: string;
        campus?: string;
    }>();
    const { carteirinha } = params;
    const { data: user, isPending: userPending } = useQuery(meQueryOptions);
    const now = nowInBrasilia();
    const today = now.date;
    const opening = currentOrNextMeal(now);
    const [chosen, setChosen] = useState<Partial<RestaurantSelection>>({});
    const [filtersOpen, setFiltersOpen] = useState(false);
    const defaults: RestaurantSelection = {
        date: opening.date,
        meal: opening.meal.key,
        campus: campusOf(user?.unit?.code)
    };
    const selection: RestaurantSelection = {
        date: chosen.date ?? defaults.date,
        meal: chosen.meal ?? defaults.meal,
        campus: chosen.campus ?? defaults.campus
    };
    const select = (change: Partial<RestaurantSelection>) => setChosen({ ...chosen, ...change });
    const { date: selectedDate, meal: selectedMeal, campus } = selection;

    // dia, refeição e campus vindos de um link: aplica uma vez e limpa da rota
    const link =
        params.date || params.meal || params.campus
            ? `${params.date}|${params.meal}|${params.campus}`
            : null;
    const [appliedLink, setAppliedLink] = useState<string | null>(null);
    if (link !== appliedLink) {
        setAppliedLink(link);
        if (link)
            setChosen((previous) => ({
                ...previous,
                date: isMenuDate(params.date, today)
                    ? params.date
                    : (previous.date ?? defaults.date),
                meal: MEAL_TIMES.find(({ key }) => key === params.meal)?.key ?? previous.meal,
                campus: CAMPUS_OPTIONS.find((option) => option === params.campus) ?? previous.campus
            }));
    }
    useEffect(() => {
        if (link) router.setParams({ date: undefined, meal: undefined, campus: undefined });
    }, [link, router]);

    // pedido da barra inferior para abrir a carteirinha; limpa para não reabrir
    const cardRequested = carteirinha === '1';
    useEffect(() => {
        if (cardRequested && !userPending) router.setParams({ carteirinha: undefined });
    }, [cardRequested, userPending, router]);

    const menuOptions = weeklyMenuQueryOptions({ date: selectedDate, campus });
    const { data: weekMenus, isPending, isLoadingError, refetch } = useQuery(menuOptions);
    const failureMessage = useFailureMessage('O site do RU não respondeu.');
    const menu = weekMenus?.find((item) => item.date === selectedDate);
    const meal = MEALS.find((item) => item.key === selectedMeal) ?? MEALS[1];
    const menuDirection = useSlideDirection(
        `${selectedDate}-${MEALS.findIndex((item) => item.key === selectedMeal)}`
    );
    const sections = menu?.[selectedMeal] ?? [];
    // Só esta semana e a próxima; trocar de semana mantém o dia da semana.
    const days = weekDays(selectedDate, 7);
    const firstDay = weekDays(today, 7)[0].date;
    const isNextWeek = days[0].date > firstDay;
    const shiftWeek = (weeks: number) => () => select({ date: addDays(selectedDate, 7 * weeks) });
    const shiftDay = (offset: number) => () => select({ date: addDays(selectedDate, offset) });

    const shareMenu = async () => {
        try {
            await shareMenuImage(selection);
        } catch {
            await share('Cardápio do RU', restaurantSharePath(selection));
        }
    };

    return (
        <View className="flex-1">
            <Screen
                header={
                    <HeaderBar
                        actions={
                            <ShareButton
                                title="Cardápio do RU"
                                path={restaurantSharePath(selection)}
                                onShare={shareMenu}
                            />
                        }
                    >
                        <HeaderToggle
                            open={filtersOpen}
                            onToggle={() => setFiltersOpen(!filtersOpen)}
                            title={filtersOpen ? 'Ocultar dia e campus' : 'Escolher dia e campus'}
                        >
                            Cardápio
                        </HeaderToggle>
                    </HeaderBar>
                }
                onRefreshData={(queryClient) =>
                    Promise.all([
                        refreshQuery(queryClient, menuOptions),
                        user && refreshQuery(queryClient, statementQueryOptions(user.registration)),
                        // dentro da validade, a carteirinha só é refeita pelo próprio botão dela
                        user &&
                            !hasValidCard(
                                queryClient.getQueryData(
                                    credentialsQueryOptions(user.registration).queryKey
                                )
                            ) &&
                            refreshQuery(queryClient, credentialsQueryOptions(user.registration))
                    ])
                }
            >
                {filtersOpen && (
                    <View>
                        <WeekDayPicker
                            days={days}
                            selectedDate={selectedDate}
                            onSelect={(day) => select({ date: day.date })}
                            week={{
                                label: isNextWeek ? 'Próxima semana' : 'Esta semana',
                                onPrevious: isNextWeek ? shiftWeek(-1) : undefined,
                                onNext: isNextWeek ? undefined : shiftWeek(1)
                            }}
                        />

                        <View className="mb-5">
                            <Label className="mb-2 px-1 text-xs text-muted-foreground">
                                Campus
                            </Label>
                            <Select
                                items={CAMPUS_OPTIONS.map((option) => ({
                                    value: option,
                                    label: CAMPUS_LABELS[option]
                                }))}
                                value={campus}
                                onValueChange={(value) => {
                                    const selected = CAMPUS_OPTIONS.find(
                                        (option) => option === value
                                    );
                                    if (selected) select({ campus: selected });
                                }}
                            >
                                <SelectTrigger className="w-full bg-background">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent title="Campus">
                                    {CAMPUS_OPTIONS.map((option) => (
                                        <SelectItem key={option} value={option}>
                                            {CAMPUS_LABELS[option]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </View>
                    </View>
                )}

                <Tabs
                    value={selectedMeal}
                    onValueChange={(value) => {
                        const selected = MEALS.find((item) => item.key === value);
                        if (selected) select({ meal: selected.key });
                    }}
                >
                    <View className="flex-row items-center justify-between gap-2">
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            onPress={shiftDay(-1)}
                            disabled={selectedDate <= firstDay}
                            accessibilityLabel="Dia anterior"
                        >
                            <Icon as={ChevronLeft} className="size-4" />
                        </Button>
                        <MenuDayLabel date={selectedDate}>
                            {formatMenuDay(selectedDate, today)} · {meal.start}–{meal.end}
                        </MenuDayLabel>
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            onPress={shiftDay(1)}
                            disabled={selectedDate >= lastMenuDay(today)}
                            accessibilityLabel="Próximo dia"
                        >
                            <Icon as={ChevronRight} className="size-4" />
                        </Button>
                    </View>
                    <TabsList className="h-auto w-full" accessibilityLabel="Escolher refeição">
                        {MEALS.map((item) => (
                            <TabsTrigger
                                key={item.key}
                                value={item.key}
                                className="h-auto flex-col gap-1 py-3"
                            >
                                <Icon as={item.icon} className="size-5" />
                                <Text className="text-xs">{item.label}</Text>
                            </TabsTrigger>
                        ))}
                    </TabsList>

                    <TabsContent value={selectedMeal}>
                        <SlideSwitch
                            id={`${selectedDate}-${selectedMeal}-${campus}`}
                            direction={menuDirection}
                            className="min-h-40 gap-2"
                        >
                            {sections.length > 0 ? (
                                <MealDetails sections={sections} cascade={!menuDirection} />
                            ) : isPending ? (
                                <MenuSkeleton />
                            ) : (
                                <View className="min-h-40 items-center justify-center px-1">
                                    {isLoadingError && (
                                        <Text className="text-center text-sm text-muted-foreground">
                                            {failureMessage}{' '}
                                            <Text
                                                accessibilityRole="button"
                                                onPress={() => void refetch()}
                                                className="text-xs font-medium text-primary"
                                            >
                                                Tentar novamente
                                            </Text>
                                        </Text>
                                    )}
                                    {!isLoadingError && (
                                        <MenuEmptyState
                                            menu={menu}
                                            weekMenus={weekMenus}
                                            selectedDate={selectedDate}
                                            campus={campus}
                                            defaults={defaults}
                                            meal={meal}
                                            onSelect={select}
                                        />
                                    )}
                                </View>
                            )}
                        </SlideSwitch>
                    </TabsContent>
                </Tabs>

                {user ? (
                    <RestaurantAccount
                        key={user.registration}
                        registration={user.registration}
                        openCard={cardRequested}
                    />
                ) : (
                    !userPending && (
                        <Card className="mt-4">
                            <CardContent>
                                <Text className="text-sm text-muted-foreground">
                                    <Text
                                        accessibilityRole="link"
                                        onPress={() => router.push('/login')}
                                        className="text-sm font-bold text-primary"
                                    >
                                        Entre com o SIGAA
                                    </Text>{' '}
                                    para ver seu saldo, extrato e carteirinha do RU.
                                </Text>
                            </CardContent>
                        </Card>
                    )
                )}
            </Screen>
            <BackToTodayBar
                open={selectedDate !== defaults.date}
                onBack={() => select({ date: defaults.date })}
            />
        </View>
    );
}

function MenuSkeleton() {
    return (
        <LoadingSkeleton label="Carregando cardápio…">
            <Card className="py-3">
                <CardContent className="gap-3 px-3">
                    <LinesSkeleton lines={['h-3 w-24', 'h-7 w-2/3']} />
                    <View className="gap-3 border-t border-border pt-3">
                        {repeat(2, () => (
                            <LinesSkeleton lines={['h-3 w-1/3', 'w-2/3']} />
                        ))}
                    </View>
                </CardContent>
            </Card>
            <View className="overflow-hidden rounded-2xl border border-foreground/8 bg-card shadow-card">
                {repeat(4, (index) => (
                    <LinesSkeleton
                        lines={['h-3 w-1/3', 'w-3/4']}
                        className={cn(
                            'gap-2 px-3 py-2',
                            index > 0 && 'border-t border-foreground/8'
                        )}
                    />
                ))}
            </View>
        </LoadingSkeleton>
    );
}

// desliza para o lado em que o dia mudou
function MenuDayLabel({ date, children }: { date: string; children: React.ReactNode }) {
    const direction = useSlideDirection(date);
    return (
        <View
            className="min-w-0 flex-1 items-center overflow-hidden"
            accessibilityLiveRegion="polite"
        >
            <SlideSwitch id={date} direction={direction}>
                <Text className="text-xs font-bold text-muted-foreground">{children}</Text>
            </SlideSwitch>
        </View>
    );
}

function isMenuDate(date: string | undefined, today: string): date is string {
    return (
        !!date &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        date >= weekDays(today, 7)[0].date &&
        date <= lastMenuDay(today)
    );
}
