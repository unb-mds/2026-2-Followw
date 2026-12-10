import { describe, expect, test } from 'bun:test';

import { getHoliday, getNoClassEvents, getNoClassReason, listSemesters } from '../src/calendar.ts';

describe('getNoClassEvents', () => {
    test('inclui todos os dias da Semana Universitária', () => {
        expect(getNoClassEvents('2026-09-20').map((event) => event.id)).toEqual([
            'university_week'
        ]);
        expect(getNoClassEvents('2026-09-22').map((event) => event.id)).toEqual([
            'university_week'
        ]);
        expect(getNoClassEvents('2026-09-25').map((event) => event.id)).toEqual([
            'university_week'
        ]);
        expect(getNoClassEvents('2026-09-26')).toEqual([]);
    });

    test('inclui feriados e pontos facultativos', () => {
        expect(getNoClassEvents('2026-10-12').map((event) => event.id)).toEqual([
            'our_lady_aparecida'
        ]);
        expect(getNoClassEvents('2026-11-02').map((event) => event.id)).toEqual(['all_souls_day']);
    });

    test('ignora eventos acadêmicos e datas sem evento', () => {
        expect(getNoClassEvents('2026-10-09')).toEqual([]);
        expect(getNoClassEvents('2030-10-12')).toEqual([]);
    });
});

describe('getNoClassReason', () => {
    test('usa o nome do evento como motivo', () => {
        expect(getNoClassReason('2026-09-22')).toBe('Semana Universitária 2026');
        expect(getNoClassReason('2026-11-20')).toBe('Dia de Zumbi e da Consciência Negra');
    });

    test('sinaliza datas fora do período de aulas do semestre', () => {
        expect(getNoClassReason('2026-08-09')).toBe('Fora do período de aulas');
        expect(getNoClassReason('2026-08-10')).toBeUndefined();
        expect(getNoClassReason('2026-12-15')).toBe('Fora do período de aulas');
    });

    test('mantém a grade quando a data não consta em um semestre', () => {
        expect(getNoClassReason('2028-02-23')).toBeUndefined();
    });
});

describe('getHoliday', () => {
    test('retorna só feriados, sem pontos facultativos', () => {
        expect(getHoliday('2026-11-02')?.name).toBe('Finados');
        expect(getHoliday('2026-10-30')).toBeUndefined();
        expect(getHoliday('2026-11-03')).toBeUndefined();
    });
});

const eves = (year: number) =>
    listSemesters()
        .flatMap(({ events }) => events)
        .filter(
            ({ category, start_date }) =>
                category === 'optional_holiday' &&
                [`${year}-12-24`, `${year}-12-31`].includes(start_date)
        )
        .map(({ id, name, start_date }) => [id, name, start_date]);

describe('pontos facultativos de fim de ano', () => {
    test.each([2026, 2027])('têm a véspera de Natal e de Ano Novo em %i', (year) => {
        expect(eves(year)).toEqual([
            ['christmas_eve', 'Véspera de Natal', `${year}-12-24`],
            ['new_years_eve', 'Véspera de Ano Novo', `${year}-12-31`]
        ]);
    });
});
