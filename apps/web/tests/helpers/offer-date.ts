import { afterEach, beforeEach, setSystemTime } from 'bun:test';

/** Após as aulas de 2026.1, a busca já usa 2026.2 sem exibir o seletor. */
export function withoutSemesterChoice() {
    beforeEach(() => setSystemTime(new Date('2026-07-19T12:00:00-03:00')));
    afterEach(() => setSystemTime());
}
