import { describe, expect, test } from 'bun:test';

import { getOpenEnrollment, getStudentEnrollment } from '../src/calendar.ts';

const durante = new Date('2026-07-28T12:00:00-03:00');

describe('matrícula aberta para o discente', () => {
    test('vale para ativos e para quem ainda não tem situação', () => {
        const open = getOpenEnrollment(durante);
        expect(open).toBeDefined();
        for (const status of ['active', null, undefined])
            expect(getStudentEnrollment(status, durante)).toEqual(open);
    });

    test('fica desativada para qualquer outra situação', () => {
        for (const status of ['canceled', 'finished', 'TRANCADO'])
            expect(getStudentEnrollment(status, durante)).toBeUndefined();
    });
});
