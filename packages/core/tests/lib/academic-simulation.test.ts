import { expect, test } from 'bun:test';

import type { Classroom } from '../../src/queries/classrooms.ts';

import {
    simulateIndexes,
    simulationClassrooms,
    simulationKey
} from '../../src/lib/academic-simulation.ts';
import { groupBySemester } from '../../src/lib/classroom-details.ts';

function turma(
    code: string,
    semester: string,
    grade: Classroom['grade'],
    hours: number | null = 60
): Classroom {
    return {
        id: `${code}-${semester}`,
        semester,
        current: false,
        number: '01',
        subject: { code, name: code, hours },
        professors: [],
        grade
    };
}

test('pondera o IRA pelo semestre até seis e exclui componente eletivo somente da MP', () => {
    const primeira = turma('A', '2023.1', 'SS', 30);
    const eletiva = turma('B', '2026.1', 'SR');
    const atual = turma('A', '2026.2', null);
    const semestres = groupBySemester([primeira, eletiva, atual]);
    const matriz = new Set(['A']);
    const oficial = simulateIndexes(semestres, '2023.1', '2026.2', matriz, {});
    expect(oficial.ira).toBeCloseTo(150 / 390);
    expect(oficial.mp).toBe(5);
    expect(oficial.evolution.map(({ semester }) => semester)).toEqual(['2023.1', '2026.1']);

    const simulado = simulateIndexes(semestres, '2023.1', '2026.2', matriz, {
        [simulationKey(primeira)]: 'MM',
        [simulationKey(atual)]: 'MS'
    });
    expect(simulado.ira).toBeCloseTo(1530 / 750);
    expect(simulado.mp).toBeCloseTo(330 / 90);
    expect(simulado.evolution).toEqual([
        { semester: '2023.1', ira: 3, projected: false },
        { semester: '2026.1', ira: 90 / 390, projected: false },
        { semester: '2026.2', ira: 1530 / 750, projected: true }
    ]);
});

test('ignora carga ausente e distingue SR de disciplina sem menção', () => {
    const atual = { ...turma('A', '2026.2', 'SR'), current: true };
    const semestres = groupBySemester([atual, turma('B', '2026.2', 'SS', null)]);
    const inicial = simulateIndexes(semestres, '2026.2', '2026.2', null, {});
    expect(inicial).toEqual({
        ira: 0,
        mp: null,
        evolution: [{ semester: '2026.2', ira: 0, projected: true }]
    });
    expect(
        simulateIndexes(semestres, '2026.2', '2026.2', null, {
            [simulationKey(atual)]: null
        })
    ).toEqual({ ira: null, mp: null, evolution: [] });
});

test('semestre de verão usa o mesmo peso do semestre anterior e respeita o teto de seis', () => {
    const anterior = turma('A', '2026.2', 'MM');
    const verao = turma('B', '2026.4', null);
    const abaixoDoTeto = simulateIndexes(
        groupBySemester([anterior, verao]),
        '2025.1',
        '2026.4',
        null,
        { [simulationKey(verao)]: 'SS' }
    );
    expect(abaixoDoTeto.ira).toBeCloseTo(4);
    expect(abaixoDoTeto.evolution).toEqual([
        { semester: '2026.2', ira: 3, projected: false },
        { semester: '2026.4', ira: 4, projected: true }
    ]);

    const inicio = turma('C', '2023.1', 'II');
    const noTeto = simulateIndexes(
        groupBySemester([inicio, anterior, turma('B', '2026.4', 'SS')]),
        '2023.1',
        '2026.4',
        null,
        {}
    );
    expect(noTeto.ira).toBeCloseTo((60 + 3 * 360 + 5 * 360) / (60 + 360 + 360));
    expect(noTeto.evolution.map(({ semester }) => semester)).toEqual([
        '2023.1',
        '2026.2',
        '2026.4'
    ]);
});

test('filtra vínculos fora da simulação e usa uma linha por matéria e semestre', () => {
    const matriculada = turma('A', '2026.2', 'MS');
    expect(
        simulationClassrooms(
            [
                turma('A', '2026.1', 'SS'),
                turma('A', '2026.2', null),
                matriculada,
                { ...turma('B', '2026.2', null), status: 'trancado' },
                { ...turma('C', '2026.2', null), status: 'pending_enrollment' },
                turma('A', '2027.1', null)
            ],
            '2026.2',
            '2026.2'
        )
    ).toEqual([matriculada]);
});
