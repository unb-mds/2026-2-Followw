import { describe, expect, test } from 'bun:test';

import { isTheme } from '../../src/lib/theme.ts';

describe('isTheme', () => {
    test('aceita só os temas conhecidos', () => {
        expect(isTheme('dark')).toBe(true);
        expect(isTheme('sepia')).toBe(false);
        expect(isTheme(null)).toBe(false);
    });
});
