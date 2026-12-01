import { expect, test } from 'bun:test';

import { availableEvaluations } from '../../../src/lib/institutional-evaluation.ts';
import { questionnaire } from './fakes.ts';

const evaluation = questionnaire().evaluation;

test('avaliação disponível só dentro do período de resposta e enquanto não respondida', () => {
    const { response_starts_on: start, response_ends_on: end } = evaluation;
    expect(availableEvaluations([evaluation], start)).toEqual([evaluation]);
    expect(availableEvaluations([evaluation], end)).toEqual([evaluation]);
    expect(availableEvaluations([evaluation], '2026-11-18')).toEqual([]);
    expect(availableEvaluations([evaluation], '2027-02-01')).toEqual([]);
    expect(availableEvaluations([{ ...evaluation, answered: true }], start)).toEqual([]);
});
