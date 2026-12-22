import { describe, expect, test } from 'bun:test';

import { hasClasses, recapMonth, shiftMonth } from '../../../src/lib/recap/window.ts';

describe('janela do recap', () => {
    test('abre nos últimos 5 dias do mês', () => {
        expect(recapMonth('2026-09-25')).toBeNull();
        expect(recapMonth('2026-09-26')).toBe('2026-09');
        expect(recapMonth('2026-09-30')).toBe('2026-09');
    });

    test('segue aberta nos 5 primeiros dias do mês seguinte, com o mês que passou', () => {
        expect(recapMonth('2026-10-01')).toBe('2026-09');
        expect(recapMonth('2026-10-05')).toBe('2026-09');
        expect(recapMonth('2026-10-06')).toBeNull();
    });

    test('não abre para um mês de férias', () => {
        expect(hasClasses('2026-02')).toBe(false);
        expect(recapMonth('2026-02-27')).toBeNull();
    });

    test('atravessa a virada do ano', () => {
        expect(shiftMonth('2026-01', -1)).toBe('2025-12');
        expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    });
});
