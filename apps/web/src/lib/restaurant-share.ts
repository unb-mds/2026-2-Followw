import type { RestaurantSelection } from '@followw/core/lib/restaurant.ts';
import type { Campus } from '@followw/core/queries/restaurant.ts';
import type { inferParserType } from 'nuqs/server';

import {
    currentOrNextMeal,
    FIRST_MENU_DAY,
    lastMenuDay,
    MEAL_TIMES,
    restaurantSharePath
} from '@followw/core/lib/restaurant.ts';
import { nowInBrasilia } from '@followw/core/lib/schedule.ts';
import { CAMPUS_LABELS, CAMPUS_OPTIONS } from '@followw/core/queries/restaurant.ts';
import { createLoader, createParser, parseAsStringLiteral } from 'nuqs/server';

import { publicPageHead } from '#/lib/seo';

const isMenuDay = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= FIRST_MENU_DAY &&
    value <= lastMenuDay(nowInBrasilia().date) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;

const parseAsDay = createParser({
    parse: (value) => (isMenuDay(value) ? value : null),
    serialize: (value: string) => value
});

export const restaurantSearchParsers = {
    date: parseAsDay,
    meal: parseAsStringLiteral(MEAL_TIMES.map(({ key }) => key)),
    campus: parseAsStringLiteral(CAMPUS_OPTIONS)
};

export const loadRestaurantSearch = createLoader(restaurantSearchParsers);

export type RestaurantSearch = Partial<inferParserType<typeof restaurantSearchParsers>>;

function firstString(value: unknown) {
    const first: unknown = Array.isArray(value) ? value[0] : value;
    return typeof first === 'string' ? first : undefined;
}

export function validateRestaurantSearch(search: Record<string, unknown>): RestaurantSearch {
    const { date, meal, campus } = loadRestaurantSearch({
        date: firstString(search.date),
        meal: firstString(search.meal),
        campus: firstString(search.campus)
    });
    return {
        date: date ?? undefined,
        meal: meal ?? undefined,
        campus: campus ?? undefined
    };
}

export function restaurantDefaults(
    campus: Campus = 'Darcy',
    now = nowInBrasilia()
): RestaurantSelection {
    const { date, meal } = currentOrNextMeal(now);
    return { date, meal: meal.key, campus };
}

export function restaurantSelection(
    search: RestaurantSearch,
    defaults = restaurantDefaults()
): RestaurantSelection {
    return {
        date: search.date ?? defaults.date,
        meal: search.meal ?? defaults.meal,
        campus: search.campus ?? defaults.campus
    };
}

export function restaurantPageHead(selection: RestaurantSelection, search: RestaurantSearch) {
    const meal = MEAL_TIMES.find(({ key }) => key === selection.meal)!;
    const date = selection.date.split('-').toReversed().join('/');
    const filtered = Boolean(search.date || search.meal);
    const campus = search.campus && search.campus !== 'Darcy' ? CAMPUS_LABELS[search.campus] : null;
    const params = new URLSearchParams();
    if (search.date) params.set('date', search.date);
    if (search.meal) params.set('meal', search.meal);
    if (search.campus && (filtered || campus)) params.set('campus', search.campus);
    return publicPageHead({
        path: '/ru',
        search: params.toString(),
        index: !filtered,
        title: filtered
            ? `${meal.label} do RU · ${date} | Followw UnB`
            : `Cardápio RU UnB${campus ? ` – ${campus}` : ''} | Followw`,
        description: filtered
            ? `${meal.label} no RU da UnB, campus ${CAMPUS_LABELS[selection.campus]}, em ${date}, das ${meal.start} às ${meal.end}.`
            : campus
              ? `Veja o cardápio do dia e da semana no Restaurante Universitário da UnB, campus ${campus}. Consulte as refeições publicadas e os horários.`
              : 'Confira o cardápio de hoje e da semana no RU da UnB. Veja pratos e horários de café da manhã, almoço e jantar em Darcy Ribeiro, Gama e nos demais campi.',
        image: {
            path: restaurantSharePath(selection, '/share/ru.png'),
            alt: `${meal.label} do RU — ${CAMPUS_LABELS[selection.campus]} — ${date}`
        }
    });
}
