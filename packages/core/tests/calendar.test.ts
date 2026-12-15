import { describe, expect, test } from 'bun:test';

import {
    getHoliday,
    getNoClassEvents,
    getNoClassReason,
    isOutsideClassPeriod,
    listSemesters
} from '../src/calendar.ts';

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

    test.each([
        ['2026-02-16', '2026-02-17', '2026-02-18'],
        ['2027-02-08', '2027-02-09', '2027-02-10']
    ])(
        'marca o Carnaval de verão sem bloquear a Quarta-feira de Cinzas inteira (%s)',
        (monday, tuesday, wednesday) => {
            expect(getNoClassEvents(monday).map((event) => event.id)).toEqual(['carnival_monday']);
            expect(getNoClassEvents(tuesday).map((event) => event.id)).toEqual(['carnival']);
            expect(getNoClassEvents(wednesday)).toEqual([]);
        }
    );

    test('ignora eventos acadêmicos e datas sem evento', () => {
        expect(getNoClassEvents('2026-10-09')).toEqual([]);
        expect(getNoClassEvents('2030-10-12')).toEqual([]);
    });
});

describe('getNoClassReason', () => {
    test('usa o nome do evento como motivo', () => {
        expect(getNoClassReason('2026-09-22')).toBe('Semana Universitária 2026');
        expect(getNoClassReason('2026-11-20')).toBe('Dia Nacional de Zumbi e da Consciência Negra');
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

    test('mantém os feriados recorrentes completos e com os mesmos nomes', () => {
        const fixedDays = {
            '01-01': 'Confraternização Universal',
            '04-21': 'Tiradentes / Aniversário de Brasília',
            '05-01': 'Dia do Trabalhador',
            '09-07': 'Independência do Brasil',
            '10-12': 'Nossa Senhora Aparecida',
            '11-02': 'Finados',
            '11-15': 'Proclamação da República',
            '11-20': 'Dia Nacional de Zumbi e da Consciência Negra',
            '12-25': 'Natal'
        };
        for (const year of [2026, 2027]) {
            for (const [day, name] of Object.entries(fixedDays)) {
                expect(getHoliday(`${year}-${day}`)?.name).toBe(name);
            }
        }
        expect(getHoliday('2026-04-03')?.name).toBe('Sexta-feira Santa');
        expect(getHoliday('2026-04-05')?.name).toBe('Páscoa');
        expect(getHoliday('2027-03-26')?.name).toBe('Sexta-feira Santa');
        expect(getHoliday('2027-03-28')?.name).toBe('Páscoa');
        expect(getHoliday('2028-01-01')?.name).toBe('Confraternização Universal');
    });

    test('classifica os turnos das eleições gerais como feriados', () => {
        expect(getHoliday('2026-10-04')?.name).toBe('Eleições Gerais (1º Turno)');
        expect(getHoliday('2026-10-25')?.name).toBe('Eleições Gerais (2º Turno)');
    });

    test('mantém Corpus Christi como ponto facultativo e o Dia do Evangélico com aulas', () => {
        for (const day of ['2026-06-04', '2027-05-27']) {
            expect(getHoliday(day)).toBeUndefined();
            expect(getNoClassReason(day)).toBe('Corpus Christi');
        }
        expect(getNoClassReason('2026-11-30')).toBeUndefined();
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
        expect(getNoClassReason(`${year}-12-24`)).toBe('Véspera de Natal');
        expect(getNoClassReason(`${year}-12-31`)).toBe('Véspera de Ano Novo');
    });
});

describe('isOutsideClassPeriod', () => {
    test('é verdadeiro depois do fim das aulas e antes do início do semestre seguinte', () => {
        expect(isOutsideClassPeriod('2026-12-15')).toBe(true);
        expect(isOutsideClassPeriod('2026-12-21')).toBe(true);
        expect(isOutsideClassPeriod('2026-08-09')).toBe(true);
    });

    test('é falso durante as aulas, inclusive em feriados e fins de semana', () => {
        expect(isOutsideClassPeriod('2026-08-10')).toBe(false);
        expect(isOutsideClassPeriod('2026-12-14')).toBe(false);
        expect(isOutsideClassPeriod('2026-11-20')).toBe(false);
    });

    test('é falso quando a data não consta no calendário ou é inválida', () => {
        expect(isOutsideClassPeriod('2030-03-01')).toBe(false);
        expect(isOutsideClassPeriod('2020-03-01')).toBe(false);
        expect(isOutsideClassPeriod('')).toBe(false);
        expect(isOutsideClassPeriod('invalida')).toBe(false);
        expect(isOutsideClassPeriod('2026-13-45')).toBe(false);
    });
});
