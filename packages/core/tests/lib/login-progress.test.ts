import { describe, expect, test } from 'bun:test';

import { loginProgressAt } from '../../src/lib/login-progress.ts';

describe('loginProgressAt', () => {
    test('arranca rápido no início', () => {
        expect(loginProgressAt(0)).toBe(0);
        expect(loginProgressAt(100)).toBeGreaterThan(20);
        expect(loginProgressAt(500)).toBeGreaterThan(45);
        expect(loginProgressAt(1500)).toBeCloseTo(85);
    });

    test('desacelera no final e nunca indica conclusão', () => {
        const inicio = loginProgressAt(200) - loginProgressAt(100);
        const fim = loginProgressAt(2000) - loginProgressAt(1900);
        expect(fim).toBeLessThan(inicio / 4);
        expect(loginProgressAt(2000)).toBeGreaterThan(90);
        expect(loginProgressAt(60000)).toBeLessThan(100);
        expect(loginProgressAt(Infinity)).toBeLessThan(100);
    });
});
