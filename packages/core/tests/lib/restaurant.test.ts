import { describe, expect, test } from 'bun:test';

import type { DailyMenu, MenuSection } from '../../src/queries/restaurant.ts';

import {
    cardIsExpired,
    currentOrNextMeal,
    emptyMenuReason,
    fallbackMenuSelection,
    formatMenuDay,
    groupSalads,
    hasAnyMeal,
    highlightMenu,
    entryDescription,
    insufficientMealBalance,
    offeredMeals,
    renameSections,
    restaurantSharePath,
    statementEntries
} from '../../src/lib/restaurant.ts';
import { nowInBrasilia } from '../../src/lib/schedule.ts';

describe('currentOrNextMeal', () => {
    test.each([
        ['06:00', 'breakfast'],
        ['07:00', 'breakfast'],
        ['08:00', 'breakfast'],
        ['09:29', 'breakfast'],
        ['09:30', 'lunch'],
        ['10:30', 'lunch'],
        ['11:00', 'lunch'],
        ['14:29', 'lunch'],
        ['14:30', 'dinner'],
        ['17:00', 'dinner'],
        ['19:29', 'dinner']
    ] as const)('às %s seleciona %s', (time, meal) => {
        const selected = currentOrNextMeal({ date: '2026-10-05', weekday: 1, time });
        expect(selected.meal.key).toBe(meal);
        expect(selected.date).toBe('2026-10-05');
    });

    test.each(['19:30', '23:59'])('após o jantar mostra café do dia seguinte às %s', (time) => {
        const selected = currentOrNextMeal({ date: '2026-12-31', weekday: 4, time });
        expect(selected.meal.key).toBe('breakfast');
        expect(selected.date).toBe('2027-01-01');
    });

    test('usa o horário de Brasília, independentemente do fuso do navegador', () => {
        const selected = currentOrNextMeal(nowInBrasilia(new Date('2026-10-05T12:29:00Z')));
        expect(selected.meal.key).toBe('breakfast');
    });
});

describe('insufficientMealBalance', () => {
    const now = { date: '2026-10-05', weekday: 1, time: '12:00' };

    test.each([
        [2, '08:00', 'breakfast', 2],
        [2, '09:30', 'lunch', 4.5],
        [2, '14:30', 'dinner', 4.5],
        [2, '19:30', 'breakfast', 2],
        [4, '08:00', 'breakfast', 1.5],
        [4, '09:30', 'lunch', 2.5],
        [4, '14:30', 'dinner', 2.5],
        [4, '19:30', 'breakfast', 1.5]
    ] as const)('grupo %s às %s compara o saldo com %s a R$ %s', (group, time, meal, price) => {
        const warning = insufficientMealBalance('0.00', group, { ...now, time });
        expect(warning?.meal.key).toBe(meal);
        expect(warning?.price).toBe(price);
        expect(warning?.shortfall).toBe(price);
        expect(insufficientMealBalance(price.toFixed(2), group, { ...now, time })).toBeNull();
    });

    test('calcula a diferença em centavos, inclusive para saldo negativo', () => {
        expect(insufficientMealBalance('4.49', 2, now)?.shortfall).toBe(0.01);
        expect(insufficientMealBalance('-1.00', 4, now)?.shortfall).toBe(3.5);
        expect(insufficientMealBalance('5.00', 2, now)).toBeNull();
    });

    test.each([1, 3, null, undefined])('não presume preço para o grupo %s', (group) => {
        expect(insufficientMealBalance('-10.00', group, now)).toBeNull();
    });

    test.each([null, undefined, '', 'NaN'])('não avisa sem saldo conhecido: %s', (balance) => {
        expect(insufficientMealBalance(balance, 2, now)).toBeNull();
    });
});

describe('cardIsExpired', () => {
    test('a validade inclui todo o mês informado pelo SIGAA', () => {
        expect(cardIsExpired('2026-10-01', '2026-10-01')).toBe(false);
        expect(cardIsExpired('2026-10-01', '2026-10-31')).toBe(false);
        expect(cardIsExpired('2026-10-01', '2026-11-01')).toBe(true);
        expect(cardIsExpired('2026-12-01', '2027-01-01')).toBe(true);
    });
});

function section(key: MenuSection['key'], name = key ?? 'Sem chave'): MenuSection {
    return { key, name, items: [name] };
}

describe('groupSalads', () => {
    test('junta as saladas 1 e 2 num card só na posição da primeira', () => {
        const sections = [
            section('drink'),
            section('salad_1'),
            section('fruit'),
            section('salad_2')
        ];
        const grouped = groupSalads(sections);
        expect(grouped.map((s) => s.key)).toEqual(['drink', 'salad_1', 'fruit']);
        expect(grouped[1]).toEqual({
            key: 'salad_1',
            name: 'Saladas',
            items: ['salad_1', 'salad_2']
        });
    });

    test('com uma salada só mantém as seções', () => {
        const sections = [section('salad_2'), section('fruit')];
        expect(groupSalads(sections)).toEqual(sections);
    });
});

describe('renameSections', () => {
    test('encurta o nome do refresco e mantém as demais seções', () => {
        const sections = [
            { key: 'drink' as const, name: 'Bebida (refresco de)', items: ['Acerola'] },
            { key: 'dessert' as const, name: 'Sobremesa', items: ['Laranja'] }
        ];
        expect(renameSections(sections).map((s) => s.name)).toEqual([
            'Refresco sabor',
            'Sobremesa'
        ]);
    });
});

describe('highlightMenu', () => {
    test('destaca o prato principal com as opções vegetarianas', () => {
        const sections = [
            section('salad_1'),
            section('main_dish'),
            section('main_dish_vegetarian'),
            section('main_dish_vegan'),
            section(null)
        ];
        const { main, alternatives, others } = highlightMenu(sections);
        expect(main?.key).toBe('main_dish');
        expect(alternatives.map((s) => s.key)).toEqual(['main_dish_vegetarian', 'main_dish_vegan']);
        expect(others.map((s) => s.key)).toEqual(['salad_1', null]);
    });

    test('no café destaca o complemento padrão', () => {
        const sections = [section('drink'), section('complement'), section('complement_vegan')];
        const { main, alternatives, others } = highlightMenu(sections);
        expect(main?.key).toBe('complement');
        expect(alternatives.map((s) => s.key)).toEqual(['complement_vegan']);
        expect(others.map((s) => s.key)).toEqual(['drink']);
    });

    test('sem prato principal nem complemento mantém tudo na lista', () => {
        const sections = [section('drink'), section('main_dish_vegan')];
        expect(highlightMenu(sections)).toEqual({ main: null, alternatives: [], others: sections });
    });
});

describe('formatMenuDay', () => {
    test.each([
        ['2026-11-01', 'ontem'],
        ['2026-11-02', 'hoje'],
        ['2026-11-03', 'amanhã'],
        ['2026-11-04', 'qua., 04/11'],
        ['2026-10-31', 'sáb., 31/10']
    ])('%s vira %s', (date, label) => {
        expect(formatMenuDay(date, '2026-11-02')).toBe(label);
    });
});

describe('restaurantSharePath', () => {
    test('leva dia, refeição e campus na query', () => {
        const selection = { date: '2026-10-19', meal: 'lunch', campus: 'Gama' } as const;
        expect(restaurantSharePath(selection)).toBe('/ru?date=2026-10-19&meal=lunch&campus=Gama');
        expect(restaurantSharePath(selection, '/share/ru.png')).toStartWith('/share/ru.png?');
    });
});

const entry = (description: string) => ({
    description,
    amount: '-2.50',
    occurred_at: '2026-10-19T12:00:00Z'
});

describe('statementEntries', () => {
    test('remove a linha de saldo inicial', () => {
        const statement = { balance: '10', entries: [entry('Saldo anterior'), entry('Almoço')] };
        expect(statementEntries(statement)).toEqual([entry('Almoço')]);
    });

    test('mantém as movimentações quando não há linha de saldo', () => {
        const statement = { balance: '10', entries: [entry('Almoço')] };
        expect(statementEntries(statement)).toHaveLength(1);
    });
});

describe('entryDescription', () => {
    test('tira o prefixo do grupo', () => {
        expect(entryDescription('Grupo 2 Almoço')).toBe('Almoço');
        expect(entryDescription('Crédito')).toBe('Crédito');
    });
});

function dayMenu(
    date: string,
    meals: Partial<Record<'breakfast' | 'lunch' | 'dinner', MenuSection[] | null>> = {}
): DailyMenu {
    return { date, breakfast: null, lunch: null, dinner: null, ...meals };
}

describe('offeredMeals', () => {
    test('respeita a grade oficial de funcionamento de cada campus', () => {
        // 2026-11-30 = segunda, 2026-12-05 = sábado, 2026-12-06 = domingo
        expect(offeredMeals('Darcy', '2026-12-06')).toEqual(['breakfast', 'lunch', 'dinner']);
        expect(offeredMeals('Planaltina', '2026-12-06')).toEqual(['breakfast', 'lunch', 'dinner']);
        expect(offeredMeals('Gama', '2026-11-30')).toEqual(['breakfast', 'lunch', 'dinner']);
        expect(offeredMeals('Gama', '2026-12-05')).toEqual([]);
        expect(offeredMeals('Gama', '2026-12-06')).toEqual([]);
        expect(offeredMeals('Ceilandia', '2026-11-30')).toEqual(['breakfast', 'lunch', 'dinner']);
        expect(offeredMeals('Ceilandia', '2026-12-05')).toEqual(['breakfast', 'lunch']);
        expect(offeredMeals('Ceilandia', '2026-12-06')).toEqual([]);
        expect(offeredMeals('Fazenda', '2026-11-30')).toEqual(['breakfast', 'lunch']);
        expect(offeredMeals('Fazenda', '2026-12-05')).toEqual([]);
        expect(offeredMeals('Fazenda', '2026-12-06')).toEqual([]);
    });
});

describe('emptyMenuReason', () => {
    const lunch = [section('main_dish')];

    test('diferencia regra fixa do campus, ausência pontual no PDF e não publicado', () => {
        expect(emptyMenuReason(undefined, 'Fazenda', '2026-12-06', 'lunch')).toBe('campus_closed');
        expect(emptyMenuReason(undefined, 'Fazenda', '2026-11-30', 'dinner')).toBe(
            'meal_not_offered'
        );
        expect(emptyMenuReason(undefined, 'Ceilandia', '2026-12-05', 'dinner')).toBe(
            'meal_not_offered'
        );
        expect(emptyMenuReason(undefined, 'Fazenda', '2026-11-30', 'lunch')).toBe('unpublished');
        expect(emptyMenuReason(dayMenu('2026-12-02'), 'Fazenda', '2026-12-02', 'lunch')).toBe(
            'closed_day'
        );
        expect(
            emptyMenuReason(dayMenu('2026-12-01', { lunch }), 'Darcy', '2026-12-01', 'dinner')
        ).toBe('meal_unavailable');
        expect(hasAnyMeal(dayMenu('2026-12-01', { lunch }))).toBe(true);
    });
});

describe('fallbackMenuSelection', () => {
    const lunch = [section('main_dish')];
    const week = [
        dayMenu('2026-11-30', { lunch }),
        dayMenu('2026-12-01', { lunch }),
        dayMenu('2026-12-04', { lunch }),
        dayMenu('2026-12-06')
    ];

    test('volta para hoje preservando refeição disponível quando hoje tem cardápio', () => {
        expect(
            fallbackMenuSelection(
                week,
                '2026-12-06',
                { date: '2026-12-01', meal: 'dinner' },
                'Fazenda'
            )
        ).toEqual({
            date: '2026-12-01',
            meal: 'lunch'
        });
    });

    test('volta para hoje adaptando refeição não ofertada quando usuário está na próxima semana', () => {
        expect(
            fallbackMenuSelection(
                [],
                '2026-12-07',
                { date: '2026-12-01', meal: 'dinner' },
                'Fazenda'
            )
        ).toEqual({
            date: '2026-12-01',
            meal: 'lunch'
        });
    });

    test('não volta para hoje quando hoje também é dia fechado no campus', () => {
        expect(
            fallbackMenuSelection(
                [],
                '2026-12-07',
                { date: '2026-12-06', meal: 'lunch' },
                'Fazenda'
            )
        ).toBeNull();
    });

    test('escolhe o dia publicado mais próximo quando hoje também não tem refeições', () => {
        expect(
            fallbackMenuSelection(
                week,
                '2026-12-06',
                { date: '2026-12-06', meal: 'dinner' },
                'Fazenda'
            )
        ).toEqual({
            date: '2026-12-04',
            meal: 'lunch'
        });
    });

    test('retorna null quando já está no destino ou não há nenhum dia publicado na semana', () => {
        expect(
            fallbackMenuSelection(
                week,
                '2026-12-04',
                { date: '2026-12-06', meal: 'lunch' },
                'Fazenda'
            )
        ).toBeNull();
        expect(
            fallbackMenuSelection(
                [],
                '2026-12-01',
                { date: '2026-12-01', meal: 'lunch' },
                'Fazenda'
            )
        ).toBeNull();
    });
});
