import { expect, test } from 'bun:test';

import { isSiape } from '../../src/lib/siape.ts';

test('aceita até 7 dígitos, preservando zeros à esquerda', () => {
    for (const value of ['1', '0123456', '1234567']) expect(isSiape(value)).toBe(true);
});

test('recusa vazio, 8 dígitos ou caracteres que não são dígitos ASCII', () => {
    for (const value of ['', '12345678', '12a4', '-1', '1.5', '²', '12 34']) {
        expect(isSiape(value)).toBe(false);
    }
});
