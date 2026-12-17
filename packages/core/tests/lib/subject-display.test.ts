import { describe, expect, test } from 'bun:test';

import { prerequisiteGroups } from '../../src/lib/subject-display.ts';

const refA = { code: 'AAA0001', name: 'CÁLCULO 1', same_name_equivalents: ['BBB0002'] };
const refB = { code: 'BBB0002', name: 'CÁLCULO 1', same_name_equivalents: ['AAA0001'] };
const a = { code: refA.code, subject: refA };
const b = { code: refB.code, subject: refB };

describe('prerequisiteGroups', () => {
    test('deduplica alternativas equivalentes (OU) e preserva códigos distintos dentro do mesmo grupo (E)', () => {
        const orGroups = prerequisiteGroups([[a], [b]], undefined, false);
        expect(orGroups.requirements.map((g) => g.map((i) => i.code))).toEqual([['AAA0001']]);

        const andGroup = prerequisiteGroups([[a, b]], undefined, false);
        expect(andGroup.requirements).toEqual([
            [
                { ...a, showCode: true },
                { ...b, showCode: true }
            ]
        ]);

        const literalDup = prerequisiteGroups([[a, a]], undefined, false);
        expect(literalDup.requirements.map((g) => g.map((i) => i.code))).toEqual([['AAA0001']]);
    });

    test('mantém o representante em alternativas distintas sem colapsar com grupo E', () => {
        const result = prerequisiteGroups(
            [
                [a, b],
                [b, { code: 'MAT0001' }]
            ],
            undefined,
            false
        );
        expect(result.requirements.map((g) => g.map((i) => i.code))).toEqual([
            ['AAA0001', 'BBB0002'],
            ['AAA0001', 'MAT0001']
        ]);
    });
});
