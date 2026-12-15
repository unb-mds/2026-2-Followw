import { expect, test } from 'bun:test';

import {
    availableEvaluations,
    openEvaluations
} from '../../../src/lib/institutional-evaluation.ts';
import { questionnaire } from './fakes.ts';

const evaluation = questionnaire().evaluation;

test('avaliação aberta mantém tanto pendentes quanto já respondidas dentro do prazo', () => {
    const { response_starts_on: start, response_ends_on: end } = evaluation;
    const answered = { ...evaluation, answered: true };
    expect(openEvaluations([evaluation, answered], start)).toEqual([evaluation, answered]);
    expect(openEvaluations([answered], end)).toEqual([answered]);
    expect(openEvaluations([evaluation], '2026-11-18')).toEqual([]);
    expect(openEvaluations([evaluation], '2027-02-01')).toEqual([]);
});

test('avaliação disponível só dentro do período de resposta e enquanto não respondida', () => {
    const { response_starts_on: start, response_ends_on: end } = evaluation;
    expect(availableEvaluations([evaluation], start)).toEqual([evaluation]);
    expect(availableEvaluations([evaluation], end)).toEqual([evaluation]);
    expect(availableEvaluations([evaluation], '2026-11-18')).toEqual([]);
    expect(availableEvaluations([evaluation], '2027-02-01')).toEqual([]);
    expect(availableEvaluations([{ ...evaluation, answered: true }], start)).toEqual([]);
});
