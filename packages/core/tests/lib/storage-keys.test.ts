import { expect, test } from 'bun:test';

import { ACCOUNT_KEYS, STORAGE_KEYS } from '../../src/lib/storage-keys.ts';

test('a troca de conta mantém apenas o tema e os avisos dispensados no aparelho', () => {
    const retained = Object.values(STORAGE_KEYS).filter((key) => !ACCOUNT_KEYS.includes(key));
    expect(new Set(retained)).toEqual(
        new Set([STORAGE_KEYS.THEME, STORAGE_KEYS.SEEN_ANNOUNCEMENT])
    );
});
