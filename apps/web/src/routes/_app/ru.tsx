import type { RestaurantSelection } from '@followw/core/lib/restaurant.ts';
import type { DailyMenu, MenuSection } from '@followw/core/queries/restaurant.ts';

import { useFailureMessage } from '@followw/core/lib/online.ts';
import {
    emptyMenuReason,
    fallbackMenuSelection,
    formatMenuDay,
    highlightMenu,
    lastMenuDay,
    MEAL_TIMES,
    groupSalads,
    renameSections,
    restaurantSharePath,
    type MealKey
} from '@followw/core/lib/restaurant.ts';
import { addDays, nowInBrasilia, weekDays } from '@followw/core/lib/schedule.ts';
import { loadQuery } from '@followw/core/queries/load.ts';
import {
    CAMPUS_LABELS,
    CAMPUS_OPTIONS,
    campusOf,
    menuQueryOptions,
    weeklyMenuQueryOptions
} from '@followw/core/queries/restaurant.ts';
import { environmentManager, noop, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, useLocation, useNavigate } from '@tanstack/react-router';
import {
    CalendarOff,
    ChevronLeft,
    ChevronRight,
    Coffee,
    Leaf,
    Soup,
    UtensilsCrossed
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useQueryStates } from 'nuqs';
import { lazy, Suspense, useCallback, useEffect, useSyncExternalStore } from 'react';

import { BackToTodayBar } from '#/components/BackToTodayBar';
import { Ornament } from '#/components/christmas/illustrations';
import { useDesktop } from '#/components/DesktopContext';
import { ErrorState } from '#/components/ErrorState';
import { HeaderBar, HeaderTitle, HeaderToggle } from '#/components/HeaderBar';
import { LinesSkeleton, LoadingSkeleton } from '#/components/LoadingSkeleton';
import { SlideSwitch } from '#/components/Motion';
import { usePageState } from '#/components/PageState';
import { ALTERNATIVES, SECTION_ICONS } from '#/components/ru/menu-icons';
import { ShareButton } from '#/components/ShareButton';
import { Button } from '#/components/ui/button';
import { Card, CardContent } from '#/components/ui/card';
import { Label } from '#/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from '#/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs';
import { WeekDayPicker } from '#/components/WeekDayPicker';
import { rise, slide, useEntrance, useSlideDirection } from '#/lib/motion';
import { repeat } from '#/lib/repeat';
import {
    restaurantDefaults,
    restaurantPageHead,
    restaurantSearchParsers,
    restaurantSelection,
    validateRestaurantSearch
} from '#/lib/restaurant-share';
import { cn } from '#/lib/shadcn';
import { meQueryOptions } from '#/queries/me';

const RestaurantAccount = lazy(() =>
    import('#/components/ru/RestaurantAccount').then((module) => ({
        default: module.RestaurantAccount
    }))
);

const MEAL_ICONS = { breakfast: Coffee, lunch: UtensilsCrossed, dinner: Soup };
const MEAL_TINTS = { breakfast: 'bg-tint-gold', lunch: 'bg-tint-mint', dinner: 'bg-tint-sky' };
const SECTION_TINTS = ['bg-tint-gold', 'bg-tint-mint', 'bg-tint-sky', 'bg-tint-blush'];
const MEALS = MEAL_TIMES.map(({ key, label, start, end }) => ({
    key,
    label,
    start,
    end,
    icon: MEAL_ICONS[key]
}));

declare module '@tanstack/history' {
    interface HistoryState {
        // pedido da navbar para abrir a carteirinha
        studentCard?: boolean;
    }
}

const subscribe = () => () => {};

export const Route = createFileRoute('/_app/ru')({
    validateSearch: validateRestaurantSearch,
    // Trocar dia, refeição ou campus só muda a URL: o componente consulta o cardápio.
    shouldReload: ({ cause }) => cause !== 'stay',
    loader: async ({ context: { queryClient }, location }) => {
        const now = nowInBrasilia();
        const search = validateRestaurantSearch(location.search);
        const user = await loadQuery(queryClient, meQueryOptions);
        const defaults = restaurantDefaults(campusOf(user?.unit?.code), now);
        const selection = restaurantSelection(search, defaults);
        const menu = loadQuery(queryClient, menuQueryOptions(selection)).catch(noop);
        if (!user || environmentManager.isServer()) await menu;
        return { today: now.date, defaults };
    },
    head: ({ loaderData, match }) => {
        const search = match?.search ?? {};
        const selection = restaurantSelection(search, loaderData?.defaults);
        return restaurantPageHead(selection, search);
    },
    staticData: { header: RUHeader },
    errorComponent: ErrorState,
    component: RUPage
});

const useFiltersOpen = () => usePageState('filters', false);

function RUHeader() {
    const desktop = useDesktop();
    const [filtersOpen, setFiltersOpen] = useFiltersOpen();
    const { selection } = useMenuSelection();

    return (
        <HeaderBar
            actions={
                <ShareButton title="Cardápio do RU" url={() => restaurantSharePath(selection)} />
            }
        >
            {desktop ? (
                <HeaderTitle>Cardápio</HeaderTitle>
            ) : (
                <HeaderToggle
                    open={filtersOpen}
                    onToggle={() => setFiltersOpen(!filtersOpen)}
                    title={filtersOpen ? 'Ocultar dia e campus' : 'Escolher dia e campus'}
                >
                    Cardápio
                </HeaderToggle>
            )}
        </HeaderBar>
    );
}

function useMenuSelection() {
    // sem loaderData enquanto a rota carrega ou falha, e o header já renderiza
    const loaded = Route.useLoaderData({ select: (data) => data });
    const { data: user } = useQuery(meQueryOptions);
    const [search, setSearch] = useQueryStates(restaurantSearchParsers, {
        history: 'replace',
        scroll: false
    });
    const hydrated = useSyncExternalStore(
        subscribe,
        () => true,
        () => false
    );
    const defaults =
        loaded && !hydrated ? loaded.defaults : restaurantDefaults(campusOf(user?.unit?.code));
    const selection = restaurantSelection(search, defaults);
    // O padrão sai da URL; o link de compartilhamento leva a seleção completa.
    const select = (change: Partial<RestaurantSelection>) => {
        const { date, meal, campus } = { ...selection, ...change };
        void setSearch({
            date: date === defaults.date ? null : date,
            meal: meal === defaults.meal ? null : meal,
            campus: campus === defaults.campus ? null : campus
        });
    };
    return { selection, select, defaults };
}

function MenuFilters({
    days,
    selectedDate,
    selectedMeal,
    campus,
    isNextWeek,
    onSelect,
    onShiftWeek
}: {
    days: ReturnType<typeof weekDays>;
    selectedDate: string;
    selectedMeal: MealKey;
    campus: RestaurantSelection['campus'];
    isNextWeek: boolean;
    onSelect: (change: Partial<RestaurantSelection>) => void;
    onShiftWeek: (weeks: number) => () => void;
}) {
    return (
        <div className="ru-filters lg:col-start-2 lg:row-start-2">
            <div className="lg:rounded-2xl lg:bg-card lg:p-4 lg:shadow-card lg:ring-1 lg:ring-foreground/8">
                <h2 className="mb-5 hidden text-lg font-bold lg:block">Data e campus</h2>
                <WeekDayPicker
                    days={days}
                    selectedDate={selectedDate}
                    onSelect={(day) => onSelect({ date: day.date })}
                    week={{
                        label: isNextWeek ? 'Próxima semana' : 'Esta semana',
                        onPrevious: isNextWeek ? onShiftWeek(-1) : undefined,
                        onNext: isNextWeek ? undefined : onShiftWeek(1)
                    }}
                />

                <div className="mb-5">
                    <Label
                        htmlFor="menu-campus"
                        className="mb-2 px-1 text-xs text-muted-foreground"
                    >
                        Campus
                    </Label>
                    <Select
                        items={CAMPUS_OPTIONS.map((option) => ({
                            value: option,
                            label: CAMPUS_LABELS[option]
                        }))}
                        value={campus}
                        onValueChange={(value) => {
                            const selected = CAMPUS_OPTIONS.find((option) => option === value);
                            if (selected) onSelect({ campus: selected });
                        }}
                    >
                        <SelectTrigger
                            id="menu-campus"
                            className="w-full bg-background lg:h-12 lg:rounded-xl lg:px-4"
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {CAMPUS_OPTIONS.map((option) => (
                                <SelectItem key={option} value={option}>
                                    {CAMPUS_LABELS[option]}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <MealPicker selected={selectedMeal} onSelect={(key) => onSelect({ meal: key })} />
            </div>
        </div>
    );
}

function emptyStateContent(
    reason: ReturnType<typeof emptyMenuReason>,
    campus: RestaurantSelection['campus'],
    meal: (typeof MEALS)[number]
) {
    const mealName = meal.label.toLowerCase();
    if (reason === 'campus_closed') {
        return {
            icon: CalendarOff,
            title:
                campus === 'Ceilandia'
                    ? 'Sem refeições aos domingos'
                    : 'Sem refeições aos fins de semana',
            description:
                campus === 'Ceilandia'
                    ? 'Este campus não abre aos domingos.'
                    : 'Este campus não abre aos fins de semana.',
            hasAction: true
        };
    }
    if (reason === 'meal_not_offered') {
        return {
            icon: meal.icon,
            title:
                campus === 'Ceilandia'
                    ? `Sem ${mealName} aos sábados`
                    : `Sem ${mealName} neste campus`,
            description:
                campus === 'Ceilandia'
                    ? `Este campus não oferece ${mealName} aos sábados.`
                    : `Este campus não oferece ${mealName}.`,
            hasAction: false
        };
    }
    if (reason === 'closed_day') {
        return {
            icon: CalendarOff,
            title: 'Sem refeições neste dia',
            description: 'Este campus não tem atendimento nesta data.',
            hasAction: true
        };
    }
    if (reason === 'meal_unavailable') {
        return {
            icon: meal.icon,
            title: `Sem ${mealName} neste dia`,
            description: `Este campus não oferece ${mealName} nesta data.`,
            hasAction: false
        };
    }
    return {
        icon: UtensilsCrossed,
        title: 'Cardápio não publicado',
        description: 'Ainda não há pratos divulgados para esta refeição.',
        hasAction: true
    };
}

function MenuEmptyState({
    menu,
    weekMenus,
    selectedDate,
    campus,
    defaults,
    meal,
    onSelect
}: {
    menu: DailyMenu | undefined;
    weekMenus: readonly DailyMenu[] | undefined;
    selectedDate: string;
    campus: RestaurantSelection['campus'];
    defaults: RestaurantSelection;
    meal: (typeof MEALS)[number];
    onSelect: (change: Partial<RestaurantSelection>) => void;
}) {
    const reason = emptyMenuReason(menu, campus, selectedDate, meal.key);
    const { icon: Icon, title, description, hasAction } = emptyStateContent(reason, campus, meal);
    const fallback = hasAction
        ? fallbackMenuSelection(weekMenus, selectedDate, defaults, campus)
        : null;

    return (
        <div className="flex flex-col items-center gap-3 py-4">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
                <Icon className="size-6" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
                <p className="font-semibold text-foreground">{title}</p>
                <p>{description}</p>
            </div>
            {fallback && (
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onSelect(fallback)}
                >
                    {fallback.date === defaults.date
                        ? 'Ver cardápio atual'
                        : 'Ver cardápio disponível'}
                </Button>
            )}
        </div>
    );
}

function MenuBody({
    sections,
    isPending,
    isLoadingError,
    failureMessage,
    onRetry,
    cascade,
    empty
}: {
    sections: MenuSection[];
    isPending: boolean;
    isLoadingError: boolean;
    failureMessage: string;
    onRetry: () => void;
    cascade: boolean;
    empty: React.ReactNode;
}) {
    if (sections.length > 0) return <MealDetails sections={sections} cascade={cascade} />;
    if (isPending) return <MenuSkeleton />;
    return (
        <div className="my-auto px-1 text-center text-sm text-muted-foreground">
            {isLoadingError ? (
                <>
                    {failureMessage}{' '}
                    <Button variant="link" size="xs" onClick={onRetry} className="h-auto p-0">
                        Tentar novamente
                    </Button>
                </>
            ) : (
                empty
            )}
        </div>
    );
}

function RUPage() {
    const desktop = useDesktop();
    const { today } = Route.useLoaderData();
    const { selection, select, defaults } = useMenuSelection();
    const { date: selectedDate, meal: selectedMeal, campus } = selection;
    const [filtersOpen] = useFiltersOpen();
    const { data: user } = useSuspenseQuery(meQueryOptions);
    const cardRequested = useLocation({ select: (location) => location.state.studentCard });
    const navigate = useNavigate();
    const consumeCardRequest = useCallback(() => {
        void navigate({
            to: '.',
            search: true,
            replace: true,
            state: (previous) => ({ ...previous, studentCard: undefined })
        });
    }, [navigate]);
    useEffect(() => {
        if (cardRequested && !user) consumeCardRequest();
    }, [cardRequested, consumeCardRequest, user]);
    const {
        data: weekMenus,
        isPending,
        isLoadingError,
        refetch
    } = useQuery(weeklyMenuQueryOptions({ date: selectedDate, campus }));
    const failureMessage = useFailureMessage('O site do RU não respondeu.');
    const menu = weekMenus?.find((item) => item.date === selectedDate);
    const meal = MEALS.find((item) => item.key === selectedMeal) ?? MEALS[1];
    const sections = menu?.[selectedMeal] ?? [];
    // Só esta semana e a próxima; trocar de semana mantém o dia da semana.
    const days = weekDays(selectedDate, 7);
    const firstDay = weekDays(today, 7)[0].date;
    const isNextWeek = days[0].date > firstDay;
    const shiftWeek = (weeks: number) => () => select({ date: addDays(selectedDate, 7 * weeks) });
    const shiftDay = (offset: number) => () => select({ date: addDays(selectedDate, offset) });
    const menuDirection = useSlideDirection(
        `${selectedDate}-${MEALS.findIndex((item) => item.key === selectedMeal)}`
    );

    return (
        <div className="ru-columns lg:grid lg:items-start lg:gap-x-10 lg:gap-y-8">
            {(filtersOpen || desktop) && (
                <MenuFilters
                    days={days}
                    selectedDate={selectedDate}
                    selectedMeal={selectedMeal}
                    campus={campus}
                    isNextWeek={isNextWeek}
                    onSelect={select}
                    onShiftWeek={shiftWeek}
                />
            )}

            <Tabs
                className="ru-menu lg:col-start-1 lg:row-start-1 lg:row-end-3"
                value={selectedMeal}
                onValueChange={(value) => {
                    const selected = MEALS.find((item) => item.key === value);
                    if (selected) select({ meal: selected.key });
                }}
            >
                <div className="flex items-center justify-between gap-2 lg:mb-2">
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={shiftDay(-1)}
                        disabled={selectedDate <= firstDay}
                        aria-label="Dia anterior"
                    >
                        <ChevronLeft />
                    </Button>
                    <MenuDayLabel date={selectedDate}>
                        {formatMenuDay(selectedDate, today)} · {meal.start}–{meal.end}
                    </MenuDayLabel>
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={shiftDay(1)}
                        disabled={selectedDate >= lastMenuDay(today)}
                        aria-label="Próximo dia"
                    >
                        <ChevronRight />
                    </Button>
                </div>
                <TabsList
                    className="w-full gap-2 bg-transparent p-0 group-data-horizontal/tabs:h-auto lg:hidden"
                    aria-label="Escolher refeição"
                >
                    {MEALS.map((item) => (
                        <TabsTrigger
                            key={item.key}
                            value={item.key}
                            className={cn(
                                'h-auto flex-col gap-1.5 rounded-3xl py-3 text-xs font-bold shadow-card lg:flex-row lg:gap-2 lg:rounded-full lg:py-2 data-active:bg-primary data-active:text-primary-foreground',
                                MEAL_TINTS[item.key]
                            )}
                        >
                            <item.icon className="size-5" aria-hidden="true" />
                            {item.label}
                        </TabsTrigger>
                    ))}
                </TabsList>

                <TabsContent value={selectedMeal}>
                    <SlideSwitch
                        id={`${selectedDate}-${selectedMeal}-${campus}`}
                        direction={menuDirection}
                        className="flex min-h-40 flex-col gap-2 lg:gap-6"
                    >
                        <MenuBody
                            sections={sections}
                            isPending={isPending}
                            isLoadingError={isLoadingError}
                            failureMessage={failureMessage}
                            onRetry={() => refetch()}
                            cascade={!menuDirection}
                            empty={
                                <MenuEmptyState
                                    menu={menu}
                                    weekMenus={weekMenus}
                                    selectedDate={selectedDate}
                                    campus={campus}
                                    defaults={defaults}
                                    meal={meal}
                                    onSelect={(change) => select(change)}
                                />
                            }
                        />
                    </SlideSwitch>
                </TabsContent>
            </Tabs>

            <div className="ru-account lg:col-start-2 lg:row-start-1">
                {user ? (
                    <Suspense fallback={null}>
                        <RestaurantAccount
                            key={user.registration}
                            registration={user.registration}
                            consumeCardRequest={cardRequested ? consumeCardRequest : undefined}
                        />
                    </Suspense>
                ) : (
                    <Card className="mt-4">
                        <CardContent className="text-muted-foreground">
                            <Link to="/login" className="font-bold text-primary hover:underline">
                                Entre com o SIGAA
                            </Link>{' '}
                            para ver seu saldo, extrato e carteirinha do RU.
                        </CardContent>
                    </Card>
                )}
            </div>
            <BackToTodayBar
                open={selectedDate !== defaults.date}
                onBack={() => select({ date: defaults.date })}
            />
        </div>
    );
}

function MenuSkeleton() {
    return (
        <LoadingSkeleton label="Carregando cardápio..." className="lg:gap-4">
            <Card className="py-3 lg:py-6">
                <CardContent className="flex flex-col gap-3 px-3 lg:gap-6 lg:px-4">
                    <LinesSkeleton lines={['h-3 w-24', 'h-7 w-2/3 lg:h-9']} />
                    <div className="flex flex-col gap-3 border-t border-border pt-3 lg:flex-row lg:gap-6 lg:pt-6">
                        {repeat(2, () => (
                            <LinesSkeleton lines={['h-3 w-1/3', 'w-2/3']} />
                        ))}
                    </div>
                </CardContent>
            </Card>
            <div className="flex flex-col divide-y divide-foreground/8 overflow-hidden rounded-2xl bg-card shadow-card ring-1 ring-foreground/8 lg:grid lg:grid-cols-2 lg:gap-4 lg:divide-y-0 lg:overflow-visible lg:rounded-none lg:bg-transparent lg:shadow-none lg:ring-0">
                {repeat(4, () => (
                    <LinesSkeleton
                        lines={['h-3 w-1/3', 'w-3/4']}
                        className="gap-2 px-3 py-2 lg:gap-3 lg:rounded-2xl lg:bg-card lg:p-5 lg:shadow-card lg:ring-1 lg:ring-foreground/8"
                    />
                ))}
            </div>
        </LoadingSkeleton>
    );
}

// no desktop, a refeição é escolhida na coluna lateral
function MealPicker({
    selected,
    onSelect
}: {
    selected: MealKey;
    onSelect: (key: MealKey) => void;
}) {
    return (
        <fieldset className="hidden flex-col gap-1 lg:flex">
            <legend className="sr-only">Escolher refeição</legend>
            {MEALS.map((item) => (
                <button
                    key={item.key}
                    type="button"
                    aria-pressed={item.key === selected}
                    onClick={() => onSelect(item.key)}
                    className={cn(
                        'flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring',
                        item.key === selected && 'bg-muted hover:bg-muted'
                    )}
                >
                    {item.label}
                    <span className="font-semibold text-foreground tabular-nums">
                        {item.start} – {item.end}
                    </span>
                </button>
            ))}
        </fieldset>
    );
}

// desliza para o lado em que o dia mudou
function MenuDayLabel({ date, children }: { date: string; children: React.ReactNode }) {
    const direction = useSlideDirection(date);

    return (
        <p
            className="relative flex min-w-0 flex-1 justify-center overflow-hidden text-xs font-bold text-muted-foreground"
            aria-live="polite"
        >
            <AnimatePresence initial={false} mode="popLayout" custom={direction}>
                <m.span
                    key={date}
                    custom={direction}
                    variants={slide}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    className="inline-block"
                >
                    {children}
                </m.span>
            </AnimatePresence>
        </p>
    );
}

function MealDetails({ sections, cascade }: { sections: MenuSection[]; cascade: boolean }) {
    const { main, alternatives, others: ungrouped } = highlightMenu(sections);
    const others = groupSalads(renameSections(ungrouped));
    const entrance = useEntrance();
    const offset = main ? 1 : 0;

    return (
        <m.div
            className="flex flex-col gap-2 lg:gap-4"
            initial={cascade ? entrance.initial : false}
            animate={entrance.animate}
        >
            {main && (
                <m.div custom={0} variants={rise}>
                    <MealHighlight main={main} alternatives={alternatives} />
                </m.div>
            )}
            {others.length > 0 && (
                <dl className="grid grid-cols-2 gap-3 lg:gap-4">
                    {others.map((section, index) => {
                        const Icon = (section.key && SECTION_ICONS[section.key]) || UtensilsCrossed;
                        const wide = section.items.join(' ').length > 36;
                        return (
                            <m.div
                                key={section.name}
                                custom={offset + index}
                                variants={rise}
                                className={cn(
                                    'flex min-w-0 flex-col gap-2 rounded-3xl p-4 shadow-card ring-1 ring-foreground/5 lg:p-5',
                                    SECTION_TINTS[index % SECTION_TINTS.length],
                                    wide && 'col-span-2'
                                )}
                            >
                                <div className="flex items-center gap-2">
                                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-primary shadow-sm">
                                        <Icon className="size-4" aria-hidden="true" />
                                    </span>
                                    <dt className="text-xs font-extrabold tracking-wide text-muted-foreground uppercase">
                                        {section.name}
                                    </dt>
                                </div>
                                <dd className="flex flex-col gap-0.5 text-sm leading-snug font-bold text-foreground lg:gap-1.5 lg:text-base">
                                    {section.items.map((item) => (
                                        <p key={item}>{item}</p>
                                    ))}
                                </dd>
                            </m.div>
                        );
                    })}
                </dl>
            )}
        </m.div>
    );
}

function MealHighlight({ main, alternatives }: { main: MenuSection; alternatives: MenuSection[] }) {
    return (
        <section aria-label={main.name}>
            <Card className="relative bg-hero py-5 text-hero-foreground ring-0 lg:py-8">
                <Ornament className="absolute top-0 right-5 h-16 dark:hidden" />
                <CardContent className="px-5 lg:px-8">
                    <p className="text-xs font-extrabold tracking-wider uppercase opacity-70">
                        {main.name}
                    </p>
                    <div className="mt-1 flex flex-col gap-1">
                        {main.items.map((item) => (
                            <p
                                key={item}
                                className="max-w-4/5 text-2xl leading-tight font-extrabold tracking-tight lg:mt-3 lg:text-4xl"
                            >
                                {item}
                            </p>
                        ))}
                    </div>

                    {alternatives.length > 0 && (
                        <ul className="desktop:*:flex-1 mt-3 flex flex-col gap-2 border-t border-hero-foreground/15 pt-4 lg:mt-6 lg:flex-row lg:gap-6 lg:pt-6">
                            {alternatives.map((section) => {
                                const info = section.key ? ALTERNATIVES[section.key] : undefined;
                                const Icon = info?.icon ?? Leaf;
                                return (
                                    <li
                                        key={section.name}
                                        className="flex items-center gap-2 lg:gap-3"
                                    >
                                        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-card text-primary lg:size-8">
                                            <Icon className="size-4" aria-hidden="true" />
                                        </span>
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold opacity-70">
                                                {info?.label ?? section.name}
                                            </p>
                                            <p className="text-sm leading-snug font-semibold">
                                                {section.items.join(', ')}
                                            </p>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </CardContent>
            </Card>
        </section>
    );
}
