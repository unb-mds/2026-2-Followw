import { describe, expect, test } from 'bun:test';

import { readRecapConfig } from '../../../src/lib/recap/config.ts';

describe('variáveis do recap', () => {
    test('vem desligado, com os padrões', () => {
        expect(readRecapConfig({})).toEqual({
            enabled: false,
            daysBefore: 5,
            daysAfter: 5,
            alwaysOpen: false,
            historyMonths: 12,
            share: true,
            maxSubjects: 5,
            minLessons: 8
        });
    });

    test('lê os ajustes e limita os exageros', () => {
        const config = readRecapConfig({
            VITE_RECAP_ENABLED: 'true',
            VITE_RECAP_SHARE: '0',
            VITE_RECAP_DAYS_BEFORE: '90',
            VITE_RECAP_HISTORY_MONTHS: '0',
            VITE_RECAP_MIN_LESSONS: 'muitas'
        });
        expect(config).toMatchObject({
            enabled: true,
            share: false,
            daysBefore: 15,
            historyMonths: 0,
            minLessons: 8
        });
    });
});
