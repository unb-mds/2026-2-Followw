import { describe, expect, test } from 'bun:test';

import { getOfferSemesters, searchSemester } from '../src/calendar.ts';

const at = (date: string) => new Date(`${date}T12:00:00-03:00`);

describe('getOfferSemesters', () => {
    test('no 2º semestre, oferece o próximo semestre e o verão', () => {
        expect(getOfferSemesters(at('2026-12-02'))).toEqual(['2027.1', '2026.4', '2026.2']);
    });

    test('durante o verão, mantém os três semestres disponíveis', () => {
        expect(getOfferSemesters(at('2027-01-20'))).toEqual(['2027.1', '2026.4', '2026.2']);
    });

    test('no 1º semestre, não há verão para escolher', () => {
        expect(getOfferSemesters(at('2027-04-01'))).toEqual([]);
    });

    test('sem o verão no calendário, não há opções', () => {
        expect(getOfferSemesters(at('2026-04-01'))).toEqual([]);
    });
});

describe('searchSemester', () => {
    const options = ['2027.1', '2026.4'];

    test('usa o semestre escolhido em oferta', () => {
        expect(searchSemester('2026.4', options)).toBe('2026.4');
        expect(searchSemester('2027.1', options)).toBe('2027.1');
    });

    test('sem escolha ou fora da oferta, usa o mais recente', () => {
        expect(searchSemester(null, options)).toBe('2027.1');
        expect(searchSemester('2020.1', options)).toBe('2027.1');
    });

    test('sem oferta no calendário, não há semestre', () => {
        expect(searchSemester('2026.4', [])).toBeUndefined();
    });
});
