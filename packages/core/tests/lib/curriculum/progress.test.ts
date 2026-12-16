import { expect, test } from 'bun:test';

import { estimatedProgress } from '../../../src/lib/curriculum/progress.ts';
import { completed, curriculum } from '../../helpers/curriculum';

const matrix = curriculum({
    course_id: 2,
    sigaa_id: 3,
    code: 'DESTINO',
    entry_semester: '2026.2',
    valid_from: '2026.1',
    matrix: 'Destino',
    shift: null,
    total_workload: 240,
    required_workload: 90,
    optional_min_workload: 120,
    complementary_min_workload: 30,
    elective_max_workload: 45,
    periods: [
        { period: 1, subjects: [{ code: 'OBR', hours: 90, equivalences: [['A', 'B']] }] },
        { period: 0, subjects: [{ code: 'OPT', hours: 90 }] }
    ],
    complementary: [{ code: 'COMP', hours: 60 }]
});

test('limita complementares e preenche apenas o saldo optativo com componente eletivo', () => {
    const result = estimatedProgress(
        matrix,
        completed('approved', ['LIVRE', 60], ['OPT', 90], ['COMP', 60])
    );
    expect(result).toEqual({ completed: 150, total: 240, percentage: 62.5 });
});

test('respeita o teto eletivo com a carga das matérias cumpridas', () => {
    expect(estimatedProgress(matrix, completed('fulfilled', ['LIVRE', 90]))?.completed).toBe(45);
});

test('consome o grupo completo de equivalências uma vez', () => {
    expect(estimatedProgress(matrix, completed('approved', 'A', ['B', 30]))?.completed).toBe(90);
    expect(estimatedProgress(matrix, completed('approved', ['A', 30]))?.completed).toBe(30);
});

test('permite que optativas extras cubram a diferença quando os mínimos são menores que o total', () => {
    const gapped = curriculum({
        ...matrix,
        total_workload: 300,
        required_workload: 90,
        optional_min_workload: 90,
        complementary_min_workload: 30,
        elective_max_workload: 60,
        periods: [
            { period: 1, subjects: [{ code: 'OBR', hours: 90 }] },
            {
                period: 0,
                subjects: [
                    { code: 'OPT1', hours: 90 },
                    { code: 'OPT2', hours: 90 }
                ]
            }
        ],
        complementary: [{ code: 'COMP', hours: 60 }]
    });
    expect(estimatedProgress(gapped, completed('approved', 'OBR', 'OPT1', 'OPT2', 'COMP'))).toEqual(
        {
            completed: 300,
            total: 300,
            percentage: 100
        }
    );
});

test('distingue histórico vazio de matriz sem carga publicada', () => {
    expect(estimatedProgress(matrix, {})?.completed).toBe(0);
    expect(estimatedProgress({ ...matrix, total_workload: null }, {})).toBeNull();
});

test('dispensa não soma horas diretas, equivalentes ou de componentes eletivos', () => {
    const subjects = completed('dispensed', 'OBR', 'A', 'B', 'LIVRE', 'COMP', 'OPT');
    expect(estimatedProgress(matrix, subjects)?.completed).toBe(0);
    delete subjects.OBR;
    expect(estimatedProgress(matrix, subjects)?.completed).toBe(0);
});
