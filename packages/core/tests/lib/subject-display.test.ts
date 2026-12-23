import { describe, expect, test } from 'bun:test';

import { prerequisiteGroups } from '../../src/lib/subject-display.ts';

const refA = { code: 'AAA0001', name: 'CÁLCULO 1', same_name_equivalents: ['BBB0002'] };
const refB = { code: 'BBB0002', name: 'CÁLCULO 1', same_name_equivalents: ['AAA0001'] };
const a = { code: refA.code, subject: refA };
const b = { code: refB.code, subject: refB };

describe('prerequisiteGroups', () => {
    test('deduplica alternativas equivalentes (OU) e preserva códigos distintos dentro do mesmo grupo (E)', () => {
        const orGroups = prerequisiteGroups([[a], [b]]);
        expect(orGroups.recent.map((g) => g.map((i) => i.code))).toEqual([['AAA0001']]);

        const andGroup = prerequisiteGroups([[a, b]]);
        expect(andGroup.recent).toEqual([
            [
                { ...a, showCode: true },
                { ...b, showCode: true }
            ]
        ]);

        const literalDup = prerequisiteGroups([[a, a]]);
        expect(literalDup.recent.map((g) => g.map((i) => i.code))).toEqual([['AAA0001']]);
    });

    test('mantém o representante em alternativas distintas sem colapsar com grupo E', () => {
        const result = prerequisiteGroups([
            [a, b],
            [b, { code: 'MAT0001' }]
        ]);
        expect(result.recent.map((g) => g.map((i) => i.code))).toEqual([
            ['AAA0001', 'BBB0002'],
            ['AAA0001', 'MAT0001']
        ]);
    });

    test('separa as outras alternativas das que já aparecem', () => {
        const [first, second] = [[{ code: 'MAT0001' }], [{ code: 'MAT0002' }]];
        const { recent, others } = prerequisiteGroups([second], [first, second]);
        expect(recent).toEqual([second]);
        expect(others).toEqual([first]);
    });
});
