import { expect, test } from 'bun:test';

import { shareLabel } from '../../src/queries/subject-statistics.ts';

test('formata a fatia com até duas casas', () => {
    expect(shareLabel(33.333)).toBe('33,33%');
    expect(shareLabel(50)).toBe('50%');
});
