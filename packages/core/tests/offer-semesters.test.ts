import { describe, expect, test } from 'bun:test';

import { getOfferSemesters, searchSemester } from '../src/calendar.ts';

const at = (date: string, time = '12:00') => new Date(`${date}T${time}:00-03:00`);

describe('getOfferSemesters', () => {
    test('no 2º semestre, oferece o próximo semestre e o verão', () => {
        expect(getOfferSemesters(at('2026-12-02'))).toEqual(['2027.1', '2026.4', '2026.2']);
    });

    test('o 2º semestre sai quando abre a matrícula do verão', () => {
        expect(getOfferSemesters(at('2026-12-22', '06:59'))).toEqual([
            '2027.1',
            '2026.4',
            '2026.2'
        ]);
        expect(getOfferSemesters(at('2026-12-22', '07:00'))).toEqual(['2027.1', '2026.4']);
        expect(getOfferSemesters(at('2027-01-20'))).toEqual(['2027.1', '2026.4']);
    });

    test('no 1º semestre, não há verão para escolher', () => {
        expect(getOfferSemesters(at('2027-04-01'))).toEqual([]);
    });

    test('sem o verão no calendário, não há opções', () => {
        expect(getOfferSemesters(at('2026-04-01'))).toEqual([]);
    });
});

const selected = (date: Date, value: string | null = null) =>
    searchSemester(value, getOfferSemesters(date), date);

describe('searchSemester', () => {
    test('respeita a escolha válida mesmo após o fim das aulas', () => {
        expect(selected(at('2026-12-23'), '2027.1')).toBe('2027.1');
        expect(selected(at('2027-02-18'), '2026.4')).toBe('2026.4');
    });

    test('mantém o verão até o fim das aulas no horário de Brasília', () => {
        expect(selected(at('2026-12-23'), '2020.1')).toBe('2026.4');
        expect(selected(at('2027-02-17', '23:59'))).toBe('2026.4');
        expect(selected(at('2027-02-18', '00:00'))).toBe('2027.1');
    });

    test('passa ao próximo semestre mesmo sem seletor ou antes da matrícula', () => {
        expect(selected(at('2026-07-18'))).toBe('2026.1');
        expect(selected(at('2026-07-19'))).toBe('2026.2');
        expect(selected(at('2026-12-15'))).toBe('2026.4');
    });

    test('usa 2027.2 entre o fim das aulas de 2027.1 e a virada para o verão', () => {
        expect(selected(at('2027-07-16', '23:59'))).toBe('2027.1');
        expect(selected(at('2027-07-17', '00:00'))).toBe('2027.2');
        expect(selected(at('2027-12-16', '23:59'))).toBe('2027.2');
        expect(selected(at('2027-12-17', '00:00'))).toBe('2027.4');
    });

    test('usa a próxima oferta mesmo sem datas no calendário', () => {
        expect(selected(at('2028-02-15'))).toBe('2027.4');
        expect(selected(at('2028-02-16'))).toBe('2028.1');
        expect(selected(at('2028-02-22'), '2027.4')).toBe('2027.4');
    });

    test('delega à API quando acabam o calendário e as ofertas', () => {
        expect(selected(at('2028-03-01'))).toBeUndefined();
    });
});
