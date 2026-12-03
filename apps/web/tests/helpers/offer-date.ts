import { afterEach, beforeEach, setSystemTime } from 'bun:test';

/** Fixa uma data do 1º semestre, sem verão em oferta: a busca não envia `semester`. */
export function withoutSemesterChoice() {
    beforeEach(() => setSystemTime(new Date('2027-04-01T12:00:00-03:00')));
    afterEach(() => setSystemTime());
}
