import { describe, expect, test } from 'bun:test';

import { tintClass } from '#/lib/tint';

describe('tintClass', () => {
    test('o mesmo título sempre recebe a mesma cor', () => {
        expect(tintClass('Cálculo 1')).toBe(tintClass('Cálculo 1'));
    });

    test('sempre devolve um dos ganchos de cor', () => {
        for (const title of ['Cálculo 1', 'Física 1', 'Algoritmos', '', 'Introdução à Engenharia'])
            expect(tintClass(title)).toMatch(/^ui-tint-[1-4]$/);
    });

    test('títulos diferentes não caem todos na mesma cor', () => {
        const colors = new Set(
            ['Cálculo 1', 'Física 1', 'Algoritmos', 'Química', 'Estatística', 'Redes'].map(
                tintClass
            )
        );
        expect(colors.size).toBeGreaterThan(1);
    });
});
