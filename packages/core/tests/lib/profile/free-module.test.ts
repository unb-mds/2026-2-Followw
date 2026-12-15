import { expect, test } from 'bun:test';

import {
    categoryForecast,
    hasCurrentFreeSubject,
    progressSummary
} from '../../../src/lib/profile.ts';
import { completed, curriculum } from '../../helpers/curriculum.ts';
import { classroom } from './helpers.ts';

const user = {
    integralization: 50,
    workload: {
        total: 1000,
        mandatory: 700,
        optional: 200,
        complementary: 100,
        pending_mandatory: 300,
        pending_optional: 100,
        pending_complementary: 100
    }
};
const matrix = curriculum({
    course_id: 1,
    sigaa_id: 2,
    code: 'M',
    entry_semester: '2026.2',
    valid_from: '2026.1',
    matrix: 'Curso',
    shift: null,
    elective_max_workload: 90,
    periods: [
        { period: 1, subjects: [{ code: 'OBR', hours: 60, equivalences: [['A', 'B']] }] },
        { period: 0, subjects: [{ code: 'OPT', hours: 60, equivalences: [['A']] }] }
    ],
    complementary: [{ code: 'COMP', hours: 30, equivalences: [['C']] }]
});
const free = classroom('LIVRE', 60, 'free');

test('aproveita toda a carga livre uma vez e preserva o progresso do SIGAA', () => {
    const summary = progressSummary(user, [free, free], { matrix, completed: {} });
    expect(summary.integralization).toBe(50);
    expect(summary.progress?.completed).toBe(500);
    expect(summary.hoursGain).toBe(60);
    expect(summary.projected).toBeCloseTo(56);
    expect(summary.percentGain).toBe(6);
    expect(categoryForecast(summary.categories![1])).toBe(80);
});

test('desconta as livres já aproveitadas e para no limite da matriz', () => {
    for (const [used, gain] of [
        [60, 30],
        [90, 0],
        [120, 0]
    ]) {
        const summary = progressSummary(user, [free], {
            matrix,
            completed: completed('fulfilled', ['ANTIGA', used])
        });
        expect(summary.hoursGain).toBe(gain);
    }
});

test('reserva a pendência para a optativa mesmo quando a livre aparece primeiro', () => {
    const summary = progressSummary(user, [free, classroom('OPT', 60, 'optional')], {
        matrix,
        completed: {}
    });
    expect(summary.categories![1].projected).toBe(100);
    expect(summary.hoursGain).toBe(100);
});

test('não desconta do saldo livre os códigos consumidos no histórico por equivalência', () => {
    const summary = progressSummary(user, [free], {
        matrix,
        completed: completed('approved', 'A', 'B', 'COMP')
    });
    expect(summary.hoursGain).toBe(60);
});

test('não volta a projetar a disciplina que o histórico já cumpriu por equivalência', () => {
    const summary = progressSummary(user, [classroom('OPT', 60, 'optional'), free], {
        matrix,
        completed: completed('approved', 'A')
    });
    expect(summary.hoursGain).toBe(60);
    expect(summary.projected).toBeCloseTo(56);
});

test('consome o grupo em andamento uma vez, com prioridade para a obrigatória', () => {
    const summary = progressSummary(
        user,
        [classroom('A', 30, 'free'), classroom('B', 30, 'free'), classroom('C', 30, 'free'), free],
        { matrix, completed: completed('approved', ['ANTIGA', 90]) }
    );
    expect(summary.categories?.map((c) => c.projected)).toEqual([60, 0, 30]);
    expect(summary.hoursGain).toBe(90);
    expect(summary.projected).toBe(59);
});

test('a equivalência mista soma só as horas novas e mantém o saldo já usado', () => {
    const summary = progressSummary(user, [classroom('A', 30, 'free'), free], {
        matrix,
        completed: completed('approved', ['B', 30], ['ANTIGA', 30])
    });
    expect(summary.categories?.map((c) => c.projected)).toEqual([30, 30, 0]);
});

test('equivalência optativa independe do teto livre e não se repete como livre', () => {
    const equivalent = classroom('A', 60, 'free');
    for (const limit of [0, 90]) {
        const summary = progressSummary(user, [equivalent], {
            matrix: { ...matrix, elective_max_workload: limit },
            completed: {}
        });
        expect(summary.hoursGain).toBe(60);
    }
});

test('ignora turmas livres trancadas, antigas ou sem carga válida', () => {
    const ignored = [
        { ...free, status: 'trancado' as const },
        { ...free, current: false },
        classroom('SEM', null, 'free')
    ];
    expect(hasCurrentFreeSubject(ignored)).toBe(false);
    expect(hasCurrentFreeSubject([...ignored, free])).toBe(true);
    expect(progressSummary(user, ignored, { matrix, completed: {} }).showForecast).toBe(false);
});

test('não projeta novamente um código já concluído', () => {
    expect(
        progressSummary(user, [free], {
            matrix,
            completed: completed('approved', 'LIVRE')
        }).hoursGain
    ).toBe(0);
});

test('mantém a previsão anterior quando faltam dados para calcular o saldo', () => {
    const classes = [free, classroom('OPT', 30, 'optional')];
    const previous = progressSummary(user, classes);
    for (const data of [
        { matrix },
        { completed: {} },
        { matrix: { ...matrix, elective_max_workload: null }, completed: {} },
        { matrix, completed: completed('approved', ['ANTIGA', null]) }
    ])
        expect(progressSummary(user, classes, data)).toEqual(previous);
});
