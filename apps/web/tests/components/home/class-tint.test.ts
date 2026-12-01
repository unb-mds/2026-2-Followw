import { describe, expect, test } from 'bun:test';

import { classTint } from '#/components/home/class-tint';

describe('classTint', () => {
    test('o mesmo título sempre recebe a mesma cor', () => {
        expect(classTint('Cálculo 1')).toBe(classTint('Cálculo 1'));
    });

    test('sempre devolve uma das cores pastel', () => {
        for (const title of ['Cálculo 1', 'Física 1', 'Algoritmos', '', 'Introdução à Engenharia'])
            expect(classTint(title)).toMatch(/^bg-tint-(gold|mint|sky|blush)$/);
    });

    test('títulos diferentes não caem todos na mesma cor', () => {
        const colors = new Set(
            ['Cálculo 1', 'Física 1', 'Algoritmos', 'Química', 'Estatística', 'Redes'].map(
                classTint
            )
        );
        expect(colors.size).toBeGreaterThan(1);
    });
});
