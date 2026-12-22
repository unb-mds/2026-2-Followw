import { describe, expect, test } from 'bun:test';

import { linksFrom } from '../../src/lib/academic-links.ts';
import { ApiError } from '../../src/queries/errors.ts';

describe('vínculos na resposta do login', () => {
    test('lê a lista que vem no 409', () => {
        const links: unknown[] = [{ id: '1' }];
        expect(Object.is(linksFrom(new ApiError(409, { links })), links)).toBe(true);
    });

    test('ignora outros erros', () => {
        expect(linksFrom(new ApiError(401, 'Invalid credentials'))).toBeNull();
        expect(linksFrom(new TypeError('rede'))).toBeNull();
    });
});
