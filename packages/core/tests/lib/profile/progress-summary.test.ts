import { describe, expect, test } from 'bun:test';

import type { UserProfile } from '../../../src/queries/me.ts';

import {
    categoryForecast,
    categoryGain,
    hoursLabel,
    percentLabel,
    progressSummary
} from '../../../src/lib/profile.ts';

const user = {
    integralization: 50,
    workload: {
        total: 1000,
        pending_mandatory: 300,
        pending_optional: 200,
        pending_complementary: 0,
        mandatory: 600,
        optional: 300,
        complementary: 100
    }
} satisfies Pick<UserProfile, 'integralization' | 'workload'>;

describe('progressSummary', () => {
    test('monta as três categorias com o previsto das disciplinas atuais', () => {
        const { categories } = progressSummary({
            ...user,
            workload_projection: { mandatory: 60, optional: 30, complementary: 0 }
        });
        expect(categories).toEqual([
            { label: 'Obrigatórias', pending: 300, required: 600, projected: 60 },
            { label: 'Optativas', pending: 200, required: 300, projected: 30 },
            { label: 'Complementares', pending: 0, required: 100, projected: 0 }
        ]);
    });

    test('soma o ganho de horas e arredonda o ganho percentual com uma casa', () => {
        const summary = progressSummary({
            ...user,
            workload_projection: { mandatory: 60, optional: 0, complementary: 0 }
        });
        expect(summary.hoursGain).toBe(60);
        expect(summary.percentGain).toBe(6);
        expect(summary.showForecast).toBe(true);
    });

    test('o ganho para em 99,9% enquanto falta alguma hora do curso', () => {
        const almost = {
            integralization: 90,
            workload: {
                ...user.workload,
                total: 10000,
                pending_mandatory: 1000,
                pending_optional: 0,
                mandatory: 6000
            }
        };
        const { projected, percentGain } = progressSummary({
            ...almost,
            workload_projection: { mandatory: 999, optional: 0, complementary: 0 }
        });
        expect(projected).toBeCloseTo(99.99);
        expect(percentGain).toBe(9.9);
    });

    test.each([
        [930, 26, 60, 1.7],
        [1605, 46, 15, 0.4]
    ])(
        'o arredondamento do SIGAA não altera o ganho a partir de %i horas',
        (done, integralization, hours, expected) => {
            const result = progressSummary({
                integralization,
                workload: { ...user.workload, total: 3525, pending_mandatory: 3325 - done },
                workload_projection: { mandatory: hours, optional: 0, complementary: 0 }
            });
            expect(result.percentGain).toBe(expected);
            expect(result.projected).toBeGreaterThan(integralization);
        }
    );

    test('sem projeção da API não há previsão', () => {
        const summary = progressSummary(user);
        expect(summary.percentGain).toBeNull();
        expect(summary.hoursGain).toBe(0);
        expect(summary.showForecast).toBe(false);
    });

    test('sem a carga do currículo não há categorias', () => {
        const summary = progressSummary({ integralization: 10, workload: null });
        expect(summary.categories).toBeNull();
        expect(summary.progress).toBeNull();
    });
});

describe('categoria do currículo', () => {
    const category = { label: 'Obrigatórias', pending: 30, required: 100, projected: 60 };

    test('o ganho não passa do que falta', () => {
        expect(categoryGain(category)).toBe(30);
    });

    test('a barra prevista vai até o limite da categoria', () => {
        expect(categoryForecast(category)).toBe(100);
    });

    test('sem exigência ou sem horas previstas não há barra prevista', () => {
        expect(categoryForecast({ ...category, required: 0 })).toBeNull();
        expect(categoryForecast({ ...category, projected: 0 })).toBeNull();
    });

    test('formata horas e porcentagem em pt-BR', () => {
        expect(hoursLabel(1200)).toBe('1.200h');
        expect(percentLabel(12.6)).toBe('12,6%');
        expect(percentLabel(0.4)).toBe('0,4%');
    });
});
