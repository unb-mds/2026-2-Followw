import { expect, test } from 'bun:test';

import {
    getOpenEnrollment,
    isEnrollmentProcessing,
    vacationReceiptSemester
} from '../src/calendar.ts';

const at = (date: string) => getOpenEnrollment(new Date(`${date}:00-03:00`));

test('a matrícula abre e fecha nos horários do calendário', () => {
    const vacation = { semester: '2026.4', endDate: '2026-12-28', endTime: '23:59' };
    expect(at('2026-12-22T06:59')).toBeUndefined();
    expect(at('2026-12-22T07:00')).toEqual(vacation);
    expect(at('2026-12-28T23:59')).toEqual(vacation);
    expect(at('2026-12-29T00:00')).toBeUndefined();
});

test('rematrícula e matrícula extraordinária também contam', () => {
    expect(at('2027-03-06T12:00')?.endDate).toBe('2027-03-08');
    expect(at('2027-03-12T12:00')?.endDate).toBe('2027-03-15');
});

test('processamento, resultado e trancamento não abrem a matrícula', () => {
    for (const date of ['2027-03-02T12:00', '2027-03-03T11:00', '2027-04-10T12:00'])
        expect(at(date)).toBeUndefined();
});

test('sem horário no calendário, vale o dia inteiro', () => {
    expect(at('2027-07-26T00:00')).toEqual({
        semester: '2027.2',
        endDate: '2027-07-28',
        endTime: '23:59'
    });
});

const processing = (semester: string, submitted: string, date: string) =>
    isEnrollmentProcessing(semester, `${submitted}:00-03:00`, new Date(`${date}:00-03:00`));

test('a solicitação fica em processamento até sair o resultado', () => {
    expect(processing('2026.4', '2026-12-23T12:00', '2026-12-30T18:00')).toBe(true);
    expect(processing('2026.4', '2026-12-23T12:00', '2026-12-30T18:01')).toBe(false);
    expect(processing('2027.1', '2027-03-06T12:00', '2027-03-09T12:00')).toBe(true);
    expect(processing('2027.1', '2027-03-06T12:00', '2027-03-10T12:01')).toBe(false);
});

test('na extraordinária, sem resultado previsto, vale até o fim do período', () => {
    expect(processing('2026.4', '2027-01-05T12:00', '2027-01-08T23:59')).toBe(true);
    expect(processing('2026.4', '2027-01-05T12:00', '2027-01-09T00:00')).toBe(false);
});

test('fora do calendário, nada fica preso em processamento', () => {
    expect(processing('2020.1', '2026-12-23T12:00', '2026-12-23T12:00')).toBe(false);
});

const semester = (date: string) => vacationReceiptSemester(new Date(`${date}:00-03:00`));

test('consulta de férias abrange o processamento e o resultado, sem rodar o ano todo', () => {
    expect(semester('2026-12-22T06:59')).toBeUndefined();
    expect(semester('2026-12-22T07:00')).toBe('2026.4');
    expect(semester('2026-12-29T13:00')).toBe('2026.4');
    expect(semester('2026-12-30T19:00')).toBe('2026.4');
    expect(semester('2027-03-06T12:00')).toBeUndefined();
});
