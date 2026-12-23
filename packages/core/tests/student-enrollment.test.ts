import { describe, expect, test } from 'bun:test';

import { getOpenEnrollment, getStudentEnrollment } from '../src/calendar.ts';

const duranteFerias = new Date('2026-12-23T12:00:00-03:00');
const duranteRegular = new Date('2026-07-28T12:00:00-03:00');

describe('matrícula aberta para o discente', () => {
    test('vale nas férias para ativos e para quem ainda não tem situação', () => {
        const open = getOpenEnrollment(duranteFerias);
        expect(open?.semester).toBe('2026.4');
        for (const status of ['active', null, undefined])
            expect(getStudentEnrollment(status, duranteFerias)).toEqual(open);
    });

    test('fica desativada para qualquer outra situação', () => {
        for (const status of ['canceled', 'finished', 'TRANCADO'])
            expect(getStudentEnrollment(status, duranteFerias)).toBeUndefined();
    });

    test('fica desativada em semestres regulares ainda não integrados', () => {
        expect(getOpenEnrollment(duranteRegular)?.semester).toBe('2026.2');
        expect(getStudentEnrollment('active', duranteRegular)).toBeUndefined();
    });
});
