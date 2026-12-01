import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'bun:test';

import {
    evaluationsQueryOptions,
    markEvaluationAnswered
} from '../../src/queries/institutional-evaluations.ts';
import { questionnaire } from '../lib/institutional-evaluation/fakes.ts';

const evaluation = questionnaire().evaluation;
const open = { ...evaluation, response_starts_on: '2000-01-01', response_ends_on: '2999-12-31' };
const closed = { ...open, sigaa_id: 8, response_ends_on: '2000-02-01' };

function staleTimeOf(data: (typeof open)[]) {
    const { staleTime } = evaluationsQueryOptions;
    if (typeof staleTime !== 'function') throw new Error('staleTime deveria ser uma função');
    const client = new QueryClient();
    client.setQueryData(evaluationsQueryOptions.queryKey, data);
    return staleTime(client.getQueryCache().build(client, evaluationsQueryOptions));
}

test('a lista com período de resposta em aberto nunca é consultada de novo', () => {
    expect(staleTimeOf([open, closed])).toBe(Infinity);
});

test('sem período em aberto a lista volta a ser consultada depois de um dia', () => {
    expect(staleTimeOf([])).toBe(24 * 60 * 60_000);
    expect(staleTimeOf([closed])).toBe(24 * 60 * 60_000);
});

test('marca a avaliação como respondida só no cache, preservando as demais', () => {
    const client = new QueryClient();
    client.setQueryData(evaluationsQueryOptions.queryKey, [open, closed]);
    markEvaluationAnswered(client, open.sigaa_id);
    expect(client.getQueryData(evaluationsQueryOptions.queryKey)).toEqual([
        { ...open, answered: true },
        closed
    ]);
    expect(client.getQueryState(evaluationsQueryOptions.queryKey)?.isInvalidated).toBe(false);
});

test('sem lista em cache, marcar como respondida não cria dado', () => {
    const client = new QueryClient();
    markEvaluationAnswered(client, open.sigaa_id);
    expect(client.getQueryData(evaluationsQueryOptions.queryKey)).toBeUndefined();
});
